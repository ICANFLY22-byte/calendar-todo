import { useState, type FormEvent } from 'react';
import { CalendarCheck, Check, Plus, Repeat, StickyNote } from 'lucide-react';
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
  monthTotal: number;
  monthCompleted: number;
  instancesByDate: Map<string, CalendarTodoInstance[]>;
  onSelectDate: (dateKey: string) => void;
  onQuickAdd: (dateKey: string, title: string) => Promise<void>;
  onEditTodo: (instance: CalendarTodoInstance) => void;
  onToggleTodo: (instance: CalendarTodoInstance) => void;
}

export function MobileCalendarView({
  days,
  selectedDate,
  monthTotal,
  monthCompleted,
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
  const monthPct = monthTotal > 0 ? Math.round((monthCompleted / monthTotal) * 100) : 0;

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
    <div className="safe-bottom flex min-h-0 flex-1 flex-col overflow-hidden md:hidden">
      {/* 紧凑月历浮层卡片 */}
      <div className="surface-card mx-2.5 mt-2 shrink-0 rounded-2xl border p-2 shadow-sm">
        <div className="mb-1 grid grid-cols-7">
          {WEEKDAY_HEADERS_SHORT.map((label, idx) => (
            <div
              key={label}
              className={`py-1 text-center text-[11px] font-semibold ${
                idx >= 5
                  ? 'text-zinc-400 dark:text-slate-500'
                  : 'text-zinc-500 dark:text-slate-400'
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
                className={`flex h-10.5 cursor-pointer flex-col items-center justify-center rounded-xl transition-all ${
                  isSelected
                    ? 'bg-emerald-500/15 ring-1 ring-emerald-500/55 dark:bg-emerald-500/20'
                    : 'active:bg-black/5 dark:active:bg-white/[0.06]'
                }`}
              >
                <span
                  className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-[13px] font-semibold tabular-nums ${
                    day.isToday
                      ? 'bg-gradient-to-br from-emerald-400 to-teal-500 text-white shadow-[0_2px_8px_-1px_rgba(16,185,129,0.65)]'
                      : isSelected
                        ? 'text-emerald-700 dark:text-emerald-200'
                        : day.isCurrentMonth
                          ? 'text-zinc-800 dark:text-slate-200'
                          : 'text-zinc-400/70 dark:text-slate-600'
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
                            ? 'bg-zinc-400/50 dark:bg-slate-600'
                            : meta.dotClass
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

        {/* 本月迷你进度条 */}
        <div className="mt-2 flex items-center gap-2 border-t border-soft px-1.5 pt-2">
          <span className="shrink-0 text-[10px] font-medium text-zinc-500 dark:text-slate-400">
            本月进度
          </span>
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400 transition-all duration-500"
              style={{ width: `${monthPct}%` }}
            />
          </div>
          <span className="shrink-0 text-[10px] font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
            {monthCompleted}/{monthTotal} ({monthPct}%)
          </span>
        </div>
      </div>

      {/* 当日待办详情区 */}
      <div className="flex min-h-0 flex-1 flex-col pt-2.5">
        <div className="flex shrink-0 items-center justify-between px-3.5 pb-2">
          <div className="flex items-center gap-2">
            <h3 className="text-[14px] font-bold text-zinc-900 dark:text-white">
              {formatDayHeading(selectedDate)}
            </h3>
            <span className="rounded-full bg-emerald-500/12 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
              {completedCount}/{selectedItems.length}
            </span>
          </div>
        </div>

        {/* 快速输入栏 */}
        <form onSubmit={handleSubmit} className="shrink-0 px-2.5 pb-2.5">
          <div className="surface-card flex items-center gap-2 rounded-xl border px-3 py-1.5 shadow-2xs transition-colors focus-within:border-emerald-500/60">
            <input
              type="text"
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
              placeholder={`添加 ${formatDayHeading(selectedDate)} 待办...`}
              className="min-w-0 flex-1 bg-transparent py-1 text-[14px] text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:text-white dark:placeholder:text-slate-500"
            />
            <button
              type="submit"
              disabled={!quickTitle.trim() || submitting}
              aria-label="快速添加待办"
              className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-gradient-to-br from-emerald-400 to-teal-500 text-white shadow-sm transition-all disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Plus className="h-4 w-4" strokeWidth={2.5} />
            </button>
          </div>
        </form>

        {/* 当日任务卡片列表 */}
        <div className="min-h-0 flex-1 overflow-y-auto px-2.5 pb-4 thin-scroll">
          {selectedItems.length === 0 ? (
            <div className="surface-card flex h-32 flex-col items-center justify-center rounded-2xl border border-dashed text-center">
              <CalendarCheck className="mb-1.5 h-5 w-5 text-emerald-500/70" />
              <p className="text-[13px] font-medium text-zinc-500 dark:text-slate-400">
                这一天暂无待办
              </p>
              <p className="mt-0.5 text-[11px] text-zinc-400 dark:text-slate-500">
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
                    className={`flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 shadow-2xs transition-all active:scale-[0.99] ${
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
                      className={`mt-0.5 flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-[6px] border transition-colors ${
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
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] opacity-85">
                          {todo.priority !== 'none' && (
                            <span
                              className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold leading-none ${priorityMeta.badgeClass}`}
                            >
                              {priorityMeta.label}优先
                            </span>
                          )}
                          {isRecurring && (
                            <span className="inline-flex items-center gap-1 rounded bg-black/5 px-1.5 py-0.5 text-[10px] dark:bg-white/[0.07]">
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
