import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  CreateIncomeRecordInput,
  IncomeGoalConfig,
  IncomeGoalSummary,
  IncomeRecord,
  UpdateIncomeRecordInput,
  UpsertIncomeGoalInput,
} from '../types/income';
import { computeIncomeGoalSummary, formatCurrency } from '../lib/incomeGoal';
import {
  createIncomeRecord,
  deleteIncomeGoal,
  deleteIncomeRecord,
  fetchIncomeState,
  readCachedCloudIncome,
  sortIncomeRecords,
  subscribeIncomeChanges,
  updateIncomeRecord,
  upsertIncomeGoal,
  writeCachedCloudIncome,
} from '../lib/incomeGoalRepository';
import { generateTodoId } from '../lib/todoRepository';

interface UseIncomeGoalOptions {
  userId: string | null;
  todayKey: string;
  enabled?: boolean;
  onError?: (message: string) => void;
  onSuccess?: (message: string) => void;
}

const FOCUS_REFRESH_THROTTLE_MS = 10000;
const REALTIME_CONNECT_DELAY_MS = 150;
const SWR_WRITE_DEBOUNCE_MS = 450;

function areGoalsEqual(a: IncomeGoalConfig | null, b: IncomeGoalConfig | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.userId === b.userId &&
    a.title === b.title &&
    a.dailyTarget === b.dailyTarget &&
    a.startDate === b.startDate &&
    a.updatedAt === b.updatedAt
  );
}

function areRecordsEqual(a: IncomeRecord[], b: IncomeRecord[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (
      x.id !== y.id ||
      x.date !== y.date ||
      x.amount !== y.amount ||
      x.note !== y.note ||
      x.updatedAt !== y.updatedAt
    ) {
      return false;
    }
  }
  return true;
}

function getErrorCode(err: unknown): string | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const code = (err as { code?: unknown }).code;
  return typeof code === 'string' ? code : undefined;
}

export function useIncomeGoal({
  userId,
  todayKey,
  enabled = true,
  onError,
  onSuccess,
}: UseIncomeGoalOptions) {
  const [goal, setGoal] = useState<IncomeGoalConfig | null>(() => {
    if (!enabled || !userId) return null;
    return readCachedCloudIncome(userId)?.goal ?? null;
  });
  const [records, setRecords] = useState<IncomeRecord[]>(() => {
    if (!enabled || !userId) return [];
    return readCachedCloudIncome(userId)?.records ?? [];
  });
  const [loading, setLoading] = useState(false);

  const goalRef = useRef<IncomeGoalConfig | null>(goal);
  const recordsRef = useRef<IncomeRecord[]>(records);
  const callbacksRef = useRef({ onError, onSuccess });
  const requestIdRef = useRef(0);
  const lastFocusRefreshRef = useRef(0);

  const hydratedUserIdRef = useRef<string | null>(enabled && userId ? userId : null);
  const scopeVersionRef = useRef(0);
  const prevScopeRef = useRef<{ userId: string | null; enabled: boolean }>({ userId, enabled });

  const pendingCreateIdsRef = useRef<Set<string>>(new Set());
  const pendingDeleteIdsRef = useRef<Set<string>>(new Set());
  const inFlightRecordIdsRef = useRef<Set<string>>(new Set());
  const goalInFlightRef = useRef(false);
  const realtimeErrorRef = useRef(false);

  goalRef.current = goal;
  recordsRef.current = records;
  callbacksRef.current = { onError, onSuccess };

  const setGoalImmediate = useCallback((next: IncomeGoalConfig | null) => {
    goalRef.current = next;
    setGoal(next);
  }, []);

  const setRecordsImmediate = useCallback(
    (updater: IncomeRecord[] | ((prev: IncomeRecord[]) => IncomeRecord[])) => {
      const next = typeof updater === 'function' ? updater(recordsRef.current) : updater;
      recordsRef.current = next;
      setRecords(next);
    },
    []
  );

  // 防抖写入 SWR 缓存，页面隐藏/退出前立即落盘
  const swrDirtyRef = useRef(false);
  const flushSwrCache = useCallback(() => {
    if (!swrDirtyRef.current || !enabled || !userId || hydratedUserIdRef.current !== userId) {
      return;
    }
    swrDirtyRef.current = false;
    const pendingCreates = pendingCreateIdsRef.current;
    const persistableRecords =
      pendingCreates.size === 0
        ? recordsRef.current
        : recordsRef.current.filter((item) => !pendingCreates.has(item.id));
    writeCachedCloudIncome(userId, {
      goal: goalRef.current,
      records: persistableRecords,
    });
  }, [enabled, userId]);

  useEffect(() => {
    if (!enabled || !userId || hydratedUserIdRef.current !== userId) return;
    swrDirtyRef.current = true;
    const timer = window.setTimeout(flushSwrCache, SWR_WRITE_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [goal, records, enabled, userId, flushSwrCache]);

  useEffect(() => {
    if (!enabled || !userId) return;
    const handleVisibilityHide = () => {
      if (document.visibilityState === 'hidden') {
        flushSwrCache();
      }
    };
    window.addEventListener('pagehide', flushSwrCache);
    document.addEventListener('visibilitychange', handleVisibilityHide);
    return () => {
      flushSwrCache();
      window.removeEventListener('pagehide', flushSwrCache);
      document.removeEventListener('visibilitychange', handleVisibilityHide);
    };
  }, [enabled, userId, flushSwrCache]);

  const loadState = useCallback(
    async (silent = false) => {
      const reqId = ++requestIdRef.current;
      const scopeChanged =
        prevScopeRef.current.userId !== userId || prevScopeRef.current.enabled !== enabled;

      if (scopeChanged) {
        scopeVersionRef.current += 1;
        pendingCreateIdsRef.current.clear();
        pendingDeleteIdsRef.current.clear();
        inFlightRecordIdsRef.current.clear();
        goalInFlightRef.current = false;
        realtimeErrorRef.current = false;
        prevScopeRef.current = { userId, enabled };
      }
      const capturedScope = scopeVersionRef.current;

      if (!enabled) {
        hydratedUserIdRef.current = null;
        setGoalImmediate(null);
        setRecordsImmediate([]);
        setLoading(false);
        return;
      }

      if (userId && (!silent || scopeChanged)) {
        const cached = readCachedCloudIncome(userId);
        hydratedUserIdRef.current = userId;
        setGoalImmediate(cached?.goal ?? null);
        setRecordsImmediate(cached?.records ?? []);
      } else if (!userId && (!silent || scopeChanged)) {
        hydratedUserIdRef.current = null;
        if (scopeChanged) {
          setGoalImmediate(null);
          setRecordsImmediate([]);
        }
      }

      if (!silent) setLoading(true);

      try {
        const snapshot = await fetchIncomeState(userId);
        if (reqId !== requestIdRef.current || capturedScope !== scopeVersionRef.current) return;
        hydratedUserIdRef.current = userId ?? null;

        if (!goalInFlightRef.current && !areGoalsEqual(goalRef.current, snapshot.goal)) {
          setGoalImmediate(snapshot.goal);
        }

        const mergedMap = new Map<string, IncomeRecord>();
        for (const r of snapshot.records) {
          if (!pendingDeleteIdsRef.current.has(r.id)) mergedMap.set(r.id, r);
        }
        for (const local of recordsRef.current) {
          if (pendingDeleteIdsRef.current.has(local.id)) continue;
          if (
            inFlightRecordIdsRef.current.has(local.id) ||
            (pendingCreateIdsRef.current.has(local.id) && !mergedMap.has(local.id))
          ) {
            mergedMap.set(local.id, local);
          }
        }
        const mergedRecords = sortIncomeRecords(Array.from(mergedMap.values()));
        if (!areRecordsEqual(recordsRef.current, mergedRecords)) {
          setRecordsImmediate(mergedRecords);
        }
      } catch (err) {
        if (reqId !== requestIdRef.current || capturedScope !== scopeVersionRef.current) return;
        // 离线或静默拉取失败时不刷屏打扰，仅在主动首次加载失败时提示
        if (!silent) {
          const msg = err instanceof Error ? err.message : '加载赚钱目标失败';
          callbacksRef.current.onError?.(msg);
        }
      } finally {
        if (reqId === requestIdRef.current && !silent) {
          setLoading(false);
        }
      }
    },
    [userId, enabled, setGoalImmediate, setRecordsImmediate]
  );

  const loadStateRef = useRef(loadState);
  loadStateRef.current = loadState;

  useEffect(() => {
    void loadState(false);
  }, [loadState]);

  useEffect(() => {
    if (!enabled || !userId) return;
    const capturedScope = scopeVersionRef.current;

    let unsubscribe: (() => void) | null = null;
    const timer = window.setTimeout(() => {
      unsubscribe = subscribeIncomeChanges(
        userId,
        (event) => {
          if (capturedScope !== scopeVersionRef.current) return;
          if (event.table === 'income_goals') {
            if (goalInFlightRef.current) return;
            if (event.eventType === 'DELETE') {
              setGoalImmediate(null);
            } else {
              setGoalImmediate(event.newGoal);
            }
          } else if (event.table === 'income_records') {
            if (event.eventType === 'DELETE') {
              if (inFlightRecordIdsRef.current.has(event.oldId)) return;
              setRecordsImmediate((prev) => prev.filter((r) => r.id !== event.oldId));
            } else {
              const rec = event.newRecord;
              if (
                pendingDeleteIdsRef.current.has(rec.id) ||
                inFlightRecordIdsRef.current.has(rec.id)
              ) {
                return;
              }
              setRecordsImmediate((prev) =>
                sortIncomeRecords([...prev.filter((r) => r.id !== rec.id), rec])
              );
            }
          }
        },
        (status) => {
          if (capturedScope !== scopeVersionRef.current) return;
          if (status === 'subscribed') {
            if (realtimeErrorRef.current) {
              realtimeErrorRef.current = false;
              void loadStateRef.current(true);
            }
          } else if (status === 'error' || status === 'closed') {
            realtimeErrorRef.current = true;
          }
        }
      );
    }, REALTIME_CONNECT_DELAY_MS);

    const handleRefresh = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastFocusRefreshRef.current < FOCUS_REFRESH_THROTTLE_MS) return;
      lastFocusRefreshRef.current = now;
      void loadStateRef.current(true);
    };
    const handleOnline = () => {
      lastFocusRefreshRef.current = Date.now();
      void loadStateRef.current(true);
    };

    window.addEventListener('focus', handleRefresh);
    document.addEventListener('visibilitychange', handleRefresh);
    window.addEventListener('online', handleOnline);

    return () => {
      window.clearTimeout(timer);
      unsubscribe?.();
      window.removeEventListener('focus', handleRefresh);
      document.removeEventListener('visibilitychange', handleRefresh);
      window.removeEventListener('online', handleOnline);
    };
  }, [enabled, userId, setGoalImmediate, setRecordsImmediate]);

  const summary = useMemo<IncomeGoalSummary | null>(() => {
    if (!goal) return null;
    return computeIncomeGoalSummary(goal, records, todayKey);
  }, [goal, records, todayKey]);

  const saveGoal = useCallback(
    async (input: UpsertIncomeGoalInput) => {
      const capturedScope = scopeVersionRef.current;
      const previousGoal = goalRef.current;
      const now = new Date().toISOString();
      const optimistic: IncomeGoalConfig = {
        userId: userId ?? 'local-user',
        title: input.title.trim() || '每日赚钱目标',
        dailyTarget: Math.round(input.dailyTarget * 100) / 100,
        startDate: input.startDate,
        createdAt: previousGoal?.createdAt ?? now,
        updatedAt: now,
      };
      goalInFlightRef.current = true;
      setGoalImmediate(optimistic);
      try {
        const saved = await upsertIncomeGoal(input, userId);
        if (capturedScope !== scopeVersionRef.current) return saved;
        setGoalImmediate(saved);
        callbacksRef.current.onSuccess?.('赚钱目标已保存');
        return saved;
      } catch (err) {
        if (capturedScope !== scopeVersionRef.current) throw err;
        setGoalImmediate(previousGoal);
        const msg = err instanceof Error ? err.message : '保存目标失败';
        callbacksRef.current.onError?.(msg);
        throw err;
      } finally {
        if (capturedScope === scopeVersionRef.current) {
          goalInFlightRef.current = false;
        }
      }
    },
    [userId, setGoalImmediate]
  );

  const clearGoal = useCallback(async () => {
    const capturedScope = scopeVersionRef.current;
    const previousGoal = goalRef.current;
    goalInFlightRef.current = true;
    setGoalImmediate(null);
    try {
      await deleteIncomeGoal(userId);
      if (capturedScope !== scopeVersionRef.current) return;
      callbacksRef.current.onSuccess?.('已重置赚钱目标（收入记录已保留）');
    } catch (err) {
      if (capturedScope !== scopeVersionRef.current) throw err;
      setGoalImmediate(previousGoal);
      const msg = err instanceof Error ? err.message : '重置目标失败';
      callbacksRef.current.onError?.(msg);
      throw err;
    } finally {
      if (capturedScope === scopeVersionRef.current) {
        goalInFlightRef.current = false;
      }
    }
  }, [userId, setGoalImmediate]);

  const addRecord = useCallback(
    async (input: CreateIncomeRecordInput) => {
      const id = input.id ?? generateTodoId();
      const capturedScope = scopeVersionRef.current;
      const now = new Date().toISOString();
      const amount = Math.round(input.amount * 100) / 100;
      const optimistic: IncomeRecord = {
        id,
        userId: userId ?? 'local-user',
        date: input.date,
        amount,
        note: input.note?.trim() ?? '',
        createdAt: now,
        updatedAt: now,
      };
      pendingCreateIdsRef.current.add(id);
      inFlightRecordIdsRef.current.add(id);
      setRecordsImmediate((prev) => sortIncomeRecords([optimistic, ...prev.filter((r) => r.id !== id)]));

      try {
        const created = await createIncomeRecord({ ...input, id, amount }, userId);
        pendingCreateIdsRef.current.delete(id);
        inFlightRecordIdsRef.current.delete(id);
        if (capturedScope !== scopeVersionRef.current) return created;
        if (!pendingDeleteIdsRef.current.has(id)) {
          setRecordsImmediate((prev) =>
            sortIncomeRecords([...prev.filter((r) => r.id !== id), created])
          );
        }
        callbacksRef.current.onSuccess?.(`已记入收入 ${formatCurrency(created.amount, { showPlus: true })}`);
        return created;
      } catch (err) {
        pendingCreateIdsRef.current.delete(id);
        inFlightRecordIdsRef.current.delete(id);
        if (capturedScope !== scopeVersionRef.current) throw err;
        setRecordsImmediate((prev) => prev.filter((r) => r.id !== id));
        const msg = err instanceof Error ? err.message : '记入收入失败';
        callbacksRef.current.onError?.(msg);
        throw err;
      }
    },
    [userId, setRecordsImmediate]
  );

  const editRecord = useCallback(
    async (id: string, patch: UpdateIncomeRecordInput) => {
      const capturedScope = scopeVersionRef.current;
      const previous = recordsRef.current.find((r) => r.id === id);
      if (!previous) return undefined;

      const optimistic: IncomeRecord = {
        ...previous,
        date: patch.date ?? previous.date,
        amount:
          patch.amount !== undefined ? Math.round(patch.amount * 100) / 100 : previous.amount,
        note: patch.note !== undefined ? patch.note.trim() : previous.note,
        updatedAt: new Date().toISOString(),
      };
      inFlightRecordIdsRef.current.add(id);
      setRecordsImmediate((prev) =>
        sortIncomeRecords([...prev.filter((r) => r.id !== id), optimistic])
      );

      try {
        const updated = await updateIncomeRecord(id, patch, userId);
        inFlightRecordIdsRef.current.delete(id);
        if (capturedScope !== scopeVersionRef.current) return updated;
        if (!pendingDeleteIdsRef.current.has(id)) {
          setRecordsImmediate((prev) =>
            sortIncomeRecords([...prev.filter((r) => r.id !== id), updated])
          );
        }
        callbacksRef.current.onSuccess?.('收入记录已更新');
        return updated;
      } catch (err) {
        inFlightRecordIdsRef.current.delete(id);
        if (capturedScope !== scopeVersionRef.current) throw err;
        if (getErrorCode(err) === 'PGRST116') {
          setRecordsImmediate((prev) => prev.filter((r) => r.id !== id));
        } else {
          setRecordsImmediate((prev) =>
            sortIncomeRecords([...prev.filter((r) => r.id !== id), previous])
          );
        }
        const msg = err instanceof Error ? err.message : '更新记录失败';
        callbacksRef.current.onError?.(msg);
        throw err;
      }
    },
    [userId, setRecordsImmediate]
  );

  const removeRecord = useCallback(
    async (id: string) => {
      const capturedScope = scopeVersionRef.current;
      const removed = recordsRef.current.find((r) => r.id === id);
      pendingDeleteIdsRef.current.add(id);
      inFlightRecordIdsRef.current.add(id);
      setRecordsImmediate((prev) => prev.filter((r) => r.id !== id));

      try {
        await deleteIncomeRecord(id, userId);
        pendingDeleteIdsRef.current.delete(id);
        inFlightRecordIdsRef.current.delete(id);
        if (capturedScope !== scopeVersionRef.current) return;
        callbacksRef.current.onSuccess?.('已删除收入记录');
      } catch (err) {
        pendingDeleteIdsRef.current.delete(id);
        inFlightRecordIdsRef.current.delete(id);
        if (capturedScope !== scopeVersionRef.current) throw err;
        if (removed) {
          setRecordsImmediate((prev) =>
            prev.some((r) => r.id === removed.id)
              ? prev
              : sortIncomeRecords([...prev, removed])
          );
        }
        const msg = err instanceof Error ? err.message : '删除记录失败';
        callbacksRef.current.onError?.(msg);
        throw err;
      }
    },
    [userId, setRecordsImmediate]
  );

  const refresh = useCallback(() => {
    void loadStateRef.current(true);
  }, []);

  return {
    goal,
    records,
    summary,
    loading,
    refresh,
    saveGoal,
    clearGoal,
    addRecord,
    editRecord,
    removeRecord,
  };
}
