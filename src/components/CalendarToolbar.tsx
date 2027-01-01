import { memo, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import type { TodoPriority } from '../types/todo';
import { formatMonthTitle } from '../lib/dateUtils';

interface CalendarToolbarProps {
  year: number;
  month: number;
  monthTotal: number;
  monthCompleted: number;
  priorityFilter: 'all' | TodoPriority;
  onPriorityFilterChange: (value: 'all' | TodoPriority) => void;
  isCloudSynced: boolean;
  isDraggingTodo?: boolean;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onGoToday: () => void;
  onRefresh: () => void;
}

const FILTER_CHIPS: readonly {
  value: 'all' | TodoPriority;
  label: string;
  dotClass?: string;
  activeClass: string;
}[] = [
  {
    value: 'all',
    label: '全部',
    activeClass:
      'bg-zinc-900 text-white shadow-xs dark:bg-white/15 dark:text-white',
  },
  {
    value: 'high',
    label: '高',
    dotClass: 'bg-rose-500 dark:bg-rose-400',
    activeClass:
      'bg-rose-500/20 text-rose-700 ring-1 ring-rose-500/40 dark:text-rose-200',
  },
  {
    value: 'medium',
    label: '中',
    dotClass: 'bg-amber-500 dark:bg-amber-400',
    activeClass:
      'bg-amber-500/20 text-amber-800 ring-1 ring-amber-500/40 dark:text-amber-200',
  },
  {
    value: 'low',
    label: '低',
    dotClass: 'bg-sky-500 dark:bg-sky-400',
    activeClass:
      'bg-sky-500/20 text-sky-700 ring-1 ring-sky-500/40 dark:text-sky-200',
  },
];

export const CalendarToolbar = memo(function CalendarToolbar({
  year,
  month,
  monthTotal,
  monthCompleted,
  priorityFilter,
  onPriorityFilterChange,
  isCloudSynced,
  isDraggingTodo = false,
  onPrevMonth,
  onNextMonth,
  onGoToday,
  onRefresh,
}: CalendarToolbarProps) {
  const [hoverNav, setHoverNav] = useState<'prev' | 'next' | null>(null);
  const flipTimerRef = useRef<number | null>(null);

  const clearFlipTimer = () => {
    if (flipTimerRef.current !== null) {
      window.clearTimeout(flipTimerRef.current);
      flipTimerRef.current = null;
    }
    setHoverNav(null);
  };

  useEffect(() => {
    if (!isDraggingTodo) {
      clearFlipTimer();
    }
    return () => {
      if (flipTimerRef.current !== null) {
        window.clearTimeout(flipTimerRef.current);
        flipTimerRef.current = null;
      }
    };
  }, [isDraggingTodo]);

  const handleNavDragEnter = (dir: 'prev' | 'next') => {
    if (!isDraggingTodo || hoverNav === dir) return;
    clearFlipTimer();
    setHoverNav(dir);
    flipTimerRef.current = window.setTimeout(() => {
      flipTimerRef.current = null;
      if (dir === 'prev') {
        onPrevMonth();
      } else {
        onNextMonth();
      }
    }, 550);
  };

  return (
    <div className="flex shrink-0 items-center justify-between gap-2 px-3 pb-1 pt-3 sm:px-4">
      {/* 左侧：醒目年月 + 胶囊翻月控制 */}
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        <h2 className="whitespace-nowrap text-[18px] font-bold tracking-tight text-zinc-900 sm:text-[21px] dark:text-white">
          {formatMonthTitle(year, month)}
        </h2>

        <div className="surface-card inline-flex items-center rounded-xl border p-0.5 shadow-2xs">
          <button
            type="button"
            onClick={onPrevMonth}
            onDragEnter={(e) => {
              if (!isDraggingTodo) return;
              e.preventDefault();
              handleNavDragEnter('prev');
            }}
            onDragOver={(e) => {
              if (!isDraggingTodo) return;
              e.preventDefault();
            }}
            onDragLeave={() => {
              if (hoverNav === 'prev') clearFlipTimer();
            }}
            onDrop={(e) => {
              e.preventDefault();
              clearFlipTimer();
            }}
            aria-label="上个月"
            title="上个月（拖动任务悬停可翻页）"
            className={`inline-flex h-6.5 w-6.5 cursor-pointer items-center justify-center rounded-lg transition-colors ${
              hoverNav === 'prev'
                ? 'bg-emerald-500/20 text-emerald-600 ring-2 ring-emerald-500/70 dark:text-emerald-300'
                : 'text-zinc-600 hover:bg-black/5 hover:text-zinc-900 dark:text-slate-300 dark:hover:bg-white/[0.08] dark:hover:text-white'
            }`}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onGoToday}
            className="inline-flex h-6.5 cursor-pointer items-center rounded-lg px-2 text-[11px] font-semibold text-zinc-700 transition-colors hover:bg-black/5 hover:text-zinc-900 sm:px-2.5 sm:text-[12px] dark:text-slate-200 dark:hover:bg-white/[0.08]"
          >
            今天
          </button>
          <button
            type="button"
            onClick={onNextMonth}
            onDragEnter={(e) => {
              if (!isDraggingTodo) return;
              e.preventDefault();
              handleNavDragEnter('next');
            }}
            onDragOver={(e) => {
              if (!isDraggingTodo) return;
              e.preventDefault();
            }}
            onDragLeave={() => {
              if (hoverNav === 'next') clearFlipTimer();
            }}
            onDrop={(e) => {
              e.preventDefault();
              clearFlipTimer();
            }}
            aria-label="下个月"
            title="下个月（拖动任务悬停可翻页）"
            className={`inline-flex h-6.5 w-6.5 cursor-pointer items-center justify-center rounded-lg transition-colors ${
              hoverNav === 'next'
                ? 'bg-emerald-500/20 text-emerald-600 ring-2 ring-emerald-500/70 dark:text-emerald-300'
                : 'text-zinc-600 hover:bg-black/5 hover:text-zinc-900 dark:text-slate-300 dark:hover:bg-white/[0.08] dark:hover:text-white'
            }`}
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* 右侧：胶囊优先级筛选 + 进度 + 刷新 */}
      <div className="flex shrink-0 items-center gap-2">
        <div
          role="group"
          aria-label="按优先级筛选"
          className="surface-card inline-flex items-center gap-0.5 rounded-xl border p-0.5 shadow-2xs"
        >
          {FILTER_CHIPS.map((chip) => {
            const active = priorityFilter === chip.value;
            return (
              <button
                key={chip.value}
                type="button"
                aria-pressed={active}
                onClick={() => onPriorityFilterChange(chip.value)}
                className={`inline-flex h-6.5 cursor-pointer items-center gap-1 rounded-lg px-2 text-[11px] font-medium transition-all sm:px-2.5 sm:text-[12px] ${
                  active
                    ? chip.activeClass
                    : 'text-zinc-500 hover:bg-black/5 hover:text-zinc-800 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-slate-200'
                }`}
              >
                {chip.dotClass && (
                  <span className={`h-1.5 w-1.5 rounded-full ${chip.dotClass}`} />
                )}
                <span>{chip.label}</span>
              </button>
            );
          })}
        </div>

        <span className="hidden text-[12px] tabular-nums text-zinc-500 md:inline lg:hidden dark:text-slate-400">
          {monthCompleted}/{monthTotal}
        </span>

        {isCloudSynced && (
          <button
            type="button"
            onClick={onRefresh}
            aria-label="立即同步刷新"
            title="立即同步刷新"
            className="surface-card hidden h-7.5 w-7.5 cursor-pointer items-center justify-center rounded-xl border text-zinc-500 transition-colors hover:text-emerald-600 sm:inline-flex dark:text-slate-400 dark:hover:text-emerald-300"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
});
