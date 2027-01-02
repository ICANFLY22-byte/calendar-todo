import { memo, useEffect, useRef, useState } from 'react';
import {
  CalendarCheck2,
  CalendarDays,
  Check,
  Cloud,
  CloudAlert,
  CloudOff,
  Loader2,
  Palette,
  PanelLeft,
  Plus,
  RefreshCw,
  Settings2,
  Target,
} from 'lucide-react';
import type { SyncStatus } from '../types/todo';
import { formatCurrency, toCents } from '../lib/incomeGoal';
import { THEME_SKIN_ORDER, THEME_SKINS, type ThemeSkin } from '../hooks/useTheme';

interface TopBarProps {
  syncStatus: SyncStatus;
  userEmail?: string | null;
  skin: ThemeSkin;
  sidebarOpen: boolean;
  hasUpdate?: boolean;
  isCloudSynced?: boolean;
  activeSection?: 'calendar' | 'goal';
  goalNetIncome?: number | null;
  onSectionChange?: (section: 'calendar' | 'goal') => void;
  onRefresh?: () => void;
  onSelectSkin: (skin: ThemeSkin) => void;
  onToggleSidebar: () => void;
  onOpenAdd: () => void;
  onOpenSettings: () => void;
}

const SYNC_BADGE_MAP: Record<SyncStatus, { label: string; className: string }> = {
  local: {
    label: '本地模式',
    className:
      'text-amber-700 bg-amber-500/12 border-amber-500/25 hover:bg-amber-500/18 dark:text-amber-300',
  },
  syncing: {
    label: '同步中',
    className:
      'text-sky-700 bg-sky-500/12 border-sky-500/25 hover:bg-sky-500/18 dark:text-sky-300',
  },
  synced: {
    label: '已同步',
    className:
      'text-emerald-700 bg-emerald-500/12 border-emerald-500/25 hover:bg-emerald-500/18 dark:text-emerald-300',
  },
  offline: {
    label: '离线',
    className:
      'text-zinc-600 bg-zinc-500/12 border-zinc-500/25 hover:bg-zinc-500/18 dark:text-slate-300',
  },
  error: {
    label: '同步异常',
    className:
      'text-rose-700 bg-rose-500/12 border-rose-500/25 hover:bg-rose-500/18 dark:text-rose-300',
  },
};

export const TopBar = memo(function TopBar({
  syncStatus,
  userEmail,
  skin,
  sidebarOpen,
  hasUpdate = false,
  isCloudSynced = false,
  activeSection = 'calendar',
  goalNetIncome = null,
  onSectionChange,
  onRefresh,
  onSelectSkin,
  onToggleSidebar,
  onOpenAdd,
  onOpenSettings,
}: TopBarProps) {
  const [skinMenuOpen, setSkinMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const badge = SYNC_BADGE_MAP[syncStatus];

  useEffect(() => {
    if (!skinMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setSkinMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSkinMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [skinMenuOpen]);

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
    <header className="surface-panel safe-top relative z-30 shrink-0 border-b">
      <div className="flex h-14 items-center justify-between px-3 sm:px-4">
        {/* 左侧：侧边栏开关 + 品牌标识 + 同步状态 */}
        <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label={sidebarOpen ? '收起侧边栏' : '展开侧边栏'}
            title={sidebarOpen ? '收起侧边栏' : '展开侧边栏'}
            className={`hidden h-8 w-8 cursor-pointer items-center justify-center rounded-lg border transition-colors ${
              activeSection === 'calendar' ? 'lg:inline-flex' : ''
            } ${
              sidebarOpen
                ? 'border-emerald-500/30 bg-emerald-500/12 text-emerald-600 dark:text-emerald-300'
                : 'border-transparent text-zinc-500 hover:bg-black/5 hover:text-zinc-900 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-slate-100'
            }`}
          >
            <PanelLeft className="h-4 w-4" />
          </button>

          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 text-white shadow-[0_4px_14px_-2px_rgba(16,185,129,0.45)]">
            <CalendarCheck2 className="h-4 w-4" strokeWidth={2.4} />
          </div>

          <h1 className="truncate text-[15px] font-bold tracking-tight text-zinc-900 dark:text-slate-100">
            待办清单
          </h1>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label={`同步状态：${badge.label}，点击管理云同步`}
            title={userEmail ? `已登录：${userEmail}（点击管理云同步）` : '点击配置云端实时同步'}
            className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors ${badge.className}`}
          >
            {renderSyncIcon()}
            <span className="inline">{badge.label}</span>
          </button>
        </div>

        {/* 中部（桌面端）：日历 / 赚钱目标 分段切换 */}
        {onSectionChange && (
          <nav
            aria-label="主功能切换"
            className="surface-muted hidden shrink-0 items-center gap-0.5 rounded-xl border border-soft p-0.5 md:inline-flex"
          >
            <button
              type="button"
              onClick={() => onSectionChange('calendar')}
              aria-current={activeSection === 'calendar' ? 'page' : undefined}
              className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[10px] px-3 text-[12px] font-semibold transition-all ${
                activeSection === 'calendar'
                  ? 'bg-white text-zinc-900 shadow-xs dark:bg-white/[0.12] dark:text-white'
                  : 'text-zinc-500 hover:text-zinc-800 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              <CalendarDays className="h-3.5 w-3.5" />
              <span>日历</span>
            </button>
            <button
              type="button"
              onClick={() => onSectionChange('goal')}
              aria-current={activeSection === 'goal' ? 'page' : undefined}
              className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[10px] px-3 text-[12px] font-semibold transition-all ${
                activeSection === 'goal'
                  ? 'bg-white text-zinc-900 shadow-xs dark:bg-white/[0.12] dark:text-white'
                  : 'text-zinc-500 hover:text-zinc-800 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              <Target className="h-3.5 w-3.5" />
              <span>赚钱目标</span>
              {goalNetIncome !== null && (
                <span
                  data-testid="topbar-goal-pill"
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none tabular-nums ${
                    toCents(goalNetIncome) < 0
                      ? 'bg-rose-500/15 text-rose-600 dark:bg-rose-500/25 dark:text-rose-300'
                      : 'bg-emerald-500/15 text-emerald-700 dark:bg-emerald-500/25 dark:text-emerald-300'
                  }`}
                >
                  {formatCurrency(goalNetIncome, { showPlus: true, compact: true })}
                </span>
              )}
            </button>
          </nav>
        )}

        {/* 右侧：新增 + 移动端刷新 + 主题皮肤选择器 + 设置 */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {isCloudSynced && onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              aria-label="立即同步刷新"
              title="立即同步刷新"
              className="inline-flex h-8.5 w-8.5 cursor-pointer items-center justify-center rounded-xl border border-soft bg-white/40 text-zinc-600 transition-colors hover:bg-black/5 hover:text-emerald-600 md:hidden dark:bg-white/[0.04] dark:text-slate-300 dark:hover:bg-white/[0.08] dark:hover:text-emerald-300"
            >
              <RefreshCw className={`h-4 w-4 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
            </button>
          )}

          {activeSection === 'calendar' && (
            <button
              type="button"
              onClick={onOpenAdd}
              aria-label="添加待办"
              title="添加待办"
              className="hidden h-8.5 cursor-pointer items-center gap-1 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-3.5 text-[13px] font-semibold text-white shadow-[0_4px_14px_-3px_rgba(16,185,129,0.55)] transition-all hover:brightness-105 active:scale-[0.97] md:inline-flex"
            >
              <Plus className="h-4 w-4" strokeWidth={2.6} />
              <span>添加待办</span>
            </button>
          )}

          {/* 皮肤切换下拉菜单 */}
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setSkinMenuOpen((v) => !v)}
              aria-label="切换皮肤主题"
              aria-haspopup="menu"
              aria-expanded={skinMenuOpen}
              title={`皮肤主题：${THEME_SKINS[skin].label}`}
              className={`inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-xl border px-2 text-[12px] font-medium transition-colors ${
                skinMenuOpen
                  ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                  : 'border-soft bg-white/40 text-zinc-600 hover:bg-black/5 hover:text-zinc-900 dark:bg-white/[0.04] dark:text-slate-300 dark:hover:bg-white/[0.08] dark:hover:text-white'
              }`}
            >
              <Palette className="h-4 w-4" />
              <span className="hidden md:inline">{THEME_SKINS[skin].label}</span>
            </button>

            {skinMenuOpen && (
              <div
                role="menu"
                aria-label="界面皮肤"
                className="surface-elevated animate-fade-in absolute right-0 mt-2 w-56 rounded-2xl border p-2 shadow-2xl"
              >
                <p className="px-2 pb-1.5 pt-1 text-[11px] font-semibold text-zinc-500 dark:text-slate-400">
                  界面皮肤
                </p>
                <div className="space-y-1">
                  {THEME_SKIN_ORDER.map((skinId) => {
                    const meta = THEME_SKINS[skinId];
                    const active = skin === skinId;
                    return (
                      <button
                        key={skinId}
                        type="button"
                        role="menuitemradio"
                        aria-checked={active}
                        onClick={() => {
                          onSelectSkin(skinId);
                          setSkinMenuOpen(false);
                        }}
                        className={`flex w-full cursor-pointer items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition-colors ${
                          active
                            ? 'border-emerald-500/40 bg-emerald-500/10 text-zinc-900 dark:text-white'
                            : 'border-transparent text-zinc-700 hover:bg-black/5 dark:text-slate-300 dark:hover:bg-white/[0.06]'
                        }`}
                      >
                        <span
                          className={`h-6 w-6 shrink-0 rounded-lg border border-black/10 shadow-inner dark:border-white/15 ${meta.previewClass}`}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-[12px] font-semibold leading-tight">{meta.label}</p>
                          <p className="truncate text-[10px] text-zinc-500 dark:text-slate-400">
                            {meta.description}
                          </p>
                        </div>
                        {active && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-500" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label={hasUpdate ? '账号与云同步设置（有新版本可用）' : '账号与云同步设置'}
            title={hasUpdate ? '账号与云同步设置（发现新版本）' : '账号与云同步设置'}
            className="relative inline-flex h-8.5 w-8.5 cursor-pointer items-center justify-center rounded-xl border border-soft bg-white/40 text-zinc-600 transition-colors hover:bg-black/5 hover:text-zinc-900 dark:bg-white/[0.04] dark:text-slate-300 dark:hover:bg-white/[0.08] dark:hover:text-white"
          >
            <Settings2 className="h-4 w-4" />
            {hasUpdate && (
              <span
                aria-hidden="true"
                className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]"
              />
            )}
          </button>
        </div>
      </div>
    </header>
  );
});
