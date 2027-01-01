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
import {
  createTodo,
  deleteTodo,
  fetchAllTodos,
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

const FOCUS_REFRESH_THROTTLE_MS = 10000;
const REALTIME_CONNECT_DELAY_MS = 150;

function sortTodos(items: TodoItem[]): TodoItem[] {
  return [...items].sort((a, b) =>
    a.date === b.date ? a.createdAt.localeCompare(b.createdAt) : a.date.localeCompare(b.date)
  );
}

function isTempId(id: string): boolean {
  return id.startsWith('temp-');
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
  const hydratedFromCacheRef = useRef(false);

  // 竞态安全映射：允许用户在刚新增的 temp 待办上立刻勾选/编辑/删除（0ms）
  const pendingCreatesRef = useRef<Map<string, Promise<string>>>(new Map());
  const tempToRealIdRef = useRef<Map<string, string>>(new Map());
  const deletedTempIdsRef = useRef<Set<string>>(new Set());

  todosRef.current = todos;
  callbacksRef.current = { onError, onSuccess };

  // 将 SWR 缓存持久化移出 React 状态更新器，异步写入不阻塞点击当帧渲染
  useEffect(() => {
    if (!enabled || !userId || !hydratedFromCacheRef.current) return;
    const timer = window.setTimeout(() => {
      writeCachedCloudTodos(userId, todos);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [todos, userId, enabled]);

  const loadAll = useCallback(
    async (silent = false) => {
      const reqId = ++requestIdRef.current;

      if (!enabled) {
        hydratedFromCacheRef.current = false;
        setTodos([]);
        setLoading(false);
        return;
      }

      // SWR：云端模式下先用本地缓存瞬间上屏（0ms），后台静默拉取最新全量数据
      if (userId && !silent) {
        const cached = readCachedCloudTodos(userId);
        if (cached && cached.length > 0) {
          setTodos(sortTodos(cached));
        }
        hydratedFromCacheRef.current = true;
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
        if (reqId !== requestIdRef.current) return;
        const sorted = sortTodos(items);
        hydratedFromCacheRef.current = Boolean(userId);
        setTodos(sorted);
        setSyncStatus(userId ? 'synced' : 'local');
      } catch (err) {
        if (reqId !== requestIdRef.current) return;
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
    [userId, enabled]
  );

  const loadAllRef = useRef(loadAll);
  loadAllRef.current = loadAll;

  // 仅在 userId / enabled 变化时拉取（翻月、翻周完全走内存，0 网络延迟）
  useEffect(() => {
    void loadAll(false);
  }, [loadAll]);

  // 云端模式：延后 150ms 建立单条持久 WebSocket，避开首帧渲染与首屏请求竞争
  useEffect(() => {
    if (!enabled || !userId) return;

    let unsubscribe: (() => void) | null = null;
    const connectTimer = window.setTimeout(() => {
      unsubscribe = subscribeTodos(
        userId,
        (event) => {
          if (event.eventType === 'INSERT' && event.newItem) {
            const item = event.newItem;
            setTodos((prev) =>
              prev.some((t) => t.id === item.id)
                ? sortTodos(prev.map((t) => (t.id === item.id ? item : t)))
                : sortTodos([...prev, item])
            );
          } else if (event.eventType === 'UPDATE' && event.newItem) {
            const item = event.newItem;
            setTodos((prev) =>
              prev.some((t) => t.id === item.id)
                ? sortTodos(prev.map((t) => (t.id === item.id ? item : t)))
                : sortTodos([...prev, item])
            );
          } else if (event.eventType === 'DELETE' && event.oldId) {
            setTodos((prev) => prev.filter((t) => t.id !== event.oldId));
          }
        },
        (status) => {
          if (status === 'subscribed') {
            setSyncStatus('synced');
          } else if (status === 'error') {
            setSyncStatus(
              typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error'
            );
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
  }, [enabled, userId]);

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

  const resolveRealId = useCallback(async (id: string): Promise<string | null> => {
    if (!isTempId(id)) return id;
    const mapped = tempToRealIdRef.current.get(id);
    if (mapped) return mapped;
    const pending = pendingCreatesRef.current.get(id);
    if (!pending) return null;
    try {
      return await pending;
    } catch {
      return null;
    }
  }, []);

  const addTodo = useCallback(
    async (input: CreateTodoInput) => {
      const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const now = new Date().toISOString();
      const repeatType = input.repeatType ?? 'none';
      const optimistic: TodoItem = {
        id: tempId,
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
        createdAt: now,
        updatedAt: now,
      };

      // 0ms 立即更新 UI
      setTodos((prev) => sortTodos([...prev, optimistic]));
      if (userId) setSyncStatus('syncing');

      const createPromise = createTodo(input, userId);
      pendingCreatesRef.current.set(
        tempId,
        createPromise.then((created) => created.id)
      );

      try {
        const created = await createPromise;
        tempToRealIdRef.current.set(tempId, created.id);
        pendingCreatesRef.current.delete(tempId);

        if (deletedTempIdsRef.current.has(tempId)) {
          deletedTempIdsRef.current.delete(tempId);
          return created;
        }

        setTodos((prev) => {
          const tempItem = prev.find((t) => t.id === tempId);
          const merged: TodoItem = tempItem
            ? {
                ...created,
                title: tempItem.title,
                date: tempItem.date,
                color: tempItem.color,
                priority: tempItem.priority,
                note: tempItem.note,
                completed: tempItem.completed,
                repeatType: tempItem.repeatType,
                repeatEndDate: tempItem.repeatEndDate,
                completedDates: tempItem.completedDates,
                excludedDates: tempItem.excludedDates,
              }
            : created;
          return sortTodos([
            ...prev.filter((t) => t.id !== tempId && t.id !== created.id),
            merged,
          ]);
        });
        setSyncStatus(userId ? 'synced' : 'local');
        return created;
      } catch (err) {
        pendingCreatesRef.current.delete(tempId);
        deletedTempIdsRef.current.delete(tempId);
        setTodos((prev) => prev.filter((t) => t.id !== tempId));
        setSyncStatus(userId ? 'error' : 'local');
        const msg = err instanceof Error ? err.message : '添加待办失败';
        callbacksRef.current.onError?.(msg);
        throw err;
      }
    },
    [userId]
  );

  const editTodo = useCallback(
    async (id: string, patch: UpdateTodoInput) => {
      const previousItem = todosRef.current.find((t) => t.id === id);
      if (previousItem) {
        const nextRepeatType = patch.repeatType ?? previousItem.repeatType;
        const nextItem: TodoItem = {
          ...previousItem,
          ...patch,
          title: patch.title !== undefined ? patch.title.trim() : previousItem.title,
          note: patch.note !== undefined ? patch.note.trim() : previousItem.note,
          repeatType: nextRepeatType,
          repeatEndDate:
            nextRepeatType === 'none'
              ? null
              : patch.repeatEndDate !== undefined
                ? patch.repeatEndDate || null
                : previousItem.repeatEndDate,
          updatedAt: new Date().toISOString(),
        };
        setTodos((prev) => sortTodos(prev.map((t) => (t.id === id ? nextItem : t))));
      }
      if (userId) setSyncStatus('syncing');

      try {
        const realId = await resolveRealId(id);
        if (!realId) return undefined;
        const updated = await updateTodo(realId, patch, userId);
        setTodos((prev) =>
          sortTodos(
            prev.some((t) => t.id === updated.id)
              ? prev.map((t) => (t.id === updated.id ? updated : t))
              : [...prev.filter((t) => t.id !== id), updated]
          )
        );
        setSyncStatus(userId ? 'synced' : 'local');
        return updated;
      } catch (err) {
        if (previousItem) {
          setTodos((prev) => sortTodos([...prev.filter((t) => t.id !== id), previousItem]));
        }
        setSyncStatus(userId ? 'error' : 'local');
        const msg = err instanceof Error ? err.message : '更新待办失败';
        callbacksRef.current.onError?.(msg);
        throw err;
      }
    },
    [userId, resolveRealId]
  );

  const toggleTodo = useCallback(
    async (instance: CalendarTodoInstance) => {
      await editTodo(
        instance.todo.id,
        toggleOccurrenceCompleted(instance.todo, instance.occurrenceDate)
      );
    },
    [editTodo]
  );

  const excludeTodoOccurrence = useCallback(
    async (todo: TodoItem, occurrenceDate: string) => {
      await editTodo(todo.id, excludeOccurrenceDate(todo, occurrenceDate));
    },
    [editTodo]
  );

  const removeTodo = useCallback(
    async (id: string) => {
      const removedItem = todosRef.current.find((t) => t.id === id);
      if (isTempId(id)) {
        deletedTempIdsRef.current.add(id);
      }

      setTodos((prev) => prev.filter((t) => t.id !== id));
      if (userId) setSyncStatus('syncing');

      try {
        const realId = await resolveRealId(id);
        if (!realId) {
          setSyncStatus(userId ? 'synced' : 'local');
          return;
        }
        await deleteTodo(realId, userId);
        setSyncStatus(userId ? 'synced' : 'local');
      } catch (err) {
        if (removedItem) {
          setTodos((prev) =>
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
    },
    [userId, resolveRealId]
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
    removeTodo,
    migrateLocalToCloud,
  };
}
