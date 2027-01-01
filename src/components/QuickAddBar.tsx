import { memo, useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';

interface QuickAddBarProps {
  dateKey: string;
  placeholder: string;
  ariaLabel: string;
  variant: 'sidebar' | 'mobile' | 'modal';
  onSubmit: (dateKey: string, title: string) => Promise<void>;
}

/**
 * 状态完全隔离的快速输入组件：打字过程只重绘输入框自身，绝不触发月历网格/侧边栏重渲染
 */
export const QuickAddBar = memo(function QuickAddBar({
  dateKey,
  placeholder,
  ariaLabel,
  variant,
  onSubmit,
}: QuickAddBarProps) {
  const [value, setValue] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = value.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    setValue('');
    void onSubmit(dateKey, trimmed)
      .catch(() => {
        setValue(trimmed);
      })
      .finally(() => {
        setSubmitting(false);
      });
  };

  if (variant === 'sidebar') {
    return (
      <form onSubmit={handleSubmit} className="shrink-0 px-3 pt-3">
        <div className="surface-muted flex items-center gap-1.5 rounded-xl border border-soft px-2.5 py-1.5 transition-colors focus-within:border-emerald-500/60">
          <input
            type="text"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={placeholder}
            className="min-w-0 flex-1 bg-transparent py-0.5 text-[13px] text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
          />
          <button
            type="submit"
            disabled={!value.trim() || submitting}
            aria-label={ariaLabel}
            className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-emerald-500 text-white transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2.5} />
          </button>
        </div>
      </form>
    );
  }

  if (variant === 'mobile') {
    return (
      <form onSubmit={handleSubmit} className="shrink-0 px-3 pb-2.5 pt-1">
        <div className="surface-card flex items-center gap-2 rounded-2xl border px-3.5 py-2 shadow-sm transition-colors focus-within:border-emerald-500/60">
          <input
            type="text"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={placeholder}
            className="min-w-0 flex-1 bg-transparent text-[14px] text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:text-white dark:placeholder:text-slate-500"
          />
          <button
            type="submit"
            disabled={!value.trim() || submitting}
            aria-label={ariaLabel}
            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-teal-500 text-white shadow-sm transition-all disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Plus className="h-4 w-4" strokeWidth={2.5} />
          </button>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="shrink-0 border-b border-soft p-3">
      <div className="flex items-center gap-2">
        <input
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={placeholder}
          className="surface-muted min-w-0 flex-1 rounded-xl border border-soft px-3 py-1.5 text-[13px] text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-500/70 focus:outline-none dark:text-white dark:placeholder:text-slate-500"
        />
        <button
          type="submit"
          disabled={!value.trim() || submitting}
          aria-label={ariaLabel}
          className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-teal-500 text-white shadow-sm disabled:opacity-40"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>
    </form>
  );
});
