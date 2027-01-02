import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Bell,
  CalendarDays,
  Check,
  Clock,
  Flag,
  Repeat,
  Sparkles,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import {
  COLOR_META,
  COLOR_ORDER,
  PRIORITY_META,
  PRIORITY_ORDER,
  REMINDER_OPTIONS,
  REPEAT_OPTIONS,
  TIME_SLOT_PRESETS,
  type CalendarTodoInstance,
  type CreateTodoInput,
  type RepeatType,
  type TodoColor,
  type TodoItem,
  type TodoPriority,
  type UpdateTodoInput,
} from '../types/todo';
import { formatRepeatSummary } from '../lib/recurrence';
import { addMinutesToTime, getNextSlotSuggestion } from '../lib/timeSlot';
import type { NotificationPermissionState } from '../lib/notifications';

interface TodoModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialDate: string;
  instance?: CalendarTodoInstance | null;
  notificationPermission?: NotificationPermissionState;
  onRequestNotificationPermission?: () => Promise<NotificationPermissionState>;
  onClose: () => void;
  onCreate: (input: CreateTodoInput) => Promise<unknown>;
  onUpdate: (
    id: string,
    patch: UpdateTodoInput | ((current: TodoItem) => UpdateTodoInput)
  ) => Promise<unknown>;
  onDelete: (id: string) => Promise<unknown>;
  onExcludeOccurrence: (todo: TodoItem, occurrenceDate: string) => Promise<unknown>;
}

export function TodoModal({
  open,
  mode,
  initialDate,
  instance,
  notificationPermission = 'unsupported',
  onRequestNotificationPermission,
  onClose,
  onCreate,
  onUpdate,
  onDelete,
  onExcludeOccurrence,
}: TodoModalProps) {
  const todo = instance?.todo ?? null;
  const occurrenceDate = instance?.occurrenceDate ?? initialDate;

  const [title, setTitle] = useState('');
  const [date, setDate] = useState(initialDate);
  const [color, setColor] = useState<TodoColor>('emerald');
  const [priority, setPriority] = useState<TodoPriority>('none');
  const [note, setNote] = useState('');
  const [repeatType, setRepeatType] = useState<RepeatType>('none');
  const [repeatEndDate, setRepeatEndDate] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [reminderMinutes, setReminderMinutes] = useState<number | null>(null);
  const [completed, setCompleted] = useState(false);
  const [confirmDeleteSeries, setConfirmDeleteSeries] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const instanceRef = useRef(instance);
  instanceRef.current = instance;

  const instanceTodoId = instance?.todo.id ?? null;

  useEffect(() => {
    if (!open) return;
    setError('');
    setConfirmDeleteSeries(false);
    setSubmitting(false);
    const currentInstance = instanceRef.current;
    if (mode === 'edit' && currentInstance) {
      setTitle(currentInstance.todo.title);
      setDate(currentInstance.todo.date);
      setColor(currentInstance.todo.color);
      setPriority(currentInstance.todo.priority);
      setNote(currentInstance.todo.note);
      setRepeatType(currentInstance.todo.repeatType);
      setRepeatEndDate(currentInstance.todo.repeatEndDate ?? '');
      setStartTime(currentInstance.todo.startTime ?? '');
      setEndTime(currentInstance.todo.endTime ?? '');
      setReminderMinutes(currentInstance.todo.reminderMinutes ?? null);
      setCompleted(currentInstance.completed);
    } else {
      setTitle('');
      setDate(initialDate);
      setColor('emerald');
      setPriority('none');
      setNote('');
      setRepeatType('none');
      setRepeatEndDate('');
      setStartTime('');
      setEndTime('');
      setReminderMinutes(null);
      setCompleted(false);
    }
  }, [open, mode, instanceTodoId, occurrenceDate, initialDate]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const isRecurringEdit = mode === 'edit' && Boolean(todo && todo.repeatType !== 'none');
  const activeColorMeta = COLOR_META[color];

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setError('请输入待办内容');
      return;
    }
    if (!date) {
      setError('请选择日期');
      return;
    }
    if (repeatType !== 'none' && repeatEndDate && repeatEndDate < date) {
      setError('重复截止日期不能早于开始日期');
      return;
    }
    if (endTime && !startTime) {
      setError('请先选择开始时间');
      return;
    }
    if (startTime && endTime && endTime <= startTime) {
      setError('结束时间必须晚于开始时间');
      return;
    }

    const normalizedStart = startTime || null;
    const normalizedEnd = normalizedStart && endTime ? endTime : null;
    const normalizedReminder = normalizedStart ? reminderMinutes : null;

    // 0ms 乐观关闭弹窗，写入后台无感同步（失败自动回滚并 Toast 提示）
    if (mode === 'edit' && todo && instance) {
      const basePatch: UpdateTodoInput = {
        title: trimmed,
        date,
        color,
        priority,
        note,
        repeatType,
        repeatEndDate: repeatType === 'none' ? null : (repeatEndDate || null),
        startTime: normalizedStart,
        endTime: normalizedEnd,
        reminderMinutes: normalizedReminder,
      };

      if (repeatType === 'none') {
        basePatch.completed = completed;
        basePatch.completedDates = [];
        basePatch.excludedDates = [];
        onClose();
        void onUpdate(todo.id, basePatch).catch(() => {});
      } else {
        // 单次待办转为重复任务时，完成日期记在新的开始日期上，避免产生孤立历史日期
        const targetDate = todo.repeatType === 'none' ? date : occurrenceDate;
        onClose();
        void onUpdate(todo.id, (current) => {
          const nextSet = new Set(current.completedDates);
          if (completed) {
            nextSet.add(targetDate);
          } else {
            nextSet.delete(targetDate);
          }
          return {
            ...basePatch,
            completedDates: Array.from(nextSet).sort(),
          };
        }).catch(() => {});
      }
    } else {
      onClose();
      void onCreate({
        title: trimmed,
        date,
        color,
        priority,
        note,
        repeatType,
        repeatEndDate: repeatType === 'none' ? null : (repeatEndDate || null),
        startTime: normalizedStart,
        endTime: normalizedEnd,
        reminderMinutes: normalizedReminder,
      }).catch(() => {});
    }
  };

  const handleDeleteSeries = () => {
    if (!todo) return;
    onClose();
    void onDelete(todo.id).catch(() => {});
  };

  const handleDeleteTodayOnly = () => {
    if (!todo) return;
    onClose();
    void onExcludeOccurrence(todo, occurrenceDate).catch(() => {});
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="todo-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="surface-elevated animate-modal-in relative max-h-[92vh] w-full max-w-[460px] overflow-hidden rounded-t-3xl border shadow-[0_28px_80px_-20px_rgba(0,0,0,0.65)] sm:rounded-2xl"
      >
        {/* 顶部动态色条 */}
        <div
          className={`h-[3px] w-full bg-gradient-to-r transition-all duration-300 ${activeColorMeta.modalTopBarClass}`}
        />

        {/* 柔和顶部光晕 Header */}
        <div
          className={`relative flex items-center justify-between border-b border-soft bg-gradient-to-b px-5 py-3.5 transition-colors duration-300 ${activeColorMeta.modalGlowClass}`}
        >
          <div className="flex items-center gap-2.5">
            <span
              className={`flex h-7 w-7 items-center justify-center rounded-lg text-white shadow-sm ${activeColorMeta.swatchClass}`}
            >
              <Sparkles className="h-3.5 w-3.5" />
            </span>
            <div>
              <h3
                id="todo-modal-title"
                className="text-[15px] font-bold tracking-tight text-zinc-900 dark:text-white"
              >
                {mode === 'edit' ? '编辑待办' : '新增待办'}
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="关闭弹窗"
            className="inline-flex h-7.5 w-7.5 cursor-pointer items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-black/5 hover:text-zinc-900 dark:text-slate-400 dark:hover:bg-white/[0.08] dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="max-h-[calc(92vh-60px)] space-y-4 overflow-y-auto p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] thin-scroll"
        >
          {/* 标题输入 */}
          <div>
            <label
              htmlFor="todo-modal-title-input"
              className="mb-1.5 block text-[12px] font-semibold text-zinc-600 dark:text-slate-300"
            >
              待办内容
            </label>
            <input
              id="todo-modal-title-input"
              type="text"
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例如：每日背单词、每周一整理周报..."
              className="surface-muted w-full rounded-xl border border-soft px-3.5 py-2.5 text-[15px] text-zinc-900 placeholder:text-zinc-400 transition-all focus:border-emerald-500/70 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:text-white dark:placeholder:text-slate-500"
            />
          </div>

          {/* 日期 & 色条标签 */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="todo-modal-date-input"
                className="mb-1.5 flex items-center gap-1 text-[12px] font-semibold text-zinc-600 dark:text-slate-300"
              >
                <CalendarDays className="h-3.5 w-3.5 opacity-75" />
                <span>{repeatType === 'none' ? '日期' : '开始日期'}</span>
              </label>
              <input
                id="todo-modal-date-input"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="surface-muted w-full rounded-xl border border-soft px-3 py-2 text-[13px] text-zinc-900 transition-all focus:border-emerald-500/70 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:text-white"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between text-[12px]">
                <span className="font-semibold text-zinc-600 dark:text-slate-300">色条标签</span>
                <span className="text-[11px] font-medium text-zinc-500 dark:text-slate-400">
                  {activeColorMeta.label}
                </span>
              </div>
              <div
                role="group"
                aria-label="色条标签"
                className="surface-muted flex h-[38px] items-center justify-between rounded-xl border border-soft px-2.5"
              >
                {COLOR_ORDER.map((c) => {
                  const meta = COLOR_META[c];
                  const active = color === c;
                  return (
                    <button
                      key={c}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setColor(c)}
                      aria-label={`颜色：${meta.label}`}
                      title={meta.label}
                      className={`flex h-6.5 w-6.5 cursor-pointer items-center justify-center rounded-full transition-all ${meta.swatchClass} ${
                        active
                          ? 'scale-110 ring-2 ring-zinc-900/25 ring-offset-2 ring-offset-white dark:ring-white/85 dark:ring-offset-[#171a22]'
                          : 'opacity-70 hover:scale-105 hover:opacity-100'
                      }`}
                    >
                      {active && <Check className="h-3.5 w-3.5 text-white" strokeWidth={3} />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 时间段与提醒 */}
          <div className="surface-muted space-y-2.5 rounded-xl border border-soft p-3">
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-[12px] font-semibold text-zinc-600 dark:text-slate-300">
                <Clock className="h-3.5 w-3.5 opacity-75" />
                <span>时间段与提醒</span>
              </label>
              <span className="text-[11px] text-zinc-400 dark:text-slate-500">
                {startTime ? '可按时间段通知提醒' : '全天任务'}
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                aria-pressed={!startTime}
                onClick={() => {
                  setStartTime('');
                  setEndTime('');
                  setReminderMinutes(null);
                  setError('');
                }}
                className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[12px] font-medium transition-all ${
                  !startTime
                    ? 'border-emerald-500/60 bg-emerald-500/18 text-emerald-700 shadow-2xs dark:text-emerald-200'
                    : 'border-soft bg-white/50 text-zinc-600 hover:bg-black/5 dark:bg-white/[0.04] dark:text-slate-400 dark:hover:bg-white/[0.08] dark:hover:text-slate-200'
                }`}
              >
                全天
              </button>
              {TIME_SLOT_PRESETS.map((preset) => {
                const active = startTime === preset.startTime && endTime === preset.endTime;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      const wasUntimed = !startTime;
                      setStartTime(preset.startTime);
                      setEndTime(preset.endTime);
                      if (wasUntimed) setReminderMinutes(0);
                      setError('');
                    }}
                    className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[12px] font-medium transition-all ${
                      active
                        ? 'border-emerald-500/60 bg-emerald-500/18 text-emerald-700 shadow-2xs dark:text-emerald-200'
                        : 'border-soft bg-white/50 text-zinc-600 hover:bg-black/5 dark:bg-white/[0.04] dark:text-slate-400 dark:hover:bg-white/[0.08] dark:hover:text-slate-200'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  const slot = getNextSlotSuggestion();
                  const wasUntimed = !startTime;
                  setStartTime(slot.startTime);
                  setEndTime(slot.endTime);
                  if (wasUntimed) setReminderMinutes(0);
                  setError('');
                }}
                className="cursor-pointer rounded-lg border border-soft bg-white/50 px-2.5 py-1 text-[12px] font-medium text-emerald-700 transition-all hover:bg-emerald-500/12 dark:bg-white/[0.04] dark:text-emerald-300 dark:hover:bg-emerald-500/16"
              >
                近1小时
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="todo-modal-start-time-input"
                  className="mb-1 block text-[11px] text-zinc-500 dark:text-slate-400"
                >
                  开始时间
                </label>
                <input
                  id="todo-modal-start-time-input"
                  type="time"
                  value={startTime}
                  onChange={(e) => {
                    const nextStart = e.target.value;
                    const wasUntimed = !startTime;
                    setStartTime(nextStart);
                    if (!nextStart) {
                      setEndTime('');
                      setReminderMinutes(null);
                    } else if (wasUntimed) {
                      setReminderMinutes(0);
                    }
                    setError('');
                  }}
                  className="w-full rounded-lg border border-soft bg-white/80 px-2.5 py-1.5 text-[13px] tabular-nums text-zinc-900 focus:border-emerald-500 focus:outline-none dark:bg-black/30 dark:text-white"
                />
              </div>

              <div>
                <label
                  htmlFor="todo-modal-end-time-input"
                  className="mb-1 block text-[11px] text-zinc-500 dark:text-slate-400"
                >
                  结束时间（可选）
                </label>
                <input
                  id="todo-modal-end-time-input"
                  type="time"
                  value={endTime}
                  disabled={!startTime}
                  onChange={(e) => {
                    setEndTime(e.target.value);
                    setError('');
                  }}
                  className="w-full rounded-lg border border-soft bg-white/80 px-2.5 py-1.5 text-[13px] tabular-nums text-zinc-900 focus:border-emerald-500 focus:outline-none disabled:opacity-45 dark:bg-black/30 dark:text-white"
                />
              </div>
            </div>

            {startTime && (
              <div className="animate-fade-in space-y-2.5 border-t border-soft pt-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { label: '+30分', delta: 30 },
                    { label: '+1小时', delta: 60 },
                    { label: '+2小时', delta: 120 },
                  ].map((dur) => (
                    <button
                      key={dur.delta}
                      type="button"
                      onClick={() => {
                        const computed = addMinutesToTime(startTime, dur.delta);
                        if (computed) {
                          setEndTime(computed);
                          setError('');
                        }
                      }}
                      className="cursor-pointer rounded-md border border-soft bg-white/60 px-2 py-0.5 text-[11px] font-medium tabular-nums text-zinc-600 hover:bg-black/5 dark:bg-white/[0.04] dark:text-slate-300 dark:hover:bg-white/[0.08]"
                    >
                      {dur.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setStartTime('');
                      setEndTime('');
                      setReminderMinutes(null);
                      setError('');
                    }}
                    className="ml-auto cursor-pointer text-[11px] font-medium text-zinc-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400"
                  >
                    清除时间
                  </button>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center gap-1 text-[11px] font-medium text-zinc-500 dark:text-slate-400">
                    <Bell className="h-3 w-3" />
                    <span>通知提醒</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {REMINDER_OPTIONS.map((opt) => {
                      const active = reminderMinutes === opt.value;
                      return (
                        <button
                          key={String(opt.value)}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setReminderMinutes(opt.value)}
                          className={`cursor-pointer rounded-lg border px-2 py-1 text-[11px] font-medium transition-all ${
                            active
                              ? 'border-emerald-500/60 bg-emerald-500/18 text-emerald-700 shadow-2xs dark:text-emerald-200'
                              : 'border-soft bg-white/50 text-zinc-600 hover:bg-black/5 dark:bg-white/[0.04] dark:text-slate-400 dark:hover:bg-white/[0.08]'
                          }`}
                        >
                          {opt.shortLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {reminderMinutes !== null &&
                  notificationPermission !== 'granted' &&
                  notificationPermission !== 'unsupported' &&
                  onRequestNotificationPermission && (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-800 dark:text-amber-200">
                      <span>
                        {notificationPermission === 'denied'
                          ? '通知权限已被禁用，请在系统/浏览器设置开启'
                          : '尚未授权系统通知，开启后可弹窗提醒'}
                      </span>
                      {notificationPermission !== 'denied' && (
                        <button
                          type="button"
                          onClick={() => void onRequestNotificationPermission()}
                          className="shrink-0 cursor-pointer rounded-md bg-amber-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-amber-500"
                        >
                          开启通知权限
                        </button>
                      )}
                    </div>
                  )}
              </div>
            )}
          </div>

          {/* 优先级（带圆点指示灯） */}
          <div>
            <label className="mb-1.5 flex items-center gap-1 text-[12px] font-semibold text-zinc-600 dark:text-slate-300">
              <Flag className="h-3.5 w-3.5 opacity-75" />
              <span>优先级</span>
            </label>
            <div className="grid grid-cols-4 gap-2">
              {PRIORITY_ORDER.map((p) => {
                const meta = PRIORITY_META[p];
                const active = priority === p;
                return (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setPriority(p)}
                    className={`flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl border text-[12px] font-semibold transition-all ${
                      active
                        ? meta.activeButtonClass
                        : 'surface-muted border-soft text-zinc-600 hover:bg-black/5 dark:text-slate-400 dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    <span className={`h-2 w-2 rounded-full ${meta.dotClass}`} />
                    <span>{meta.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 重复规则（胶囊按钮组，告别丑陋原生下拉框） */}
          <div className="surface-muted space-y-2.5 rounded-xl border border-soft p-3">
            <label className="flex items-center gap-1.5 text-[12px] font-semibold text-zinc-600 dark:text-slate-300">
              <Repeat className="h-3.5 w-3.5 opacity-75" />
              <span>重复规则</span>
            </label>

            <div className="flex flex-wrap gap-1.5">
              {REPEAT_OPTIONS.map((opt) => {
                const active = repeatType === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setRepeatType(opt.value)}
                    className={`cursor-pointer rounded-lg border px-2.5 py-1.5 text-[12px] font-medium transition-all ${
                      active
                        ? 'border-emerald-500/60 bg-emerald-500/18 text-emerald-700 shadow-2xs dark:text-emerald-200'
                        : 'border-soft bg-white/50 text-zinc-600 hover:bg-black/5 dark:bg-white/[0.04] dark:text-slate-400 dark:hover:bg-white/[0.08] dark:hover:text-slate-200'
                    }`}
                  >
                    {opt.shortLabel}
                  </button>
                );
              })}
            </div>

            {repeatType !== 'none' && (
              <div className="animate-fade-in space-y-2 border-t border-soft pt-2.5">
                <div className="flex items-center justify-between gap-3">
                  <label
                    htmlFor="todo-modal-repeat-end-input"
                    className="shrink-0 text-[12px] text-zinc-500 dark:text-slate-400"
                  >
                    截止日期（可选）
                  </label>
                  <input
                    id="todo-modal-repeat-end-input"
                    type="date"
                    aria-label="重复截止日期"
                    value={repeatEndDate}
                    min={date}
                    onChange={(e) => setRepeatEndDate(e.target.value)}
                    className="rounded-lg border border-soft bg-white/80 px-2.5 py-1.5 text-[12px] text-zinc-900 focus:border-emerald-500 focus:outline-none dark:bg-black/30 dark:text-white"
                  />
                </div>
                {date && (
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                    规则预览：{formatRepeatSummary(repeatType, date, repeatEndDate || null)}
                    {isRecurringEdit && ' · 修改将同步整个系列'}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* 备注 */}
          <div>
            <label
              htmlFor="todo-modal-note-input"
              className="mb-1.5 flex items-center gap-1 text-[12px] font-semibold text-zinc-600 dark:text-slate-300"
            >
              <StickyNote className="h-3.5 w-3.5 opacity-75" />
              <span>备注（可选）</span>
            </label>
            <textarea
              id="todo-modal-note-input"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="补充细节、链接或检查清单..."
              className="surface-muted w-full resize-none rounded-xl border border-soft px-3.5 py-2 text-[13px] text-zinc-900 placeholder:text-zinc-400 transition-all focus:border-emerald-500/70 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:text-white dark:placeholder:text-slate-500"
            />
          </div>

          {/* 编辑态：完成状态切换 */}
          {mode === 'edit' && (
            <button
              type="button"
              role="checkbox"
              aria-checked={completed}
              onClick={() => setCompleted((v) => !v)}
              className="surface-muted flex w-full cursor-pointer items-center gap-2.5 rounded-xl border border-soft px-3.5 py-2.5 text-left text-[13px] font-medium text-zinc-700 transition-colors hover:border-emerald-500/40 dark:text-slate-200"
            >
              <span
                className={`flex h-4.5 w-4.5 items-center justify-center rounded-md border transition-colors ${
                  completed
                    ? 'border-emerald-500 bg-emerald-500 text-white'
                    : 'border-zinc-400 dark:border-slate-500'
                }`}
              >
                {completed && <Check className="h-3 w-3" strokeWidth={3} />}
              </span>
              <span>
                {isRecurringEdit
                  ? completed
                    ? `当天（${occurrenceDate}）已完成`
                    : `标记当天（${occurrenceDate}）为已完成`
                  : completed
                    ? '已完成（点击恢复为待办）'
                    : '标记为已完成'}
              </span>
            </button>
          )}

          {error && (
            <p
              role="alert"
              className="rounded-xl border border-rose-500/30 bg-rose-500/12 px-3 py-2 text-[12px] text-rose-700 dark:text-rose-300"
            >
              {error}
            </p>
          )}

          {/* 重复待办删除选项 */}
          {isRecurringEdit && confirmDeleteSeries && (
            <div className="animate-fade-in space-y-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3">
              <p className="text-[12px] font-medium text-rose-700 dark:text-rose-300">
                这是一条重复待办，请选择删除范围：
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleDeleteTodayOnly}
                  className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-rose-400/50 bg-white/80 px-3 text-[12px] font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:bg-black/30 dark:text-rose-200 dark:hover:bg-rose-500/20"
                >
                  仅删当天（{occurrenceDate}）
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleDeleteSeries}
                  className="inline-flex h-8 cursor-pointer items-center rounded-lg bg-rose-600 px-3 text-[12px] font-medium text-white hover:bg-rose-500 disabled:opacity-50"
                >
                  删除全部系列
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteSeries(false)}
                  className="ml-auto cursor-pointer text-[12px] text-zinc-500 hover:text-zinc-800 dark:text-slate-400 dark:hover:text-white"
                >
                  取消
                </button>
              </div>
            </div>
          )}

          {/* 底部按钮 */}
          <div className="flex items-center justify-between pt-1">
            {mode === 'edit' ? (
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  if (isRecurringEdit) {
                    setConfirmDeleteSeries((v) => !v);
                  } else {
                    void handleDeleteSeries();
                  }
                }}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl px-3 text-[13px] font-medium text-rose-600 transition-colors hover:bg-rose-500/12 disabled:opacity-50 dark:text-rose-400"
              >
                <Trash2 className="h-4 w-4" />
                <span>删除</span>
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-9 cursor-pointer items-center rounded-xl border border-soft px-4 text-[13px] font-medium text-zinc-700 transition-colors hover:bg-black/5 dark:text-slate-300 dark:hover:bg-white/[0.06]"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex h-9 cursor-pointer items-center rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-5 text-[13px] font-semibold text-white shadow-[0_6px_18px_-4px_rgba(16,185,129,0.55)] transition-all hover:brightness-105 active:scale-[0.98] disabled:opacity-50"
              >
                {submitting ? '保存中...' : '保存待办'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
