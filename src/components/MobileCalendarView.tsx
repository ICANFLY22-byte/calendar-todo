import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarCheck,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  GripVertical,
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
  parseDateKey,
  WEEKDAY_HEADERS_SHORT,
  type CalendarDay,
} from '../lib/dateUtils';
import { formatRepeatSummary } from '../lib/recurrence';
import { QuickAddBar } from './QuickAddBar';

interface MobileCalendarViewProps {
  days: CalendarDay[];
  year: number;
  month: number;
  todayKey: string;
  selectedDate: string;
  selectedItems: CalendarTodoInstance[];
  weekInstancesByDate: Map<string, CalendarTodoInstance[]>;
  activeTab: 'today' | 'month';
  onTabChange: (tab: 'today' | 'month') => void;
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
  onMoveTodo: (instance: CalendarTodoInstance, targetDate: string) => void;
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
  selectedItems,
  weekInstancesByDate,
  activeTab,
  onTabChange,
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
  onMoveTodo,
}: MobileCalendarViewProps) {
  const [touchDrag, setTouchDrag] = useState<{
    instance: CalendarTodoInstance;
    pointerId: number;
  } | null>(null);
  const [hoverDropDate, setHoverDropDate] = useState<string | null>(null);
  const [hoverWeekNav, setHoverWeekNav] = useState<'prev' | 'next' | null>(null);
  const [dragWeekOffset, setDragWeekOffset] = useState(0);

  const ghostRef = useRef<HTMLDivElement | null>(null);
  const hoverDropDateRef = useRef<string | null>(null);
  const weekNavHoverRef = useRef<'prev' | 'next' | null>(null);
  const weekNavTimerRef = useRef<number | null>(null);

  const clearWeekNavTimer = () => {
    if (weekNavTimerRef.current !== null) {
      window.clearTimeout(weekNavTimerRef.current);
      weekNavTimerRef.current = null;
    }
    weekNavHoverRef.current = null;
    setHoverWeekNav(null);
  };

  useEffect(() => {
    return () => {
      if (weekNavTimerRef.current !== null) {
        window.clearTimeout(weekNavTimerRef.current);
      }
    };
  }, []);

  const displayedWeekAnchor = useMemo(
    () => (dragWeekOffset === 0 ? selectedDate : addDays(selectedDate, dragWeekOffset)),
    [selectedDate, dragWeekOffset]
  );

  const weekDays = useMemo(
    () => getWeekStripDays(displayedWeekAnchor, todayKey),
    [displayedWeekAnchor, todayKey]
  );

  const selectedDateObj = useMemo(() => parseDateKey(displayedWeekAnchor), [displayedWeekAnchor]);

  const updateGhostPosition = (clientX: number, clientY: number) => {
    if (!ghostRef.current) return;
    ghostRef.current.style.transform = `translate3d(${Math.round(clientX - 96)}px, ${Math.round(clientY - 56)}px, 0)`;
  };

  const resetTouchDrag = () => {
    clearWeekNavTimer();
    hoverDropDateRef.current = null;
    setHoverDropDate(null);
    setTouchDrag(null);
    setDragWeekOffset(0);
  };

  const handleDragHandlePointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    instance: CalendarTodoInstance
  ) => {
    e.stopPropagation();
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // 忽略不支持 pointer capture 的环境
    }
    hoverDropDateRef.current = null;
    setHoverDropDate(null);
    setDragWeekOffset(0);
    setTouchDrag({ instance, pointerId: e.pointerId });
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(10);
    }
    window.requestAnimationFrame(() => updateGhostPosition(e.clientX, e.clientY));
  };

  const handleDragHandlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!touchDrag || e.pointerId !== touchDrag.pointerId) return;
    e.preventDefault();
    updateGhostPosition(e.clientX, e.clientY);

    const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
    const dropDayBtn = el?.closest<HTMLElement>('[data-drop-date]');
    const nextDropDate = dropDayBtn?.dataset.dropDate ?? null;

    if (nextDropDate !== hoverDropDateRef.current) {
      hoverDropDateRef.current = nextDropDate;
      setHoverDropDate(nextDropDate);
    }

    const navBtn = el?.closest<HTMLElement>('[data-drop-week-nav]');
    const nextNav =
      navBtn?.dataset.dropWeekNav === 'prev' || navBtn?.dataset.dropWeekNav === 'next'
        ? navBtn.dataset.dropWeekNav
        : null;

    if (nextNav !== weekNavHoverRef.current) {
      clearWeekNavTimer();
      if (nextNav) {
        weekNavHoverRef.current = nextNav;
        setHoverWeekNav(nextNav);
        weekNavTimerRef.current = window.setTimeout(() => {
          weekNavTimerRef.current = null;
          setDragWeekOffset((prev) => prev + (nextNav === 'prev' ? -7 : 7));
        }, 550);
      }
    }
  };

  const handleDragHandlePointerUp = (
    e: React.PointerEvent<HTMLButtonElement>,
    instance: CalendarTodoInstance
  ) => {
    if (!touchDrag || e.pointerId !== touchDrag.pointerId) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // 忽略已释放的 capture
    }
    const targetDate = hoverDropDateRef.current;
    resetTouchDrag();
    if (targetDate && targetDate !== instance.occurrenceDate) {
      onMoveTodo(instance, targetDate);
    }
  };

  const handleDragHandlePointerCancel = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!touchDrag || e.pointerId !== touchDrag.pointerId) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // 忽略已释放的 capture
    }
    resetTouchDrag();
  };
  const completedCount = selectedItems.filter((item) => item.completed).length;
  const dayPct =
    selectedItems.length > 0 ? Math.round((completedCount / selectedItems.length) * 100) : 0;
  const monthPct = monthTotal > 0 ? Math.round((monthCompleted / monthTotal) * 100) : 0;
  const rowCount = Math.ceil(days.length / 7);
  const isSelectedToday = selectedDate === todayKey;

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
            className={`inline-flex h-7.5 cursor-pointer items-center gap-1 rounded-lg px-2.5 text-[11px] font-medium transition-all ${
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
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* ==================== TAB 1：当日计划（宽敞专注视图） ==================== */}
      {activeTab === 'today' ? (
        <div
          key="tab-today"
          className="animate-fade-in flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          {/* 单行 7 天周历条 */}
          <div className="surface-card mx-3 mt-2.5 shrink-0 rounded-2xl border px-2 pb-2 pt-2 shadow-sm">
            <div className="mb-1.5 flex items-center justify-between px-1">
              <button
                type="button"
                onClick={() => onTabChange('month')}
                className="inline-flex cursor-pointer items-center gap-1 text-[13px] font-bold text-zinc-900 dark:text-white"
              >
                <span>
                  {formatMonthTitle(selectedDateObj.getFullYear(), selectedDateObj.getMonth())}
                </span>
                <ChevronRight className="h-3.5 w-3.5 text-zinc-400" />
              </button>

              <div className="inline-flex items-center gap-0.5 rounded-lg border border-soft bg-black/[0.02] p-0.5 dark:bg-white/[0.03]">
                <button
                  type="button"
                  data-drop-week-nav="prev"
                  onClick={() => onSelectDate(addDays(selectedDate, -7))}
                  aria-label="上一周"
                  className={`inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md transition-colors ${
                    hoverWeekNav === 'prev'
                      ? 'bg-emerald-500/20 text-emerald-600 ring-1 ring-emerald-500 dark:text-emerald-300'
                      : 'text-zinc-600 active:bg-black/5 dark:text-slate-300 dark:active:bg-white/[0.08]'
                  }`}
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={onGoToday}
                  className="inline-flex h-8 cursor-pointer items-center rounded-md px-2.5 text-[11px] font-semibold text-zinc-700 active:bg-black/5 dark:text-slate-200 dark:active:bg-white/[0.08]"
                >
                  今天
                </button>
                <button
                  type="button"
                  data-drop-week-nav="next"
                  onClick={() => onSelectDate(addDays(selectedDate, 7))}
                  aria-label="下一周"
                  className={`inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md transition-colors ${
                    hoverWeekNav === 'next'
                      ? 'bg-emerald-500/20 text-emerald-600 ring-1 ring-emerald-500 dark:text-emerald-300'
                      : 'text-zinc-600 active:bg-black/5 dark:text-slate-300 dark:active:bg-white/[0.08]'
                  }`}
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-0.5">
              {weekDays.map((day, idx) => {
                const items = weekInstancesByDate.get(day.dateKey) ?? [];
                const isSelected = day.dateKey === selectedDate;
                const isDropHover =
                  touchDrag !== null &&
                  hoverDropDate === day.dateKey &&
                  day.dateKey !== touchDrag.instance.occurrenceDate;
                const dots = items.slice(0, 3);

                return (
                  <button
                    key={day.dateKey}
                    type="button"
                    data-drop-date={day.dateKey}
                    onClick={() => onSelectDate(day.dateKey)}
                    className={`flex cursor-pointer flex-col items-center rounded-xl py-1.5 transition-all ${
                      isDropHover
                        ? 'scale-105 bg-emerald-500/25 ring-2 ring-emerald-500 dark:bg-emerald-500/30'
                        : isSelected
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

          {touchDrag && (
            <div className="animate-fade-in mx-3 mt-2 shrink-0 rounded-xl border border-emerald-500/35 bg-emerald-500/12 px-3 py-1.5 text-center text-[12px] font-semibold text-emerald-700 dark:text-emerald-200">
              {hoverDropDate && hoverDropDate !== touchDrag.instance.occurrenceDate
                ? `松手移至 ${formatDayHeading(hoverDropDate)}`
                : '拖到上方日期松手即可改期（悬停 ‹ › 切换周）'}
            </div>
          )}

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
                  {priorityFilter === 'all' ? '这一天还没有待办' : '当前筛选下暂无待办'}
                </p>
                <p className="mt-1 text-[12px] text-zinc-400 dark:text-slate-500">
                  {priorityFilter === 'all'
                    ? '在下方输入框快速记录，或点底部「+ 新建」添加详细计划'
                    : '下方快速添加将自动继承当前优先级筛选'}
                </p>
              </div>
            ) : (
              selectedItems.map((instance) => {
                const { todo, completed, isRecurring } = instance;
                const meta = COLOR_META[todo.color] ?? COLOR_META.emerald;
                const priorityMeta = PRIORITY_META[todo.priority] ?? PRIORITY_META.none;

                const isBeingTouchDragged =
                  touchDrag?.instance.instanceKey === instance.instanceKey;

                return (
                  <div
                    key={instance.instanceKey}
                    role="button"
                    tabIndex={0}
                    onClick={() => onEditTodo(instance)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onEditTodo(instance);
                      }
                    }}
                    className={`flex cursor-pointer items-start gap-2 rounded-2xl border px-3.5 py-3 shadow-xs transition-all active:scale-[0.99] focus:outline-none focus:ring-2 focus:ring-emerald-500/40 ${
                      completed ? meta.pillCompletedClass : meta.pillClass
                    } ${isBeingTouchDragged ? 'scale-[0.98] opacity-40' : ''}`}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleTodo(instance);
                      }}
                      aria-label={completed ? '标记为未完成' : '标记为已完成'}
                      className="-m-2 flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl p-2"
                    >
                      <span
                        className={`flex h-5.5 w-5.5 items-center justify-center rounded-[7px] border transition-colors ${
                          completed ? meta.checkFillClass : `${meta.checkBorderClass} bg-transparent`
                        }`}
                      >
                        {completed && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                      </span>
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

                    <button
                      type="button"
                      aria-label="拖动修改日期"
                      title="按住拖动到上方日期改期"
                      onClick={(e) => e.stopPropagation()}
                      onPointerDown={(e) => handleDragHandlePointerDown(e, instance)}
                      onPointerMove={handleDragHandlePointerMove}
                      onPointerUp={(e) => handleDragHandlePointerUp(e, instance)}
                      onPointerCancel={handleDragHandlePointerCancel}
                      className="flex h-9 w-8 shrink-0 cursor-grab touch-none select-none items-center justify-center rounded-xl opacity-50 transition-opacity active:cursor-grabbing active:bg-black/5 active:opacity-100 dark:active:bg-white/[0.08]"
                    >
                      <GripVertical className="h-4 w-4" />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          {/* 底部快速输入框（独立状态隔离，打字不重绘列表与周历） */}
          <QuickAddBar
            dateKey={selectedDate}
            placeholder={`快速添加 ${formatDayHeading(selectedDate)} 待办...`}
            ariaLabel="快速添加待办"
            variant="mobile"
            onSubmit={onQuickAdd}
          />
        </div>
      ) : (
        /* ==================== TAB 2：全屏月历视图（清爽一目了然） ==================== */
        <div
          key="tab-month"
          className="animate-fade-in flex min-h-0 flex-1 flex-col overflow-hidden"
        >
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
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-zinc-600 active:bg-black/5 dark:text-slate-300 dark:active:bg-white/[0.08]"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={onGoToday}
                  className="inline-flex h-8 cursor-pointer items-center rounded-lg px-2.5 text-[11px] font-semibold text-zinc-700 active:bg-black/5 dark:text-slate-200 dark:active:bg-white/[0.08]"
                >
                  今天
                </button>
                <button
                  type="button"
                  onClick={onNextMonth}
                  aria-label="下个月"
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-zinc-600 active:bg-black/5 dark:text-slate-300 dark:active:bg-white/[0.08]"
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
                      onTabChange('today');
                    }}
                    className={`cal-cell relative flex min-h-0 cursor-pointer flex-col overflow-hidden p-1 text-left transition-colors active:bg-black/5 dark:active:bg-white/[0.06] ${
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

      {/* ==================== 移动端拖拽跟随浮层 ==================== */}
      {touchDrag && (
        <div
          ref={ghostRef}
          aria-hidden="true"
          className={`pointer-events-none fixed left-0 top-0 z-50 flex w-48 items-center gap-2 rounded-xl border px-3 py-2 text-[13px] font-semibold shadow-2xl ${
            (COLOR_META[touchDrag.instance.todo.color] ?? COLOR_META.emerald).pillClass
          }`}
        >
          <GripVertical className="h-3.5 w-3.5 shrink-0 opacity-70" />
          <span className="truncate">{touchDrag.instance.todo.title}</span>
        </div>
      )}

      {/* ==================== 底部毛玻璃导航栏 ==================== */}
      <nav
        aria-label="移动端主导航"
        className="surface-panel shrink-0 border-t px-4 pt-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom,0px))]"
      >
        <div className="grid grid-cols-3 items-center gap-2">
          <button
            type="button"
            onClick={() => onTabChange('today')}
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
            onClick={() => onTabChange('month')}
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
