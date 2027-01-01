import { useEffect, useState, type FormEvent } from 'react';
import { Check, Trash2, X } from 'lucide-react';
import {
  COLOR_META,
  COLOR_ORDER,
  type CreateTodoInput,
  type TodoColor,
  type TodoItem,
  type UpdateTodoInput,
} from '../types/todo';

interface TodoModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialDate: string;
  todo?: TodoItem | null;
  onClose: () => void;
  onCreate: (input: CreateTodoInput) => Promise<unknown>;
  onUpdate: (id: string, patch: UpdateTodoInput) => Promise<unknown>;
  onDelete: (id: string) => Promise<unknown>;
}

export function TodoModal({
  open,
  mode,
  initialDate,
  todo,
  onClose,
  onCreate,
  onUpdate,
  onDelete,
}: TodoModalProps) {
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(initialDate);
  const [color, setColor] = useState<TodoColor>('emerald');
  const [note, setNote] = useState('');
  const [completed, setCompleted] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    if (mode === 'edit' && todo) {
      setTitle(todo.title);
      setDate(todo.date);
      setColor(todo.color);
      setNote(todo.note);
      setCompleted(todo.completed);
    } else {
      setTitle('');
      setDate(initialDate);
      setColor('emerald');
      setNote('');
      setCompleted(false);
    }
  }, [open, mode, todo, initialDate]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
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

    setSubmitting(true);
    setError('');
    try {
      if (mode === 'edit' && todo) {
        await onUpdate(todo.id, {
          title: trimmed,
          date,
          color,
          note,
          completed,
        });
      } else {
        await onCreate({
          title: trimmed,
          date,
          color,
          note,
        });
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败，请重试');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!todo || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      await onDelete(todo.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '删除失败，请重试');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="todo-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-2xl border border-zinc-200 bg-white shadow-2xl sm:rounded-xl dark:border-[#2e2e35] dark:bg-[#1c1c20]"
      >
        <div className="flex items-center justify-between border-b border-zinc-200/80 px-4 py-3 dark:border-[#2a2a30]">
          <h3
            id="todo-modal-title"
            className="text-[15px] font-semibold text-zinc-900 dark:text-[#ececef]"
          >
            {mode === 'edit' ? '编辑待办' : '新增待办'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭弹窗"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-800 dark:text-[#8e8e93] dark:hover:bg-[#2a2a30] dark:hover:text-[#ececef]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="safe-bottom space-y-4 p-4">
          {/* 标题 */}
          <div>
            <label className="mb-1.5 block text-[12px] font-medium text-zinc-600 dark:text-[#a1a1aa]">
              待办内容
            </label>
            <input
              type="text"
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例如：完成项目周报、调试电机带宽..."
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-[14px] text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-[#303038] dark:bg-[#141417] dark:text-[#ececef] dark:placeholder:text-[#5c5c66] dark:focus:border-emerald-500/70 dark:focus:bg-[#141417]"
            />
          </div>

          {/* 日期 & 颜色 */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-[12px] font-medium text-zinc-600 dark:text-[#a1a1aa]">
                日期
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-[13px] text-zinc-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-[#303038] dark:bg-[#141417] dark:text-[#ececef] dark:focus:border-emerald-500/70 dark:focus:bg-[#141417]"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-[12px] font-medium text-zinc-600 dark:text-[#a1a1aa]">
                色条标签
              </label>
              <div className="flex h-[38px] items-center gap-2">
                {COLOR_ORDER.map((c) => {
                  const meta = COLOR_META[c];
                  const active = color === c;
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      aria-label={`颜色：${meta.label}`}
                      title={meta.label}
                      className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition-transform ${meta.swatchClass} ${
                        active
                          ? 'scale-110 ring-2 ring-zinc-900/25 ring-offset-2 ring-offset-white dark:ring-white/80 dark:ring-offset-[#1c1c20]'
                          : 'opacity-75 hover:opacity-100'
                      }`}
                    >
                      {active && <Check className="h-3.5 w-3.5 text-white" strokeWidth={3} />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 备注 */}
          <div>
            <label className="mb-1.5 block text-[12px] font-medium text-zinc-600 dark:text-[#a1a1aa]">
              备注（可选）
            </label>
            <textarea
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="补充细节、链接或检查清单..."
              className="w-full resize-none rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-[13px] text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-[#303038] dark:bg-[#141417] dark:text-[#ececef] dark:placeholder:text-[#5c5c66] dark:focus:border-emerald-500/70 dark:focus:bg-[#141417]"
            />
          </div>

          {/* 编辑态：完成状态切换 */}
          {mode === 'edit' && (
            <button
              type="button"
              onClick={() => setCompleted((v) => !v)}
              className="flex w-full cursor-pointer items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50/70 px-3 py-2 text-left text-[13px] text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-[#2e2e36] dark:bg-[#16161a] dark:text-[#d4d4d8] dark:hover:bg-[#222228]"
            >
              <span
                className={`flex h-4 w-4 items-center justify-center rounded border ${
                  completed
                    ? 'border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-500'
                    : 'border-zinc-400 dark:border-zinc-500'
                }`}
              >
                {completed && <Check className="h-3 w-3" strokeWidth={3} />}
              </span>
              <span>{completed ? '已完成（点击恢复为待办）' : '标记为已完成'}</span>
            </button>
          )}

          {error && (
            <p className="rounded-md bg-rose-50 px-3 py-2 text-[12px] text-rose-700 dark:bg-rose-500/12 dark:text-rose-300">
              {error}
            </p>
          )}

          {/* 底部按钮 */}
          <div className="flex items-center justify-between pt-1">
            {mode === 'edit' ? (
              <button
                type="button"
                disabled={submitting}
                onClick={handleDelete}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium text-rose-600 transition-colors hover:bg-rose-50 disabled:opacity-50 dark:text-rose-400 dark:hover:bg-rose-500/12"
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
                className="inline-flex h-9 cursor-pointer items-center rounded-lg border border-zinc-200 px-3.5 text-[13px] font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-[#303038] dark:text-[#d4d4d8] dark:hover:bg-[#27272e]"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex h-9 cursor-pointer items-center rounded-lg bg-emerald-600 px-4 text-[13px] font-medium text-white transition-colors hover:bg-emerald-500 disabled:opacity-50 dark:bg-[#1d4431] dark:text-[#c7f2da] dark:ring-1 dark:ring-[#2d6d4d] dark:hover:bg-[#24563e]"
              >
                {submitting ? '保存中...' : '保存'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
