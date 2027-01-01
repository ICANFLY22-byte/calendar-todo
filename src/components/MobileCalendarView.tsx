import { memo, useMemo, useState, type FormEvent } from 'react';
import {
  CalendarCheck,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Plus,
  Repeat,
  StickyNote,
} from 'lucide-react';
import {
  COLOR_META,
  PRIORITY_META,
  type CalendarTodoInstance,
  type TodoPriority,
} from '../types/todo';
import {
  addDays,
  formatDayHeading,
  formatMonthTitle,
  getWeekStripDays,
  WEEKDAY_HEADERS_SHORT,
  type CalendarDay,
} from '../lib/dateUtils';
import { formatRepeatSummary } from '../lib/recurrence';

interface MobileCalendarViewProps {
  days: CalendarDay[];
  year: number;
  month: number;
  todayKey: string;
  selectedDate: string;
  monthTotal: number;
  monthCompleted: number;
  priorityFilter: 'all' | TodoPriority;
  instancesByDate: Map<string, CalendarTodoInstance[]>;
  onSelectDate: (dateKey: string) => void;
  onPriorityFilterChange: (value: 'all' | TodoPriority) => void;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onGoToday: () => void;
  onQuickAdd: (dateKey: string, title: string) => Promise<void>;
  onOpenCreateModal: (dateKey: string) => void;
  onEditTodo: (instance: CalendarTodoInstance) => void;
  onToggleTodo: (instance: CalendarTodoInstance) => void;
}

const MOBILE_FILTER_CHIPS: readonly {
  value: 'all' | TodoPriority;
  label: string;
  dotClass?: string;
  activeClass: string;
}[] = [
  {
    value: 'all',
    label: '全部',
    activeClass: 'bg-zinc-900 text-white dark:bg-white/16 dark:text-white',
  },
  {
    value: 'high',
    label: '高',
    dotClass: 'bg-rose-500 dark:bg-rose-400',
    activeClass: 'bg-rose-500/20 text-rose-700 ring-1 ring-rose-500/40 dark:text-rose-200',
  },
  {
    value: 'medium',
    label: '中',
    dotClass: 'bg-amber-500 dark:bg-amber-400',
    activeClass: 'bg-amber-500/20 text-amber-800 ring-1 ring-amber-500/40 dark:text-amber-200',
  },
  {
    value: 'low',
    label: '低',
    dotClass: 'bg-sky-500 dark:bg-sky-400',
    activeClass: 'bg-sky-500/20 text-sky-700 ring-1 ring-sky-500/40 dark:text-sky-200',
  },
];

export const MobileCalendarView = memo(function MobileCalendarView({
  days,
  year,
  month,
  todayKey,
  selectedDate,
  monthTotal,
  monthCompleted,
  priorityFilter,
  instancesByDate,
  onSelectDate,
  onPriorityFilterChange,
  onPrevMonth,
  onNextMonth,
  onGoToday,
  onQuickAdd,
  onOpenCreateModal,
  onEditTodo,
  onToggleTodo,
}: MobileCalendarViewProps) {
  const [activeTab, setActiveTab] = useState<'today' | 'month'>('today');
  const [quickTitle, setQuickTitle] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const weekDays = useMemo(
    () => getWeekStripDays(selectedDate, todayKey),
    [selectedDate, todayKey]
  );

  const selectedItems = instancesByDate.get(selectedDate) ?? [];
  const completedCount = selectedItems.filter((item) => item.completed).length;
  const dayPct =
    selectedItems.length > 0 ? Math.round((completedCount / selectedItems.length) * 100) : 0;
  const monthPct = monthTotal > 0 ? Math.round((monthCompleted / monthTotal) * 100) : 0;
  const rowCount = Math.ceil(days.length / 7);
  const isSelectedToday = selectedDate === todayKey;

  const handleQuickSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = quickTitle.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    setQuickTitle('');
    try {
      await onQuickAdd(selectedDate, trimmed);
    } catch {
      setQuickTitle(trimmed);
    } finally {
      setSubmitting(false);
    }
  };

  const renderFilterPills = () => (
    <div
      role="group"
      aria-label="按优先级筛选"
      className="surface-card inline-flex shrink-0 items-center gap-0.5 rounded-xl border p-0.5"
    >
      {MOBILE_FILTER_CHIPS.map((chip) => {
        const active = priorityFilter === chip.value;
        return (
          <button
            key={chip.value}
            type="button"
            aria-pressed={active}
            onClick={() => onPriorityFilterChange(chip.value)}
            className={`inline-flex h-6 cursor-pointer items-center gap-1 rounded-lg px-2 text-[11px] font-medium transition-all ${
              active
                ? chip.activeClass
                : 'text-zinc-500 active:bg-black/5 dark:text-slate-400 dark:active:bg-white/[0.06]'
            }`}
          >
            {chip.dotClass && <span className={`h-1.5 w-1.5 rounded-full ${chip.dotClass}`} />}
            <span>{chip.label}</span>
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:hidden">
      {/* ==================== TAB 1：当日计划（宽敞专注视图） ==================== */}
      {activeTab === 'today' ? (
        <div className="animate-fade-in flex min-h-0 flex-1 flex-col overflow-hidden">
          {/* 单行 7 天周历条 */}
          <div className="surface-card mx-3 mt-2.5 shrink-0 rounded-2xl border px-2 pb-2 pt-2 shadow-sm">
            <div className="mb-1.5 flex items-center justify-between px-1">
              <button
                type="button"
                onClick={() => setActiveTab('month')}
                className="inline-flex cursor-pointer items-center gap-1 text-[13px] font-bold text-zinc-900 dark:text-white"
              >
                <span>{formatMonthTitle(year, month)}</span>
                <ChevronRight className="h-3.5 w-3.5 text-zinc-400" />
              </button>

              <div className="inline-flex items-center gap-0.5 rounded-lg border border-soft bg-black/[0.02] p-0.5 dark:bg-white/[0.03]">
                <button
                  type="button"
                  onClick={() => onSelectDate(addDays(selectedDate, -7))}
                  aria-label="上一周"
                  className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-zinc-600 active:bg-black/5 dark:text-slate-300 dark:active:bg-white/[0.08]"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onGoToday}
                  className="inline-flex h-6 cursor-pointer items-center rounded-md px-2 text-[11px] font-semibold text-zinc-700 active:bg-black/5 dark:text-slate-200 dark:active:bg-white/[0.08]"
                >
                  今天
                </button>
                <button
                  type="button"
                  onClick={() => onSelectDate(addDays(selectedDate, 7))}
                  aria-label="下一周"
                  className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-zinc-600 active:bg-black/5 dark:text-slate-300 dark:active:bg-white/[0.08]"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-0.5">
              {weekDays.map((day, idx) => {
                const items = instancesByDate.get(day.dateKey) ?? [];
                const isSelected = day.dateKey === selectedDate;
                const dots = items.slice(0, 3);

                return (
                  <button
                    key={day.dateKey}
                    type="button"
                    onClick={() => onSelectDate(day.dateKey)}
                    className={`flex cursor-pointer flex-col items-center rounded-xl py-1.5 transition-all ${
                      isSelected
                        ? 'bg-emerald-500/16 ring-1 ring-emerald-500/55 dark:bg-emerald-500/22'
                        : 'active:bg-black/5 dark:active:bg-white/[0.06]'
                    }`}
                  >
                    <span
                      className={`text-[10px] font-medium ${
                        isSelected
                          ? 'text-emerald-700 dark:text-emerald-200'
                          : idx >= 5
                            ? 'text-zinc-400 dark:text-slate-500'
                            : 'text-zinc-500 dark:text-slate-400'
                      }`}
                    >
                      {WEEKDAY_HEADERS_SHORT[idx]}
                    </span>
                    <span
                      className={`mt-1 inline-flex h-6.5 w-6.5 items-center justify-center rounded-full text-[13px] font-semibold tabular-nums ${
                        day.isToday
                          ? 'bg-gradient-to-br from-emerald-400 to-teal-500 text-white shadow-[0_2px_8px_-1px_rgba(16,185,129,0.65)]'
                          : isSelected
                            ? 'text-emerald-800 dark:text-white'
                            : day.isCurrentMonth
                              ? 'text-zinc-800 dark:text-slate-200'
                              : 'text-zinc-400 dark:text-slate-500'
                      }`}
                    >
                      {day.dayNumber}
                    </span>
                    <div className="mt-1 flex h-1.5 items-center gap-0.5">
                      {dots.map((inst) => {
                        const meta = COLOR_META[inst.todo.color] ?? COLOR_META.emerald;
                        return (
                          <span
                            key={inst.instanceKey}
                            className={`h-1 w-1 rounded-full ${
                              inst.completed ? 'bg-zinc-400/50 dark:bg-slate-600' : meta.dotClass
                            }`}
                          />
                        );
                      })}
                      {items.length > 3 && (
                        <span className="h-1 w-1 rounded-full bg-zinc-400 dark:bg-slate-500" />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 当日标题 + 筛选 + 进度 */}
          <div className="shrink-0 px-3.5 pb-2 pt-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <h2 className="truncate text-[17px] font-bold tracking-tight text-zinc-900 dark:text-white">
                  {formatDayHeading(selectedDate)}
                </h2>
                {isSelectedToday && (
                  <span className="shrink-0 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                    今天
                  </span>
                )}
              </div>

              {renderFilterPills()}
            </div>

            {selectedItems.length > 0 && (
              <div className="mt-2.5 flex items-center gap-2">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400 transition-all duration-500"
                    style={{ width: `${dayPct}%` }}
                  />
                </div>
                <span className="shrink-0 text-[11px] font-semibold tabular-nums text-zinc-500 dark:text-slate-400">
                  已完成 {completedCount}/{selectedItems.length}
                </span>
              </div>
            )}
          </div>

          {/* 大屏舒适待办列表 */}
          <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-3 pb-3 thin-scroll">
            {selectedItems.length === 0 ? (
              <div className="surface-card flex h-52 flex-col items-center justify-center rounded-2xl border border-dashed px-6 text-center">
                <div className="mb-2.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/12 text-emerald-500">
                  <CalendarCheck className="h-6 w-6" />
                </div>
                <p className="text-[14px] font-semibold text-zinc-600 dark:text-slate-300">
                  这一天还没有待办
                </p>
                <p className="mt-1 text-[12px] text-zinc-400 dark:text-slate-500">
                  在下方输入框快速记录，或点底部「+ 新建」添加详细计划
                </p>
              </div>
            ) : (
              selectedItems.map((instance) => {
                const { todo, completed, isRecurring } = instance;
                const meta = COLOR_META[todo.color] ?? COLOR_META.emerald;
                const priorityMeta = PRIORITY_META[todo.priority] ?? PRIORITY_META.none;

                return (
                  <div
                    key={instance.instanceKey}
                    onClick={() => onEditTodo(instance)}
                    className={`flex cursor-pointer items-start gap-3 rounded-2xl border px-3.5 py-3 shadow-xs transition-all active:scale-[0.99] ${
                      completed ? meta.pillCompletedClass : meta.pillClass
                    }`}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleTodo(instance);
                      }}
                      aria-label={completed ? '标记为未完成' : '标记为已完成'}
                      className={`mt-0.5 flex h-5.5 w-5.5 shrink-0 cursor-pointer items-center justify-center rounded-[7px] border transition-colors ${
                        completed ? meta.checkFillClass : `${meta.checkBorderClass} bg-transparent`
                      }`}
                    >
                      {completed && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                    </button>

                    <div className="min-w-0 flex-1">
                      <p
                        className={`break-words text-[15px] font-semibold leading-snug ${
                          completed ? 'line-through opacity-70' : ''
                        }`}
                      >
                        {todo.title}
                      </p>

                      {(todo.priority !== 'none' || isRecurring) && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          {todo.priority !== 'none' && (
                            <span
                              className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-semibold leading-none ${priorityMeta.badgeClass}`}
                            >
                              {priorityMeta.label}优先
                            </span>
                          )}
                          {isRecurring && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-black/5 px-1.5 py-0.5 text-[10px] font-medium dark:bg-white/[0.08]">
                              <Repeat className="h-2.5 w-2.5 shrink-0" />
                              <span>
                                {formatRepeatSummary(
                                  todo.repeatType,
                                  todo.date,
                                  todo.repeatEndDate
                                )}
                              </span>
                            </span>
                          )}
                        </div>
                      )}

                      {todo.note && (
                        <p className="mt-1.5 line-clamp-2 flex items-start gap-1 text-[12px] leading-relaxed opacity-80">
                          <StickyNote className="mt-0.5 h-3 w-3 shrink-0" />
                          <span>{todo.note}</span>
                        </p>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* 底部快速输入框（紧贴导航栏上方，单手好打字） */}
          <form onSubmit={handleQuickSubmit} className="shrink-0 px-3 pb-2.5 pt-1">
            <div className="surface-card flex items-center gap-2 rounded-2xl border px-3.5 py-2 shadow-sm transition-colors focus-within:border-emerald-500/60">
              <input
                type="text"
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                placeholder={`快速添加 ${formatDayHeading(selectedDate)} 待办...`}
                className="min-w-0 flex-1 bg-transparent text-[14px] text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:text-white dark:placeholder:text-slate-500"
              />
              <button
                type="submit"
                disabled={!quickTitle.trim() || submitting}
                aria-label="快速添加待办"
                className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-teal-500 text-white shadow-sm transition-all disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Plus className="h-4 w-4" strokeWidth={2.5} />
              </button>
            </div>
          </form>
        </div>
      ) : (
        /* ==================== TAB 2：全屏月历视图（清爽一目了然） ==================== */
        <div className="animate-fade-in flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="shrink-0 space-y-2 px-3 pb-2 pt-2.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[19px] font-bold tracking-tight text-zinc-900 dark:text-white">
                {formatMonthTitle(year, month)}
              </h2>

              <div className="surface-card inline-flex items-center rounded-xl border p-0.5 shadow-2xs">
                <button
                  type="button"
                  onClick={onPrevMonth}
                  aria-label="上个月"
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-zinc-600 active:bg-black/5 dark:text-slate-300 dark:active:bg-white/[0.08]"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={onGoToday}
                  className="inline-flex h-7 cursor-pointer items-center rounded-lg px-2 text-[11px] font-semibold text-zinc-700 active:bg-black/5 dark:text-slate-200 dark:active:bg-white/[0.08]"
                >
                  今天
                </button>
                <button
                  type="button"
                  onClick={onNextMonth}
                  aria-label="下个月"
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-zinc-600 active:bg-black/5 dark:text-slate-300 dark:active:bg-white/[0.08]"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              {renderFilterPills()}
              <span className="shrink-0 text-[11px] font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                {monthCompleted}/{monthTotal} · {monthPct}%
              </span>
            </div>
          </div>

          {/* 铺满全屏的 7 列月历 */}
          <div className="surface-card mx-2.5 mb-2.5 flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border shadow-sm">
            <div className="grid shrink-0 grid-cols-7 border-b border-soft">
              {WEEKDAY_HEADERS_SHORT.map((label, idx) => (
                <div
                  key={label}
                  className={`py-2 text-center text-[11px] font-semibold ${
                    idx >= 5
                      ? 'bg-black/[0.02] text-zinc-400 dark:bg-white/[0.02] dark:text-slate-500'
                      : 'text-zinc-500 dark:text-slate-400'
                  }`}
                >
                  {label}
                </div>
              ))}
            </div>

            <div
              className="grid min-h-0 flex-1 grid-cols-7 overflow-y-auto thin-scroll"
              style={{
                gridTemplateRows: `repeat(${rowCount}, minmax(72px, 1fr))`,
              }}
            >
              {days.map((day, index) => {
                const items = instancesByDate.get(day.dateKey) ?? [];
                const preview = items.slice(0, 2);
                const overflow = items.length - preview.length;
                const isSelected = day.dateKey === selectedDate;
                const isLastColumn = (index + 1) % 7 === 0;
                const isLastRow = index >= (rowCount - 1) * 7;

                return (
                  <button
                    key={day.dateKey}
                    type="button"
                    onClick={() => {
                      onSelectDate(day.dateKey);
                      setActiveTab('today');
                    }}
                    className={`relative flex min-h-0 cursor-pointer flex-col overflow-hidden p-1 text-left transition-colors active:bg-black/5 dark:active:bg-white/[0.06] ${
                      isLastColumn ? '' : 'border-r border-soft'
                    } ${isLastRow ? '' : 'border-b border-soft'} ${
                      day.isToday
                        ? 'bg-emerald-500/[0.07]'
                        : !day.isCurrentMonth
                          ? 'bg-black/[0.02] dark:bg-black/20'
                          : day.isWeekend
                            ? 'bg-black/[0.015] dark:bg-white/[0.015]'
                            : ''
                    } ${isSelected ? 'ring-1 ring-inset ring-emerald-500/60' : ''}`}
                  >
                    <span
                      className={`mb-1 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1 text-[11px] font-semibold tabular-nums ${
                        day.isToday
                          ? 'bg-gradient-to-br from-emerald-400 to-teal-500 text-white shadow-2xs'
                          : day.isCurrentMonth
                            ? 'text-zinc-800 dark:text-slate-200'
                            : 'text-zinc-400/70 dark:text-slate-600'
                      }`}
                    >
                      {day.dayNumber}
                    </span>

                    <div className="flex w-full flex-col gap-0.5 overflow-hidden">
                      {preview.map((inst) => {
                        const meta = COLOR_META[inst.todo.color] ?? COLOR_META.emerald;
                        return (
                          <span
                            key={inst.instanceKey}
                            className={`block w-full truncate rounded-[3px] border px-1 py-[1px] text-[9px] font-medium leading-tight ${
                              inst.completed ? meta.pillCompletedClass : meta.pillClass
                            } ${inst.completed ? 'line-through opacity-70' : ''}`}
                          >
                            {inst.todo.title}
                          </span>
                        );
                      })}
                      {overflow > 0 && (
                        <span className="px-0.5 text-[9px] font-semibold text-zinc-500 dark:text-slate-400">
                          +{overflow}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ==================== 底部毛玻璃导航栏 ==================== */}
      <nav
        aria-label="移动端主导航"
        className="surface-panel safe-bottom shrink-0 border-t px-4 py-1.5"
      >
        <div className="grid grid-cols-3 items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('today')}
            aria-current={activeTab === 'today' ? 'page' : undefined}
            className={`flex cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl py-1 text-[11px] font-semibold ${
              activeTab === 'today'
                ? 'text-emerald-600 dark:text-emerald-300'
                : 'text-zinc-500 dark:text-slate-400'
            }`}
          >
            <CalendarCheck className="h-5 w-5" strokeWidth={activeTab === 'today' ? 2.4 : 1.9} />
            <span>当日计划</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenCreateModal(selectedDate)}
            aria-label="新建待办"
            className="mx-auto inline-flex h-10 cursor-pointer items-center justify-center gap-1 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 px-4 text-[13px] font-bold text-white shadow-[0_6px_16px_-4px_rgba(16,185,129,0.65)] transition-transform active:scale-95"
          >
            <Plus className="h-4 w-4" strokeWidth={2.8} />
            <span>新建</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('month')}
            aria-current={activeTab === 'month' ? 'page' : undefined}
            className={`flex cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl py-1 text-[11px] font-semibold ${
              activeTab === 'month'
                ? 'text-emerald-600 dark:text-emerald-300'
                : 'text-zinc-500 dark:text-slate-400'
            }`}
          >
            <CalendarDays className="h-5 w-5" strokeWidth={activeTab === 'month' ? 2.4 : 1.9} />
            <span>月历</span>
          </button>
        </div>
      </nav>
    </div>
  );
});
