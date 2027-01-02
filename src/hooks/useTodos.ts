import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  CalendarTodoInstance,
  CreateTodoInput,
  SyncStatus,
  TodoItem,
  UpdateTodoInput,
} from '../types/todo';
import {
  excludeOccurrenceDate,
  expandTodosForRange,
  toggleOccurrenceCompleted,
} from '../lib/recurrence';
import { formatDayHeading } from '../lib/dateUtils';
import {
  createTodo,
  deleteTodo,
  fetchAllTodos,
  generateTodoId,
  importLocalTodosToCloud,
  readCachedCloudTodos,
  subscribeTodos,
  updateTodo,
  writeCachedCloudTodos,
} from '../lib/todoRepository';

interface UseTodosOptions {
  startDate: string;
  endDate: string;
  userId: string | null; // null 表示本地预览模式
  enabled?: boolean;
  onError?: (message: string) => void;
  onSuccess?: (message: string) => void;
}

export type TodoPatchInput = UpdateTodoInput | ((current: TodoItem) => UpdateTodoInput);

const FOCUS_REFRESH_THROTTLE_MS = 10000;
const REALTIME_CONNECT_DELAY_MS = 150;
const SWR_WRITE_DEBOUNCE_MS = 450;
const MAX_FAILED_CREATE_IDS = 64;

function compareAscii(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function sortTodos(items: TodoItem[]): TodoItem[] {
  return [...items].sort((a, b) =>
    a.date === b.date ? compareAscii(a.createdAt, b.createdAt) : compareAscii(a.date, b.date)
  );
}

function areStringArraysEqual(a: string[], b: string[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function areTodoListsEqual(a: TodoItem[], b: TodoItem[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (
      x.id !== y.id ||
      x.updatedAt !== y.updatedAt ||
      x.title !== y.title ||
      x.date !== y.date ||
      x.completed !== y.completed ||
      x.color !== y.color ||
      x.priority !== y.priority ||
      x.note !== y.note ||
      x.repeatType !== y.repeatType ||
      x.repeatEndDate !== y.repeatEndDate ||
      x.startTime !== y.startTime ||
      x.endTime !== y.endTime ||
      x.reminderMinutes !== y.reminderMinutes ||
      !areStringArraysEqual(x.completedDates, y.completedDates) ||
      !areStringArraysEqual(x.excludedDates, y.excludedDates)
    ) {
      return false;
    }
  }
  return true;
}

function replaceTodoPreservingOrder(prev: TodoItem[], nextItem: TodoItem): TodoItem[] {
  let orderChanged = false;
  let found = false;
  const mapped = prev.map((t) => {
    if (t.id !== nextItem.id) return t;
    found = true;
    if (t.date !== nextItem.date || t.createdAt !== nextItem.createdAt) {
      orderChanged = true;
    }
    return nextItem;
  });
  if (!found) return sortTodos([...prev, nextItem]);
  return orderChanged ? sortTodos(mapped) : mapped;
}

function getErrorCode(err: unknown): string | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const code = (err as { code?: unknown }).code;
  return typeof code === 'string' ? code : undefined;
}

export function useTodos({
  startDate,
  endDate,
  userId,
  enabled = true,
  onError,
  onSuccess,
}: UseTodosOptions) {
  const [todos, setTodos] = useState<TodoItem[]>(() => {
    if (!enabled) return [];
    if (userId) return readCachedCloudTodos(userId) ?? [];
    return [];
  });
  const [loading, setLoading] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(userId ? 'syncing' : 'local');

  const todosRef = useRef<TodoItem[]>(todos);
  const callbacksRef = useRef({ onError, onSuccess });
  const requestIdRef = useRef(0);
  const lastFocusRefreshRef = useRef(0);

  // 严格按账号/模式隔离缓存与在途操作，杜绝跨账号缓存污染和晚到响应串写
  const hydratedUserIdRef = useRef<string | null>(enabled && userId ? userId : null);
  const scopeVersionRef = useRef(0);
  const prevScopeRef = useRef<{ userId: string | null; enabled: boolean }>({ userId, enabled });

  // 按待办 ID 串行化写入队列与在途引用计数，彻底消除并发乱序覆盖与误复活
  const queuesByIdRef = useRef<Map<string, Promise<void>>>(new Map());
  const inFlightCountByIdRef = useRef<Map<string, number>>(new Map());
  const totalInFlightRef = useRef(0);
  const pendingCreateIdsRef = useRef<Set<string>>(new Set());
  const failedCreateIdsRef = useRef<Set<string>>(new Set());
  const pendingDeleteIdsRef = useRef<Set<string>>(new Set());
  const realtimeErrorRef = useRef(false);

  todosRef.current = todos;
  callbacksRef.current = { onError, onSuccess };

  const setTodosImmediate = useCallback((updater: TodoItem[] | ((prev: TodoItem[]) => TodoItem[])) => {
    const next = typeof updater === 'function' ? updater(todosRef.current) : updater;
    todosRef.current = next;
    setTodos(next);
  }, []);

  const resetInFlightTracking = useCallback(() => {
    queuesByIdRef.current.clear();
    inFlightCountByIdRef.current.clear();
    pendingCreateIdsRef.current.clear();
    failedCreateIdsRef.current.clear();
    pendingDeleteIdsRef.current.clear();
    totalInFlightRef.current = 0;
    realtimeErrorRef.current = false;
  }, []);

  const enqueueById = useCallback(
    <T,>(id: string, task: () => Promise<T>): Promise<T> => {
      const prevCount = inFlightCountByIdRef.current.get(id) ?? 0;
      inFlightCountByIdRef.current.set(id, prevCount + 1);
      totalInFlightRef.current += 1;

      const prevQueue = queuesByIdRef.current.get(id) ?? Promise.resolve();
      const run = prevQueue.catch(() => {}).then(task);
      const tail = run.then(
        () => undefined,
        () => undefined
      );
      queuesByIdRef.current.set(id, tail);

      void tail.finally(() => {
        const nextCount = (inFlightCountByIdRef.current.get(id) ?? 1) - 1;
        if (nextCount <= 0) {
          inFlightCountByIdRef.current.delete(id);
        } else {
          inFlightCountByIdRef.current.set(id, nextCount);
        }
        totalInFlightRef.current = Math.max(0, totalInFlightRef.current - 1);
        if (queuesByIdRef.current.get(id) === tail) {
          queuesByIdRef.current.delete(id);
        }
      });

      return run;
    },
    []
  );

  const mergeWithInFlight = useCallback((serverItems: TodoItem[], currentLocal: TodoItem[]) => {
    const map = new Map<string, TodoItem>();
    for (const item of serverItems) {
      if (!pendingDeleteIdsRef.current.has(item.id)) {
        map.set(item.id, item);
      }
    }
    for (const localItem of currentLocal) {
      if (pendingDeleteIdsRef.current.has(localItem.id)) continue;
      const inFlight = inFlightCountByIdRef.current.get(localItem.id) ?? 0;
      if (inFlight > 0) {
        map.set(localItem.id, localItem);
      } else if (pendingCreateIdsRef.current.has(localItem.id) && !map.has(localItem.id)) {
        map.set(localItem.id, localItem);
      }
    }
    return sortTodos(Array.from(map.values()));
  }, []);

  // 将 SWR 缓存持久化防抖合批，并在页面隐藏/退出前立即落盘，大幅降低高频操作 GC 与 I/O
  const swrDirtyRef = useRef(false);
  const flushSwrCache = useCallback(() => {
    if (!swrDirtyRef.current || !enabled || !userId || hydratedUserIdRef.current !== userId) {
      return;
    }
    swrDirtyRef.current = false;
    const currentTodos = todosRef.current;
    const pendingCreates = pendingCreateIdsRef.current;
    const persistable =
      pendingCreates.size === 0
        ? currentTodos
        : currentTodos.filter((item) => !pendingCreates.has(item.id) && !item.id.startsWith('temp-'));
    writeCachedCloudTodos(userId, persistable);
  }, [enabled, userId]);

  useEffect(() => {
    if (!enabled || !userId || hydratedUserIdRef.current !== userId) return;
    swrDirtyRef.current = true;
    const timer = window.setTimeout(() => {
      flushSwrCache();
    }, SWR_WRITE_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [todos, userId, enabled, flushSwrCache]);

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

  const loadAll = useCallback(
    async (silent = false) => {
      const reqId = ++requestIdRef.current;
      const scopeChanged =
        prevScopeRef.current.userId !== userId || prevScopeRef.current.enabled !== enabled;

      if (scopeChanged) {
        scopeVersionRef.current += 1;
        resetInFlightTracking();
        prevScopeRef.current = { userId, enabled };
      }
      const capturedScope = scopeVersionRef.current;

      if (!enabled) {
        hydratedUserIdRef.current = null;
        setTodosImmediate([]);
        setLoading(false);
        return;
      }

      // SWR：切换账号或首次进入云端模式时，先同步重置为目标账号缓存（无缓存则清空，杜绝串数据）
      if (userId && (!silent || scopeChanged)) {
        const cached = readCachedCloudTodos(userId);
        hydratedUserIdRef.current = userId;
        setTodosImmediate(cached ? sortTodos(cached) : []);
      } else if (!userId && (!silent || scopeChanged)) {
        hydratedUserIdRef.current = null;
        if (scopeChanged) {
          setTodosImmediate([]);
        }
      }

      if (!silent) {
        setLoading(true);
      }
      if (userId) {
        setSyncStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'syncing');
      } else {
        setSyncStatus('local');
      }

      try {
        const items = await fetchAllTodos(userId);
        if (reqId !== requestIdRef.current || capturedScope !== scopeVersionRef.current) return;
        hydratedUserIdRef.current = userId ?? null;
        if (failedCreateIdsRef.current.size > 0) {
          failedCreateIdsRef.current.clear();
        }
        const merged = mergeWithInFlight(items, todosRef.current);
        if (!areTodoListsEqual(todosRef.current, merged)) {
          setTodosImmediate(merged);
        }
        setSyncStatus(userId ? (totalInFlightRef.current > 0 ? 'syncing' : 'synced') : 'local');
      } catch (err) {
        if (reqId !== requestIdRef.current || capturedScope !== scopeVersionRef.current) return;
        const msg = err instanceof Error ? err.message : '加载待办失败';
        setSyncStatus(
          userId
            ? typeof navigator !== 'undefined' && !navigator.onLine
              ? 'offline'
              : 'error'
            : 'local'
        );
        callbacksRef.current.onError?.(msg);
      } finally {
        if (reqId === requestIdRef.current && !silent) {
          setLoading(false);
        }
      }
    },
    [userId, enabled, resetInFlightTracking, setTodosImmediate, mergeWithInFlight]
  );

  const loadAllRef = useRef(loadAll);
  loadAllRef.current = loadAll;

  // 仅在 userId / enabled 变化时拉取（翻月、翻周完全走内存，0 网络延迟）
  useEffect(() => {
    void loadAll(false);
  }, [loadAll]);

  // 云端模式：延后 150ms 建立单条持久 WebSocket，断线重连后自动补拉遗漏变更
  useEffect(() => {
    if (!enabled || !userId) return;
    const capturedScope = scopeVersionRef.current;

    let unsubscribe: (() => void) | null = null;
    const connectTimer = window.setTimeout(() => {
      unsubscribe = subscribeTodos(
        userId,
        (event) => {
          if (capturedScope !== scopeVersionRef.current) return;
          if ((event.eventType === 'INSERT' || event.eventType === 'UPDATE') && event.newItem) {
            const item = event.newItem;
            // 忽略正在本地写入或删除中的条目，避免回声闪烁或覆盖乐观状态
            if (
              pendingDeleteIdsRef.current.has(item.id) ||
              (inFlightCountByIdRef.current.get(item.id) ?? 0) > 0
            ) {
              return;
            }
            setTodosImmediate((prev) => replaceTodoPreservingOrder(prev, item));
          } else if (event.eventType === 'DELETE' && event.oldId) {
            const oldId = event.oldId;
            if ((inFlightCountByIdRef.current.get(oldId) ?? 0) > 0) {
              return;
            }
            setTodosImmediate((prev) => prev.filter((t) => t.id !== oldId));
          }
        },
        (status) => {
          if (capturedScope !== scopeVersionRef.current) return;
          if (status === 'subscribed') {
            setSyncStatus(totalInFlightRef.current > 0 ? 'syncing' : 'synced');
            if (realtimeErrorRef.current) {
              realtimeErrorRef.current = false;
              void loadAllRef.current(true);
            }
          } else if (status === 'error' || status === 'closed') {
            realtimeErrorRef.current = true;
            if (status === 'error') {
              setSyncStatus(
                typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error'
              );
            }
          }
        }
      );
    }, REALTIME_CONNECT_DELAY_MS);

    const handleRefresh = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastFocusRefreshRef.current < FOCUS_REFRESH_THROTTLE_MS) return;
      lastFocusRefreshRef.current = now;
      void loadAllRef.current(true);
    };
    const handleOnline = () => {
      lastFocusRefreshRef.current = Date.now();
      void loadAllRef.current(true);
    };
    const handleOffline = () => {
      setSyncStatus('offline');
    };

    window.addEventListener('focus', handleRefresh);
    document.addEventListener('visibilitychange', handleRefresh);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.clearTimeout(connectTimer);
      unsubscribe?.();
      window.removeEventListener('focus', handleRefresh);
      document.removeEventListener('visibilitychange', handleRefresh);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [enabled, userId, setTodosImmediate]);

  // 纯内存按当前月历视口展开（< 0.5ms，翻月/翻周 0ms 瞬切）
  const instances = useMemo(
    () => expandTodosForRange(todos, startDate, endDate),
    [todos, startDate, endDate]
  );

  const instancesByDate = useMemo(() => {
    const map = new Map<string, CalendarTodoInstance[]>();
    for (const instance of instances) {
      const list = map.get(instance.occurrenceDate);
      if (list) {
        list.push(instance);
      } else {
        map.set(instance.occurrenceDate, [instance]);
      }
    }
    return map;
  }, [instances]);

  const addTodo = useCallback(
    async (input: CreateTodoInput) => {
      const id = input.id ?? generateTodoId();
      const capturedScope = scopeVersionRef.current;
      const now = new Date().toISOString();
      const repeatType = input.repeatType ?? 'none';
      const normalizedStartTime = input.startTime || null;
      const optimistic: TodoItem = {
        id,
        userId: userId ?? 'local-user',
        title: input.title.trim(),
        date: input.date,
        completed: false,
        color: input.color ?? 'emerald',
        priority: input.priority ?? 'none',
        note: input.note?.trim() ?? '',
        repeatType,
        repeatEndDate: repeatType === 'none' ? null : (input.repeatEndDate || null),
        completedDates: [],
        excludedDates: [],
        startTime: normalizedStartTime,
        endTime: normalizedStartTime ? (input.endTime || null) : null,
        reminderMinutes: normalizedStartTime ? (input.reminderMinutes ?? null) : null,
        createdAt: now,
        updatedAt: now,
      };

      // 使用真实 UUID 0ms 乐观上屏，彻底消除 temp-* ID 生命周期缺陷
      pendingCreateIdsRef.current.add(id);
      setTodosImmediate((prev) => sortTodos([...prev.filter((t) => t.id !== id), optimistic]));
      if (userId) setSyncStatus('syncing');

      return enqueueById(id, async () => {
        try {
          const created = await createTodo({ ...input, id }, userId);
          pendingCreateIdsRef.current.delete(id);
          if (capturedScope !== scopeVersionRef.current) return created;

          if (!pendingDeleteIdsRef.current.has(id)) {
            const isLastInFlight = (inFlightCountByIdRef.current.get(id) ?? 0) <= 1;
            setTodosImmediate((prev) => {
              const existing = prev.find((t) => t.id === id);
              // 若创建期间用户已做了乐观编辑，保留本地最新字段避免闪回
              const nextItem: TodoItem =
                !isLastInFlight && existing ? { ...created, ...existing, id: created.id } : created;
              return sortTodos([...prev.filter((t) => t.id !== id), nextItem]);
            });
          }
          setSyncStatus(userId ? (totalInFlightRef.current <= 1 ? 'synced' : 'syncing') : 'local');
          return created;
        } catch (err) {
          pendingCreateIdsRef.current.delete(id);
          if (failedCreateIdsRef.current.size >= MAX_FAILED_CREATE_IDS) {
            const oldest = failedCreateIdsRef.current.values().next().value;
            if (oldest !== undefined) failedCreateIdsRef.current.delete(oldest);
          }
          failedCreateIdsRef.current.add(id);
          if (capturedScope !== scopeVersionRef.current) throw err;

          setTodosImmediate((prev) => prev.filter((t) => t.id !== id));
          setSyncStatus(userId ? 'error' : 'local');
          const msg = err instanceof Error ? err.message : '添加待办失败';
          callbacksRef.current.onError?.(msg);
          throw err;
        }
      });
    },
    [userId, setTodosImmediate, enqueueById]
  );

  const editTodo = useCallback(
    async (id: string, patchOrBuilder: TodoPatchInput) => {
      const capturedScope = scopeVersionRef.current;
      const previousItem = todosRef.current.find((t) => t.id === id);
      let resolvedPatch: UpdateTodoInput;

      if (typeof patchOrBuilder === 'function') {
        if (!previousItem) return undefined;
        resolvedPatch = patchOrBuilder(previousItem);
      } else {
        resolvedPatch = patchOrBuilder;
      }

      if (previousItem) {
        const nextRepeatType = resolvedPatch.repeatType ?? previousItem.repeatType;
        const nextStartTime =
          resolvedPatch.startTime !== undefined
            ? resolvedPatch.startTime || null
            : previousItem.startTime;
        const nextEndTime = nextStartTime
          ? resolvedPatch.endTime !== undefined
            ? resolvedPatch.endTime || null
            : previousItem.endTime
          : null;
        const nextReminderMinutes = nextStartTime
          ? resolvedPatch.reminderMinutes !== undefined
            ? resolvedPatch.reminderMinutes
            : previousItem.reminderMinutes
          : null;
        const nextItem: TodoItem = {
          ...previousItem,
          ...resolvedPatch,
          title:
            resolvedPatch.title !== undefined ? resolvedPatch.title.trim() : previousItem.title,
          note: resolvedPatch.note !== undefined ? resolvedPatch.note.trim() : previousItem.note,
          repeatType: nextRepeatType,
          repeatEndDate:
            nextRepeatType === 'none'
              ? null
              : resolvedPatch.repeatEndDate !== undefined
                ? resolvedPatch.repeatEndDate || null
                : previousItem.repeatEndDate,
          startTime: nextStartTime,
          endTime: nextEndTime,
          reminderMinutes: nextReminderMinutes,
          updatedAt: new Date().toISOString(),
        };
        setTodosImmediate((prev) => replaceTodoPreservingOrder(prev, nextItem));
      }
      if (userId) setSyncStatus('syncing');

      return enqueueById(id, async () => {
        if (
          capturedScope !== scopeVersionRef.current ||
          pendingDeleteIdsRef.current.has(id) ||
          failedCreateIdsRef.current.has(id)
        ) {
          return undefined;
        }
        try {
          const updated = await updateTodo(id, resolvedPatch, userId);
          if (capturedScope !== scopeVersionRef.current) return updated;

          if (
            !pendingDeleteIdsRef.current.has(id) &&
            (inFlightCountByIdRef.current.get(id) ?? 0) <= 1
          ) {
            setTodosImmediate((prev) =>
              prev.some((t) => t.id === updated.id)
                ? replaceTodoPreservingOrder(prev, updated)
                : sortTodos([...prev.filter((t) => t.id !== id), updated])
            );
          }
          setSyncStatus(userId ? (totalInFlightRef.current <= 1 ? 'synced' : 'syncing') : 'local');
          return updated;
        } catch (err) {
          if (capturedScope !== scopeVersionRef.current) throw err;

          const errCode = getErrorCode(err);
          if (errCode === 'PGRST116') {
            // 服务端已被其他设备删除：直接移除本地幽灵条目，绝不复活
            setTodosImmediate((prev) => prev.filter((t) => t.id !== id));
          } else if (
            previousItem &&
            (inFlightCountByIdRef.current.get(id) ?? 0) <= 1 &&
            !pendingDeleteIdsRef.current.has(id)
          ) {
            setTodosImmediate((prev) =>
              sortTodos([...prev.filter((t) => t.id !== id), previousItem])
            );
          }
          setSyncStatus(userId ? 'error' : 'local');
          const msg = err instanceof Error ? err.message : '更新待办失败';
          callbacksRef.current.onError?.(msg);
          throw err;
        }
      });
    },
    [userId, setTodosImmediate, enqueueById]
  );

  const toggleTodo = useCallback(
    async (instance: CalendarTodoInstance) => {
      await editTodo(instance.todo.id, (current) =>
        toggleOccurrenceCompleted(current, instance.occurrenceDate)
      );
    },
    [editTodo]
  );

  const excludeTodoOccurrence = useCallback(
    async (todo: TodoItem, occurrenceDate: string) => {
      await editTodo(todo.id, (current) => excludeOccurrenceDate(current, occurrenceDate));
    },
    [editTodo]
  );

  const moveTodoInstance = useCallback(
    async (instance: CalendarTodoInstance, targetDate: string) => {
      if (!targetDate || targetDate === instance.occurrenceDate) return;
      const current = todosRef.current.find((t) => t.id === instance.todo.id) ?? instance.todo;
      const heading = formatDayHeading(targetDate);

      if (current.repeatType === 'none') {
        await editTodo(current.id, { date: targetDate });
        const verb = targetDate > instance.occurrenceDate ? '已顺延至' : '已移至';
        callbacksRef.current.onSuccess?.(`${verb} ${heading}`);
        return;
      }

      await Promise.all([
        excludeTodoOccurrence(current, instance.occurrenceDate),
        addTodo({
          title: current.title,
          date: targetDate,
          color: current.color,
          priority: current.priority,
          note: current.note,
          repeatType: 'none',
          startTime: current.startTime,
          endTime: current.endTime,
          reminderMinutes: current.reminderMinutes,
        }),
      ]);
      callbacksRef.current.onSuccess?.(`已将当次重复待办移至 ${heading}`);
    },
    [editTodo, excludeTodoOccurrence, addTodo]
  );

  const removeTodo = useCallback(
    async (id: string) => {
      const capturedScope = scopeVersionRef.current;
      const removedItem = todosRef.current.find((t) => t.id === id);
      pendingDeleteIdsRef.current.add(id);

      setTodosImmediate((prev) => prev.filter((t) => t.id !== id));
      if (userId) setSyncStatus('syncing');

      return enqueueById(id, async () => {
        if (capturedScope !== scopeVersionRef.current) {
          pendingDeleteIdsRef.current.delete(id);
          return;
        }
        if (failedCreateIdsRef.current.has(id)) {
          failedCreateIdsRef.current.delete(id);
          pendingDeleteIdsRef.current.delete(id);
          setSyncStatus(userId ? (totalInFlightRef.current <= 1 ? 'synced' : 'syncing') : 'local');
          return;
        }
        try {
          await deleteTodo(id, userId);
          pendingDeleteIdsRef.current.delete(id);
          if (capturedScope !== scopeVersionRef.current) return;
          setSyncStatus(userId ? (totalInFlightRef.current <= 1 ? 'synced' : 'syncing') : 'local');
        } catch (err) {
          pendingDeleteIdsRef.current.delete(id);
          if (capturedScope !== scopeVersionRef.current) throw err;
          if (removedItem) {
            setTodosImmediate((prev) =>
              prev.some((t) => t.id === removedItem.id)
                ? prev
                : sortTodos([...prev, removedItem])
            );
          }
          setSyncStatus(userId ? 'error' : 'local');
          const msg = err instanceof Error ? err.message : '删除待办失败';
          callbacksRef.current.onError?.(msg);
          throw err;
        }
      });
    },
    [userId, setTodosImmediate, enqueueById]
  );

  const migrateLocalToCloud = useCallback(async () => {
    if (!userId) return 0;
    setSyncStatus('syncing');
    try {
      const count = await importLocalTodosToCloud(userId);
      await loadAllRef.current(true);
      if (count > 0) {
        callbacksRef.current.onSuccess?.(`已将 ${count} 条本地待办导入云端`);
      } else {
        callbacksRef.current.onSuccess?.('本地没有需要导入的待办');
      }
      return count;
    } catch (err) {
      setSyncStatus('error');
      const msg = err instanceof Error ? err.message : '导入本地待办失败';
      callbacksRef.current.onError?.(msg);
      throw err;
    }
  }, [userId]);

  const refresh = useCallback(() => {
    void loadAllRef.current(true);
  }, []);

  return {
    todos,
    instances,
    instancesByDate,
    loading,
    syncStatus,
    refresh,
    addTodo,
    editTodo,
    toggleTodo,
    excludeTodoOccurrence,
    moveTodoInstance,
    removeTodo,
    migrateLocalToCloud,
  };
}
