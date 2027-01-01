import { ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { formatMonthTitle } from '../lib/dateUtils';

interface CalendarToolbarProps {
  year: number;
  month: number;
  monthTotal: number;
  monthCompleted: number;
  isCloudSynced: boolean;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onGoToday: () => void;
  onRefresh: () => void;
}

export function CalendarToolbar({
  year,
  month,
  monthTotal,
  monthCompleted,
  isCloudSynced,
  onPrevMonth,
  onNextMonth,
  onGoToday,
  onRefresh,
}: CalendarToolbarProps) {
  return (
    <div className="flex shrink-0 items-center justify-between gap-3 border-b border-zinc-200/80 bg-white px-3 py-2.5 sm:px-5 dark:border-[#2a2a2f] dark:bg-[#141416]">
      {/* 左侧：年月 + 前后切换 + 今天 */}
      <div className="flex items-center gap-1.5 sm:gap-2">
        <h2 className="min-w-[92px] text-[16px] font-semibold tracking-tight text-zinc-900 sm:min-w-[106px] sm:text-[17px] dark:text-[#ececef]">
          {formatMonthTitle(year, month)}
        </h2>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={onPrevMonth}
            aria-label="上个月"
            title="上个月"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-[#9c9ca4] dark:hover:bg-[#232328] dark:hover:text-[#ececef]"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onNextMonth}
            aria-label="下个月"
            title="下个月"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-[#9c9ca4] dark:hover:bg-[#232328] dark:hover:text-[#ececef]"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={onGoToday}
          className="ml-1 inline-flex h-7 cursor-pointer items-center rounded-md border border-zinc-200 bg-white px-2.5 text-[12px] font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-[#303036] dark:bg-[#1e1e22] dark:text-[#d4d4d8] dark:hover:bg-[#27272d]"
        >
          今天
        </button>
      </div>

      {/* 右侧：本月进度 + 刷新 */}
      <div className="flex items-center gap-2 text-[12px] text-zinc-500 dark:text-[#8e8e93]">
        <span className="tabular-nums">
          <span className="hidden sm:inline">本月 </span>
          <strong className="font-medium text-zinc-700 dark:text-[#d4d4d8]">{monthTotal}</strong>
          <span className="mx-1">项</span>
          <span className="hidden sm:inline">· 已完成 </span>
          <span className="sm:hidden">/ </span>
          <strong className="font-medium text-emerald-600 dark:text-emerald-400">
            {monthCompleted}
          </strong>
        </span>

        {isCloudSynced && (
          <button
            type="button"
            onClick={onRefresh}
            aria-label="立即同步刷新"
            title="立即同步刷新"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-800 dark:text-[#8e8e93] dark:hover:bg-[#232328] dark:hover:text-[#ececef]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
