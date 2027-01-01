import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { SupabaseConfig } from '../types/todo';

export const SUPABASE_CONFIG_STORAGE_KEY = 'caltodo_supabase_config';

let cachedClient: SupabaseClient | null = null;
let cachedSignature = '';

function normalizeUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

export function getSupabaseConfig(): SupabaseConfig {
  const envUrl = normalizeUrl((import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? '');
  const envKey = ((import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? '').trim();

  if (envUrl && envKey) {
    return { url: envUrl, anonKey: envKey, source: 'env' };
  }

  try {
    const raw = localStorage.getItem(SUPABASE_CONFIG_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { url?: string; anonKey?: string };
      const storedUrl = normalizeUrl(parsed.url ?? '');
      const storedKey = (parsed.anonKey ?? '').trim();
      if (storedUrl && storedKey) {
        return { url: storedUrl, anonKey: storedKey, source: 'storage' };
      }
    }
  } catch {
    // 忽略损坏的本地配置
  }

  return { url: '', anonKey: '', source: 'none' };
}

export function isSupabaseConfigured(config: SupabaseConfig = getSupabaseConfig()): boolean {
  return Boolean(config.url && config.anonKey);
}

function isLocalHostname(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
}

export function teardownSupabaseClient(): void {
  if (!cachedClient) {
    cachedSignature = '';
    return;
  }
  try {
    void cachedClient.removeAllChannels();
  } catch {
    // 忽略通道释放异常
  }
  try {
    cachedClient.auth.stopAutoRefresh?.();
  } catch {
    // 忽略刷新定时器停止异常
  }
  cachedClient = null;
  cachedSignature = '';
}

export function saveRuntimeSupabaseConfig(url: string, anonKey: string): SupabaseConfig {
  const cleanUrl = normalizeUrl(url);
  const cleanKey = anonKey.trim();
  if (!cleanUrl || !cleanKey) {
    throw new Error('请同时填写 Supabase URL 和 Anon Key');
  }
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(cleanUrl);
  } catch {
    throw new Error('Supabase URL 格式不正确，应类似 https://xxxx.supabase.co');
  }
  const isHttps = parsedUrl.protocol === 'https:';
  const isLocalHttp = parsedUrl.protocol === 'http:' && isLocalHostname(parsedUrl.hostname);
  if (!isHttps && !isLocalHttp) {
    throw new Error('为保护账号安全，Supabase URL 必须使用 https://（仅本机 localhost 允许 http://）');
  }

  localStorage.setItem(
    SUPABASE_CONFIG_STORAGE_KEY,
    JSON.stringify({ url: cleanUrl, anonKey: cleanKey })
  );
  teardownSupabaseClient();
  return { url: cleanUrl, anonKey: cleanKey, source: 'storage' };
}

export function clearRuntimeSupabaseConfig(): void {
  localStorage.removeItem(SUPABASE_CONFIG_STORAGE_KEY);
  teardownSupabaseClient();
}

export function getSupabaseClient(): SupabaseClient | null {
  const config = getSupabaseConfig();
  if (!isSupabaseConfigured(config)) {
    return null;
  }

  const signature = `${config.url}::${config.anonKey}`;
  if (cachedClient && cachedSignature === signature) {
    return cachedClient;
  }

  cachedClient = createClient(config.url, config.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
    realtime: {
      params: {
        eventsPerSecond: 10,
      },
    },
  });
  cachedSignature = signature;
  return cachedClient;
}

export async function testSupabaseConnection(url: string, anonKey: string): Promise<void> {
  const cleanUrl = normalizeUrl(url);
  const cleanKey = anonKey.trim();
  if (!cleanUrl || !cleanKey) {
    throw new Error('请先填写 Supabase URL 和 Anon Key');
  }

  const client = createClient(cleanUrl, cleanKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 使用轻量只读查询验证地址、Key 和表连接是否可用
  const { error } = await client.from('todos').select('id', { head: true, count: 'exact' }).limit(1);
  if (error) {
    // 若仅因 RLS 拒绝未登录访问，也说明连接本身正常
    if (error.code === '42501') {
      return;
    }
    if (error.code === '42P01') {
      throw new Error('连接成功，但尚未创建 todos 表。请在 Supabase SQL Editor 执行 supabase/schema.sql');
    }
    throw new Error(`连接测试失败：${error.message}`);
  }
}
