import type { RealtimeChannel } from '@supabase/supabase-js';
import type {
  CreateIncomeRecordInput,
  IncomeGoalConfig,
  IncomeRecord,
  UpdateIncomeRecordInput,
  UpsertIncomeGoalInput,
} from '../types/income';
import { getSupabaseClient } from './supabase';
import { generateTodoId } from './todoRepository';

export const LOCAL_INCOME_GOAL_STORAGE_KEY = 'caltodo_local_income_goal_v1';
export const LOCAL_INCOME_RECORDS_STORAGE_KEY = 'caltodo_local_income_records_v1';
const CLOUD_INCOME_CACHE_PREFIX = 'caltodo_cloud_income_cache_v1:';
const LOCAL_USER_ID = 'local-user';
const FETCH_PAGE_SIZE = 1000;
const FETCH_MAX_PAGES = 20;

export interface IncomeStateSnapshot {
  goal: IncomeGoalConfig | null;
  records: IncomeRecord[];
}

interface DbIncomeGoalRow {
  user_id: string;
  title: string;
  daily_target: number | string;
  start_date: string;
  created_at: string;
  updated_at: string;
}

interface DbIncomeRecordRow {
  id: string;
  user_id: string;
  date: string;
  amount: number | string;
  note: string | null;
  created_at: string;
  updated_at: string;
}

function getCloudIncomeCacheKey(userId: string): string {
  return `${CLOUD_INCOME_CACHE_PREFIX}${userId}`;
}

function parsePositiveAmount(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.round(num * 100) / 100;
}

function normalizeGoal(raw: unknown): IncomeGoalConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<IncomeGoalConfig>;
  const dailyTarget = parsePositiveAmount(obj.dailyTarget);
  const title = typeof obj.title === 'string' ? obj.title.trim() : '';
  const startDate = typeof obj.startDate === 'string' ? obj.startDate : '';
  if (!title || dailyTarget <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
    return null;
  }
  const now = new Date().toISOString();
  return {
    userId: typeof obj.userId === 'string' ? obj.userId : LOCAL_USER_ID,
    title,
    dailyTarget,
    startDate,
    createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : now,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : now,
  };
}

function normalizeRecord(raw: unknown): IncomeRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<IncomeRecord>;
  const amount = parsePositiveAmount(obj.amount);
  if (
    typeof obj.id !== 'string' ||
    !obj.id ||
    typeof obj.date !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(obj.date) ||
    amount <= 0
  ) {
    return null;
  }
  const now = new Date().toISOString();
  return {
    id: obj.id,
    userId: typeof obj.userId === 'string' ? obj.userId : LOCAL_USER_ID,
    date: obj.date,
    amount,
    note: typeof obj.note === 'string' ? obj.note : '',
    createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : now,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : now,
  };
}

function mapRowToGoal(row: DbIncomeGoalRow): IncomeGoalConfig {
  return {
    userId: row.user_id,
    title: row.title,
    dailyTarget: parsePositiveAmount(row.daily_target),
    startDate: row.start_date,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapRowToRecord(row: DbIncomeRecordRow): IncomeRecord {
  return {
    id: row.id,
    userId: row.user_id,
    date: row.date,
    amount: parsePositiveAmount(row.amount),
    note: row.note ?? '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function sortIncomeRecords(records: IncomeRecord[]): IncomeRecord[] {
  return [...records].sort((a, b) => {
    if (a.date !== b.date) return a.date > b.date ? -1 : 1;
    if (a.createdAt !== b.createdAt) return a.createdAt > b.createdAt ? -1 : 1;
    return a.id > b.id ? -1 : a.id < b.id ? 1 : 0;
  });
}

export function readCachedCloudIncome(userId: string): IncomeStateSnapshot | null {
  try {
    const raw = localStorage.getItem(getCloudIncomeCacheKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { goal?: unknown; records?: unknown };
    const goal = normalizeGoal(parsed.goal);
    const records = Array.isArray(parsed.records)
      ? parsed.records
          .map(normalizeRecord)
          .filter((item): item is IncomeRecord => item !== null)
      : [];
    return { goal, records: sortIncomeRecords(records) };
  } catch {
    return null;
  }
}

export function writeCachedCloudIncome(userId: string, snapshot: IncomeStateSnapshot): void {
  try {
    localStorage.setItem(getCloudIncomeCacheKey(userId), JSON.stringify(snapshot));
  } catch {
    // 忽略配额不足等存储异常
  }
}

export function clearCachedCloudIncome(userId: string): void {
  try {
    localStorage.removeItem(getCloudIncomeCacheKey(userId));
  } catch {
    // 忽略存储异常
  }
}

export function getLocalIncomeGoal(): IncomeGoalConfig | null {
  try {
    const raw = localStorage.getItem(LOCAL_INCOME_GOAL_STORAGE_KEY);
    if (!raw) return null;
    return normalizeGoal(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function upsertLocalIncomeGoal(input: UpsertIncomeGoalInput): IncomeGoalConfig {
  const title = input.title.trim() || '每日赚钱目标';
  const dailyTarget = parsePositiveAmount(input.dailyTarget);
  if (dailyTarget <= 0) {
    throw new Error('每日目标金额必须大于 0');
  }
  const existing = getLocalIncomeGoal();
  const now = new Date().toISOString();
  const next: IncomeGoalConfig = {
    userId: LOCAL_USER_ID,
    title,
    dailyTarget,
    startDate: input.startDate,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  localStorage.setItem(LOCAL_INCOME_GOAL_STORAGE_KEY, JSON.stringify(next));
  return next;
}

export function deleteLocalIncomeGoal(): void {
  localStorage.removeItem(LOCAL_INCOME_GOAL_STORAGE_KEY);
}

function readLocalIncomeRecordsInternal(): IncomeRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_INCOME_RECORDS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(normalizeRecord)
      .filter((item): item is IncomeRecord => item !== null);
  } catch {
    return [];
  }
}

function writeLocalIncomeRecordsInternal(records: IncomeRecord[]): void {
  localStorage.setItem(LOCAL_INCOME_RECORDS_STORAGE_KEY, JSON.stringify(records));
}

export function getLocalIncomeRecords(): IncomeRecord[] {
  return sortIncomeRecords(readLocalIncomeRecordsInternal());
}

export function createLocalIncomeRecord(input: CreateIncomeRecordInput): IncomeRecord {
  const amount = parsePositiveAmount(input.amount);
  if (amount <= 0) {
    throw new Error('收入金额必须大于 0');
  }
  const now = new Date().toISOString();
  const next: IncomeRecord = {
    id: input.id ?? generateTodoId(),
    userId: LOCAL_USER_ID,
    date: input.date,
    amount,
    note: input.note?.trim() ?? '',
    createdAt: now,
    updatedAt: now,
  };
  const all = readLocalIncomeRecordsInternal();
  all.push(next);
  writeLocalIncomeRecordsInternal(all);
  return next;
}

export function updateLocalIncomeRecord(
  id: string,
  patch: UpdateIncomeRecordInput
): IncomeRecord {
  const all = readLocalIncomeRecordsInternal();
  const index = all.findIndex((item) => item.id === id);
  if (index === -1) {
    throw new Error('未找到对应的收入记录');
  }
  const current = all[index];
  const nextAmount =
    patch.amount !== undefined ? parsePositiveAmount(patch.amount) : current.amount;
  if (nextAmount <= 0) {
    throw new Error('收入金额必须大于 0');
  }
  const updated: IncomeRecord = {
    ...current,
    date: patch.date ?? current.date,
    amount: nextAmount,
    note: patch.note !== undefined ? patch.note.trim() : current.note,
    updatedAt: new Date().toISOString(),
  };
  all[index] = updated;
  writeLocalIncomeRecordsInternal(all);
  return updated;
}

export function deleteLocalIncomeRecord(id: string): void {
  const all = readLocalIncomeRecordsInternal();
  writeLocalIncomeRecordsInternal(all.filter((item) => item.id !== id));
}

export async function fetchIncomeState(userId: string | null): Promise<IncomeStateSnapshot> {
  if (!userId) {
    return {
      goal: getLocalIncomeGoal(),
      records: getLocalIncomeRecords(),
    };
  }
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase 未配置');
  }

  const goalPromise = client
    .from('income_goals')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  const recordsPromise = (async () => {
    const allRows: DbIncomeRecordRow[] = [];
    for (let page = 0; page < FETCH_MAX_PAGES; page++) {
      const from = page * FETCH_PAGE_SIZE;
      const to = from + FETCH_PAGE_SIZE - 1;
      const { data, error } = await client
        .from('income_records')
        .select('*')
        .eq('user_id', userId)
        .order('date', { ascending: false })
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to);

      if (error) throw new Error(error.message);
      const rows = (data ?? []) as DbIncomeRecordRow[];
      allRows.push(...rows);
      if (rows.length < FETCH_PAGE_SIZE) break;
    }
    return allRows;
  })();

  const [goalRes, recordRows] = await Promise.all([goalPromise, recordsPromise]);
  if (goalRes.error) {
    throw new Error(goalRes.error.message);
  }

  return {
    goal: goalRes.data ? mapRowToGoal(goalRes.data as DbIncomeGoalRow) : null,
    records: sortIncomeRecords(recordRows.map(mapRowToRecord)),
  };
}

export async function upsertIncomeGoal(
  input: UpsertIncomeGoalInput,
  userId: string | null
): Promise<IncomeGoalConfig> {
  if (!userId) {
    return upsertLocalIncomeGoal(input);
  }
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase 未配置');
  }
  const title = input.title.trim() || '每日赚钱目标';
  const dailyTarget = parsePositiveAmount(input.dailyTarget);
  if (dailyTarget <= 0) {
    throw new Error('每日目标金额必须大于 0');
  }

  const { data, error } = await client
    .from('income_goals')
    .upsert(
      {
        user_id: userId,
        title,
        daily_target: dailyTarget,
        start_date: input.startDate,
      },
      { onConflict: 'user_id' }
    )
    .select()
    .single();

  if (error) throw new Error(error.message);
  return mapRowToGoal(data as DbIncomeGoalRow);
}

export async function deleteIncomeGoal(userId: string | null): Promise<void> {
  if (!userId) {
    deleteLocalIncomeGoal();
    return;
  }
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase 未配置');
  const { error } = await client.from('income_goals').delete().eq('user_id', userId);
  if (error) throw new Error(error.message);
}

export async function createIncomeRecord(
  input: CreateIncomeRecordInput,
  userId: string | null
): Promise<IncomeRecord> {
  if (!userId) {
    return createLocalIncomeRecord(input);
  }
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase 未配置');
  const amount = parsePositiveAmount(input.amount);
  if (amount <= 0) throw new Error('收入金额必须大于 0');

  const { data, error } = await client
    .from('income_records')
    .insert({
      ...(input.id ? { id: input.id } : {}),
      user_id: userId,
      date: input.date,
      amount,
      note: input.note?.trim() ?? '',
    })
    .select()
    .single();

  if (error) throw new Error(error.message);
  return mapRowToRecord(data as DbIncomeRecordRow);
}

export async function updateIncomeRecord(
  id: string,
  patch: UpdateIncomeRecordInput,
  userId: string | null
): Promise<IncomeRecord> {
  if (!userId) {
    return updateLocalIncomeRecord(id, patch);
  }
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase 未配置');

  const payload: Record<string, unknown> = {};
  if (patch.date !== undefined) payload.date = patch.date;
  if (patch.amount !== undefined) {
    const amount = parsePositiveAmount(patch.amount);
    if (amount <= 0) throw new Error('收入金额必须大于 0');
    payload.amount = amount;
  }
  if (patch.note !== undefined) payload.note = patch.note.trim();

  const { data, error } = await client
    .from('income_records')
    .update(payload)
    .eq('id', id)
    .eq('user_id', userId)
    .select()
    .single();

  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return mapRowToRecord(data as DbIncomeRecordRow);
}

export async function deleteIncomeRecord(id: string, userId: string | null): Promise<void> {
  if (!userId) {
    deleteLocalIncomeRecord(id);
    return;
  }
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase 未配置');

  const { error } = await client
    .from('income_records')
    .delete()
    .eq('id', id)
    .eq('user_id', userId);
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
}

export type RealtimeIncomeEvent =
  | { table: 'income_goals'; eventType: 'INSERT' | 'UPDATE'; newGoal: IncomeGoalConfig }
  | { table: 'income_goals'; eventType: 'DELETE' }
  | { table: 'income_records'; eventType: 'INSERT' | 'UPDATE'; newRecord: IncomeRecord }
  | { table: 'income_records'; eventType: 'DELETE'; oldId: string };

export function subscribeIncomeChanges(
  userId: string,
  onEvent: (event: RealtimeIncomeEvent) => void,
  onStatusChange?: (status: 'subscribed' | 'error' | 'closed') => void
): () => void {
  const client = getSupabaseClient();
  if (!client) return () => {};

  const channel: RealtimeChannel = client
    .channel(`income-sync-${userId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'income_goals',
        filter: `user_id=eq.${userId}`,
      },
      (payload) => {
        if ((payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') && payload.new) {
          onEvent({
            table: 'income_goals',
            eventType: payload.eventType,
            newGoal: mapRowToGoal(payload.new as DbIncomeGoalRow),
          });
        } else if (payload.eventType === 'DELETE') {
          onEvent({ table: 'income_goals', eventType: 'DELETE' });
        }
      }
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'income_records',
        filter: `user_id=eq.${userId}`,
      },
      (payload) => {
        if ((payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') && payload.new) {
          onEvent({
            table: 'income_records',
            eventType: payload.eventType,
            newRecord: mapRowToRecord(payload.new as DbIncomeRecordRow),
          });
        } else if (payload.eventType === 'DELETE' && payload.old) {
          onEvent({
            table: 'income_records',
            eventType: 'DELETE',
            oldId: String((payload.old as { id?: string }).id ?? ''),
          });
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
