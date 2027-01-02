import { useCallback, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import type { SupabaseConfig } from '../types/todo';
import {
  clearRuntimeSupabaseConfig,
  getSupabaseClient,
  getSupabaseConfig,
  isSupabaseConfigured,
  saveRuntimeSupabaseConfig,
} from '../lib/supabase';
import { clearCachedCloudTodos } from '../lib/todoRepository';
import { clearCachedCloudIncome } from '../lib/incomeGoalRepository';

interface CachedUserIdentity {
  id: string;
  email: string | null;
}

const LAST_USER_STORAGE_KEY = 'caltodo_last_user_v1';

function readCachedUser(): CachedUserIdentity | null {
  try {
    const raw = localStorage.getItem(LAST_USER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedUserIdentity>;
    if (typeof parsed.id === 'string' && parsed.id.trim().length > 0) {
      return { id: parsed.id, email: typeof parsed.email === 'string' ? parsed.email : null };
    }
  } catch {
    // 忽略损坏缓存
  }
  return null;
}

function writeCachedUser(user: User | null): void {
  try {
    if (!user) {
      localStorage.removeItem(LAST_USER_STORAGE_KEY);
      return;
    }
    localStorage.setItem(
      LAST_USER_STORAGE_KEY,
      JSON.stringify({ id: user.id, email: user.email ?? null })
    );
  } catch {
    // 忽略存储异常
  }
}

function isRetryableNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (!err || typeof err !== 'object') return false;
  const obj = err as { name?: unknown; status?: unknown; message?: unknown };
  if (obj.name === 'AuthRetryableFetchError') return true;
  if (obj.status === 0) return true;
  if (typeof obj.message === 'string') {
    const lower = obj.message.toLowerCase();
    if (
      lower.includes('failed to fetch') ||
      lower.includes('network') ||
      lower.includes('timeout') ||
      lower.includes('load failed')
    ) {
      return true;
    }
  }
  return false;
}

function translateAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('invalid login credentials')) return '邮箱或密码不正确';
  if (lower.includes('email not confirmed'))
    return '邮箱尚未验证，请先到邮箱点击验证链接（或在 Supabase 关闭 Email Confirm）';
  if (lower.includes('user already registered')) return '该邮箱已注册，请直接切换到登录';
  if (lower.includes('signup is disabled') || lower.includes('signups not allowed')) {
    return '当前 Supabase 项目已关闭新用户注册（个人私有模式）';
  }
  if (lower.includes('password should be at least')) return '密码长度至少需要 6 位';
  if (lower.includes('invalid email')) return '邮箱格式不正确';
  if (lower.includes('rate limit')) return '操作过于频繁，请稍后再试';
  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return '网络连接失败，请检查 Supabase URL 或网络状态';
  }
  return message;
}

export function useAuth() {
  const [config, setConfig] = useState<SupabaseConfig>(() => getSupabaseConfig());
  const [cachedUser, setCachedUser] = useState<CachedUserIdentity | null>(() =>
    isSupabaseConfigured(getSupabaseConfig()) ? readCachedUser() : null
  );
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState<boolean>(() => {
    const cfg = getSupabaseConfig();
    if (!isSupabaseConfigured(cfg)) return false;
    // 若本地存在上次登录用户快照，跳过阻塞式「正在连接云端」，首帧 0ms 直达日历
    return readCachedUser() === null;
  });
  const [forceLocalMode, setForceLocalMode] = useState(false);

  const cloudConfigured = isSupabaseConfigured(config);
  const isCloudActive = cloudConfigured && !forceLocalMode;
  const user: User | null = isCloudActive ? (session?.user ?? null) : null;
  const effectiveUserId: string | null = isCloudActive
    ? (session?.user?.id ?? cachedUser?.id ?? null)
    : null;
  const effectiveEmail: string | null = isCloudActive
    ? (session?.user?.email ?? cachedUser?.email ?? null)
    : null;

  useEffect(() => {
    if (!cloudConfigured) {
      setSession(null);
      setCachedUser(null);
      writeCachedUser(null);
      setLoading(false);
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      setSession(null);
      setCachedUser(null);
      writeCachedUser(null);
      setLoading(false);
      return;
    }

    let mounted = true;
    const localSnapshot = readCachedUser();
    setCachedUser(localSnapshot);
    setLoading(localSnapshot === null);

    client.auth
      .getSession()
      .then(({ data, error }) => {
        if (!mounted) return;
        const nextSession = data.session ?? null;
        setSession(nextSession);
        if (nextSession?.user) {
          const identity = { id: nextSession.user.id, email: nextSession.user.email ?? null };
          setCachedUser(identity);
          writeCachedUser(nextSession.user);
        } else if (error && isRetryableNetworkError(error) && localSnapshot) {
          // 离线或临时网络异常且存在本地登录快照：保留离线 SWR 访问
          setCachedUser(localSnapshot);
        } else {
          setCachedUser(null);
          writeCachedUser(null);
        }
        setLoading(false);
      })
      .catch(() => {
        if (!mounted) return;
        setSession(null);
        setLoading(false);
      });

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession ?? null);
      if (nextSession?.user) {
        const identity = { id: nextSession.user.id, email: nextSession.user.email ?? null };
        setCachedUser(identity);
        writeCachedUser(nextSession.user);
      } else if (
        event === 'SIGNED_OUT' ||
        (event !== 'INITIAL_SESSION' &&
          (typeof navigator === 'undefined' || navigator.onLine))
      ) {
        setCachedUser(null);
        writeCachedUser(null);
      }
      setLoading(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [cloudConfigured, config.url, config.anonKey]);

  const signIn = useCallback(async (email: string, password: string) => {
    const client = getSupabaseClient();
    if (!client) throw new Error('尚未配置 Supabase 云端连接');
    const { data, error } = await client.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) throw new Error(translateAuthError(error.message));
    if (data.user) {
      setCachedUser({ id: data.user.id, email: data.user.email ?? null });
      writeCachedUser(data.user);
    }
    setForceLocalMode(false);
  }, []);

  const signUp = useCallback(async (email: string, password: string) => {
    const client = getSupabaseClient();
    if (!client) throw new Error('尚未配置 Supabase 云端连接');
    const { data, error } = await client.auth.signUp({
      email: email.trim(),
      password,
    });
    if (error) throw new Error(translateAuthError(error.message));
    if (data.session?.user) {
      setCachedUser({ id: data.session.user.id, email: data.session.user.email ?? null });
      writeCachedUser(data.session.user);
    }
    setForceLocalMode(false);
    return {
      needsEmailConfirm: !data.session,
    };
  }, []);

  const signOut = useCallback(async () => {
    const client = getSupabaseClient();
    const uid = session?.user?.id ?? cachedUser?.id;
    if (uid) {
      clearCachedCloudTodos(uid);
      clearCachedCloudIncome(uid);
    }
    setSession(null);
    setCachedUser(null);
    writeCachedUser(null);
    if (!client) return;
    try {
      const { error } = await client.auth.signOut();
      if (error) {
        await client.auth.signOut({ scope: 'local' }).catch(() => {});
        if (!isRetryableNetworkError(error)) {
          throw new Error(translateAuthError(error.message));
        }
      }
    } catch (err) {
      await client.auth.signOut({ scope: 'local' }).catch(() => {});
      if (!isRetryableNetworkError(err)) {
        throw err instanceof Error ? err : new Error('退出登录失败');
      }
    }
  }, [session?.user?.id, cachedUser?.id]);

  const updateCloudConfig = useCallback(
    (url: string, anonKey: string) => {
      const next = saveRuntimeSupabaseConfig(url, anonKey);
      const prevUid = session?.user?.id ?? cachedUser?.id;
      if (prevUid) {
        clearCachedCloudTodos(prevUid);
        clearCachedCloudIncome(prevUid);
      }
      setSession(null);
      setCachedUser(null);
      writeCachedUser(null);
      setForceLocalMode(false);
      setConfig(next);
    },
    [session?.user?.id, cachedUser?.id]
  );

  const disconnectCloud = useCallback(async () => {
    const client = getSupabaseClient();
    const uid = session?.user?.id ?? cachedUser?.id;
    if (uid) {
      clearCachedCloudTodos(uid);
      clearCachedCloudIncome(uid);
    }
    if (client) {
      await client.auth.signOut().catch(() => {});
    }
    clearRuntimeSupabaseConfig();
    setSession(null);
    setCachedUser(null);
    writeCachedUser(null);
    setForceLocalMode(false);
    setConfig(getSupabaseConfig());
  }, [session?.user?.id, cachedUser?.id]);

  const enterLocalPreview = useCallback(() => {
    setForceLocalMode(true);
  }, []);

  const resumeCloudMode = useCallback(() => {
    setForceLocalMode(false);
  }, []);

  return {
    config,
    cloudConfigured,
    isCloudActive,
    forceLocalMode,
    session,
    user,
    effectiveUserId,
    effectiveEmail,
    loading,
    signIn,
    signUp,
    signOut,
    updateCloudConfig,
    disconnectCloud,
    enterLocalPreview,
    resumeCloudMode,
  };
}
