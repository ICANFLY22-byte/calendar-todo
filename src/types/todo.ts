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
  badgeClass: string;
  activeButtonClass: string;
}

export const PRIORITY_META: Record<TodoPriority, PriorityStyleMeta> = {
  none: {
    label: '无',
    shortLabel: '',
    badgeClass: '',
    activeButtonClass:
      'border-zinc-400 bg-zinc-200/80 text-zinc-900 dark:border-zinc-500 dark:bg-zinc-700/70 dark:text-[#ececef]',
  },
  low: {
    label: '低',
    shortLabel: '低',
    badgeClass:
      'bg-sky-500/15 text-sky-700 border-sky-300/80 dark:bg-sky-500/25 dark:text-sky-200 dark:border-sky-500/40',
    activeButtonClass:
      'border-sky-500/70 bg-sky-500/15 text-sky-700 dark:border-sky-400/60 dark:bg-sky-500/20 dark:text-sky-200',
  },
  medium: {
    label: '中',
    shortLabel: '中',
    badgeClass:
      'bg-amber-500/15 text-amber-800 border-amber-300/80 dark:bg-amber-500/25 dark:text-amber-200 dark:border-amber-500/40',
    activeButtonClass:
      'border-amber-500/70 bg-amber-500/15 text-amber-800 dark:border-amber-400/60 dark:bg-amber-500/20 dark:text-amber-200',
  },
  high: {
    label: '高',
    shortLabel: '高',
    badgeClass:
      'bg-rose-500/15 text-rose-700 border-rose-300/80 dark:bg-rose-500/25 dark:text-rose-200 dark:border-rose-500/40',
    activeButtonClass:
      'border-rose-500/70 bg-rose-500/15 text-rose-700 dark:border-rose-400/60 dark:bg-rose-500/20 dark:text-rose-200',
  },
};

export type RepeatType = 'none' | 'daily' | 'weekdays' | 'weekly' | 'monthly';

export const REPEAT_OPTIONS: readonly { value: RepeatType; label: string }[] = [
  { value: 'none', label: '不重复' },
  { value: 'daily', label: '每天' },
  { value: 'weekdays', label: '工作日（周一至周五）' },
  { value: 'weekly', label: '每周' },
  { value: 'monthly', label: '每月' },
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
  title: string;
  date: string; // YYYY-MM-DD
  color?: TodoColor;
  priority?: TodoPriority;
  note?: string;
  repeatType?: RepeatType;
  repeatEndDate?: string | null;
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
  pillClass: string;
  pillCompletedClass: string;
  checkBorderClass: string;
  checkFillClass: string;
}

export const COLOR_ORDER: TodoColor[] = ['emerald', 'blue', 'amber', 'rose', 'violet'];

export const COLOR_META: Record<TodoColor, ColorStyleMeta> = {
  emerald: {
    label: '翠绿',
    swatchClass: 'bg-emerald-500',
    dotClass: 'bg-emerald-500 dark:bg-emerald-400',
    pillClass:
      'bg-[#e6f7ee] hover:bg-[#d5f2e3] text-[#115e38] border-[#b7e4cc] dark:bg-[#1d4431] dark:hover:bg-[#23533b] dark:text-[#c7f2da] dark:border-[#2a6246]/70',
    pillCompletedClass:
      'bg-[#f1f5f3] text-[#6b7f75] border-[#dce6e1] dark:bg-[#172820] dark:text-[#6f9280] dark:border-[#22392d]',
    checkBorderClass: 'border-emerald-600/60 dark:border-emerald-400/70',
    checkFillClass: 'bg-emerald-600 border-emerald-600 dark:bg-emerald-500 dark:border-emerald-500 text-white',
  },
  blue: {
    label: '蔚蓝',
    swatchClass: 'bg-sky-500',
    dotClass: 'bg-sky-500 dark:bg-sky-400',
    pillClass:
      'bg-[#e8f4fd] hover:bg-[#d7ebfb] text-[#0c4a6e] border-[#badcf7] dark:bg-[#18354b] dark:hover:bg-[#1e435e] dark:text-[#c6e6fb] dark:border-[#275171]/70',
    pillCompletedClass:
      'bg-[#f1f4f7] text-[#6d7c89] border-[#dce3ea] dark:bg-[#17222b] dark:text-[#6f8799] dark:border-[#22323f]',
    checkBorderClass: 'border-sky-600/60 dark:border-sky-400/70',
    checkFillClass: 'bg-sky-600 border-sky-600 dark:bg-sky-500 dark:border-sky-500 text-white',
  },
  amber: {
    label: '琥珀',
    swatchClass: 'bg-amber-500',
    dotClass: 'bg-amber-500 dark:bg-amber-400',
    pillClass:
      'bg-[#fef5e4] hover:bg-[#fdecce] text-[#7c4308] border-[#f6d9a6] dark:bg-[#443118] dark:hover:bg-[#533c1e] dark:text-[#fae1b7] dark:border-[#694d26]/70',
    pillCompletedClass:
      'bg-[#f6f4ef] text-[#837a6c] border-[#e4ded4] dark:bg-[#272017] dark:text-[#8f806c] dark:border-[#392f22]',
    checkBorderClass: 'border-amber-600/60 dark:border-amber-400/70',
    checkFillClass: 'bg-amber-600 border-amber-600 dark:bg-amber-500 dark:border-amber-500 text-white',
  },
  rose: {
    label: '绯红',
    swatchClass: 'bg-rose-500',
    dotClass: 'bg-rose-500 dark:bg-rose-400',
    pillClass:
      'bg-[#fdecef] hover:bg-[#fbdce2] text-[#881337] border-[#f6c1cb] dark:bg-[#47202a] dark:hover:bg-[#572733] dark:text-[#fbd0da] dark:border-[#6e3140]/70',
    pillCompletedClass:
      'bg-[#f7f2f3] text-[#847276] border-[#e6dde0] dark:bg-[#28191d] dark:text-[#917179] dark:border-[#3a252a]',
    checkBorderClass: 'border-rose-600/60 dark:border-rose-400/70',
    checkFillClass: 'bg-rose-600 border-rose-600 dark:bg-rose-500 dark:border-rose-500 text-white',
  },
  violet: {
    label: '罗兰',
    swatchClass: 'bg-violet-500',
    dotClass: 'bg-violet-500 dark:bg-violet-400',
    pillClass:
      'bg-[#f2ecfe] hover:bg-[#e7dcfe] text-[#4c1d95] border-[#d4c1fa] dark:bg-[#31234d] dark:hover:bg-[#3c2b5e] dark:text-[#dfd2fc] dark:border-[#4b3675]/70',
    pillCompletedClass:
      'bg-[#f4f2f7] text-[#7c7487] border-[#e2dde8] dark:bg-[#201a2a] dark:text-[#847896] dark:border-[#30273f]',
    checkBorderClass: 'border-violet-600/60 dark:border-violet-400/70',
    checkFillClass: 'bg-violet-600 border-violet-600 dark:bg-violet-500 dark:border-violet-500 text-white',
  },
};
