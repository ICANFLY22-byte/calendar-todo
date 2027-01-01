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
  isTodoRelevantToRange,
  toggleOccurrenceCompleted,
} from '../lib/recurrence';
import {
  createTodo,
  deleteTodo,
  fetchTodosByRange,
  importLocalTodosToCloud,
  subscribeTodos,
  updateTodo,
} from '../lib/todoRepository';

interface UseTodosOptions {
  startDate: string;
  endDate: string;
  userId: string | null; // null 表示本地预览模式
  enabled?: boolean;
  onError?: (message: string) => void;
  onSuccess?: (message: string) => void;
}

const FOCUS_REFRESH_THROTTLE_MS = 5000;

function sortTodos(items: TodoItem[]): TodoItem[] {
  return [...items].sort((a, b) =>
    a.date === b.date ? a.createdAt.localeCompare(b.createdAt) : a.date.localeCompare(b.date)
  );
}

export function useTodos({
  startDate,
  endDate,
  userId,
  enabled = true,
  onError,
  onSuccess,
}: UseTodosOptions) {
  const [todos, setTodos] = useState<TodoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(userId ? 'syncing' : 'local');

  const todosRef = useRef<TodoItem[]>([]);
  const rangeRef = useRef({ startDate, endDate });
  const callbacksRef = useRef({ onError, onSuccess });
  const requestIdRef = useRef(0);
  const lastFocusRefreshRef = useRef(0);

  todosRef.current = todos;
  rangeRef.current = { startDate, endDate };
  callbacksRef.current = { onError, onSuccess };

  const loadTodos = useCallback(
    async (silent = false) => {
      const reqId = ++requestIdRef.current;

      if (!enabled) {
        setTodos([]);
        setLoading(false);
        return;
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
        const items = await fetchTodosByRange(startDate, endDate, userId);
        // 丢弃已过期的并发请求响应（防止快速翻月时旧数据覆盖新月份）
        if (reqId !== requestIdRef.current) return;
        setTodos(sortTodos(items));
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
    [startDate, endDate, userId, enabled]
  );

  const loadTodosRef = useRef(loadTodos);
  loadTodosRef.current = loadTodos;

  useEffect(() => {
    void loadTodos(false);
  }, [loadTodos]);

  // 云端模式：稳定保持单条 Realtime WebSocket 连接（不随翻月反复断开重连）
  useEffect(() => {
    if (!enabled || !userId) return;

    const unsubscribe = subscribeTodos(
      userId,
      (event) => {
        const { startDate: start, endDate: end } = rangeRef.current;
        if (event.eventType === 'INSERT' && event.newItem) {
          const item = event.newItem;
          if (!isTodoRelevantToRange(item, start, end)) return;
          setTodos((prev) => {
            if (prev.some((t) => t.id === item.id)) {
              return sortTodos(prev.map((t) => (t.id === item.id ? item : t)));
            }
            return sortTodos([...prev, item]);
          });
        } else if (event.eventType === 'UPDATE' && event.newItem) {
          const item = event.newItem;
          const relevant = isTodoRelevantToRange(item, start, end);
          setTodos((prev) => {
            const exists = prev.some((t) => t.id === item.id);
            if (!relevant) {
              return exists ? prev.filter((t) => t.id !== item.id) : prev;
            }
            if (exists) {
              return sortTodos(prev.map((t) => (t.id === item.id ? item : t)));
            }
            return sortTodos([...prev, item]);
          });
        } else if (event.eventType === 'DELETE' && event.oldId) {
          setTodos((prev) => prev.filter((t) => t.id !== event.oldId));
        }
      },
      (status) => {
        if (status === 'subscribed') {
          setSyncStatus('synced');
        } else if (status === 'error') {
          setSyncStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error');
        }
      }
    );

    const handleRefresh = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastFocusRefreshRef.current < FOCUS_REFRESH_THROTTLE_MS) return;
      lastFocusRefreshRef.current = now;
      void loadTodosRef.current(true);
    };
    const handleOnline = () => {
      lastFocusRefreshRef.current = Date.now();
      void loadTodosRef.current(true);
    };
    const handleOffline = () => {
      setSyncStatus('offline');
    };

    window.addEventListener('focus', handleRefresh);
    document.addEventListener('visibilitychange', handleRefresh);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      unsubscribe();
      window.removeEventListener('focus', handleRefresh);
      document.removeEventListener('visibilitychange', handleRefresh);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [enabled, userId]);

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
      const relevant = isTodoRelevantToRange(
        optimistic,
        rangeRef.current.startDate,
        rangeRef.current.endDate
      );

      if (relevant) {
        setTodos((prev) => sortTodos([...prev, optimistic]));
      }
      if (userId) setSyncStatus('syncing');

      try {
        const created = await createTodo(input, userId);
        setTodos((prev) => {
          const filtered = prev.filter((t) => t.id !== tempId && t.id !== created.id);
          if (
            isTodoRelevantToRange(
              created,
              rangeRef.current.startDate,
              rangeRef.current.endDate
            )
          ) {
            return sortTodos([...filtered, created]);
          }
          return sortTodos(filtered);
        });
        setSyncStatus(userId ? 'synced' : 'local');
        return created;
      } catch (err) {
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
        const next: TodoItem = {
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
        const relevant = isTodoRelevantToRange(
          next,
          rangeRef.current.startDate,
          rangeRef.current.endDate
        );
        setTodos((prev) => {
          if (!relevant) return prev.filter((t) => t.id !== id);
          return sortTodos(prev.map((t) => (t.id === id ? next : t)));
        });
      }
      if (userId) setSyncStatus('syncing');

      try {
        const updated = await updateTodo(id, patch, userId);
        setTodos((prev) => {
          const relevant = isTodoRelevantToRange(
            updated,
            rangeRef.current.startDate,
            rangeRef.current.endDate
          );
          if (!relevant) return prev.filter((t) => t.id !== updated.id);
          const exists = prev.some((t) => t.id === updated.id);
          return exists
            ? sortTodos(prev.map((t) => (t.id === updated.id ? updated : t)))
            : sortTodos([...prev, updated]);
        });
        setSyncStatus(userId ? 'synced' : 'local');
        return updated;
      } catch (err) {
        // 按单条记录精确回滚，避免并发编辑时覆盖其他任务
        if (previousItem) {
          setTodos((prev) => {
            const relevant = isTodoRelevantToRange(
              previousItem,
              rangeRef.current.startDate,
              rangeRef.current.endDate
            );
            const filtered = prev.filter((t) => t.id !== id);
            return relevant ? sortTodos([...filtered, previousItem]) : sortTodos(filtered);
          });
        }
        setSyncStatus(userId ? 'error' : 'local');
        const msg = err instanceof Error ? err.message : '更新待办失败';
        callbacksRef.current.onError?.(msg);
        throw err;
      }
    },
    [userId]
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
      setTodos((prev) => prev.filter((t) => t.id !== id));
      if (userId) setSyncStatus('syncing');

      try {
        await deleteTodo(id, userId);
        setSyncStatus(userId ? 'synced' : 'local');
      } catch (err) {
        if (removedItem) {
          setTodos((prev) => {
            if (prev.some((t) => t.id === removedItem.id)) return prev;
            return sortTodos([...prev, removedItem]);
          });
        }
        setSyncStatus(userId ? 'error' : 'local');
        const msg = err instanceof Error ? err.message : '删除待办失败';
        callbacksRef.current.onError?.(msg);
        throw err;
      }
    },
    [userId]
  );

  const migrateLocalToCloud = useCallback(async () => {
    if (!userId) return 0;
    setSyncStatus('syncing');
    try {
      const count = await importLocalTodosToCloud(userId);
      await loadTodosRef.current(true);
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

  return {
    todos,
    instances,
    instancesByDate,
    loading,
    syncStatus,
    refresh: () => loadTodosRef.current(true),
    addTodo,
    editTodo,
    toggleTodo,
    excludeTodoOccurrence,
    removeTodo,
    migrateLocalToCloud,
  };
}
