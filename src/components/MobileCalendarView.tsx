import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ArrowRight,
  Bell,
  CalendarCheck,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  GripVertical,
  Plus,
  Repeat,
  StickyNote,
  Target,
  X,
} from 'lucide-react';
import {
  COLOR_META,
  PRIORITY_META,
  type CalendarTodoInstance,
  type TodoPriority,
} from '../types/todo';
import {
  addDays,
  addMonths,
  formatDayHeading,
  formatMonthTitle,
  getMonthGridDays,
  getNextMondayKey,
  getWeekStripDays,
  parseDateKey,
  WEEKDAY_HEADERS_SHORT,
  type CalendarDay,
} from '../lib/dateUtils';
import { formatRepeatSummary } from '../lib/recurrence';
import { formatReminderLabel, formatTimeRange, isTimeSlotActiveNow } from '../lib/timeSlot';
import { QuickAddBar } from './QuickAddBar';

interface MobileCalendarViewProps {
  days: CalendarDay[];
  year: number;
  month: number;
  todayKey: string;
  selectedDate: string;
  selectedItems: CalendarTodoInstance[];
  weekInstancesByDate: Map<string, CalendarTodoInstance[]>;
  activeTab: 'today' | 'month' | 'goal';
  onTabChange: (tab: 'today' | 'month' | 'goal') => void;
  goalPanel?: ReactNode;
  goalNetIncome?: number | null;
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

const LONG_PRESS_MS = 260;
const LONG_PRESS_MOVE_SLOP = 8;
const WEEK_NAV_DWELL_MS = 500;
const PICK_DATE_ACTION = 'pick-date';
const EMPTY_INSTANCES: CalendarTodoInstance[] = [];
const EMPTY_DAYS: CalendarDay[] = [];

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

function formatShortMD(dateKey: string): string {
  const d = parseDateKey(dateKey);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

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
  goalPanel,
  goalNetIncome = null,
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
    startX: number;
    startY: number;
  } | null>(null);
  const [hoverDropDate, setHoverDropDate] = useState<string | null>(null);
  const [hoverPickDate, setHoverPickDate] = useState(false);
  const [hoverWeekNav, setHoverWeekNav] = useState<'prev' | 'next' | null>(null);
  const [dragWeekOffset, setDragWeekOffset] = useState(0);
  const [pickDateModal, setPickDateModal] = useState<{
    instance: CalendarTodoInstance;
    viewYear: number;
    viewMonth: number;
  } | null>(null);

  const ghostRef = useRef<HTMLDivElement | null>(null);
  const isDraggingRef = useRef(false);
  const activeDragRef = useRef<{ instance: CalendarTodoInstance; pointerId: number } | null>(null);
  const pendingLongPressRef = useRef<{
    instance: CalendarTodoInstance;
    pointerId: number;
    startX: number;
    startY: number;
    curX: number;
    curY: number;
    timer: number;
  } | null>(null);
  const suppressNextClickRef = useRef(false);
  const hoverDropDateRef = useRef<string | null>(null);
  const hoverPickDateRef = useRef(false);
  const weekNavHoverRef = useRef<'prev' | 'next' | null>(null);
  const weekNavTimerRef = useRef<number | null>(null);
  const gestureListenersAttachedRef = useRef(false);
  const detachGestureListenersRef = useRef<() => void>(() => {});
  const onMoveTodoRef = useRef(onMoveTodo);
  onMoveTodoRef.current = onMoveTodo;

  const vibrate = useCallback((ms: number) => {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  }, []);

  const clearPendingLongPress = useCallback(() => {
    if (pendingLongPressRef.current) {
      window.clearTimeout(pendingLongPressRef.current.timer);
      pendingLongPressRef.current = null;
    }
    if (!isDraggingRef.current) {
      detachGestureListenersRef.current();
    }
  }, []);

  const clearWeekNavTimer = useCallback(() => {
    if (weekNavTimerRef.current !== null) {
      window.clearTimeout(weekNavTimerRef.current);
      weekNavTimerRef.current = null;
    }
    weekNavHoverRef.current = null;
    setHoverWeekNav(null);
  }, []);

  const clampGhostPos = useCallback((clientX: number, clientY: number) => {
    const maxW = typeof window !== 'undefined' ? window.innerWidth : 390;
    const maxH = typeof window !== 'undefined' ? window.innerHeight : 844;
    const x = Math.min(Math.max(12, Math.round(clientX - 104)), Math.max(12, maxW - 220));
    const y = Math.min(Math.max(12, Math.round(clientY - 76)), Math.max(12, maxH - 96));
    return { x, y };
  }, []);

  const updateGhostPosition = useCallback(
    (clientX: number, clientY: number) => {
      if (!ghostRef.current) return;
      const { x, y } = clampGhostPos(clientX, clientY);
      ghostRef.current.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    },
    [clampGhostPos]
  );

  const probeElement = useCallback((clientX: number, clientY: number): HTMLElement | null => {
    const direct = document.elementFromPoint(clientX, clientY) as HTMLElement | null;
    if (
      direct?.closest('[data-drop-date], [data-drop-action="pick-date"], [data-drop-week-nav]')
    ) {
      return direct;
    }
    // 向上略微偏移探测，补偿拇指遮挡导致瞄准顶部周历偏下的情况
    if (clientY > 24) {
      const above = document.elementFromPoint(clientX, clientY - 22) as HTMLElement | null;
      if (
        above?.closest('[data-drop-date], [data-drop-action="pick-date"], [data-drop-week-nav]')
      ) {
        return above;
      }
    }
    return direct;
  }, []);

  const updateHoverTarget = useCallback(
    (clientX: number, clientY: number) => {
      const el = probeElement(clientX, clientY);
      const isPick = Boolean(el?.closest(`[data-drop-action="${PICK_DATE_ACTION}"]`));
      const nextDropDate = isPick
        ? null
        : (el?.closest<HTMLElement>('[data-drop-date]')?.dataset.dropDate ?? null);

      const changedDate = nextDropDate !== hoverDropDateRef.current;
      const changedPick = isPick !== hoverPickDateRef.current;

      if (changedPick) {
        hoverPickDateRef.current = isPick;
        setHoverPickDate(isPick);
      }
      if (changedDate) {
        hoverDropDateRef.current = nextDropDate;
        setHoverDropDate(nextDropDate);
      }
      if (
        (changedPick && isPick) ||
        (changedDate &&
          nextDropDate &&
          nextDropDate !== activeDragRef.current?.instance.occurrenceDate)
      ) {
        vibrate(6);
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
          }, WEEK_NAV_DWELL_MS);
        }
      }
    },
    [probeElement, clearWeekNavTimer, vibrate]
  );

  const finishDrag = useCallback(
    (commit: boolean) => {
      if (pendingLongPressRef.current) {
        window.clearTimeout(pendingLongPressRef.current.timer);
        pendingLongPressRef.current = null;
      }
      const active = activeDragRef.current;
      if (!active) {
        detachGestureListenersRef.current();
        return;
      }

      const targetDate = hoverDropDateRef.current;
      const openPicker = hoverPickDateRef.current;

      isDraggingRef.current = false;
      activeDragRef.current = null;
      hoverDropDateRef.current = null;
      hoverPickDateRef.current = false;
      clearWeekNavTimer();
      detachGestureListenersRef.current();
      setHoverDropDate(null);
      setHoverPickDate(false);
      setTouchDrag(null);
      setDragWeekOffset(0);

      if (!commit) return;

      if (openPicker) {
        const d = parseDateKey(active.instance.occurrenceDate);
        setPickDateModal({
          instance: active.instance,
          viewYear: d.getFullYear(),
          viewMonth: d.getMonth(),
        });
      } else if (targetDate && targetDate !== active.instance.occurrenceDate) {
        onMoveTodoRef.current(active.instance, targetDate);
      }
    },
    [clearWeekNavTimer]
  );

  const startDragNow = useCallback(
    (instance: CalendarTodoInstance, pointerId: number, clientX: number, clientY: number) => {
      if (pendingLongPressRef.current) {
        window.clearTimeout(pendingLongPressRef.current.timer);
        pendingLongPressRef.current = null;
      }
      isDraggingRef.current = true;
      suppressNextClickRef.current = true;
      activeDragRef.current = { instance, pointerId };
      hoverDropDateRef.current = null;
      hoverPickDateRef.current = false;
      setHoverDropDate(null);
      setHoverPickDate(false);
      setDragWeekOffset(0);
      setTouchDrag({ instance, pointerId, startX: clientX, startY: clientY });
      vibrate(18);
      window.requestAnimationFrame(() => {
        updateGhostPosition(clientX, clientY);
        updateHoverTarget(clientX, clientY);
      });
    },
    [vibrate, updateGhostPosition, updateHoverTarget]
  );

  // 按需挂载全局手势监听器：平时 0 个常驻 non-passive touchmove，恢复 Android 120Hz 原生合成滚动与零闲置内存
  const gestureHandlersRef = useRef<{
    pointerMove: (e: PointerEvent) => void;
    touchMove: (e: TouchEvent) => void;
    pointerUp: (e: PointerEvent) => void;
    pointerCancel: (e: PointerEvent) => void;
    touchEnd: () => void;
    touchCancel: () => void;
  }>({
    pointerMove: () => {},
    touchMove: () => {},
    pointerUp: () => {},
    pointerCancel: () => {},
    touchEnd: () => {},
    touchCancel: () => {},
  });

  gestureHandlersRef.current = {
    pointerMove: (e: PointerEvent) => {
      const pending = pendingLongPressRef.current;
      if (pending && e.pointerId === pending.pointerId) {
        pending.curX = e.clientX;
        pending.curY = e.clientY;
        const dist = Math.hypot(e.clientX - pending.startX, e.clientY - pending.startY);
        if (dist > LONG_PRESS_MOVE_SLOP) {
          clearPendingLongPress();
        }
        return;
      }

      const active = activeDragRef.current;
      if (active && e.pointerId === active.pointerId) {
        e.preventDefault();
        updateGhostPosition(e.clientX, e.clientY);
        updateHoverTarget(e.clientX, e.clientY);
      }
    },
    touchMove: (e: TouchEvent) => {
      if (isDraggingRef.current) {
        e.preventDefault();
      }
    },
    pointerUp: (e: PointerEvent) => {
      if (pendingLongPressRef.current && e.pointerId === pendingLongPressRef.current.pointerId) {
        clearPendingLongPress();
      }
      if (activeDragRef.current && e.pointerId === activeDragRef.current.pointerId) {
        finishDrag(true);
      }
    },
    pointerCancel: (e: PointerEvent) => {
      if (pendingLongPressRef.current && e.pointerId === pendingLongPressRef.current.pointerId) {
        clearPendingLongPress();
      }
      if (activeDragRef.current && e.pointerId === activeDragRef.current.pointerId) {
        finishDrag(false);
      }
    },
    touchEnd: () => {
      if (pendingLongPressRef.current) {
        clearPendingLongPress();
      }
      if (activeDragRef.current) {
        finishDrag(true);
      }
    },
    touchCancel: () => {
      if (pendingLongPressRef.current) {
        clearPendingLongPress();
      }
      if (activeDragRef.current) {
        finishDrag(false);
      }
    },
  };

  const stableListenerWrappersRef = useRef<{
    pointerMove: (e: PointerEvent) => void;
    touchMove: (e: TouchEvent) => void;
    pointerUp: (e: PointerEvent) => void;
    pointerCancel: (e: PointerEvent) => void;
    touchEnd: () => void;
    touchCancel: () => void;
  } | null>(null);

  if (stableListenerWrappersRef.current === null) {
    stableListenerWrappersRef.current = {
      pointerMove: (e) => gestureHandlersRef.current.pointerMove(e),
      touchMove: (e) => gestureHandlersRef.current.touchMove(e),
      pointerUp: (e) => gestureHandlersRef.current.pointerUp(e),
      pointerCancel: (e) => gestureHandlersRef.current.pointerCancel(e),
      touchEnd: () => gestureHandlersRef.current.touchEnd(),
      touchCancel: () => gestureHandlersRef.current.touchCancel(),
    };
  }

  const detachGestureListeners = useCallback(() => {
    if (!gestureListenersAttachedRef.current || !stableListenerWrappersRef.current) return;
    const w = stableListenerWrappersRef.current;
    gestureListenersAttachedRef.current = false;
    window.removeEventListener('pointermove', w.pointerMove);
    window.removeEventListener('touchmove', w.touchMove);
    window.removeEventListener('pointerup', w.pointerUp);
    window.removeEventListener('pointercancel', w.pointerCancel);
    window.removeEventListener('touchend', w.touchEnd);
    window.removeEventListener('touchcancel', w.touchCancel);
  }, []);
  detachGestureListenersRef.current = detachGestureListeners;

  const attachGestureListeners = useCallback(() => {
    if (gestureListenersAttachedRef.current || !stableListenerWrappersRef.current) return;
    const w = stableListenerWrappersRef.current;
    gestureListenersAttachedRef.current = true;
    window.addEventListener('pointermove', w.pointerMove, { passive: false });
    window.addEventListener('touchmove', w.touchMove, { passive: false });
    window.addEventListener('pointerup', w.pointerUp);
    window.addEventListener('pointercancel', w.pointerCancel);
    window.addEventListener('touchend', w.touchEnd);
    window.addEventListener('touchcancel', w.touchCancel);
  }, []);

  useEffect(() => {
    return () => {
      if (pendingLongPressRef.current) {
        window.clearTimeout(pendingLongPressRef.current.timer);
        pendingLongPressRef.current = null;
      }
      if (weekNavTimerRef.current !== null) {
        window.clearTimeout(weekNavTimerRef.current);
        weekNavTimerRef.current = null;
      }
      detachGestureListeners();
    };
  }, [detachGestureListeners]);

  const handleCardPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    instance: CalendarTodoInstance
  ) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if ((e.target as HTMLElement).closest('button')) return;

    suppressNextClickRef.current = false;
    if (pendingLongPressRef.current) {
      window.clearTimeout(pendingLongPressRef.current.timer);
      pendingLongPressRef.current = null;
    }

    attachGestureListeners();
    const startX = e.clientX;
    const startY = e.clientY;
    const pointerId = e.pointerId;
    const timer = window.setTimeout(() => {
      const pending = pendingLongPressRef.current;
      if (!pending || pending.pointerId !== pointerId) return;
      startDragNow(instance, pointerId, pending.curX, pending.curY);
    }, LONG_PRESS_MS);

    pendingLongPressRef.current = {
      instance,
      pointerId,
      startX,
      startY,
      curX: startX,
      curY: startY,
      timer,
    };
  };

  const handleCardClick = (instance: CalendarTodoInstance) => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    onEditTodo(instance);
  };

  const handleDragHandlePointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    instance: CalendarTodoInstance
  ) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    e.preventDefault();
    attachGestureListeners();
    startDragNow(instance, e.pointerId, e.clientX, e.clientY);
  };

  const displayedWeekAnchor = useMemo(
    () => (dragWeekOffset === 0 ? selectedDate : addDays(selectedDate, dragWeekOffset)),
    [selectedDate, dragWeekOffset]
  );

  const weekDays = useMemo(
    () => getWeekStripDays(displayedWeekAnchor, todayKey),
    [displayedWeekAnchor, todayKey]
  );

  const selectedDateObj = useMemo(() => parseDateKey(displayedWeekAnchor), [displayedWeekAnchor]);

  // 底部快捷投放栏目标（周五/周六/周日等任意星期都绝不出现重复日期）
  const quickDropTargets = useMemo(() => {
    const tomorrow = addDays(selectedDate, 1);
    const dayAfter = addDays(selectedDate, 2);
    const rawNextMonday = getNextMondayKey(selectedDate);
    const isDuplicate = rawNextMonday === tomorrow || rawNextMonday === dayAfter;
    const thirdKey = isDuplicate ? addDays(selectedDate, 7) : rawNextMonday;
    const thirdLabel = isDuplicate ? '下周今天' : '下周一';
    return [
      { key: tomorrow, label: '明天', sub: formatShortMD(tomorrow) },
      { key: dayAfter, label: '后天', sub: formatShortMD(dayAfter) },
      { key: thirdKey, label: thirdLabel, sub: formatShortMD(thirdKey) },
    ];
  }, [selectedDate]);

  // 自选日期弹窗网格
  const pickDateGrid = useMemo(() => {
    if (!pickDateModal) return EMPTY_DAYS;
    return getMonthGridDays(pickDateModal.viewYear, pickDateModal.viewMonth, todayKey);
  }, [pickDateModal, todayKey]);

  const completedCount = selectedItems.filter((item) => item.completed).length;
  const dayPct =
    selectedItems.length > 0 ? Math.round((completedCount / selectedItems.length) * 100) : 0;
  const monthPct = monthTotal > 0 ? Math.round((monthCompleted / monthTotal) * 100) : 0;
  const rowCount = Math.ceil(days.length / 7);
  const isSelectedToday = selectedDate === todayKey;

  const ghostBadgeText = useMemo(() => {
    if (!touchDrag) return '';
    if (hoverPickDate) return '→ 自选日期';
    if (hoverDropDate && hoverDropDate !== touchDrag.instance.occurrenceDate) {
      return `→ 移至 ${formatDayHeading(hoverDropDate)}`;
    }
    return '拖到上方日期或下方快捷区';
  }, [touchDrag, hoverPickDate, hoverDropDate]);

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
                const items = weekInstancesByDate.get(day.dateKey) ?? EMPTY_INSTANCES;
                const isSelected = day.dateKey === selectedDate;
                const isDropHover =
                  touchDrag !== null &&
                  !hoverPickDate &&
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
                        ? 'scale-[1.06] bg-emerald-500/25 ring-2 ring-emerald-500 dark:bg-emerald-500/30'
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
                const timeRangeText = formatTimeRange(todo.startTime, todo.endTime);
                const isActiveNow =
                  !completed &&
                  isTimeSlotActiveNow(instance.occurrenceDate, todo.startTime, todo.endTime);

                return (
                  <div
                    key={instance.instanceKey}
                    role="button"
                    tabIndex={0}
                    onPointerDown={(e) => handleCardPointerDown(e, instance)}
                    onContextMenu={(e) => e.preventDefault()}
                    onClick={() => handleCardClick(instance)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onEditTodo(instance);
                      }
                    }}
                    className={`flex cursor-pointer select-none items-start gap-2 rounded-2xl border py-3 pl-3.5 pr-2 shadow-xs transition-all [-webkit-touch-callout:none] active:scale-[0.99] focus:outline-none focus:ring-2 focus:ring-emerald-500/40 ${
                      completed ? meta.pillCompletedClass : meta.pillClass
                    } ${isBeingTouchDragged ? 'scale-[0.97] opacity-35' : ''}`}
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

                      {(timeRangeText || todo.priority !== 'none' || isRecurring) && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          {timeRangeText && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-black/6 px-1.5 py-0.5 text-[10px] font-semibold leading-none tabular-nums dark:bg-white/[0.09]">
                              <Clock className="h-2.5 w-2.5 shrink-0" />
                              <span>{timeRangeText}</span>
                            </span>
                          )}
                          {todo.startTime && todo.reminderMinutes !== null && (
                            <span className="inline-flex items-center gap-0.5 rounded-md bg-black/5 px-1.5 py-0.5 text-[10px] font-medium leading-none dark:bg-white/[0.08]">
                              <Bell className="h-2.5 w-2.5 shrink-0" />
                              <span>{formatReminderLabel(todo.reminderMinutes)}</span>
                            </span>
                          )}
                          {isActiveNow && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-emerald-700 dark:text-emerald-300">
                              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                              进行中
                            </span>
                          )}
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
                      title="按住拖动即可改期（也可长按卡片任意处拖动）"
                      onClick={(e) => e.stopPropagation()}
                      onPointerDown={(e) => handleDragHandlePointerDown(e, instance)}
                      className="flex h-10 w-10 shrink-0 cursor-grab touch-none select-none items-center justify-center rounded-xl opacity-55 transition-opacity active:cursor-grabbing active:bg-black/5 active:opacity-100 dark:active:bg-white/[0.08]"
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
      ) : activeTab === 'month' ? (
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
                const items = instancesByDate.get(day.dateKey) ?? EMPTY_INSTANCES;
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
      ) : (
        /* ==================== TAB 3：赚钱目标 ==================== */
        <div
          key="tab-goal"
          className="animate-fade-in flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          {goalPanel}
        </div>
      )}

      {/* ==================== 移动端拖拽跟随浮层（帧 1 精确落位 + 边缘防裁切 + 目标气泡） ==================== */}
      {touchDrag && (() => {
        const initPos = clampGhostPos(touchDrag.startX, touchDrag.startY);
        return (
          <div
            ref={ghostRef}
            aria-hidden="true"
            style={{
              transform: `translate3d(${initPos.x}px, ${initPos.y}px, 0)`,
            }}
            className="pointer-events-none fixed left-0 top-0 z-50 w-52"
          >
            <div className="mb-1.5 inline-flex max-w-full items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-semibold text-white shadow-lg">
              <ArrowRight className="h-3 w-3 shrink-0" />
              <span className="truncate">{ghostBadgeText}</span>
            </div>
            <div
              className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-[13px] font-semibold shadow-2xl ${
                (COLOR_META[touchDrag.instance.todo.color] ?? COLOR_META.emerald).pillClass
              }`}
            >
              <GripVertical className="h-3.5 w-3.5 shrink-0 opacity-75" />
              <span className="truncate">{touchDrag.instance.todo.title}</span>
            </div>
          </div>
        );
      })()}

      {/* ==================== 拖拽时覆盖底栏的拇指快捷投放区（零布局抖动） ==================== */}
      {touchDrag && (
        <div
          role="region"
          aria-label="快捷改期投放区"
          className="surface-panel animate-fade-in fixed inset-x-0 bottom-0 z-40 border-t border-emerald-500/35 px-3 pt-2.5 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] shadow-[0_-12px_40px_-10px_rgba(0,0,0,0.45)]"
        >
          <div className="grid grid-cols-4 gap-2">
            {quickDropTargets.map((target) => {
              const isHover = !hoverPickDate && hoverDropDate === target.key;
              return (
                <div
                  key={target.key}
                  data-drop-date={target.key}
                  className={`flex h-16 flex-col items-center justify-center rounded-2xl border text-center transition-all ${
                    isHover
                      ? 'scale-[1.04] border-emerald-500 bg-emerald-500/25 text-emerald-700 ring-2 ring-emerald-500 dark:text-emerald-200'
                      : 'surface-muted border-soft text-zinc-700 dark:text-slate-200'
                  }`}
                >
                  <span className="text-[12px] font-bold leading-tight">{target.label}</span>
                  <span className="mt-0.5 text-[11px] font-medium tabular-nums opacity-75">
                    {target.sub}
                  </span>
                </div>
              );
            })}

            <div
              data-drop-action={PICK_DATE_ACTION}
              className={`flex h-16 flex-col items-center justify-center gap-0.5 rounded-2xl border text-center transition-all ${
                hoverPickDate
                  ? 'scale-[1.04] border-emerald-500 bg-emerald-500/25 text-emerald-700 ring-2 ring-emerald-500 dark:text-emerald-200'
                  : 'surface-muted border-soft text-emerald-700 dark:text-emerald-300'
              }`}
            >
              <CalendarDays className="h-4.5 w-4.5" />
              <span className="text-[12px] font-bold leading-tight">选日期</span>
            </div>
          </div>
        </div>
      )}

      {/* ==================== 「选日期」迷你月历底部弹层 ==================== */}
      {pickDateModal && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60"
          onClick={() => setPickDateModal(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="选择目标日期"
            onClick={(e) => e.stopPropagation()}
            className="surface-elevated animate-modal-in w-full max-w-md rounded-t-3xl border px-4 pt-3.5 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] shadow-2xl"
          >
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-[15px] font-bold text-zinc-900 dark:text-white">移至指定日期</h3>
                <p className="truncate text-[12px] text-zinc-500 dark:text-slate-400">
                  {pickDateModal.instance.todo.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPickDateModal(null)}
                aria-label="关闭"
                className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-zinc-500 hover:bg-black/5 dark:text-slate-400 dark:hover:bg-white/[0.08]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mb-2 flex items-center justify-between">
              <span className="text-[14px] font-bold text-zinc-800 dark:text-slate-100">
                {formatMonthTitle(pickDateModal.viewYear, pickDateModal.viewMonth)}
              </span>
              <div className="inline-flex items-center gap-0.5 rounded-lg border border-soft p-0.5">
                <button
                  type="button"
                  aria-label="上个月"
                  onClick={() =>
                    setPickDateModal((prev) => {
                      if (!prev) return null;
                      const next = addMonths(prev.viewYear, prev.viewMonth, -1);
                      return { ...prev, viewYear: next.year, viewMonth: next.month };
                    })
                  }
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-zinc-600 active:bg-black/5 dark:text-slate-300 dark:active:bg-white/[0.08]"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="下个月"
                  onClick={() =>
                    setPickDateModal((prev) => {
                      if (!prev) return null;
                      const next = addMonths(prev.viewYear, prev.viewMonth, 1);
                      return { ...prev, viewYear: next.year, viewMonth: next.month };
                    })
                  }
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-zinc-600 active:bg-black/5 dark:text-slate-300 dark:active:bg-white/[0.08]"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="mb-1 grid grid-cols-7 text-center text-[11px] font-medium text-zinc-400 dark:text-slate-500">
              {WEEKDAY_HEADERS_SHORT.map((w) => (
                <div key={w} className="py-1">
                  {w}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {pickDateGrid.map((day) => {
                const isSource = day.dateKey === pickDateModal.instance.occurrenceDate;
                return (
                  <button
                    key={day.dateKey}
                    type="button"
                    disabled={isSource}
                    onClick={() => {
                      const target = day.dateKey;
                      const inst = pickDateModal.instance;
                      setPickDateModal(null);
                      onMoveTodo(inst, target);
                    }}
                    className={`flex h-10 cursor-pointer items-center justify-center rounded-xl text-[13px] font-semibold tabular-nums transition-colors ${
                      isSource
                        ? 'cursor-not-allowed bg-emerald-500/20 text-emerald-700 ring-1 ring-emerald-500/50 dark:text-emerald-200'
                        : day.isToday
                          ? 'bg-emerald-500/12 text-emerald-600 active:bg-emerald-500/25 dark:text-emerald-300'
                          : day.isCurrentMonth
                            ? 'text-zinc-800 active:bg-black/10 dark:text-slate-100 dark:active:bg-white/[0.12]'
                            : 'text-zinc-400/70 active:bg-black/5 dark:text-slate-600'
                    }`}
                  >
                    {day.dayNumber}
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
        className="surface-panel shrink-0 border-t px-2 pt-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom,0px))]"
      >
        <div className="grid grid-cols-4 items-center gap-1">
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

          <button
            type="button"
            onClick={() => onTabChange('goal')}
            aria-current={activeTab === 'goal' ? 'page' : undefined}
            className={`relative flex cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl py-1 text-[11px] font-semibold ${
              activeTab === 'goal'
                ? 'text-emerald-600 dark:text-emerald-300'
                : 'text-zinc-500 dark:text-slate-400'
            }`}
          >
            <span className="relative inline-flex">
              <Target className="h-5 w-5" strokeWidth={activeTab === 'goal' ? 2.4 : 1.9} />
              {goalNetIncome !== null && (
                <span
                  aria-hidden="true"
                  className={`absolute -right-1 -top-0.5 h-2 w-2 rounded-full ring-1 ring-white dark:ring-zinc-900 ${
                    goalNetIncome < 0 ? 'bg-rose-500' : 'bg-emerald-500'
                  }`}
                />
              )}
            </span>
            <span>目标</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenCreateModal(selectedDate)}
            aria-label="新建待办"
            className="mx-auto inline-flex h-10 w-full max-w-[82px] cursor-pointer items-center justify-center gap-1 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 px-2.5 text-[12px] font-bold text-white shadow-[0_6px_16px_-4px_rgba(16,185,129,0.65)] transition-transform active:scale-95"
          >
            <Plus className="h-4 w-4 shrink-0" strokeWidth={2.8} />
            <span>新建</span>
          </button>
        </div>
      </nav>
    </div>
  );
});
