import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Check, GripVertical, Plus, Repeat } from 'lucide-react';
import { COLOR_META, PRIORITY_META, type CalendarTodoInstance } from '../types/todo';
import { WEEKDAY_HEADERS, type CalendarDay } from '../lib/dateUtils';
import { formatRepeatSummary } from '../lib/recurrence';
import { formatReminderLabel, formatTimeRange } from '../lib/timeSlot';

interface DesktopCalendarGridProps {
  days: CalendarDay[];
  selectedDate: string;
  sidebarOpen: boolean;
  instancesByDate: Map<string, CalendarTodoInstance[]>;
  draggingInstance: CalendarTodoInstance | null;
  onDragStartTodo: (instance: CalendarTodoInstance) => void;
  onDragEndTodo: () => void;
  onMoveTodo: (instance: CalendarTodoInstance, targetDate: string) => void;
  onSelectDate: (dateKey: string) => void;
  onCellDoubleClick: (dateKey: string) => void;
  onEditTodo: (instance: CalendarTodoInstance) => void;
  onToggleTodo: (instance: CalendarTodoInstance) => void;
  onOpenDayDetail: (dateKey: string) => void;
}

interface DesktopDayCellProps {
  day: CalendarDay;
  items: CalendarTodoInstance[];
  isSelected: boolean;
  isDropTarget: boolean;
  sidebarOpen: boolean;
  draggingInstanceKey: string | null;
  isLastColumn: boolean;
  isLastRow: boolean;
  onCellClick: (dateKey: string) => void;
  onCellDoubleClick: (dateKey: string) => void;
  onDragOverCell: (dateKey: string, e: React.DragEvent<HTMLDivElement>) => void;
  onDragLeaveCell: (dateKey: string, e: React.DragEvent<HTMLDivElement>) => void;
  onDropCell: (dateKey: string, e: React.DragEvent<HTMLDivElement>) => void;
  onDragStartTodo: (instance: CalendarTodoInstance) => void;
  onDragEndTodo: () => void;
  onEditTodo: (instance: CalendarTodoInstance) => void;
  onToggleTodo: (instance: CalendarTodoInstance) => void;
  onOpenDayDetail: (dateKey: string) => void;
}

const MAX_VISIBLE_BARS = 3;
const EMPTY_INSTANCES: CalendarTodoInstance[] = [];

const DesktopDayCell = memo(function DesktopDayCell({
  day,
  items,
  isSelected,
  isDropTarget,
  sidebarOpen,
  draggingInstanceKey,
  isLastColumn,
  isLastRow,
  onCellClick,
  onCellDoubleClick,
  onDragOverCell,
  onDragLeaveCell,
  onDropCell,
  onDragStartTodo,
  onDragEndTodo,
  onEditTodo,
  onToggleTodo,
  onOpenDayDetail,
}: DesktopDayCellProps) {
  const visibleItems = items.length > MAX_VISIBLE_BARS ? items.slice(0, MAX_VISIBLE_BARS) : items;
  const overflowCount = items.length - visibleItems.length;

  return (
    <div
      data-cal-date={day.dateKey}
      onClick={() => onCellClick(day.dateKey)}
      onDoubleClick={() => onCellDoubleClick(day.dateKey)}
      onDragOver={(e) => onDragOverCell(day.dateKey, e)}
      onDragLeave={(e) => onDragLeaveCell(day.dateKey, e)}
      onDrop={(e) => onDropCell(day.dateKey, e)}
      className={`cal-cell group relative flex min-h-0 cursor-pointer flex-col p-1.5 transition-colors hover:bg-black/[0.025] dark:hover:bg-white/[0.035] ${
        isLastColumn ? '' : 'border-r border-soft'
      } ${isLastRow ? '' : 'border-b border-soft'} ${
        isDropTarget
          ? 'z-[2] bg-emerald-500/14 ring-2 ring-inset ring-emerald-500/75 dark:bg-emerald-500/18 dark:ring-emerald-400/75'
          : day.isToday
            ? 'bg-emerald-500/[0.06] dark:bg-emerald-500/[0.07]'
            : !day.isCurrentMonth
              ? 'bg-black/[0.02] dark:bg-black/20'
              : day.isWeekend
                ? 'bg-black/[0.015] dark:bg-white/[0.015]'
                : ''
      } ${
        !isDropTarget && isSelected && sidebarOpen
          ? 'z-[1] ring-1 ring-inset ring-emerald-500/50 dark:ring-emerald-400/45'
          : ''
      }`}
    >
      {day.isToday && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-emerald-400 via-teal-400 to-cyan-400"
        />
      )}

      <div className="mb-1 flex items-center justify-between px-0.5 pt-0.5">
        <div className="flex items-center gap-1.5">
          <span
            className={`inline-flex h-5.5 min-w-[22px] items-center justify-center rounded-full px-1 text-[12px] font-semibold tabular-nums transition-transform ${
              day.isToday
                ? 'bg-gradient-to-br from-emerald-400 to-teal-500 text-white shadow-[0_2px_10px_-2px_rgba(16,185,129,0.7)]'
                : day.isCurrentMonth
                  ? 'text-zinc-800 dark:text-slate-200'
                  : 'text-zinc-400/75 dark:text-slate-600'
            }`}
          >
            {day.dayNumber}
          </span>
          {day.isToday && (
            <span className="hidden rounded bg-emerald-500/15 px-1 py-[1px] text-[9px] font-semibold text-emerald-700 xl:inline dark:text-emerald-300">
              今天
            </span>
          )}
        </div>

        {isDropTarget ? (
          <span className="rounded-md bg-emerald-500 px-1.5 py-[1px] text-[10px] font-semibold text-white shadow-2xs">
            松手移至
          </span>
        ) : (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onCellDoubleClick(day.dateKey);
            }}
            aria-label={`在 ${day.dateKey} 添加待办`}
            title="在此日期添加待办"
            className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-md text-zinc-400 opacity-0 transition-all hover:bg-emerald-500/15 hover:text-emerald-600 group-hover:opacity-100 focus:opacity-100 dark:text-slate-400 dark:hover:text-emerald-300"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-hidden">
        {visibleItems.map((instance) => {
          const { todo, completed, isRecurring } = instance;
          const meta = COLOR_META[todo.color] ?? COLOR_META.emerald;
          const priorityMeta = PRIORITY_META[todo.priority] ?? PRIORITY_META.none;
          const repeatLabel = isRecurring
            ? formatRepeatSummary(todo.repeatType, todo.date, todo.repeatEndDate)
            : '';
          const timeRangeText = formatTimeRange(todo.startTime, todo.endTime);
          const tooltip = [
            todo.title,
            timeRangeText
              ? `时间：${timeRangeText}${todo.reminderMinutes !== null ? `（${formatReminderLabel(todo.reminderMinutes)}）` : ''}`
              : '',
            todo.priority !== 'none' ? `优先级：${priorityMeta.label}` : '',
            isRecurring ? `重复：${repeatLabel}` : '',
            todo.note ? `备注：${todo.note}` : '',
          ]
            .filter(Boolean)
            .join('\n');
          const isBeingDragged = draggingInstanceKey === instance.instanceKey;

          return (
            <div
              key={instance.instanceKey}
              role="button"
              tabIndex={0}
              draggable
              onDragStart={(e) => {
                if ((e.target as HTMLElement).closest('button')) {
                  e.preventDefault();
                  return;
                }
                e.stopPropagation();
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', instance.instanceKey);
                onDragStartTodo(instance);
              }}
              onDragEnd={onDragEndTodo}
              onClick={(e) => {
                e.stopPropagation();
                onEditTodo(instance);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  e.stopPropagation();
                  onEditTodo(instance);
                }
              }}
              title={`${tooltip}\n（可拖动到其他日期改期）`}
              className={`group/item flex h-[23px] shrink-0 cursor-grab items-center gap-1 rounded-[5px] border px-1.5 text-[12px] leading-none transition-all hover:translate-x-[1px] active:cursor-grabbing focus:outline-none focus:ring-2 focus:ring-emerald-500/40 ${
                completed ? meta.pillCompletedClass : meta.pillClass
              } ${isBeingDragged ? 'scale-[0.98] opacity-40' : ''}`}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleTodo(instance);
                }}
                aria-label={completed ? '标记为未完成' : '标记为已完成'}
                className={`flex h-3.5 w-3.5 shrink-0 cursor-pointer items-center justify-center rounded-[3px] border transition-colors ${
                  completed
                    ? meta.checkFillClass
                    : `${meta.checkBorderClass} bg-transparent hover:bg-black/5 dark:hover:bg-white/10`
                }`}
              >
                {completed && <Check className="h-2.5 w-2.5" strokeWidth={3} />}
              </button>

              {todo.startTime && (
                <span className="shrink-0 font-mono text-[9px] font-semibold opacity-75 tabular-nums">
                  {todo.startTime}
                </span>
              )}

              {todo.priority !== 'none' && (
                <span
                  className={`shrink-0 rounded-[3px] border px-1 py-[1px] text-[10px] font-semibold leading-none ${priorityMeta.badgeClass}`}
                >
                  {priorityMeta.shortLabel}
                </span>
              )}

              <span
                className={`min-w-0 flex-1 truncate font-medium ${
                  completed ? 'line-through opacity-75' : ''
                }`}
              >
                {todo.title}
              </span>

              {isRecurring && (
                <Repeat
                  aria-label={repeatLabel}
                  className="h-3 w-3 shrink-0 opacity-70"
                  strokeWidth={2.2}
                />
              )}

              <GripVertical
                aria-hidden="true"
                className="h-3 w-3 shrink-0 opacity-0 transition-opacity group-hover/item:opacity-55"
              />
            </div>
          );
        })}

        {overflowCount > 0 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenDayDetail(day.dateKey);
            }}
            className="mt-0.5 flex h-5 w-fit cursor-pointer items-center rounded-md px-1.5 text-[11px] font-medium text-zinc-500 transition-colors hover:bg-black/5 hover:text-zinc-900 dark:text-slate-400 dark:hover:bg-white/[0.08] dark:hover:text-white"
          >
            +{overflowCount} 项
          </button>
        )}
      </div>
    </div>
  );
});

export const DesktopCalendarGrid = memo(function DesktopCalendarGrid({
  days,
  selectedDate,
  sidebarOpen,
  instancesByDate,
  draggingInstance,
  onDragStartTodo,
  onDragEndTodo,
  onMoveTodo,
  onSelectDate,
  onCellDoubleClick,
  onEditTodo,
  onToggleTodo,
  onOpenDayDetail,
}: DesktopCalendarGridProps) {
  const rowCount = Math.ceil(days.length / 7);
  const [dropTargetDate, setDropTargetDate] = useState<string | null>(null);
  const draggingRef = useRef(draggingInstance);
  draggingRef.current = draggingInstance;
  const dropTargetRef = useRef(dropTargetDate);
  dropTargetRef.current = dropTargetDate;

  useEffect(() => {
    if (!draggingInstance) {
      setDropTargetDate(null);
    }
  }, [draggingInstance]);

  const handleCellClick = useCallback(
    (dateKey: string) => {
      if (sidebarOpen) {
        onSelectDate(dateKey);
      } else {
        onCellDoubleClick(dateKey);
      }
    },
    [sidebarOpen, onSelectDate, onCellDoubleClick]
  );

  const handleDragOverCell = useCallback(
    (dateKey: string, e: React.DragEvent<HTMLDivElement>) => {
      if (!draggingRef.current) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (dropTargetRef.current !== dateKey) {
        setDropTargetDate(dateKey);
      }
    },
    []
  );

  const handleDragLeaveCell = useCallback(
    (dateKey: string, e: React.DragEvent<HTMLDivElement>) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
        setDropTargetDate((prev) => (prev === dateKey ? null : prev));
      }
    },
    []
  );

  const handleDropCell = useCallback(
    (dateKey: string, e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setDropTargetDate(null);
      const active = draggingRef.current;
      if (active && dateKey !== active.occurrenceDate) {
        onMoveTodo(active, dateKey);
      }
    },
    [onMoveTodo]
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden p-3 pt-2 sm:p-4 sm:pt-2">
      <div className="surface-card flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border shadow-[0_12px_40px_-18px_rgba(0,0,0,0.35)]">
        <div className="grid shrink-0 grid-cols-7 border-b border-soft">
          {WEEKDAY_HEADERS.map((label, idx) => (
            <div
              key={label}
              className={`px-3 py-2.5 text-[12px] font-semibold tracking-wide ${
                idx >= 5
                  ? 'bg-black/[0.02] text-zinc-400 dark:bg-white/[0.02] dark:text-slate-500'
                  : 'text-zinc-600 dark:text-slate-300'
              }`}
            >
              {label}
            </div>
          ))}
        </div>

        <div
          className="grid min-h-0 flex-1 grid-cols-7 overflow-y-auto thin-scroll"
          style={{
            gridTemplateRows: `repeat(${rowCount}, minmax(106px, 1fr))`,
          }}
        >
          {days.map((day, index) => {
            const isDropTarget =
              draggingInstance !== null &&
              dropTargetDate === day.dateKey &&
              draggingInstance.occurrenceDate !== day.dateKey;
            return (
              <DesktopDayCell
                key={day.dateKey}
                day={day}
                items={instancesByDate.get(day.dateKey) ?? EMPTY_INSTANCES}
                isSelected={day.dateKey === selectedDate}
                isDropTarget={isDropTarget}
                sidebarOpen={sidebarOpen}
                draggingInstanceKey={draggingInstance?.instanceKey ?? null}
                isLastColumn={(index + 1) % 7 === 0}
                isLastRow={index >= (rowCount - 1) * 7}
                onCellClick={handleCellClick}
                onCellDoubleClick={onCellDoubleClick}
                onDragOverCell={handleDragOverCell}
                onDragLeaveCell={handleDragLeaveCell}
                onDropCell={handleDropCell}
                onDragStartTodo={onDragStartTodo}
                onDragEndTodo={onDragEndTodo}
                onEditTodo={onEditTodo}
                onToggleTodo={onToggleTodo}
                onOpenDayDetail={onOpenDayDetail}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
});
