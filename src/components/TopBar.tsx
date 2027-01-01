import {
  CalendarCheck2,
  Cloud,
  CloudAlert,
  CloudOff,
  Loader2,
  Moon,
  Plus,
  Settings2,
  Sun,
} from 'lucide-react';
import type { SyncStatus } from '../types/todo';

interface TopBarProps {
  syncStatus: SyncStatus;
  userEmail?: string | null;
  isDark: boolean;
  hasUpdate?: boolean;
  onToggleTheme: () => void;
  onOpenAdd: () => void;
  onOpenSettings: () => void;
}

const SYNC_BADGE_MAP: Record<
  SyncStatus,
  { label: string; className: string }
> = {
  local: {
    label: '本地模式',
    className:
      'text-amber-700 bg-amber-50 border-amber-200/80 hover:bg-amber-100/80 dark:text-amber-300/90 dark:bg-amber-500/10 dark:border-amber-500/25 dark:hover:bg-amber-500/15',
  },
  syncing: {
    label: '同步中',
    className:
      'text-sky-700 bg-sky-50 border-sky-200/80 hover:bg-sky-100/80 dark:text-sky-300 dark:bg-sky-500/10 dark:border-sky-500/25 dark:hover:bg-sky-500/15',
  },
  synced: {
    label: '已同步',
    className:
      'text-emerald-700 bg-emerald-50 border-emerald-200/80 hover:bg-emerald-100/80 dark:text-emerald-300/90 dark:bg-emerald-500/10 dark:border-emerald-500/25 dark:hover:bg-emerald-500/15',
  },
  offline: {
    label: '离线',
    className:
      'text-zinc-600 bg-zinc-100 border-zinc-200 hover:bg-zinc-200/70 dark:text-zinc-300 dark:bg-zinc-700/40 dark:border-zinc-600/60 dark:hover:bg-zinc-700/60',
  },
  error: {
    label: '同步异常',
    className:
      'text-rose-700 bg-rose-50 border-rose-200 hover:bg-rose-100/80 dark:text-rose-300 dark:bg-rose-500/10 dark:border-rose-500/25 dark:hover:bg-rose-500/15',
  },
};

export function TopBar({
  syncStatus,
  userEmail,
  isDark,
  hasUpdate = false,
  onToggleTheme,
  onOpenAdd,
  onOpenSettings,
}: TopBarProps) {
  const badge = SYNC_BADGE_MAP[syncStatus];

  const renderSyncIcon = () => {
    switch (syncStatus) {
      case 'syncing':
        return <Loader2 className="h-3.5 w-3.5 animate-spin" />;
      case 'synced':
        return <Cloud className="h-3.5 w-3.5" />;
      case 'offline':
        return <CloudOff className="h-3.5 w-3.5" />;
      case 'error':
        return <CloudAlert className="h-3.5 w-3.5" />;
      case 'local':
      default:
        return <CloudOff className="h-3.5 w-3.5" />;
    }
  };

  return (
    <header className="safe-top shrink-0 border-b border-zinc-200/90 bg-zinc-50/90 backdrop-blur dark:border-[#2a2a2f] dark:bg-[#1b1b1e]/95">
      <div className="flex h-13 items-center justify-between px-3 sm:px-5">
        {/* 左侧：品牌标识 + 标题 + 同步状态 */}
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-600/12 text-emerald-600 dark:bg-emerald-500/18 dark:text-emerald-400">
            <CalendarCheck2 className="h-4 w-4" strokeWidth={2.2} />
          </div>
          <h1 className="truncate text-[15px] font-semibold tracking-tight text-zinc-900 dark:text-[#ececef]">
            待办清单
          </h1>
          <button
            type="button"
            onClick={onOpenSettings}
            title={userEmail ? `已登录：${userEmail}（点击管理云同步）` : '点击配置云端实时同步'}
            className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors ${badge.className}`}
          >
            {renderSyncIcon()}
            <span className="hidden xs:inline sm:inline">{badge.label}</span>
          </button>
        </div>

        {/* 右侧：新增 + 主题切换 + 设置 */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onOpenAdd}
            aria-label="添加待办"
            title="添加待办"
            className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-md bg-emerald-600 px-2.5 text-[13px] font-medium text-white shadow-xs transition-colors hover:bg-emerald-500 active:scale-[0.98] sm:px-3 dark:bg-[#1d4431] dark:text-[#c7f2da] dark:ring-1 dark:ring-[#2d6d4d] dark:hover:bg-[#24563e]"
          >
            <Plus className="h-4 w-4" strokeWidth={2.3} />
            <span className="hidden sm:inline">添加待办</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? '切换到浅色模式' : '切换到深色模式'}
            title={isDark ? '切换到浅色模式' : '切换到深色模式'}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-transparent text-zinc-600 transition-colors hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-[#9c9ca4] dark:hover:bg-[#27272c] dark:hover:text-[#ececef]"
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label={hasUpdate ? '账号与云同步设置（有新版本可用）' : '账号与云同步设置'}
            title={hasUpdate ? '账号与云同步设置（发现新版本）' : '账号与云同步设置'}
            className="relative inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-transparent text-zinc-600 transition-colors hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-[#9c9ca4] dark:hover:bg-[#27272c] dark:hover:text-[#ececef]"
          >
            <Settings2 className="h-4 w-4" />
            {hasUpdate && (
              <span
                aria-hidden="true"
                className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-zinc-50 dark:ring-[#1b1b1e]"
              />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
