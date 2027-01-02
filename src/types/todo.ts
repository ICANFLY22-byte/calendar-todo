export type TodoColor = 'emerald' | 'blue' | 'amber' | 'rose' | 'violet';

export type TodoPriority = 'none' | 'low' | 'medium' | 'high';

export const PRIORITY_ORDER: readonly TodoPriority[] = ['none', 'low', 'medium', 'high'];

export const PRIORITY_RANK: Record<TodoPriority, number> = {
  high: 0,
  medium: 1,
  low: 2,
  none: 3,
};

export interface PriorityStyleMeta {
  label: string;
  shortLabel: string;
  dotClass: string;
  badgeClass: string;
  activeButtonClass: string;
}

export const PRIORITY_META: Record<TodoPriority, PriorityStyleMeta> = {
  none: {
    label: '无',
    shortLabel: '',
    dotClass: 'bg-zinc-400 dark:bg-zinc-500',
    badgeClass: '',
    activeButtonClass:
      'border-zinc-400/80 bg-zinc-200/80 text-zinc-900 shadow-2xs dark:border-zinc-500/70 dark:bg-zinc-700/60 dark:text-zinc-100',
  },
  low: {
    label: '低',
    shortLabel: '低',
    dotClass: 'bg-sky-500 dark:bg-sky-400',
    badgeClass:
      'bg-sky-500/15 text-sky-700 border-sky-400/40 dark:bg-sky-500/20 dark:text-sky-200 dark:border-sky-400/35',
    activeButtonClass:
      'border-sky-500/70 bg-sky-500/14 text-sky-700 shadow-[0_0_0_1px_rgba(14,165,233,0.18)] dark:border-sky-400/60 dark:bg-sky-500/20 dark:text-sky-200',
  },
  medium: {
    label: '中',
    shortLabel: '中',
    dotClass: 'bg-amber-500 dark:bg-amber-400',
    badgeClass:
      'bg-amber-500/15 text-amber-800 border-amber-400/45 dark:bg-amber-500/22 dark:text-amber-200 dark:border-amber-400/35',
    activeButtonClass:
      'border-amber-500/70 bg-amber-500/14 text-amber-800 shadow-[0_0_0_1px_rgba(245,158,11,0.2)] dark:border-amber-400/60 dark:bg-amber-500/20 dark:text-amber-200',
  },
  high: {
    label: '高',
    shortLabel: '高',
    dotClass: 'bg-rose-500 dark:bg-rose-400',
    badgeClass:
      'bg-rose-500/15 text-rose-700 border-rose-400/45 dark:bg-rose-500/22 dark:text-rose-200 dark:border-rose-400/40',
    activeButtonClass:
      'border-rose-500/75 bg-rose-500/15 text-rose-700 shadow-[0_0_0_1px_rgba(244,63,94,0.22)] dark:border-rose-400/65 dark:bg-rose-500/22 dark:text-rose-200',
  },
};

export type RepeatType = 'none' | 'daily' | 'weekdays' | 'weekly' | 'monthly';

export const REPEAT_OPTIONS: readonly { value: RepeatType; label: string; shortLabel: string }[] = [
  { value: 'none', label: '不重复', shortLabel: '不重复' },
  { value: 'daily', label: '每天', shortLabel: '每天' },
  { value: 'weekdays', label: '工作日（周一至周五）', shortLabel: '工作日' },
  { value: 'weekly', label: '每周', shortLabel: '每周' },
  { value: 'monthly', label: '每月', shortLabel: '每月' },
];

export const REMINDER_OPTIONS: readonly {
  value: number | null;
  label: string;
  shortLabel: string;
}[] = [
  { value: null, label: '不提醒', shortLabel: '不提醒' },
  { value: 0, label: '准点提醒', shortLabel: '准点' },
  { value: 5, label: '提前 5 分钟', shortLabel: '提前5分' },
  { value: 15, label: '提前 15 分钟', shortLabel: '提前15分' },
  { value: 30, label: '提前 30 分钟', shortLabel: '提前30分' },
  { value: 60, label: '提前 1 小时', shortLabel: '提前1小时' },
];

export const TIME_SLOT_PRESETS: readonly {
  id: string;
  label: string;
  startTime: string;
  endTime: string;
}[] = [
  { id: 'morning', label: '上午', startTime: '09:00', endTime: '11:30' },
  { id: 'afternoon', label: '下午', startTime: '14:00', endTime: '17:00' },
  { id: 'evening', label: '晚上', startTime: '19:30', endTime: '21:30' },
];

export interface TodoItem {
  id: string;
  userId: string;
  title: string;
  date: string; // YYYY-MM-DD (开始日期 / 单次日期，本地时区)
  completed: boolean;
  color: TodoColor;
  priority: TodoPriority;
  note: string;
  repeatType: RepeatType;
  repeatEndDate: string | null; // YYYY-MM-DD 或 null 表示永久重复
  completedDates: string[]; // 重复任务已完成的具体日期列表
  excludedDates: string[]; // 重复任务被「仅删当天」跳过的日期列表
  startTime: string | null; // HH:mm（本地时区，null 表示全天任务）
  endTime: string | null; // HH:mm（须晚于 startTime，可为 null）
  reminderMinutes: number | null; // 提前提醒分钟数（0=准点，null=不提醒）
  createdAt: string;
  updatedAt: string;
}

export interface CalendarTodoInstance {
  todo: TodoItem;
  instanceKey: string; // `${todo.id}::${occurrenceDate}`
  occurrenceDate: string; // YYYY-MM-DD
  completed: boolean;
  isRecurring: boolean;
}

export interface CreateTodoInput {
  id?: string;
  title: string;
  date: string; // YYYY-MM-DD
  color?: TodoColor;
  priority?: TodoPriority;
  note?: string;
  repeatType?: RepeatType;
  repeatEndDate?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  reminderMinutes?: number | null;
}

export interface UpdateTodoInput {
  title?: string;
  date?: string;
  completed?: boolean;
  color?: TodoColor;
  priority?: TodoPriority;
  note?: string;
  repeatType?: RepeatType;
  repeatEndDate?: string | null;
  completedDates?: string[];
  excludedDates?: string[];
  startTime?: string | null;
  endTime?: string | null;
  reminderMinutes?: number | null;
}

export type SyncStatus = 'local' | 'syncing' | 'synced' | 'offline' | 'error';

export type ConfigSource = 'env' | 'storage' | 'none';

export interface SupabaseConfig {
  url: string;
  anonKey: string;
  source: ConfigSource;
}

export interface ColorStyleMeta {
  label: string;
  swatchClass: string;
  dotClass: string;
  accentBarClass: string;
  modalTopBarClass: string;
  modalGlowClass: string;
  pillClass: string;
  pillCompletedClass: string;
  checkBorderClass: string;
  checkFillClass: string;
}

export const COLOR_ORDER: TodoColor[] = ['emerald', 'blue', 'amber', 'rose', 'violet'];

export const COLOR_META: Record<TodoColor, ColorStyleMeta> = {
  emerald: {
    label: '翠绿',
    swatchClass: 'bg-gradient-to-br from-emerald-400 to-teal-600',
    dotClass: 'bg-emerald-500 dark:bg-emerald-400',
    accentBarClass: 'border-l-emerald-500 dark:border-l-emerald-400',
    modalTopBarClass: 'from-emerald-400 via-teal-400 to-cyan-400',
    modalGlowClass: 'from-emerald-500/18 via-teal-500/8 to-transparent',
    pillClass:
      'border-l-[3px] border-l-emerald-500 dark:border-l-emerald-400 bg-emerald-50/90 hover:bg-emerald-100/90 text-emerald-900 border-emerald-200/80 dark:bg-emerald-500/[0.13] dark:hover:bg-emerald-500/[0.2] dark:text-emerald-100 dark:border-emerald-400/20',
    pillCompletedClass:
      'border-l-[3px] border-l-emerald-500/35 bg-zinc-100/70 text-zinc-500 border-zinc-200/70 dark:bg-white/[0.03] dark:text-zinc-500 dark:border-white/[0.06]',
    checkBorderClass: 'border-emerald-600/60 dark:border-emerald-400/70',
    checkFillClass: 'bg-emerald-600 border-emerald-600 dark:bg-emerald-500 dark:border-emerald-500 text-white',
  },
  blue: {
    label: '蔚蓝',
    swatchClass: 'bg-gradient-to-br from-sky-400 to-blue-600',
    dotClass: 'bg-sky-500 dark:bg-sky-400',
    accentBarClass: 'border-l-sky-500 dark:border-l-sky-400',
    modalTopBarClass: 'from-sky-400 via-blue-400 to-indigo-400',
    modalGlowClass: 'from-sky-500/18 via-blue-500/8 to-transparent',
    pillClass:
      'border-l-[3px] border-l-sky-500 dark:border-l-sky-400 bg-sky-50/90 hover:bg-sky-100/90 text-sky-900 border-sky-200/80 dark:bg-sky-500/[0.13] dark:hover:bg-sky-500/[0.2] dark:text-sky-100 dark:border-sky-400/20',
    pillCompletedClass:
      'border-l-[3px] border-l-sky-500/35 bg-zinc-100/70 text-zinc-500 border-zinc-200/70 dark:bg-white/[0.03] dark:text-zinc-500 dark:border-white/[0.06]',
    checkBorderClass: 'border-sky-600/60 dark:border-sky-400/70',
    checkFillClass: 'bg-sky-600 border-sky-600 dark:bg-sky-500 dark:border-sky-500 text-white',
  },
  amber: {
    label: '琥珀',
    swatchClass: 'bg-gradient-to-br from-amber-400 to-orange-500',
    dotClass: 'bg-amber-500 dark:bg-amber-400',
    accentBarClass: 'border-l-amber-500 dark:border-l-amber-400',
    modalTopBarClass: 'from-amber-400 via-orange-400 to-yellow-400',
    modalGlowClass: 'from-amber-500/18 via-orange-500/8 to-transparent',
    pillClass:
      'border-l-[3px] border-l-amber-500 dark:border-l-amber-400 bg-amber-50/90 hover:bg-amber-100/90 text-amber-900 border-amber-200/80 dark:bg-amber-500/[0.13] dark:hover:bg-amber-500/[0.2] dark:text-amber-100 dark:border-amber-400/20',
    pillCompletedClass:
      'border-l-[3px] border-l-amber-500/35 bg-zinc-100/70 text-zinc-500 border-zinc-200/70 dark:bg-white/[0.03] dark:text-zinc-500 dark:border-white/[0.06]',
    checkBorderClass: 'border-amber-600/60 dark:border-amber-400/70',
    checkFillClass: 'bg-amber-600 border-amber-600 dark:bg-amber-500 dark:border-amber-500 text-white',
  },
  rose: {
    label: '绯红',
    swatchClass: 'bg-gradient-to-br from-rose-400 to-pink-600',
    dotClass: 'bg-rose-500 dark:bg-rose-400',
    accentBarClass: 'border-l-rose-500 dark:border-l-rose-400',
    modalTopBarClass: 'from-rose-400 via-pink-400 to-fuchsia-400',
    modalGlowClass: 'from-rose-500/18 via-pink-500/8 to-transparent',
    pillClass:
      'border-l-[3px] border-l-rose-500 dark:border-l-rose-400 bg-rose-50/90 hover:bg-rose-100/90 text-rose-900 border-rose-200/80 dark:bg-rose-500/[0.13] dark:hover:bg-rose-500/[0.2] dark:text-rose-100 dark:border-rose-400/20',
    pillCompletedClass:
      'border-l-[3px] border-l-rose-500/35 bg-zinc-100/70 text-zinc-500 border-zinc-200/70 dark:bg-white/[0.03] dark:text-zinc-500 dark:border-white/[0.06]',
    checkBorderClass: 'border-rose-600/60 dark:border-rose-400/70',
    checkFillClass: 'bg-rose-600 border-rose-600 dark:bg-rose-500 dark:border-rose-500 text-white',
  },
  violet: {
    label: '罗兰',
    swatchClass: 'bg-gradient-to-br from-violet-400 to-purple-600',
    dotClass: 'bg-violet-500 dark:bg-violet-400',
    accentBarClass: 'border-l-violet-500 dark:border-l-violet-400',
    modalTopBarClass: 'from-violet-400 via-purple-400 to-indigo-400',
    modalGlowClass: 'from-violet-500/18 via-purple-500/8 to-transparent',
    pillClass:
      'border-l-[3px] border-l-violet-500 dark:border-l-violet-400 bg-violet-50/90 hover:bg-violet-100/90 text-violet-900 border-violet-200/80 dark:bg-violet-500/[0.14] dark:hover:bg-violet-500/[0.22] dark:text-violet-100 dark:border-violet-400/20',
    pillCompletedClass:
      'border-l-[3px] border-l-violet-500/35 bg-zinc-100/70 text-zinc-500 border-zinc-200/70 dark:bg-white/[0.03] dark:text-zinc-500 dark:border-white/[0.06]',
    checkBorderClass: 'border-violet-600/60 dark:border-violet-400/70',
    checkFillClass: 'bg-violet-600 border-violet-600 dark:bg-violet-500 dark:border-violet-500 text-white',
  },
};
