import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CreateTodoInput, SyncStatus, TodoItem, UpdateTodoInput } from '../types/todo';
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
  onError?: (message: string) => void;
  onSuccess?: (message: string) => void;
}

function sortTodos(items: TodoItem[]): TodoItem[] {
  return [...items].sort((a, b) =>
    a.date === b.date ? a.createdAt.localeCompare(b.createdAt) : a.date.localeCompare(b.date)
  );
}

export function useTodos({ startDate, endDate, userId, onError, onSuccess }: UseTodosOptions) {
  const [todos, setTodos] = useState<TodoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(userId ? 'syncing' : 'local');
  const rangeRef = useRef({ startDate, endDate });
  const callbacksRef = useRef({ onError, onSuccess });

  rangeRef.current = { startDate, endDate };
  callbacksRef.current = { onError, onSuccess };

  const loadTodos = useCallback(
    async (silent = false) => {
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
        setTodos(sortTodos(items));
        setSyncStatus(userId ? 'synced' : 'local');
      } catch (err) {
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
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [startDate, endDate, userId]
  );

  useEffect(() => {
    void loadTodos(false);
  }, [loadTodos]);

  // 云端模式：Realtime 实时监听 + 窗口聚焦/恢复联网自动同步
  useEffect(() => {
    if (!userId) return;

    const unsubscribe = subscribeTodos(
      userId,
      (event) => {
        const { startDate: start, endDate: end } = rangeRef.current;
        if (event.eventType === 'INSERT' && event.newItem) {
          const item = event.newItem;
          if (item.date < start || item.date > end) return;
          setTodos((prev) => {
            if (prev.some((t) => t.id === item.id)) {
              return sortTodos(prev.map((t) => (t.id === item.id ? item : t)));
            }
            return sortTodos([...prev, item]);
          });
        } else if (event.eventType === 'UPDATE' && event.newItem) {
          const item = event.newItem;
          const inRange = item.date >= start && item.date <= end;
          setTodos((prev) => {
            const exists = prev.some((t) => t.id === item.id);
            if (!inRange) {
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
      if (document.visibilityState === 'visible') {
        void loadTodos(true);
      }
    };
    const handleOnline = () => {
      void loadTodos(true);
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
  }, [userId, loadTodos]);

  const todosByDate = useMemo(() => {
    const map = new Map<string, TodoItem[]>();
    for (const item of todos) {
      const list = map.get(item.date);
      if (list) {
        list.push(item);
      } else {
        map.set(item.date, [item]);
      }
    }
    return map;
  }, [todos]);

  const addTodo = useCallback(
    async (input: CreateTodoInput) => {
      const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const now = new Date().toISOString();
      const optimistic: TodoItem = {
        id: tempId,
        userId: userId ?? 'local-user',
        title: input.title.trim(),
        date: input.date,
        completed: false,
        color: input.color ?? 'emerald',
        note: input.note?.trim() ?? '',
        createdAt: now,
        updatedAt: now,
      };
      const inRange =
        optimistic.date >= rangeRef.current.startDate &&
        optimistic.date <= rangeRef.current.endDate;

      if (inRange) {
        setTodos((prev) => sortTodos([...prev, optimistic]));
      }
      if (userId) setSyncStatus('syncing');

      try {
        const created = await createTodo(input, userId);
        setTodos((prev) => {
          const filtered = prev.filter((t) => t.id !== tempId && t.id !== created.id);
          if (
            created.date >= rangeRef.current.startDate &&
            created.date <= rangeRef.current.endDate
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
      const snapshot = todos;
      const target = snapshot.find((t) => t.id === id);
      if (target) {
        const next: TodoItem = {
          ...target,
          ...patch,
          title: patch.title !== undefined ? patch.title.trim() : target.title,
          note: patch.note !== undefined ? patch.note.trim() : target.note,
          updatedAt: new Date().toISOString(),
        };
        const inRange =
          next.date >= rangeRef.current.startDate && next.date <= rangeRef.current.endDate;
        setTodos((prev) => {
          if (!inRange) return prev.filter((t) => t.id !== id);
          return sortTodos(prev.map((t) => (t.id === id ? next : t)));
        });
      }
      if (userId) setSyncStatus('syncing');

      try {
        const updated = await updateTodo(id, patch, userId);
        setTodos((prev) => {
          const inRange =
            updated.date >= rangeRef.current.startDate &&
            updated.date <= rangeRef.current.endDate;
          if (!inRange) return prev.filter((t) => t.id !== updated.id);
          const exists = prev.some((t) => t.id === updated.id);
          return exists
            ? sortTodos(prev.map((t) => (t.id === updated.id ? updated : t)))
            : sortTodos([...prev, updated]);
        });
        setSyncStatus(userId ? 'synced' : 'local');
        return updated;
      } catch (err) {
        setTodos(snapshot);
        setSyncStatus(userId ? 'error' : 'local');
        const msg = err instanceof Error ? err.message : '更新待办失败';
        callbacksRef.current.onError?.(msg);
        throw err;
      }
    },
    [todos, userId]
  );

  const toggleTodo = useCallback(
    async (todo: TodoItem) => {
      await editTodo(todo.id, { completed: !todo.completed });
    },
    [editTodo]
  );

  const removeTodo = useCallback(
    async (id: string) => {
      const snapshot = todos;
      setTodos((prev) => prev.filter((t) => t.id !== id));
      if (userId) setSyncStatus('syncing');

      try {
        await deleteTodo(id, userId);
        setSyncStatus(userId ? 'synced' : 'local');
      } catch (err) {
        setTodos(snapshot);
        setSyncStatus(userId ? 'error' : 'local');
        const msg = err instanceof Error ? err.message : '删除待办失败';
        callbacksRef.current.onError?.(msg);
        throw err;
      }
    },
    [todos, userId]
  );

  const migrateLocalToCloud = useCallback(async () => {
    if (!userId) return 0;
    setSyncStatus('syncing');
    try {
      const count = await importLocalTodosToCloud(userId);
      await loadTodos(true);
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
  }, [userId, loadTodos]);

  return {
    todos,
    todosByDate,
    loading,
    syncStatus,
    refresh: () => loadTodos(true),
    addTodo,
    editTodo,
    toggleTodo,
    removeTodo,
    migrateLocalToCloud,
  };
}
