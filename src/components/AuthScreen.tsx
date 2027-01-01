import { useState, type FormEvent } from 'react';
import { CalendarCheck2, Loader2, Moon, Settings2, Sun } from 'lucide-react';

interface AuthScreenProps {
  isDark: boolean;
  onToggleTheme: () => void;
  onSignIn: (email: string, password: string) => Promise<void>;
  onSignUp: (email: string, password: string) => Promise<{ needsEmailConfirm: boolean }>;
  onOpenSettings: () => void;
  onUseLocalPreview: () => void;
}

export function AuthScreen({
  isDark,
  onToggleTheme,
  onSignIn,
  onSignUp,
  onOpenSettings,
  onUseLocalPreview,
}: AuthScreenProps) {
  const [tab, setTab] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    if (!email.trim() || !password) {
      setError('请填写邮箱和密码');
      return;
    }

    setSubmitting(true);
    try {
      if (tab === 'signin') {
        await onSignIn(email, password);
      } else {
        const res = await onSignUp(email, password);
        if (res.needsEmailConfirm) {
          setInfo('注册成功！请前往邮箱点击验证链接后再登录。');
          setTab('signin');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败，请重试');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="app-canvas safe-top safe-bottom relative flex h-full w-full items-center justify-center px-4">
      <div className="absolute right-4 top-[calc(1rem+env(safe-area-inset-top,0px))] flex items-center gap-1.5">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label="切换主题"
          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-200/70 dark:text-[#9c9ca4] dark:hover:bg-[#24242a]"
        >
          {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="云端连接设置"
          title="修改 Supabase 连接设置"
          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-200/70 dark:text-[#9c9ca4] dark:hover:bg-[#24242a]"
        >
          <Settings2 className="h-4 w-4" />
        </button>
      </div>

      <div className="surface-elevated animate-modal-in w-full max-w-sm rounded-3xl border p-6 shadow-[0_24px_70px_-20px_rgba(0,0,0,0.5)]">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-600/12 text-emerald-600 dark:bg-emerald-500/18 dark:text-emerald-400">
            <CalendarCheck2 className="h-6 w-6" strokeWidth={2.2} />
          </div>
          <h1 className="text-[19px] font-semibold tracking-tight text-zinc-900 dark:text-[#ececef]">
            待办清单
          </h1>
          <p className="mt-1 text-[13px] text-zinc-500 dark:text-[#8e8e93]">
            登录个人账号，PC 与手机实时同步
          </p>
        </div>

        <div className="mb-4 grid grid-cols-2 rounded-lg bg-zinc-100 p-1 dark:bg-[#141416]">
          <button
            type="button"
            onClick={() => {
              setTab('signin');
              setError('');
              setInfo('');
            }}
            className={`cursor-pointer rounded-md py-1.5 text-[13px] font-medium transition-colors ${
              tab === 'signin'
                ? 'bg-white text-zinc-900 shadow-2xs dark:bg-[#25252b] dark:text-[#ececef]'
                : 'text-zinc-500 hover:text-zinc-700 dark:text-[#8e8e93] dark:hover:text-[#d4d4d8]'
            }`}
          >
            登录
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('signup');
              setError('');
              setInfo('');
            }}
            className={`cursor-pointer rounded-md py-1.5 text-[13px] font-medium transition-colors ${
              tab === 'signup'
                ? 'bg-white text-zinc-900 shadow-2xs dark:bg-[#25252b] dark:text-[#ececef]'
                : 'text-zinc-500 hover:text-zinc-700 dark:text-[#8e8e93] dark:hover:text-[#d4d4d8]'
            }`}
          >
            注册
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-[12px] font-medium text-zinc-600 dark:text-[#a1a1aa]">
              邮箱
            </label>
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-[14px] text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-[#303038] dark:bg-[#141417] dark:text-[#ececef] dark:placeholder:text-[#5c5c66] dark:focus:bg-[#141417]"
            />
          </div>

          <div>
            <label className="mb-1 block text-[12px] font-medium text-zinc-600 dark:text-[#a1a1aa]">
              密码
            </label>
            <input
              type="password"
              autoComplete={tab === 'signin' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={tab === 'signup' ? '至少 6 位字符' : '输入登录密码'}
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-[14px] text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-[#303038] dark:bg-[#141417] dark:text-[#ececef] dark:placeholder:text-[#5c5c66] dark:focus:bg-[#141417]"
            />
          </div>

          {error && (
            <p className="rounded-md bg-rose-50 px-3 py-2 text-[12px] text-rose-700 dark:bg-rose-500/12 dark:text-rose-300">
              {error}
            </p>
          )}
          {info && (
            <p className="rounded-md bg-emerald-50 px-3 py-2 text-[12px] text-emerald-700 dark:bg-emerald-500/12 dark:text-emerald-300">
              {info}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-emerald-600 text-[14px] font-medium text-white transition-colors hover:bg-emerald-500 disabled:opacity-60 dark:bg-[#1d4431] dark:text-[#c7f2da] dark:ring-1 dark:ring-[#2d6d4d] dark:hover:bg-[#24563e]"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{tab === 'signin' ? '登录并同步' : '创建个人账号'}</span>
          </button>
        </form>

        <div className="mt-5 flex items-center justify-between border-t border-zinc-200/70 pt-3.5 text-[12px] text-zinc-500 dark:border-[#2a2a30] dark:text-[#8e8e93]">
          <button
            type="button"
            onClick={onUseLocalPreview}
            className="cursor-pointer transition-colors hover:text-zinc-900 dark:hover:text-[#ececef]"
          >
            先用本地预览模式
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="cursor-pointer transition-colors hover:text-zinc-900 dark:hover:text-[#ececef]"
          >
            云端设置
          </button>
        </div>
      </div>
    </div>
  );
}
