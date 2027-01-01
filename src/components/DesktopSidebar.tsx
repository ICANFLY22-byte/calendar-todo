import { memo, useState, type FormEvent } from 'react';
import {
  CalendarCheck,
  Check,
  Flag,
  Plus,
  Repeat,
  StickyNote,
  Target,
} from 'lucide-react';
import {
  COLOR_META,
  PRIORITY_META,
  type CalendarTodoInstance,
  type TodoPriority,
} from '../types/todo';
import { formatDayHeading } from '../lib/dateUtils';
import { formatRepeatSummary } from '../lib/recurrence';

interface DesktopSidebarProps {
  todayKey: string;
  selectedDate: string;
  monthTotal: number;
  monthCompleted: number;
  todayPending: number;
  highPriorityPending: number;
  recurringCount: number;
  selectedItems: CalendarTodoInstance[];
  priorityFilter: 'all' | TodoPriority;
  onJumpToday: () => void;
  onToggleHighFilter: () => void;
  onQuickAdd: (dateKey: string, title: string) => Promise<void>;
  onOpenCreateModal: (dateKey: string) => void;
  onEditTodo: (instance: CalendarTodoInstance) => void;
  onToggleTodo: (instance: CalendarTodoInstance) => void;
}

export const DesktopSidebar = memo(function DesktopSidebar({
  todayKey,
  selectedDate,
  monthTotal,
  monthCompleted,
  todayPending,
  highPriorityPending,
  recurringCount,
  selectedItems,
  priorityFilter,
  onJumpToday,
  onToggleHighFilter,
  onQuickAdd,
  onOpenCreateModal,
  onEditTodo,
  onToggleTodo,
}: DesktopSidebarProps) {
  const [quickTitle, setQuickTitle] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const percent = monthTotal > 0 ? Math.round((monthCompleted / monthTotal) * 100) : 0;
  const radius = 25;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (percent / 100) * circumference;

  const isSelectedToday = selectedDate === todayKey;
  const selectedCompleted = selectedItems.filter((i) => i.completed).length;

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

  return (
    <aside className="hidden w-[292px] shrink-0 flex-col gap-3 overflow-hidden p-3 pr-0 lg:flex">
      {/* 本月概览卡片 */}
      <section className="surface-card rounded-2xl border p-4 shadow-sm">
        <div className="flex items-center gap-3.5">
          {/* 环形进度条 */}
          <div className="relative h-16 w-16 shrink-0">
            <svg viewBox="0 0 64 64" className="h-full w-full -rotate-90">
              <defs>
                <linearGradient id="sidebar-progress-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#10b981" />
                  <stop offset="100%" stopColor="#38bdf8" />
                </linearGradient>
              </defs>
              <circle
                cx="32"
                cy="32"
                r={radius}
                fill="none"
                strokeWidth="5.5"
                className="stroke-zinc-200 dark:stroke-white/[0.08]"
              />
              <circle
                cx="32"
                cy="32"
                r={radius}
                fill="none"
                stroke="url(#sidebar-progress-grad)"
                strokeWidth="5.5"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                className="transition-[stroke-dashoffset] duration-500 ease-out"
              />
            </svg>
            <div className="absolute inset-0 flex items-center justify-center">
              <span className="text-[13px] font-bold tabular-nums text-zinc-900 dark:text-white">
                {percent}%
              </span>
            </div>
          </div>

          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-medium text-zinc-500 dark:text-slate-400">本月完成率</p>
            <p className="mt-0.5 text-[18px] font-semibold tracking-tight tabular-nums text-zinc-900 dark:text-slate-100">
              {monthCompleted}{' '}
              <span className="text-[13px] font-normal text-zinc-400 dark:text-slate-500">
                / {monthTotal} 项
              </span>
            </p>
            <p className="mt-0.5 text-[11px] text-emerald-600 dark:text-emerald-400/90">
              {monthTotal === 0
                ? '本月还没安排任务'
                : monthCompleted === monthTotal
                  ? '本月待办已全部搞定！'
                  : `还剩 ${monthTotal - monthCompleted} 项待完成`}
            </p>
          </div>
        </div>

        {/* 3 个快捷统计微卡片 */}
        <div className="mt-3.5 grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={onJumpToday}
            title="跳转到今天"
            className="surface-muted group flex cursor-pointer flex-col items-start rounded-xl border border-soft px-2.5 py-2 text-left transition-all hover:border-emerald-500/40"
          >
            <span className="flex items-center gap-1 text-[10px] font-medium text-zinc-500 dark:text-slate-400">
              <CalendarCheck className="h-3 w-3 text-emerald-500" />
              今日
            </span>
            <span className="mt-0.5 text-[16px] font-semibold tabular-nums text-zinc-900 dark:text-slate-100">
              {todayPending}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleHighFilter}
            title={priorityFilter === 'high' ? '恢复显示全部优先级' : '只看高优先级待办'}
            className={`group flex cursor-pointer flex-col items-start rounded-xl border px-2.5 py-2 text-left transition-all ${
              priorityFilter === 'high'
                ? 'border-rose-500/60 bg-rose-500/12'
                : 'surface-muted border-soft hover:border-rose-500/40'
            }`}
          >
            <span className="flex items-center gap-1 text-[10px] font-medium text-zinc-500 dark:text-slate-400">
              <Flag className="h-3 w-3 text-rose-500" />
              高优先
            </span>
            <span className="mt-0.5 text-[16px] font-semibold tabular-nums text-rose-600 dark:text-rose-400">
              {highPriorityPending}
            </span>
          </button>

          <div className="surface-muted flex flex-col items-start rounded-xl border border-soft px-2.5 py-2">
            <span className="flex items-center gap-1 text-[10px] font-medium text-zinc-500 dark:text-slate-400">
              <Repeat className="h-3 w-3 text-violet-500" />
              重复项
            </span>
            <span className="mt-0.5 text-[16px] font-semibold tabular-nums text-zinc-900 dark:text-slate-100">
              {recurringCount}
            </span>
          </div>
        </div>
      </section>

      {/* 当日聚焦面板 */}
      <section className="surface-card flex min-h-0 flex-1 flex-col rounded-2xl border shadow-sm">
        <div className="flex shrink-0 items-center justify-between border-b border-soft px-4 py-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Target className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
              <h3 className="truncate text-[14px] font-semibold text-zinc-900 dark:text-slate-100">
                {formatDayHeading(selectedDate)}
              </h3>
              {isSelectedToday && (
                <span className="shrink-0 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                  今天
                </span>
              )}
            </div>
            <p className="mt-0.5 text-[11px] tabular-nums text-zinc-500 dark:text-slate-400">
              已完成 {selectedCompleted} / {selectedItems.length} 项
            </p>
          </div>

          <button
            type="button"
            onClick={() => onOpenCreateModal(selectedDate)}
            title="新建详细待办"
            aria-label="在选中日期新建详细待办"
            className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-soft bg-white/60 text-zinc-600 transition-colors hover:border-emerald-500/40 hover:bg-emerald-500/10 hover:text-emerald-600 dark:bg-white/[0.04] dark:text-slate-300 dark:hover:text-emerald-300"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>

        {/* 快速输入栏 */}
        <form onSubmit={handleQuickSubmit} className="shrink-0 px-3 pt-3">
          <div className="surface-muted flex items-center gap-1.5 rounded-xl border border-soft px-2.5 py-1.5 transition-colors focus-within:border-emerald-500/60">
            <input
              type="text"
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
              placeholder="快速记一条，回车保存..."
              className="min-w-0 flex-1 bg-transparent py-0.5 text-[13px] text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
            />
            <button
              type="submit"
              disabled={!quickTitle.trim() || submitting}
              aria-label="快速添加"
              className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-emerald-500 text-white transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-35"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2.5} />
            </button>
          </div>
        </form>

        {/* 当日任务卡片列表 */}
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3 thin-scroll">
          {selectedItems.length === 0 ? (
            <div className="flex h-44 flex-col items-center justify-center rounded-xl border border-dashed border-soft px-4 text-center">
              <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-500/80">
                <CalendarCheck className="h-5 w-5" />
              </div>
              <p className="text-[13px] font-medium text-zinc-500 dark:text-slate-400">
                这一天暂无安排
              </p>
              <p className="mt-1 text-[11px] text-zinc-400 dark:text-slate-500">
                双击右侧任意日期或上方输入即可添加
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
                  className={`group flex cursor-pointer items-start gap-2.5 rounded-xl border p-2.5 shadow-2xs transition-all hover:-translate-y-[1px] hover:shadow-sm ${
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
                    className={`mt-0.5 flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded-[5px] border transition-colors ${
                      completed ? meta.checkFillClass : `${meta.checkBorderClass} bg-transparent`
                    }`}
                  >
                    {completed && <Check className="h-3 w-3" strokeWidth={3} />}
                  </button>

                  <div className="min-w-0 flex-1">
                    <p
                      className={`break-words text-[13px] font-medium leading-snug ${
                        completed ? 'line-through opacity-75' : ''
                      }`}
                    >
                      {todo.title}
                    </p>
                    {(todo.priority !== 'none' || isRecurring || todo.note) && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] opacity-85">
                        {todo.priority !== 'none' && (
                          <span
                            className={`inline-flex items-center rounded border px-1.5 py-[1px] text-[10px] font-semibold leading-none ${priorityMeta.badgeClass}`}
                          >
                            {priorityMeta.label}优先
                          </span>
                        )}
                        {isRecurring && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-black/5 px-1.5 py-[1px] text-[10px] dark:bg-white/[0.07]">
                            <Repeat className="h-2.5 w-2.5" />
                            {formatRepeatSummary(todo.repeatType, todo.date, todo.repeatEndDate)}
                          </span>
                        )}
                        {todo.note && (
                          <span className="inline-flex max-w-full items-center gap-1 truncate opacity-80">
                            <StickyNote className="h-2.5 w-2.5 shrink-0" />
                            <span className="truncate">{todo.note}</span>
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>
    </aside>
  );
});
