import { useState, type FormEvent } from 'react';
import { Check, Plus, Repeat, X } from 'lucide-react';
import { COLOR_META, PRIORITY_META, type CalendarTodoInstance } from '../types/todo';
import { formatDayHeading } from '../lib/dateUtils';
import { formatRepeatSummary } from '../lib/recurrence';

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
  const [title, setTitle] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    setTitle('');
    try {
      await onQuickAdd(dateKey, trimmed);
    } catch {
      setTitle(trimmed);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[80vh] w-full max-w-md flex-col rounded-xl border border-zinc-200 bg-white shadow-2xl dark:border-[#2e2e35] dark:bg-[#1c1c20]"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-zinc-200/80 px-4 py-3 dark:border-[#2a2a30]">
          <div className="flex items-center gap-2">
            <h3 className="text-[15px] font-semibold text-zinc-900 dark:text-[#ececef]">
              {formatDayHeading(dateKey)}
            </h3>
            <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] text-zinc-600 tabular-nums dark:bg-[#27272e] dark:text-[#a1a1aa]">
              {items.length} 项
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-[#8e8e93] dark:hover:bg-[#2a2a30] dark:hover:text-[#ececef]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="shrink-0 border-b border-zinc-200/60 p-3 dark:border-[#26262c]">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="快速添加待办，回车确认..."
              className="min-w-0 flex-1 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-[13px] text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-[#303038] dark:bg-[#141417] dark:text-[#ececef] dark:placeholder:text-[#5c5c66] dark:focus:bg-[#141417]"
            />
            <button
              type="submit"
              disabled={!title.trim() || submitting}
              className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 disabled:opacity-40 dark:bg-[#1d4431] dark:text-[#c7f2da] dark:ring-1 dark:ring-[#2d6d4d]"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        </form>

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
              return (
                <div
                  key={instance.instanceKey}
                  onClick={() => onEditTodo(instance)}
                  className={`flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-2 text-[13px] transition-colors ${
                    completed ? meta.pillCompletedClass : meta.pillClass
                  }`}
                >
                  <button
                    type="button"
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
