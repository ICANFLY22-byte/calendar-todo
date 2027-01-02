import { useEffect } from 'react';
import { Bell, Check, Repeat, X } from 'lucide-react';
import { COLOR_META, PRIORITY_META, type CalendarTodoInstance } from '../types/todo';
import { formatDayHeading } from '../lib/dateUtils';
import { formatRepeatSummary } from '../lib/recurrence';
import { formatReminderLabel, formatTimeRange } from '../lib/timeSlot';
import { QuickAddBar } from './QuickAddBar';

interface DayDetailModalProps {
  open: boolean;
  dateKey: string;
  items: CalendarTodoInstance[];
  onClose: () => void;
  onQuickAdd: (dateKey: string, title: string) => Promise<void>;
  onEditTodo: (instance: CalendarTodoInstance) => void;
  onToggleTodo: (instance: CalendarTodoInstance) => void;
}

export function DayDetailModal({
  open,
  dateKey,
  items,
  onClose,
  onQuickAdd,
  onEditTodo,
  onToggleTodo,
}: DayDetailModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="surface-elevated animate-modal-in flex max-h-[80vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border shadow-2xl"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-soft px-4 py-3">
          <div className="flex items-center gap-2">
            <h3 className="text-[15px] font-semibold text-zinc-900 dark:text-white">
              {formatDayHeading(dateKey)}
            </h3>
            <span className="rounded-full bg-emerald-500/12 px-2 py-0.5 text-[11px] font-medium text-emerald-700 tabular-nums dark:text-emerald-300">
              {items.length} 项
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-zinc-500 hover:bg-black/5 hover:text-zinc-900 dark:text-slate-400 dark:hover:bg-white/[0.08] dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <QuickAddBar
          dateKey={dateKey}
          placeholder="快速添加待办，回车确认..."
          ariaLabel="快速添加待办"
          variant="modal"
          onSubmit={onQuickAdd}
        />

        <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-3 thin-scroll">
          {items.length === 0 ? (
            <p className="py-8 text-center text-[13px] text-zinc-400 dark:text-[#666670]">
              暂无待办
            </p>
          ) : (
            items.map((instance) => {
              const { todo, completed, isRecurring } = instance;
              const meta = COLOR_META[todo.color] ?? COLOR_META.emerald;
              const priorityMeta = PRIORITY_META[todo.priority] ?? PRIORITY_META.none;
              const timeRangeText = formatTimeRange(todo.startTime, todo.endTime);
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
                  className={`flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-2 text-[13px] transition-colors focus:outline-none focus:ring-2 focus:ring-emerald-500/40 ${
                    completed ? meta.pillCompletedClass : meta.pillClass
                  }`}
                >
                  <button
                    type="button"
                    aria-label={completed ? '标记为未完成' : '标记为已完成'}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleTodo(instance);
                    }}
                    className={`flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded border ${
                      completed ? meta.checkFillClass : `${meta.checkBorderClass} bg-transparent`
                    }`}
                  >
                    {completed && <Check className="h-3 w-3" strokeWidth={3} />}
                  </button>
                  {timeRangeText && (
                    <span className="shrink-0 rounded bg-black/6 px-1.5 py-[1px] font-mono text-[10px] font-semibold leading-none tabular-nums dark:bg-white/[0.09]">
                      {timeRangeText}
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
                  {todo.startTime && todo.reminderMinutes !== null && (
                    <Bell
                      aria-label={formatReminderLabel(todo.reminderMinutes)}
                      className="h-3.5 w-3.5 shrink-0 opacity-75"
                    />
                  )}
                  {isRecurring && (
                    <Repeat
                      title={formatRepeatSummary(
                        todo.repeatType,
                        todo.date,
                        todo.repeatEndDate
                      )}
                      className="h-3.5 w-3.5 shrink-0 opacity-75"
                    />
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
