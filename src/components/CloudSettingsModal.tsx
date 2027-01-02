import { useEffect, useState, type FormEvent } from 'react';
import {
  Bell,
  CheckCircle2,
  Cloud,
  CloudOff,
  Loader2,
  LogOut,
  RefreshCw,
  Sparkles,
  UploadCloud,
  X,
} from 'lucide-react';
import type { SupabaseConfig } from '../types/todo';
import { testSupabaseConnection } from '../lib/supabase';
import { getLocalTodosReadOnly } from '../lib/todoRepository';
import type { NotificationPermissionState } from '../lib/notifications';
import {
  CURRENT_APP_VERSION,
  CURRENT_APP_VERSION_CODE,
  type RemoteVersionInfo,
} from '../lib/updateChecker';

interface CloudSettingsModalProps {
  open: boolean;
  config: SupabaseConfig;
  userEmail: string | null;
  forceLocalMode: boolean;
  isNativeAndroid: boolean;
  availableUpdate: RemoteVersionInfo | null;
  checkingUpdate: boolean;
  updateMessage: string | null;
  pwaNeedRefresh?: boolean;
  notificationPermission?: NotificationPermissionState;
  onRequestNotificationPermission?: () => Promise<NotificationPermissionState>;
  onSendTestNotification?: () => Promise<void>;
  onApplyPwaUpdate?: () => void;
  onCheckUpdate: () => void;
  onOpenUpdate: () => void;
  onClose: () => void;
  onSaveConfig: (url: string, anonKey: string) => void;
  onDisconnect: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onMigrateLocal: () => Promise<number>;
  onResumeCloudMode: () => void;
}

export function CloudSettingsModal({
  open,
  config,
  userEmail,
  forceLocalMode,
  isNativeAndroid,
  availableUpdate,
  checkingUpdate,
  updateMessage,
  pwaNeedRefresh = false,
  notificationPermission = 'unsupported',
  onRequestNotificationPermission,
  onSendTestNotification,
  onApplyPwaUpdate,
  onCheckUpdate,
  onOpenUpdate,
  onClose,
  onSaveConfig,
  onDisconnect,
  onSignOut,
  onMigrateLocal,
  onResumeCloudMode,
}: CloudSettingsModalProps) {
  const [url, setUrl] = useState(config.url);
  const [anonKey, setAnonKey] = useState(config.anonKey);
  const [testing, setTesting] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [localCount, setLocalCount] = useState(0);

  useEffect(() => {
    if (!open) return;
    setUrl(config.url);
    setAnonKey(config.anonKey);
    setMessage(null);
    setSigningOut(false);
    setLocalCount(getLocalTodosReadOnly().length);
  }, [open, config]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const isEnvLocked = config.source === 'env';

  const handleTest = async () => {
    setTesting(true);
    setMessage(null);
    try {
      await testSupabaseConnection(url, anonKey);
      setMessage({ type: 'ok', text: 'Supabase 连接正常，可以保存并登录同步。' });
    } catch (err) {
      setMessage({
        type: 'err',
        text: err instanceof Error ? err.message : '连接测试失败',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    setMessage(null);
    try {
      onSaveConfig(url, anonKey);
      setMessage({ type: 'ok', text: '云同步配置已保存！' });
      onClose();
    } catch (err) {
      setMessage({
        type: 'err',
        text: err instanceof Error ? err.message : '保存失败',
      });
    }
  };

  const handleMigrate = async () => {
    setMigrating(true);
    setMessage(null);
    try {
      const count = await onMigrateLocal();
      setLocalCount(0);
      setMessage({ type: 'ok', text: `已成功导入 ${count} 条本地待办到云端！` });
    } catch (err) {
      setMessage({
        type: 'err',
        text: err instanceof Error ? err.message : '导入失败',
      });
    } finally {
      setMigrating(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="surface-elevated animate-modal-in max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border shadow-2xl thin-scroll sm:rounded-2xl"
      >
        <div className="surface-elevated sticky top-0 z-10 flex items-center justify-between border-b border-soft px-5 py-3.5">
          <h3 className="text-[15px] font-semibold text-zinc-900 dark:text-[#ececef]">
            账号与云同步设置
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-[#8e8e93] dark:hover:bg-[#2a2a30] dark:hover:text-[#ececef]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
          {/* 当前状态卡片 */}
          <div className="surface-muted rounded-xl border border-soft p-3.5">
            <div className="flex items-start gap-2.5">
              {userEmail ? (
                <Cloud className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <CloudOff className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
              )}
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold text-zinc-900 dark:text-[#ececef]">
                  {userEmail ? '已连接 Supabase 云端实时同步' : '当前为本地预览模式'}
                </p>
                <p className="mt-0.5 break-all text-[12px] text-zinc-500 dark:text-[#8e8e93]">
                  {userEmail
                    ? `登录账号：${userEmail}`
                    : '数据暂存在当前设备浏览器/App 内。配置免费的 Supabase 后即可实现 PC 与手机实时同步。'}
                </p>
              </div>
            </div>

            {forceLocalMode && config.source !== 'none' && (
              <button
                type="button"
                onClick={() => {
                  onResumeCloudMode();
                  onClose();
                }}
                className="mt-3 inline-flex h-8 cursor-pointer items-center rounded-md bg-emerald-600 px-3 text-[12px] font-medium text-white hover:bg-emerald-500 dark:bg-[#1d4431] dark:text-[#c7f2da] dark:ring-1 dark:ring-[#2d6d4d]"
              >
                返回云端登录
              </button>
            )}

            {userEmail && localCount > 0 && (
              <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-emerald-500/25 bg-emerald-50/70 px-3 py-2 dark:bg-emerald-500/10">
                <span className="text-[12px] text-emerald-800 dark:text-emerald-300">
                  检测到本地有 {localCount} 条待办可导入云端
                </span>
                <button
                  type="button"
                  disabled={migrating}
                  onClick={handleMigrate}
                  className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-md bg-emerald-600 px-2.5 text-[12px] font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  {migrating ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <UploadCloud className="h-3.5 w-3.5" />
                  )}
                  <span>导入</span>
                </button>
              </div>
            )}
          </div>

          {/* Supabase 连接配置表单 */}
          <form onSubmit={handleSave} className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-[13px] font-medium text-zinc-800 dark:text-[#d4d4d8]">
                Supabase 项目配置
              </h4>
              {isEnvLocked && (
                <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[11px] text-zinc-500 dark:bg-[#26262c] dark:text-[#8e8e93]">
                  已由环境变量注入
                </span>
              )}
            </div>

            <div>
              <label className="mb-1 block text-[12px] text-zinc-600 dark:text-[#a1a1aa]">
                Project URL
              </label>
              <input
                type="url"
                disabled={isEnvLocked}
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://xxxxxxxxxxxx.supabase.co"
                className="surface-muted w-full rounded-xl border border-soft px-3 py-2 text-[13px] text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-500/70 focus:outline-none disabled:opacity-60 dark:text-white dark:placeholder:text-slate-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-[12px] text-zinc-600 dark:text-[#a1a1aa]">
                Anon Public Key
              </label>
              <textarea
                rows={3}
                disabled={isEnvLocked}
                value={anonKey}
                onChange={(e) => setAnonKey(e.target.value)}
                placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
                className="surface-muted w-full resize-none rounded-xl border border-soft px-3 py-2 font-mono text-[12px] text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-500/70 focus:outline-none disabled:opacity-60 dark:text-white dark:placeholder:text-slate-500"
              />
            </div>

            {message && (
              <div
                className={`flex items-start gap-2 rounded-lg px-3 py-2 text-[12px] ${
                  message.type === 'ok'
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/12 dark:text-emerald-300'
                    : 'bg-rose-50 text-rose-700 dark:bg-rose-500/12 dark:text-rose-300'
                }`}
              >
                {message.type === 'ok' && (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                )}
                <span>{message.text}</span>
              </div>
            )}

            {!isEnvLocked && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={testing || !url.trim() || !anonKey.trim()}
                    onClick={handleTest}
                    className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-200 px-3 text-[12px] font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 dark:border-[#303038] dark:text-[#d4d4d8] dark:hover:bg-[#27272e]"
                  >
                    {testing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>测试连接</span>
                  </button>

                  {config.source === 'storage' && (
                    <button
                      type="button"
                      onClick={async () => {
                        await onDisconnect();
                        setMessage({ type: 'ok', text: '已断开云端配置，切回本地模式。' });
                      }}
                      className="inline-flex h-8 cursor-pointer items-center rounded-lg px-2.5 text-[12px] text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/12"
                    >
                      断开连接
                    </button>
                  )}
                </div>

                <button
                  type="submit"
                  className="inline-flex h-8 cursor-pointer items-center rounded-lg bg-emerald-600 px-4 text-[12px] font-medium text-white hover:bg-emerald-500 dark:bg-[#1d4431] dark:text-[#c7f2da] dark:ring-1 dark:ring-[#2d6d4d]"
                >
                  保存配置
                </button>
              </div>
            )}
          </form>

          {/* 退出登录 */}
          {userEmail && (
            <div className="border-t border-zinc-200/80 pt-3 dark:border-[#2a2a30]">
              <button
                type="button"
                disabled={signingOut}
                onClick={async () => {
                  setSigningOut(true);
                  setMessage(null);
                  try {
                    await onSignOut();
                    onClose();
                  } catch (err) {
                    setMessage({
                      type: 'err',
                      text: err instanceof Error ? err.message : '退出登录失败，请稍后重试',
                    });
                  } finally {
                    setSigningOut(false);
                  }
                }}
                className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-zinc-200 text-[13px] font-medium text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-50 dark:border-[#303038] dark:text-[#d4d4d8] dark:hover:bg-[#27272e]"
              >
                {signingOut ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <LogOut className="h-4 w-4" />
                )}
                <span>{signingOut ? '正在退出...' : '退出当前账号'}</span>
              </button>
            </div>
          )}

          {/* 时间段通知提醒 */}
          <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/80 p-3.5 dark:border-[#2b2b32] dark:bg-[#151518]">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Bell className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  <p className="text-[13px] font-semibold text-zinc-900 dark:text-[#ececef]">
                    时间段通知提醒
                  </p>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                      notificationPermission === 'granted'
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : notificationPermission === 'denied'
                          ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                          : notificationPermission === 'default'
                            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            : 'bg-zinc-200/80 text-zinc-600 dark:bg-[#25252c] dark:text-[#a1a1aa]'
                    }`}
                  >
                    {notificationPermission === 'granted'
                      ? '已开启'
                      : notificationPermission === 'denied'
                        ? '已拒绝'
                        : notificationPermission === 'default'
                          ? '未授权'
                          : '暂不支持'}
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-zinc-500 dark:text-[#8e8e93]">
                  {isNativeAndroid
                    ? 'Android 客户端支持后台与锁屏准点提醒；如被省电策略拦截，请允许应用「通知」与「闹钟与提醒」。'
                    : 'PC 网页版 / PWA 在保持窗口打开或最小化时可准点弹出系统通知与应用内提醒横幅。'}
                </p>
              </div>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              {notificationPermission !== 'granted' &&
                notificationPermission !== 'unsupported' &&
                notificationPermission !== 'denied' &&
                onRequestNotificationPermission && (
                  <button
                    type="button"
                    onClick={() => void onRequestNotificationPermission()}
                    className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-[12px] font-medium text-white hover:bg-emerald-500"
                  >
                    <Bell className="h-3.5 w-3.5" />
                    <span>开启通知权限</span>
                  </button>
                )}

              {onSendTestNotification && (
                <button
                  type="button"
                  onClick={() => void onSendTestNotification()}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-[12px] font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-[#303038] dark:bg-[#1d1d22] dark:text-[#d4d4d8] dark:hover:bg-[#27272e]"
                >
                  <Bell className="h-3.5 w-3.5" />
                  <span>发送测试通知</span>
                </button>
              )}
            </div>
          </div>

          {/* 应用版本与远程升级 */}
          <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/80 p-3.5 dark:border-[#2b2b32] dark:bg-[#151518]">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <p className="text-[13px] font-semibold text-zinc-900 dark:text-[#ececef]">
                    应用版本与远程升级
                  </p>
                  <span className="rounded bg-zinc-200/80 px-1.5 py-0.5 text-[10px] font-medium text-zinc-600 dark:bg-[#25252c] dark:text-[#a1a1aa]">
                    {isNativeAndroid ? 'Android 客户端' : 'Web / PWA'}
                  </span>
                </div>
                <p className="mt-0.5 font-mono text-[12px] text-zinc-500 dark:text-[#8e8e93]">
                  当前版本：v{CURRENT_APP_VERSION} (Build {CURRENT_APP_VERSION_CODE})
                </p>
              </div>

              <button
                type="button"
                disabled={checkingUpdate}
                onClick={onCheckUpdate}
                className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-[12px] font-medium text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-50 dark:border-[#303038] dark:bg-[#1d1d22] dark:text-[#d4d4d8] dark:hover:bg-[#27272e]"
              >
                {checkingUpdate ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                <span>检查更新</span>
              </button>
            </div>

            {isNativeAndroid && availableUpdate ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenUpdate();
                }}
                className="mt-2.5 flex w-full cursor-pointer items-center justify-between rounded-lg border border-emerald-500/35 bg-emerald-50 px-3 py-2 text-left text-[12px] font-medium text-emerald-800 transition-colors hover:bg-emerald-100/80 dark:border-emerald-500/30 dark:bg-[#1d4431]/70 dark:text-[#c7f2da] dark:hover:bg-[#23533b]"
              >
                <span className="flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  发现新版本 v{availableUpdate.version} · 点击升级
                </span>
                <span className="text-[11px] opacity-80">前往下载</span>
              </button>
            ) : !isNativeAndroid && pwaNeedRefresh && onApplyPwaUpdate ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onApplyPwaUpdate();
                }}
                className="mt-2.5 flex w-full cursor-pointer items-center justify-between rounded-lg border border-emerald-500/35 bg-emerald-50 px-3 py-2 text-left text-[12px] font-medium text-emerald-800 transition-colors hover:bg-emerald-100/80 dark:border-emerald-500/30 dark:bg-[#1d4431]/70 dark:text-[#c7f2da] dark:hover:bg-[#23533b]"
              >
                <span className="flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  网页版已就绪 · 点击刷新更新
                </span>
                <span className="text-[11px] opacity-80">立即刷新</span>
              </button>
            ) : (
              updateMessage && (
                <p className="mt-2 text-[12px] text-zinc-500 dark:text-[#8e8e93]">
                  {updateMessage}
                </p>
              )
            )}
          </div>

          {/* 简短引导 */}
          <div className="rounded-lg border border-zinc-200/60 bg-zinc-50/50 p-3 text-[12px] leading-relaxed text-zinc-500 dark:border-[#26262c] dark:bg-[#151518] dark:text-[#8e8e93]">
            <p className="font-medium text-zinc-700 dark:text-[#c4c4cc]">如何获取免费云端配置？</p>
            <ol className="mt-1 list-inside list-decimal space-y-0.5">
              <li>在 Supabase 创建免费项目，在 SQL Editor 运行 <code className="rounded bg-zinc-200/70 px-1 dark:bg-[#26262c]">supabase/schema.sql</code></li>
              <li>在 Project Settings → API 复制 URL 和 anon public key 粘贴到上方</li>
              <li>PC 端打开网页/PWA、手机端安装 APK 后登录同一账号即可实时同步</li>
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}
