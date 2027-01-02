import type { RealtimeChannel } from '@supabase/supabase-js';
import type {
  CreateTodoInput,
  RepeatType,
  TodoColor,
  TodoItem,
  TodoPriority,
  UpdateTodoInput,
} from '../types/todo';
import { getTodayKey } from './dateUtils';
import { isTodoRelevantToRange } from './recurrence';
import { coerceTimeFields, normalizeTimeFields } from './timeSlot';
import { getSupabaseClient } from './supabase';

export const LOCAL_TODOS_STORAGE_KEY = 'caltodo_local_todos';
const CLOUD_CACHE_PREFIX = 'caltodo_cloud_cache_v1:';
const LOCAL_USER_ID = 'local-user';

function getCloudCacheKey(userId: string): string {
  return `${CLOUD_CACHE_PREFIX}${userId}`;
}

export function readCachedCloudTodos(userId: string): TodoItem[] | null {
  try {
    const raw = localStorage.getItem(getCloudCacheKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed
      .filter((item): item is Partial<TodoItem> & { id: string; title: string; date: string } =>
        Boolean(item && typeof item === 'object' && item.id && item.title && item.date)
      )
      .map(normalizeTodoItem);
  } catch {
    return null;
  }
}

export function writeCachedCloudTodos(userId: string, items: TodoItem[]): void {
  try {
    // 仅持久化已完成服务端落库的记录，避免刷新后留下临时 temp- ID
    const persistable = items.filter((item) => !item.id.startsWith('temp-'));
    localStorage.setItem(getCloudCacheKey(userId), JSON.stringify(persistable));
  } catch {
    // 忽略配额不足等存储异常
  }
}

export function clearCachedCloudTodos(userId: string): void {
  try {
    localStorage.removeItem(getCloudCacheKey(userId));
  } catch {
    // 忽略存储异常
  }
}

const VALID_REPEAT_TYPES: readonly RepeatType[] = [
  'none',
  'daily',
  'weekdays',
  'weekly',
  'monthly',
];

const VALID_PRIORITIES: readonly TodoPriority[] = ['none', 'low', 'medium', 'high'];

interface DbTodoRow {
  id: string;
  user_id: string;
  title: string;
  date: string;
  completed: boolean;
  color: TodoColor;
  priority?: TodoPriority | null;
  note: string;
  repeat_type?: RepeatType | null;
  repeat_end_date?: string | null;
  completed_dates?: string[] | null;
  excluded_dates?: string[] | null;
  start_time?: string | null;
  end_time?: string | null;
  reminder_minutes?: number | null;
  created_at: string;
  updated_at: string;
}

function normalizeRepeatType(value: unknown): RepeatType {
  return VALID_REPEAT_TYPES.includes(value as RepeatType) ? (value as RepeatType) : 'none';
}

function normalizePriority(value: unknown): TodoPriority {
  return VALID_PRIORITIES.includes(value as TodoPriority) ? (value as TodoPriority) : 'none';
}

function normalizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return Array.from(new Set(value.filter((v): v is string => typeof v === 'string'))).sort();
}

function normalizeTodoItem(raw: Partial<TodoItem> & { id: string; title: string; date: string }): TodoItem {
  const now = new Date().toISOString();
  const timeFields = coerceTimeFields(raw.startTime, raw.endTime, raw.reminderMinutes);
  return {
    id: raw.id,
    userId: raw.userId ?? LOCAL_USER_ID,
    title: raw.title,
    date: raw.date,
    completed: Boolean(raw.completed),
    color: raw.color ?? 'emerald',
    priority: normalizePriority(raw.priority),
    note: raw.note ?? '',
    repeatType: normalizeRepeatType(raw.repeatType),
    repeatEndDate: raw.repeatEndDate ?? null,
    completedDates: normalizeStringArray(raw.completedDates),
    excludedDates: normalizeStringArray(raw.excludedDates),
    startTime: timeFields.startTime,
    endTime: timeFields.endTime,
    reminderMinutes: timeFields.reminderMinutes,
    createdAt: raw.createdAt ?? now,
    updatedAt: raw.updatedAt ?? now,
  };
}

function mapRowToTodo(row: DbTodoRow): TodoItem {
  const timeFields = coerceTimeFields(row.start_time, row.end_time, row.reminder_minutes);
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    date: row.date,
    completed: row.completed,
    color: row.color,
    priority: normalizePriority(row.priority),
    note: row.note ?? '',
    repeatType: normalizeRepeatType(row.repeat_type),
    repeatEndDate: row.repeat_end_date ?? null,
    completedDates: normalizeStringArray(row.completed_dates),
    excludedDates: normalizeStringArray(row.excluded_dates),
    startTime: timeFields.startTime,
    endTime: timeFields.endTime,
    reminderMinutes: timeFields.reminderMinutes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function generateTodoId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  // 极端旧环境 RFC4122 v4 降级
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function createSeedTodos(todayKey: string = getTodayKey()): TodoItem[] {
  const now = new Date().toISOString();
  return [
    {
      id: generateTodoId(),
      userId: LOCAL_USER_ID,
      title: '点击日期格子快速添加待办',
      date: todayKey,
      completed: false,
      color: 'emerald',
      priority: 'none',
      note: '本地预览模式已自动保存你的改动；配置 Supabase 后可与手机实时同步。',
      repeatType: 'none',
      repeatEndDate: null,
      completedDates: [],
      excludedDates: [],
      startTime: null,
      endTime: null,
      reminderMinutes: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: generateTodoId(),
      userId: LOCAL_USER_ID,
      title: '点左侧小方框勾选完成',
      date: todayKey,
      completed: false,
      color: 'emerald',
      priority: 'none',
      note: '点击待办条本体可以修改标题、日期、重复规则、颜色标签或添加备注。',
      repeatType: 'none',
      repeatEndDate: null,
      completedDates: [],
      excludedDates: [],
      startTime: null,
      endTime: null,
      reminderMinutes: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: generateTodoId(),
      userId: LOCAL_USER_ID,
      title: '体验 PC 与手机自适应月历',
      date: todayKey,
      completed: false,
      color: 'emerald',
      priority: 'none',
      note: '右上角可切换深/浅色主题，以及打开「云同步设置」。',
      repeatType: 'none',
      repeatEndDate: null,
      completedDates: [],
      excludedDates: [],
      startTime: null,
      endTime: null,
      reminderMinutes: null,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function parseLocalTodosRaw(raw: string): TodoItem[] {
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) return [];
  return parsed
    .filter((item): item is Partial<TodoItem> & { id: string; title: string; date: string } =>
      Boolean(item && typeof item === 'object' && item.id && item.title && item.date)
    )
    .map(normalizeTodoItem);
}

function readLocalTodosInternal(): TodoItem[] {
  try {
    const raw = localStorage.getItem(LOCAL_TODOS_STORAGE_KEY);
    if (raw === null) {
      const seeded = createSeedTodos();
      localStorage.setItem(LOCAL_TODOS_STORAGE_KEY, JSON.stringify(seeded));
      return seeded;
    }
    return parseLocalTodosRaw(raw);
  } catch {
    return [];
  }
}

export function getLocalTodosReadOnly(): TodoItem[] {
  try {
    const raw = localStorage.getItem(LOCAL_TODOS_STORAGE_KEY);
    if (raw === null) return [];
    return parseLocalTodosRaw(raw).sort((a, b) =>
      a.date === b.date ? a.createdAt.localeCompare(b.createdAt) : a.date.localeCompare(b.date)
    );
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
  return getLocalTodos().filter((item) => isTodoRelevantToRange(item, startDate, endDate));
}

export function createLocalTodo(input: CreateTodoInput): TodoItem {
  const title = input.title.trim();
  if (!title) {
    throw new Error('待办内容不能为空');
  }
  const repeatType = normalizeRepeatType(input.repeatType);
  const timeFields = normalizeTimeFields(input.startTime, input.endTime, input.reminderMinutes);
  const now = new Date().toISOString();
  const next: TodoItem = {
    id: input.id ?? generateTodoId(),
    userId: LOCAL_USER_ID,
    title,
    date: input.date,
    completed: false,
    color: input.color ?? 'emerald',
    priority: normalizePriority(input.priority),
    note: input.note?.trim() ?? '',
    repeatType,
    repeatEndDate: repeatType === 'none' ? null : (input.repeatEndDate || null),
    completedDates: [],
    excludedDates: [],
    startTime: timeFields.startTime,
    endTime: timeFields.endTime,
    reminderMinutes: timeFields.reminderMinutes,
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
  const nextRepeatType =
    patch.repeatType !== undefined ? normalizeRepeatType(patch.repeatType) : current.repeatType;
  const timeFields =
    patch.startTime !== undefined ||
    patch.endTime !== undefined ||
    patch.reminderMinutes !== undefined
      ? normalizeTimeFields(
          patch.startTime !== undefined ? patch.startTime : current.startTime,
          patch.startTime === null
            ? null
            : patch.endTime !== undefined
              ? patch.endTime
              : current.endTime,
          patch.startTime === null
            ? null
            : patch.reminderMinutes !== undefined
              ? patch.reminderMinutes
              : current.reminderMinutes
        )
      : {
          startTime: current.startTime,
          endTime: current.endTime,
          reminderMinutes: current.reminderMinutes,
        };
  const updated: TodoItem = {
    ...current,
    ...patch,
    title: patch.title !== undefined ? patch.title.trim() : current.title,
    priority: patch.priority !== undefined ? normalizePriority(patch.priority) : current.priority,
    note: patch.note !== undefined ? patch.note.trim() : current.note,
    repeatType: nextRepeatType,
    repeatEndDate:
      nextRepeatType === 'none'
        ? null
        : patch.repeatEndDate !== undefined
          ? patch.repeatEndDate || null
          : current.repeatEndDate,
    completedDates:
      patch.completedDates !== undefined
        ? normalizeStringArray(patch.completedDates)
        : current.completedDates,
    excludedDates:
      patch.excludedDates !== undefined
        ? normalizeStringArray(patch.excludedDates)
        : current.excludedDates,
    startTime: timeFields.startTime,
    endTime: timeFields.endTime,
    reminderMinutes: timeFields.reminderMinutes,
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

const FETCH_PAGE_SIZE = 1000;
const FETCH_MAX_PAGES = 20;

export async function fetchAllTodos(userId: string | null): Promise<TodoItem[]> {
  if (!userId) {
    return getLocalTodos();
  }
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase 未配置');
  }

  const allRows: DbTodoRow[] = [];
  for (let page = 0; page < FETCH_MAX_PAGES; page++) {
    const from = page * FETCH_PAGE_SIZE;
    const to = from + FETCH_PAGE_SIZE - 1;
    const { data, error } = await client
      .from('todos')
      .select('*')
      .eq('user_id', userId)
      .order('date', { ascending: true })
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to);

    if (error) {
      throw new Error(error.message);
    }

    const rows = (data ?? []) as DbTodoRow[];
    allRows.push(...rows);
    if (rows.length < FETCH_PAGE_SIZE) {
      break;
    }
  }

  return allRows.map(mapRowToTodo);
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

  const orFilter = [
    `and(repeat_type.eq.none,date.gte.${startDate},date.lte.${endDate})`,
    `and(repeat_type.neq.none,date.lte.${endDate},repeat_end_date.is.null)`,
    `and(repeat_type.neq.none,date.lte.${endDate},repeat_end_date.gte.${startDate})`,
  ].join(',');

  const { data, error } = await client
    .from('todos')
    .select('*')
    .eq('user_id', userId)
    .or(orFilter)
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
  const repeatType = normalizeRepeatType(input.repeatType);
  const timeFields = normalizeTimeFields(input.startTime, input.endTime, input.reminderMinutes);

  const { data, error } = await client
    .from('todos')
    .insert({
      ...(input.id ? { id: input.id } : {}),
      user_id: userId,
      title,
      date: input.date,
      color: input.color ?? 'emerald',
      priority: normalizePriority(input.priority),
      note: input.note?.trim() ?? '',
      repeat_type: repeatType,
      repeat_end_date: repeatType === 'none' ? null : (input.repeatEndDate || null),
      completed_dates: [],
      excluded_dates: [],
      start_time: timeFields.startTime,
      end_time: timeFields.endTime,
      reminder_minutes: timeFields.reminderMinutes,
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
  if (patch.priority !== undefined) payload.priority = normalizePriority(patch.priority);
  if (patch.note !== undefined) payload.note = patch.note.trim();
  if (patch.repeatType !== undefined) {
    const rt = normalizeRepeatType(patch.repeatType);
    payload.repeat_type = rt;
    if (rt === 'none') {
      payload.repeat_end_date = null;
    }
  }
  if (patch.repeatEndDate !== undefined && patch.repeatType !== 'none') {
    payload.repeat_end_date = patch.repeatEndDate || null;
  }
  if (patch.completedDates !== undefined) {
    payload.completed_dates = normalizeStringArray(patch.completedDates);
  }
  if (patch.excludedDates !== undefined) {
    payload.excluded_dates = normalizeStringArray(patch.excludedDates);
  }
  if (
    patch.startTime !== undefined ||
    patch.endTime !== undefined ||
    patch.reminderMinutes !== undefined
  ) {
    if (patch.startTime === null) {
      payload.start_time = null;
      payload.end_time = null;
      payload.reminder_minutes = null;
    } else if (patch.startTime !== undefined) {
      const timeFields = normalizeTimeFields(
        patch.startTime,
        patch.endTime,
        patch.reminderMinutes
      );
      payload.start_time = timeFields.startTime;
      if (patch.endTime !== undefined) payload.end_time = timeFields.endTime;
      if (patch.reminderMinutes !== undefined) {
        payload.reminder_minutes = timeFields.reminderMinutes;
      }
    } else {
      if (patch.endTime !== undefined) payload.end_time = patch.endTime || null;
      if (patch.reminderMinutes !== undefined) {
        payload.reminder_minutes = patch.reminderMinutes ?? null;
      }
    }
  }

  const { data, error } = await client
    .from('todos')
    .update(payload)
    .eq('id', id)
    .eq('user_id', userId)
    .select()
    .single();

  if (error) {
    throw Object.assign(new Error(error.message), { code: error.code });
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
    throw Object.assign(new Error(error.message), { code: error.code });
  }
}

export async function importLocalTodosToCloud(userId: string): Promise<number> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase 未配置');
  }
  const localItems = getLocalTodosReadOnly();
  if (localItems.length === 0) {
    return 0;
  }

  const rows = localItems.map((item) => ({
    user_id: userId,
    title: item.title,
    date: item.date,
    completed: item.completed,
    color: item.color,
    priority: item.priority,
    note: item.note ?? '',
    repeat_type: item.repeatType,
    repeat_end_date: item.repeatEndDate,
    completed_dates: item.completedDates,
    excluded_dates: item.excludedDates,
    start_time: item.startTime,
    end_time: item.endTime,
    reminder_minutes: item.reminderMinutes,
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
