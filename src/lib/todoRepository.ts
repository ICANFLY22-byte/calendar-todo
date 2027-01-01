import type { RealtimeChannel } from '@supabase/supabase-js';
import type { CreateTodoInput, TodoColor, TodoItem, UpdateTodoInput } from '../types/todo';
import { getTodayKey } from './dateUtils';
import { getSupabaseClient } from './supabase';

export const LOCAL_TODOS_STORAGE_KEY = 'caltodo_local_todos';
const LOCAL_USER_ID = 'local-user';

interface DbTodoRow {
  id: string;
  user_id: string;
  title: string;
  date: string;
  completed: boolean;
  color: TodoColor;
  note: string;
  created_at: string;
  updated_at: string;
}

function mapRowToTodo(row: DbTodoRow): TodoItem {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    date: row.date,
    completed: row.completed,
    color: row.color,
    note: row.note ?? '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function generateLocalId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `local-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function createSeedTodos(todayKey: string = getTodayKey()): TodoItem[] {
  const now = new Date().toISOString();
  return [
    {
      id: generateLocalId(),
      userId: LOCAL_USER_ID,
      title: '点击日期格子快速添加待办',
      date: todayKey,
      completed: false,
      color: 'emerald',
      note: '本地预览模式已自动保存你的改动；配置 Supabase 后可与手机实时同步。',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: generateLocalId(),
      userId: LOCAL_USER_ID,
      title: '点左侧小方框勾选完成',
      date: todayKey,
      completed: false,
      color: 'emerald',
      note: '点击待办条本体可以修改标题、日期、颜色标签或添加备注。',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: generateLocalId(),
      userId: LOCAL_USER_ID,
      title: '体验 PC 与手机自适应月历',
      date: todayKey,
      completed: false,
      color: 'emerald',
      note: '右上角可切换深/浅色主题，以及打开「云同步设置」。',
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function readLocalTodosInternal(): TodoItem[] {
  try {
    const raw = localStorage.getItem(LOCAL_TODOS_STORAGE_KEY);
    if (raw === null) {
      const seeded = createSeedTodos();
      localStorage.setItem(LOCAL_TODOS_STORAGE_KEY, JSON.stringify(seeded));
      return seeded;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TodoItem[]) : [];
  } catch {
    return [];
  }
}

function writeLocalTodosInternal(items: TodoItem[]): void {
  localStorage.setItem(LOCAL_TODOS_STORAGE_KEY, JSON.stringify(items));
}

export function getLocalTodos(): TodoItem[] {
  return readLocalTodosInternal().sort((a, b) =>
    a.date === b.date ? a.createdAt.localeCompare(b.createdAt) : a.date.localeCompare(b.date)
  );
}

export function clearLocalTodos(): void {
  writeLocalTodosInternal([]);
}

export function getLocalTodosByRange(startDate: string, endDate: string): TodoItem[] {
  return getLocalTodos().filter((item) => item.date >= startDate && item.date <= endDate);
}

export function createLocalTodo(input: CreateTodoInput): TodoItem {
  const title = input.title.trim();
  if (!title) {
    throw new Error('待办内容不能为空');
  }
  const now = new Date().toISOString();
  const next: TodoItem = {
    id: generateLocalId(),
    userId: LOCAL_USER_ID,
    title,
    date: input.date,
    completed: false,
    color: input.color ?? 'emerald',
    note: input.note?.trim() ?? '',
    createdAt: now,
    updatedAt: now,
  };
  const all = readLocalTodosInternal();
  all.push(next);
  writeLocalTodosInternal(all);
  return next;
}

export function updateLocalTodo(id: string, patch: UpdateTodoInput): TodoItem {
  const all = readLocalTodosInternal();
  const index = all.findIndex((item) => item.id === id);
  if (index === -1) {
    throw new Error('未找到对应的待办事项');
  }
  const current = all[index];
  const updated: TodoItem = {
    ...current,
    ...patch,
    title: patch.title !== undefined ? patch.title.trim() : current.title,
    note: patch.note !== undefined ? patch.note.trim() : current.note,
    updatedAt: new Date().toISOString(),
  };
  if (!updated.title) {
    throw new Error('待办内容不能为空');
  }
  all[index] = updated;
  writeLocalTodosInternal(all);
  return updated;
}

export function deleteLocalTodo(id: string): void {
  const all = readLocalTodosInternal();
  const next = all.filter((item) => item.id !== id);
  writeLocalTodosInternal(next);
}

export async function fetchTodosByRange(
  startDate: string,
  endDate: string,
  userId: string | null
): Promise<TodoItem[]> {
  if (!userId) {
    return getLocalTodosByRange(startDate, endDate);
  }
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase 未配置');
  }

  const { data, error } = await client
    .from('todos')
    .select('*')
    .eq('user_id', userId)
    .gte('date', startDate)
    .lte('date', endDate)
    .order('date', { ascending: true })
    .order('created_at', { ascending: true });

  if (error) {
    throw new Error(error.message);
  }
  return (data as DbTodoRow[]).map(mapRowToTodo);
}

export async function createTodo(
  input: CreateTodoInput,
  userId: string | null
): Promise<TodoItem> {
  if (!userId) {
    return createLocalTodo(input);
  }
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase 未配置');
  }
  const title = input.title.trim();
  if (!title) {
    throw new Error('待办内容不能为空');
  }

  const { data, error } = await client
    .from('todos')
    .insert({
      user_id: userId,
      title,
      date: input.date,
      color: input.color ?? 'emerald',
      note: input.note?.trim() ?? '',
    })
    .select()
    .single();

  if (error) {
    throw new Error(error.message);
  }
  return mapRowToTodo(data as DbTodoRow);
}

export async function updateTodo(
  id: string,
  patch: UpdateTodoInput,
  userId: string | null
): Promise<TodoItem> {
  if (!userId) {
    return updateLocalTodo(id, patch);
  }
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase 未配置');
  }

  const payload: Record<string, unknown> = {};
  if (patch.title !== undefined) {
    const trimmed = patch.title.trim();
    if (!trimmed) throw new Error('待办内容不能为空');
    payload.title = trimmed;
  }
  if (patch.date !== undefined) payload.date = patch.date;
  if (patch.completed !== undefined) payload.completed = patch.completed;
  if (patch.color !== undefined) payload.color = patch.color;
  if (patch.note !== undefined) payload.note = patch.note.trim();

  const { data, error } = await client
    .from('todos')
    .update(payload)
    .eq('id', id)
    .eq('user_id', userId)
    .select()
    .single();

  if (error) {
    throw new Error(error.message);
  }
  return mapRowToTodo(data as DbTodoRow);
}

export async function deleteTodo(id: string, userId: string | null): Promise<void> {
  if (!userId) {
    deleteLocalTodo(id);
    return;
  }
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase 未配置');
  }

  const { error } = await client.from('todos').delete().eq('id', id).eq('user_id', userId);
  if (error) {
    throw new Error(error.message);
  }
}

export async function importLocalTodosToCloud(userId: string): Promise<number> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase 未配置');
  }
  const localItems = getLocalTodos();
  if (localItems.length === 0) {
    return 0;
  }

  const rows = localItems.map((item) => ({
    user_id: userId,
    title: item.title,
    date: item.date,
    completed: item.completed,
    color: item.color,
    note: item.note ?? '',
  }));

  const { error } = await client.from('todos').insert(rows);
  if (error) {
    throw new Error(error.message);
  }
  clearLocalTodos();
  return rows.length;
}

export interface RealtimeTodoEvent {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  newItem?: TodoItem;
  oldId?: string;
}

export function subscribeTodos(
  userId: string,
  onEvent: (event: RealtimeTodoEvent) => void,
  onStatusChange?: (status: 'subscribed' | 'error' | 'closed') => void
): () => void {
  const client = getSupabaseClient();
  if (!client) {
    return () => {};
  }

  const channel: RealtimeChannel = client
    .channel(`todos-sync-${userId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'todos',
        filter: `user_id=eq.${userId}`,
      },
      (payload) => {
        if (payload.eventType === 'INSERT' && payload.new) {
          onEvent({ eventType: 'INSERT', newItem: mapRowToTodo(payload.new as DbTodoRow) });
        } else if (payload.eventType === 'UPDATE' && payload.new) {
          onEvent({ eventType: 'UPDATE', newItem: mapRowToTodo(payload.new as DbTodoRow) });
        } else if (payload.eventType === 'DELETE' && payload.old) {
          onEvent({ eventType: 'DELETE', oldId: String((payload.old as { id?: string }).id ?? '') });
        }
      }
    )
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        onStatusChange?.('subscribed');
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        onStatusChange?.('error');
      } else if (status === 'CLOSED') {
        onStatusChange?.('closed');
      }
    });

  return () => {
    void client.removeChannel(channel);
  };
}
