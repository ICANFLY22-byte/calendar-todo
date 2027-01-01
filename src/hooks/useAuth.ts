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

function translateAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('invalid login credentials')) return '邮箱或密码不正确';
  if (lower.includes('email not confirmed')) return '邮箱尚未验证，请先到邮箱点击验证链接（或在 Supabase 关闭 Email Confirm）';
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
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState<boolean>(() => isSupabaseConfigured(getSupabaseConfig()));
  const [forceLocalMode, setForceLocalMode] = useState(false);

  const cloudConfigured = isSupabaseConfigured(config);
  const isCloudActive = cloudConfigured && !forceLocalMode;
  const user: User | null = isCloudActive ? (session?.user ?? null) : null;

  useEffect(() => {
    if (!cloudConfigured) {
      setSession(null);
      setLoading(false);
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      setSession(null);
      setLoading(false);
      return;
    }

    let mounted = true;
    setLoading(true);

    client.auth
      .getSession()
      .then(({ data }) => {
        if (!mounted) return;
        setSession(data.session ?? null);
        setLoading(false);
      })
      .catch(() => {
        if (!mounted) return;
        setSession(null);
        setLoading(false);
      });

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession ?? null);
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
    const { error } = await client.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) throw new Error(translateAuthError(error.message));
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
    setForceLocalMode(false);
    return {
      needsEmailConfirm: !data.session,
    };
  }, []);

  const signOut = useCallback(async () => {
    const client = getSupabaseClient();
    const uid = session?.user?.id;
    if (uid) {
      clearCachedCloudTodos(uid);
    }
    if (!client) return;
    const { error } = await client.auth.signOut();
    if (error) throw new Error(translateAuthError(error.message));
  }, [session?.user?.id]);

  const updateCloudConfig = useCallback((url: string, anonKey: string) => {
    const next = saveRuntimeSupabaseConfig(url, anonKey);
    setForceLocalMode(false);
    setConfig(next);
  }, []);

  const disconnectCloud = useCallback(async () => {
    const client = getSupabaseClient();
    if (client) {
      await client.auth.signOut().catch(() => {});
    }
    clearRuntimeSupabaseConfig();
    setSession(null);
    setForceLocalMode(false);
    setConfig(getSupabaseConfig());
  }, []);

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
