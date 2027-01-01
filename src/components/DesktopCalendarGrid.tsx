import { Check, Plus, Repeat } from 'lucide-react';
import { COLOR_META, PRIORITY_META, type CalendarTodoInstance } from '../types/todo';
import { WEEKDAY_HEADERS, type CalendarDay } from '../lib/dateUtils';
import { formatRepeatSummary } from '../lib/recurrence';

interface DesktopCalendarGridProps {
  days: CalendarDay[];
  instancesByDate: Map<string, CalendarTodoInstance[]>;
  onCellClick: (dateKey: string) => void;
  onEditTodo: (instance: CalendarTodoInstance) => void;
  onToggleTodo: (instance: CalendarTodoInstance) => void;
  onOpenDayDetail: (dateKey: string) => void;
}

const MAX_VISIBLE_BARS = 3;

export function DesktopCalendarGrid({
  days,
  instancesByDate,
  onCellClick,
  onEditTodo,
  onToggleTodo,
  onOpenDayDetail,
}: DesktopCalendarGridProps) {
  const rowCount = Math.ceil(days.length / 7);

  return (
    <div className="hidden min-h-0 flex-1 flex-col overflow-hidden bg-white md:flex dark:bg-[#141416]">
      {/* 星期表头（周一至周日，复刻语雀样式） */}
      <div className="grid shrink-0 grid-cols-7 border-b border-zinc-200/80 dark:border-[#2a2a2f]">
        {WEEKDAY_HEADERS.map((label, idx) => (
          <div
            key={label}
            className={`px-2.5 py-2 text-[12px] font-medium ${
              idx >= 5
                ? 'text-zinc-400 dark:text-[#7a7a84]'
                : 'text-zinc-600 dark:text-[#b4b4bc]'
            }`}
          >
            {label}
          </div>
        ))}
      </div>

      {/* 月历网格主体 */}
      <div
        className="grid min-h-0 flex-1 grid-cols-7 overflow-y-auto thin-scroll"
        style={{
          gridTemplateRows: `repeat(${rowCount}, minmax(112px, 1fr))`,
        }}
      >
        {days.map((day, index) => {
          const items = instancesByDate.get(day.dateKey) ?? [];
          const visibleItems = items.slice(0, MAX_VISIBLE_BARS);
          const overflowCount = items.length - visibleItems.length;
          const isLastColumn = (index + 1) % 7 === 0;
          const isLastRow = index >= (rowCount - 1) * 7;

          return (
            <div
              key={day.dateKey}
              onClick={() => onCellClick(day.dateKey)}
              className={`group relative flex min-h-0 cursor-pointer flex-col p-1.5 transition-colors hover:bg-zinc-50/90 dark:hover:bg-[#1a1a1e] ${
                isLastColumn ? '' : 'border-r border-zinc-200/70 dark:border-[#25252a]'
              } ${
                isLastRow ? '' : 'border-b border-zinc-200/70 dark:border-[#25252a]'
              } ${
                day.isCurrentMonth
                  ? 'bg-white dark:bg-[#141416]'
                  : 'bg-zinc-50/60 dark:bg-[#111113]'
              }`}
            >
              {/* 日期数字行 + 悬停新增按钮 */}
              <div className="mb-1 flex items-center justify-between px-0.5">
                <span
                  className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1 text-[12px] font-medium tabular-nums ${
                    day.isToday
                      ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-[#0d1f16]'
                      : day.isCurrentMonth
                        ? 'text-zinc-800 dark:text-[#e4e4e7]'
                        : 'text-zinc-400 dark:text-[#55555e]'
                  }`}
                >
                  {day.dayNumber}
                </span>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCellClick(day.dateKey);
                  }}
                  aria-label={`在 ${day.dateKey} 添加待办`}
                  title="在此日期添加待办"
                  className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded text-zinc-400 opacity-0 transition-all hover:bg-zinc-200/80 hover:text-zinc-800 group-hover:opacity-100 focus:opacity-100 dark:text-[#7a7a84] dark:hover:bg-[#2a2a31] dark:hover:text-[#ececef]"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* 紧凑色条待办列表 */}
              <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-hidden">
                {visibleItems.map((instance) => {
                  const { todo, completed, isRecurring } = instance;
                  const meta = COLOR_META[todo.color] ?? COLOR_META.emerald;
                  const priorityMeta = PRIORITY_META[todo.priority] ?? PRIORITY_META.none;
                  const repeatLabel = isRecurring
                    ? formatRepeatSummary(todo.repeatType, todo.date, todo.repeatEndDate)
                    : '';
                  const tooltip = [
                    todo.title,
                    todo.priority !== 'none' ? `优先级：${priorityMeta.label}` : '',
                    isRecurring ? `重复：${repeatLabel}` : '',
                    todo.note ? `备注：${todo.note}` : '',
                  ]
                    .filter(Boolean)
                    .join('\n');

                  return (
                    <div
                      key={instance.instanceKey}
                      onClick={(e) => {
                        e.stopPropagation();
                        onEditTodo(instance);
                      }}
                      title={tooltip}
                      className={`group/item flex h-[22px] shrink-0 cursor-pointer items-center gap-1.5 rounded-[4px] border px-1.5 text-[12px] leading-none transition-colors ${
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
                        className={`flex h-3.5 w-3.5 shrink-0 cursor-pointer items-center justify-center rounded-[3px] border transition-colors ${
                          completed
                            ? meta.checkFillClass
                            : `${meta.checkBorderClass} bg-transparent hover:bg-black/5 dark:hover:bg-white/10`
                        }`}
                      >
                        {completed && <Check className="h-2.5 w-2.5" strokeWidth={3} />}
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
                          aria-label={repeatLabel}
                          className="h-3 w-3 shrink-0 opacity-70"
                          strokeWidth={2.2}
                        />
                      )}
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
                    className="mt-0.5 flex h-5 w-fit cursor-pointer items-center rounded px-1.5 text-[11px] font-medium text-zinc-500 transition-colors hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-[#8e8e93] dark:hover:bg-[#27272e] dark:hover:text-[#ececef]"
                  >
                    +{overflowCount} 项
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
