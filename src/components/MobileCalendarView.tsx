import { useState, type FormEvent } from 'react';
import { Check, Plus, Repeat, StickyNote } from 'lucide-react';
import { COLOR_META, PRIORITY_META, type CalendarTodoInstance } from '../types/todo';
import {
  formatDayHeading,
  WEEKDAY_HEADERS_SHORT,
  type CalendarDay,
} from '../lib/dateUtils';
import { formatRepeatSummary } from '../lib/recurrence';

interface MobileCalendarViewProps {
  days: CalendarDay[];
  selectedDate: string;
  instancesByDate: Map<string, CalendarTodoInstance[]>;
  onSelectDate: (dateKey: string) => void;
  onQuickAdd: (dateKey: string, title: string) => Promise<void>;
  onEditTodo: (instance: CalendarTodoInstance) => void;
  onToggleTodo: (instance: CalendarTodoInstance) => void;
}

export function MobileCalendarView({
  days,
  selectedDate,
  instancesByDate,
  onSelectDate,
  onQuickAdd,
  onEditTodo,
  onToggleTodo,
}: MobileCalendarViewProps) {
  const [quickTitle, setQuickTitle] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const selectedItems = instancesByDate.get(selectedDate) ?? [];
  const completedCount = selectedItems.filter((item) => item.completed).length;

  const handleSubmit = async (e: FormEvent) => {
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

  return (
    <div className="safe-bottom flex min-h-0 flex-1 flex-col overflow-hidden bg-white md:hidden dark:bg-[#141416]">
      {/* 紧凑月历区 */}
      <div className="shrink-0 border-b border-zinc-200/80 px-2 pb-2 pt-1.5 dark:border-[#2a2a2f]">
        <div className="mb-1 grid grid-cols-7">
          {WEEKDAY_HEADERS_SHORT.map((label, idx) => (
            <div
              key={label}
              className={`py-1 text-center text-[11px] font-medium ${
                idx >= 5
                  ? 'text-zinc-400 dark:text-[#6e6e78]'
                  : 'text-zinc-500 dark:text-[#9c9ca4]'
              }`}
            >
              {label}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-y-0.5">
          {days.map((day) => {
            const items = instancesByDate.get(day.dateKey) ?? [];
            const isSelected = day.dateKey === selectedDate;
            const dots = items.slice(0, 3);

            return (
              <button
                key={day.dateKey}
                type="button"
                onClick={() => onSelectDate(day.dateKey)}
                className={`flex h-11 cursor-pointer flex-col items-center justify-center rounded-lg transition-colors ${
                  isSelected
                    ? 'bg-emerald-600/12 ring-1 ring-emerald-500/60 dark:bg-[#1d4431]/80 dark:ring-[#34d399]/60'
                    : 'active:bg-zinc-100 dark:active:bg-[#222228]'
                }`}
              >
                <span
                  className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-[13px] font-medium tabular-nums ${
                    day.isToday
                      ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-[#0d1f16]'
                      : isSelected
                        ? 'text-emerald-700 dark:text-[#c7f2da]'
                        : day.isCurrentMonth
                          ? 'text-zinc-800 dark:text-[#e4e4e7]'
                          : 'text-zinc-400 dark:text-[#4e4e57]'
                  }`}
                >
                  {day.dayNumber}
                </span>

                {/* 待办小圆点提示 */}
                <div className="mt-0.5 flex h-1.5 items-center gap-0.5">
                  {dots.map((instance) => {
                    const meta = COLOR_META[instance.todo.color] ?? COLOR_META.emerald;
                    return (
                      <span
                        key={instance.instanceKey}
                        className={`h-1 w-1 rounded-full ${
                          instance.completed
                            ? 'bg-zinc-400/60 dark:bg-zinc-500/60'
                            : meta.dotClass
                        }`}
                      />
                    );
                  })}
                  {items.length > 3 && (
                    <span className="h-1 w-1 rounded-full bg-zinc-400 dark:bg-zinc-500" />
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 当日待办详情面板 */}
      <div className="flex min-h-0 flex-1 flex-col bg-zinc-50/50 dark:bg-[#161618]">
        <div className="flex shrink-0 items-center justify-between px-4 py-2.5">
          <div className="flex items-center gap-2">
            <h3 className="text-[14px] font-semibold text-zinc-900 dark:text-[#ececef]">
              {formatDayHeading(selectedDate)}
            </h3>
            <span className="rounded-full bg-zinc-200/70 px-2 py-0.5 text-[11px] font-medium text-zinc-600 tabular-nums dark:bg-[#25252b] dark:text-[#9c9ca4]">
              {completedCount}/{selectedItems.length}
            </span>
          </div>
        </div>

        {/* 快速输入栏 */}
        <form onSubmit={handleSubmit} className="shrink-0 px-3 pb-2.5">
          <div className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 shadow-2xs focus-within:border-emerald-500/70 dark:border-[#2d2d34] dark:bg-[#1c1c20] dark:focus-within:border-emerald-500/60">
            <input
              type="text"
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
              placeholder={`添加 ${formatDayHeading(selectedDate)} 待办...`}
              className="min-w-0 flex-1 bg-transparent py-1 text-[14px] text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:text-[#ececef] dark:placeholder:text-[#666670]"
            />
            <button
              type="submit"
              disabled={!quickTitle.trim() || submitting}
              aria-label="快速添加待办"
              className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md bg-emerald-600 text-white transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[#1d4431] dark:text-[#c7f2da] dark:ring-1 dark:ring-[#2d6d4d]"
            >
              <Plus className="h-4 w-4" strokeWidth={2.4} />
            </button>
          </div>
        </form>

        {/* 当日任务列表 */}
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4 thin-scroll">
          {selectedItems.length === 0 ? (
            <div className="flex h-32 flex-col items-center justify-center rounded-xl border border-dashed border-zinc-200 text-center dark:border-[#2a2a30]">
              <p className="text-[13px] text-zinc-400 dark:text-[#6e6e78]">这一天暂无待办</p>
              <p className="mt-1 text-[12px] text-zinc-400/80 dark:text-[#55555e]">
                在上方输入内容即可快速记录
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {selectedItems.map((instance) => {
                const { todo, completed, isRecurring } = instance;
                const meta = COLOR_META[todo.color] ?? COLOR_META.emerald;
                const priorityMeta = PRIORITY_META[todo.priority] ?? PRIORITY_META.none;
                return (
                  <div
                    key={instance.instanceKey}
                    onClick={() => onEditTodo(instance)}
                    className={`flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2.5 transition-colors active:scale-[0.99] ${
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
                      className={`mt-0.5 flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-[5px] border transition-colors ${
                        completed ? meta.checkFillClass : `${meta.checkBorderClass} bg-transparent`
                      }`}
                    >
                      {completed && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                    </button>

                    <div className="min-w-0 flex-1">
                      <p
                        className={`break-words text-[14px] font-medium leading-snug ${
                          completed ? 'line-through opacity-75' : ''
                        }`}
                      >
                        {todo.title}
                      </p>
                      {(todo.priority !== 'none' || isRecurring || todo.note) && (
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] opacity-85">
                          {todo.priority !== 'none' && (
                            <span
                              className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold leading-none ${priorityMeta.badgeClass}`}
                            >
                              {priorityMeta.label}优先
                            </span>
                          )}
                          {isRecurring && (
                            <span className="inline-flex items-center gap-1">
                              <Repeat className="h-3 w-3 shrink-0" />
                              <span>
                                {formatRepeatSummary(
                                  todo.repeatType,
                                  todo.date,
                                  todo.repeatEndDate
                                )}
                              </span>
                            </span>
                          )}
                          {todo.note && (
                            <span className="inline-flex min-w-0 items-center gap-1 truncate">
                              <StickyNote className="h-3 w-3 shrink-0" />
                              <span className="truncate">{todo.note}</span>
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
