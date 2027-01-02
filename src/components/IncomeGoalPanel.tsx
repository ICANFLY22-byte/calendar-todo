import { memo, useState } from 'react';
import {
  Check,
  Pencil,
  Plus,
  RefreshCw,
  ScrollText,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import type {
  CreateIncomeRecordInput,
  IncomeGoalConfig,
  IncomeGoalSummary,
  IncomeRecord,
  UpdateIncomeRecordInput,
  UpsertIncomeGoalInput,
} from '../types/income';
import { formatCurrency, fromCents, parseMoneyInput, toCents } from '../lib/incomeGoal';
import { formatDayHeading } from '../lib/dateUtils';

interface IncomeGoalPanelProps {
  goal: IncomeGoalConfig | null;
  records: IncomeRecord[];
  summary: IncomeGoalSummary | null;
  todayKey: string;
  loading: boolean;
  isCloudSynced: boolean;
  onRefresh: () => void;
  onSaveGoal: (input: UpsertIncomeGoalInput) => Promise<unknown>;
  onClearGoal: () => Promise<unknown>;
  onAddRecord: (input: CreateIncomeRecordInput) => Promise<unknown>;
  onEditRecord: (id: string, patch: UpdateIncomeRecordInput) => Promise<unknown>;
  onRemoveRecord: (id: string) => Promise<unknown>;
}

const DAILY_TARGET_PRESETS = [100, 200, 500, 1000] as const;
const QUICK_INCOME_CHIPS = [50, 100, 200, 500] as const;

export const IncomeGoalPanel = memo(function IncomeGoalPanel({
  goal,
  records,
  summary,
  todayKey,
  loading,
  isCloudSynced,
  onRefresh,
  onSaveGoal,
  onClearGoal,
  onAddRecord,
  onEditRecord,
  onRemoveRecord,
}: IncomeGoalPanelProps) {
  const [editingGoal, setEditingGoal] = useState(false);
  const [confirmClearGoal, setConfirmClearGoal] = useState(false);

  // 目标配置表单
  const [goalTitle, setGoalTitle] = useState(goal?.title ?? '每日赚钱目标');
  const [goalDailyTarget, setGoalDailyTarget] = useState(
    goal ? String(goal.dailyTarget) : '200'
  );
  const [goalStartDate, setGoalStartDate] = useState(goal?.startDate ?? todayKey);
  const [goalError, setGoalError] = useState<string | null>(null);
  const [savingGoal, setSavingGoal] = useState(false);

  // 快速记入收入表单
  const [amountRaw, setAmountRaw] = useState('');
  const [recordDate, setRecordDate] = useState(todayKey);
  const [recordNote, setRecordNote] = useState('');
  const [recordError, setRecordError] = useState<string | null>(null);
  const [addingRecord, setAddingRecord] = useState(false);

  // 列表 tab 与行内编辑
  const [activeTab, setActiveTab] = useState<'records' | 'ledger'>('records');
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);
  const [editAmountRaw, setEditAmountRaw] = useState('');
  const [editDate, setEditDate] = useState(todayKey);
  const [editNote, setEditNote] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const openGoalEditor = () => {
    setGoalTitle(goal?.title ?? '每日赚钱目标');
    setGoalDailyTarget(goal ? String(goal.dailyTarget) : '200');
    setGoalStartDate(goal?.startDate ?? todayKey);
    setGoalError(null);
    setConfirmClearGoal(false);
    setEditingGoal(true);
  };

  const handleGoalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedTarget = parseMoneyInput(goalDailyTarget);
    if (parsedTarget === null) {
      setGoalError('请输入大于 0 的有效每日目标金额（最多两位小数）');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(goalStartDate)) {
      setGoalError('请选择有效的开始日期');
      return;
    }
    setGoalError(null);
    setSavingGoal(true);
    try {
      await onSaveGoal({
        title: goalTitle.trim() || '每日赚钱目标',
        dailyTarget: parsedTarget,
        startDate: goalStartDate,
      });
      setEditingGoal(false);
    } catch {
      // 错误已通过全局 Toast 提示
    } finally {
      setSavingGoal(false);
    }
  };

  const handleClearGoal = async () => {
    setSavingGoal(true);
    try {
      await onClearGoal();
      setEditingGoal(false);
      setConfirmClearGoal(false);
    } catch {
      // 错误已通过全局 Toast 提示
    } finally {
      setSavingGoal(false);
    }
  };

  const handleAddRecordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedAmount = parseMoneyInput(amountRaw);
    if (parsedAmount === null) {
      setRecordError('请输入大于 0 的有效收入金额（最多两位小数）');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(recordDate)) {
      setRecordError('请选择有效的收入日期');
      return;
    }
    setRecordError(null);
    setAddingRecord(true);
    try {
      await onAddRecord({
        date: recordDate,
        amount: parsedAmount,
        note: recordNote.trim(),
      });
      setAmountRaw('');
      setRecordNote('');
      setActiveTab('records');
    } catch {
      // 错误已通过全局 Toast 提示
    } finally {
      setAddingRecord(false);
    }
  };

  const handleQuickChip = (delta: number) => {
    const current = parseMoneyInput(amountRaw) ?? 0;
    const next = fromCents(toCents(current) + toCents(delta));
    setAmountRaw(String(next));
    setRecordError(null);
  };

  const startEditRecord = (record: IncomeRecord) => {
    setEditingRecordId(record.id);
    setEditAmountRaw(String(record.amount));
    setEditDate(record.date);
    setEditNote(record.note);
    setEditError(null);
    setConfirmDeleteId(null);
  };

  const cancelEditRecord = () => {
    setEditingRecordId(null);
    setEditError(null);
  };

  const handleSaveEditRecord = async (id: string) => {
    const parsedAmount = parseMoneyInput(editAmountRaw);
    if (parsedAmount === null) {
      setEditError('金额须大于 0');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(editDate)) {
      setEditError('日期无效');
      return;
    }
    setEditError(null);
    try {
      await onEditRecord(id, {
        amount: parsedAmount,
        date: editDate,
        note: editNote.trim(),
      });
      setEditingRecordId(null);
    } catch {
      // 错误已通过全局 Toast 提示
    }
  };

  const handleDeleteRecord = async (id: string) => {
    try {
      await onRemoveRecord(id);
      setConfirmDeleteId(null);
    } catch {
      // 错误已通过全局 Toast 提示
    }
  };

  // 目标未设定或正在编辑目标：展示设置卡片
  if (!goal || editingGoal) {
    const previewTarget = parseMoneyInput(goalDailyTarget) ?? 200;
    return (
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-6 sm:py-8 thin-scroll">
        <div className="mx-auto max-w-xl">
          <div className="surface-card overflow-hidden rounded-3xl border shadow-xl">
            <div className="h-1.5 w-full bg-gradient-to-r from-emerald-400 via-teal-400 to-cyan-400" />
            <div className="p-5 sm:p-7">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-600 text-white shadow-[0_6px_18px_-4px_rgba(16,185,129,0.55)]">
                    <Target className="h-5.5 w-5.5" strokeWidth={2.3} />
                  </div>
                  <div>
                    <h2 className="text-[19px] font-bold tracking-tight text-zinc-900 dark:text-white">
                      {goal ? '修改赚钱目标' : '开启每日赚钱目标'}
                    </h2>
                    <p className="mt-0.5 text-[12px] text-zinc-500 dark:text-slate-400">
                      每天默认负向计入目标，未赚到的钱会自动叠加为欠缺
                    </p>
                  </div>
                </div>
                {goal && (
                  <button
                    type="button"
                    onClick={() => setEditingGoal(false)}
                    aria-label="取消编辑"
                    className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-zinc-500 hover:bg-black/5 dark:text-slate-400 dark:hover:bg-white/[0.08]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div className="surface-muted mt-4 rounded-2xl border border-soft p-3.5 text-[12px] leading-relaxed text-zinc-600 dark:text-slate-300">
                <p className="font-semibold text-zinc-800 dark:text-slate-100">计算方式说明</p>
                <p className="mt-1">
                  自开始日起（含当天），每天默认记{' '}
                  <span className="font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                    -{formatCurrency(previewTarget)}
                  </span>
                  。每当你手动记入收入时，系统会实时计算：
                </p>
                <p className="mt-1.5 rounded-xl bg-black/[0.04] px-3 py-1.5 font-mono text-[11px] font-semibold text-zinc-800 dark:bg-white/[0.05] dark:text-slate-100">
                  当前净收入 = 累计手动收入 + (-{formatCurrency(previewTarget)} × 已计天数)
                </p>
              </div>

              <form onSubmit={handleGoalSubmit} className="mt-5 space-y-4">
                <div>
                  <label
                    htmlFor="income-goal-title"
                    className="mb-1.5 block text-[12px] font-semibold text-zinc-700 dark:text-slate-200"
                  >
                    目标名称
                  </label>
                  <input
                    id="income-goal-title"
                    type="text"
                    value={goalTitle}
                    onChange={(e) => setGoalTitle(e.target.value)}
                    placeholder="例如：每日赚钱目标"
                    maxLength={40}
                    className="input-base w-full rounded-xl border px-3.5 py-2.5 text-[14px]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="income-goal-daily"
                    className="mb-1.5 block text-[12px] font-semibold text-zinc-700 dark:text-slate-200"
                  >
                    每日收入目标（元）
                  </label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[14px] font-semibold text-zinc-400 dark:text-slate-500">
                      ¥
                    </span>
                    <input
                      id="income-goal-daily"
                      type="text"
                      inputMode="decimal"
                      value={goalDailyTarget}
                      onChange={(e) => {
                        setGoalDailyTarget(e.target.value);
                        setGoalError(null);
                      }}
                      placeholder="200"
                      className="input-base w-full rounded-xl border py-2.5 pl-8 pr-3.5 text-[15px] font-semibold tabular-nums"
                    />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {DAILY_TARGET_PRESETS.map((preset) => {
                      const active = parseMoneyInput(goalDailyTarget) === preset;
                      return (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => {
                            setGoalDailyTarget(String(preset));
                            setGoalError(null);
                          }}
                          className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[12px] font-semibold tabular-nums transition-colors ${
                            active
                              ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'border-soft bg-black/[0.02] text-zinc-600 hover:bg-black/[0.05] dark:bg-white/[0.03] dark:text-slate-300 dark:hover:bg-white/[0.07]'
                          }`}
                        >
                          ¥{preset}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="income-goal-start"
                    className="mb-1.5 block text-[12px] font-semibold text-zinc-700 dark:text-slate-200"
                  >
                    开始计算日期（含当天）
                  </label>
                  <input
                    id="income-goal-start"
                    type="date"
                    value={goalStartDate}
                    onChange={(e) => {
                      setGoalStartDate(e.target.value);
                      setGoalError(null);
                    }}
                    className="input-base w-full rounded-xl border px-3.5 py-2.5 text-[14px] tabular-nums"
                  />
                </div>

                {goalError && (
                  <p className="rounded-xl border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-[12px] font-medium text-rose-700 dark:text-rose-300">
                    {goalError}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  {goal ? (
                    confirmClearGoal ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={savingGoal}
                          onClick={handleClearGoal}
                          className="cursor-pointer rounded-xl bg-rose-600 px-3 py-2 text-[12px] font-semibold text-white hover:bg-rose-500 disabled:opacity-60"
                        >
                          确认清空目标
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmClearGoal(false)}
                          className="cursor-pointer rounded-xl border border-soft px-3 py-2 text-[12px] text-zinc-600 dark:text-slate-300"
                        >
                          取消
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmClearGoal(true)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-xl px-2.5 py-2 text-[12px] font-medium text-rose-600 hover:bg-rose-500/10 dark:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>清空目标</span>
                      </button>
                    )
                  ) : (
                    <span className="text-[11px] text-zinc-400 dark:text-slate-500">
                      {loading ? '正在同步目标...' : '随时可修改每日金额'}
                    </span>
                  )}

                  <div className="flex items-center gap-2">
                    {goal && (
                      <button
                        type="button"
                        onClick={() => setEditingGoal(false)}
                        className="cursor-pointer rounded-xl border border-soft px-4 py-2.5 text-[13px] font-semibold text-zinc-700 hover:bg-black/5 dark:text-slate-200 dark:hover:bg-white/[0.06]"
                      >
                        取消
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={savingGoal}
                      className="cursor-pointer rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-5 py-2.5 text-[13px] font-bold text-white shadow-[0_6px_18px_-4px_rgba(16,185,129,0.55)] transition-all hover:brightness-105 active:scale-[0.98] disabled:opacity-60"
                    >
                      {goal ? '保存修改' : '开启目标'}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 目标已激活：主仪表盘 + 快速记入 + 记录/每日欠缺账本
  const netIncome = summary?.netIncome ?? 0;
  const isDeficit = toCents(netIncome) < 0;
  const todayNet = summary?.todayNet ?? -goal.dailyTarget;
  const todayIsDeficit = toCents(todayNet) < 0;
  const todayProgressPct =
    goal.dailyTarget > 0
      ? Math.min(100, Math.max(0, Math.round(((summary?.todayIncome ?? 0) / goal.dailyTarget) * 100)))
      : 0;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3 sm:px-6 sm:py-5 thin-scroll">
      <div className="mx-auto max-w-4xl space-y-3.5 pb-6">
        {/* ==================== Hero 净收入卡片 ==================== */}
        <section
          aria-label="当前净收入概览"
          className={`surface-card relative overflow-hidden rounded-3xl border p-4 shadow-lg sm:p-6 ${
            isDeficit
              ? 'border-rose-500/30'
              : 'border-emerald-500/35'
          }`}
        >
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full blur-3xl ${
              isDeficit ? 'bg-rose-500/18' : 'bg-emerald-500/20'
            }`}
          />

          <div className="relative flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-[16px] font-bold tracking-tight text-zinc-900 sm:text-[18px] dark:text-white">
                  {goal.title}
                </h2>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                    isDeficit
                      ? 'border-rose-500/35 bg-rose-500/14 text-rose-700 dark:text-rose-300'
                      : 'border-emerald-500/35 bg-emerald-500/14 text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  {isDeficit ? (
                    <TrendingDown className="h-3 w-3" />
                  ) : (
                    <TrendingUp className="h-3 w-3" />
                  )}
                  <span>{isDeficit ? '当前欠缺' : toCents(netIncome) === 0 ? '刚好持平' : '已超额达成'}</span>
                </span>
              </div>
              <p className="mt-1 text-[12px] text-zinc-500 dark:text-slate-400">
                每日目标 {formatCurrency(goal.dailyTarget)} · 始于 {goal.startDate} · 已计{' '}
                {summary?.elapsedDays ?? 0} 天
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {isCloudSynced && (
                <button
                  type="button"
                  onClick={onRefresh}
                  aria-label="刷新目标数据"
                  title="刷新目标数据"
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl border border-soft bg-white/40 text-zinc-600 transition-colors hover:bg-black/5 hover:text-emerald-600 dark:bg-white/[0.04] dark:text-slate-300 dark:hover:bg-white/[0.08] dark:hover:text-emerald-300"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={openGoalEditor}
                className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-xl border border-soft bg-white/40 px-2.5 text-[12px] font-semibold text-zinc-700 transition-colors hover:bg-black/5 dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.08]"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>编辑目标</span>
              </button>
            </div>
          </div>

          <div className="relative mt-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-slate-400">
              当前净收入
            </p>
            <p
              data-testid="income-net-value"
              className={`mt-0.5 text-[34px] font-extrabold leading-none tracking-tight tabular-nums sm:text-[42px] ${
                isDeficit
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {formatCurrency(netIncome, { showPlus: true })}
            </p>
            <p className="mt-2.5 text-[12px] tabular-nums text-zinc-600 dark:text-slate-300">
              累计收入{' '}
              <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                {formatCurrency(summary?.totalIncome ?? 0)}
              </span>{' '}
              + 累计欠缺基准{' '}
              <span className="font-semibold text-rose-600 dark:text-rose-400">
                ({formatCurrency(summary?.accumulatedBaseline ?? 0)})
              </span>{' '}
              = <span className="font-bold">{formatCurrency(netIncome, { showPlus: true })}</span>
            </p>
          </div>

          {/* 今日目标进度条 */}
          <div className="relative mt-4 rounded-2xl bg-black/[0.03] px-3.5 py-2.5 dark:bg-white/[0.04]">
            <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
              <span className="text-zinc-600 dark:text-slate-300">今日收入进度</span>
              <span className="tabular-nums text-zinc-700 dark:text-slate-200">
                {formatCurrency(summary?.todayIncome ?? 0)} / {formatCurrency(goal.dailyTarget)} ·{' '}
                {todayProgressPct}%
              </span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-black/[0.08] dark:bg-white/[0.09]">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  todayProgressPct >= 100
                    ? 'bg-gradient-to-r from-emerald-400 to-cyan-400'
                    : 'bg-gradient-to-r from-amber-400 to-emerald-400'
                }`}
                style={{ width: `${todayProgressPct}%` }}
              />
            </div>
          </div>
        </section>

        {/* ==================== 3 张核心统计卡 ==================== */}
        <section aria-label="关键指标" className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          <div className="surface-card rounded-2xl border p-3.5 shadow-xs">
            <p className="text-[11px] font-semibold text-zinc-500 dark:text-slate-400">今日结余</p>
            <p
              className={`mt-1 text-[18px] font-bold leading-tight tabular-nums sm:text-[20px] ${
                todayIsDeficit
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {formatCurrency(todayNet, { showPlus: true })}
            </p>
            <p className="mt-1 truncate text-[11px] tabular-nums text-zinc-400 dark:text-slate-500">
              今日 {formatCurrency(summary?.todayIncome ?? 0)} - {formatCurrency(goal.dailyTarget)}
            </p>
          </div>

          <div className="surface-card rounded-2xl border p-3.5 shadow-xs">
            <p className="text-[11px] font-semibold text-zinc-500 dark:text-slate-400">累计收入</p>
            <p className="mt-1 text-[18px] font-bold leading-tight tabular-nums text-emerald-600 sm:text-[20px] dark:text-emerald-400">
              {formatCurrency(summary?.totalIncome ?? 0)}
            </p>
            <p className="mt-1 truncate text-[11px] tabular-nums text-zinc-400 dark:text-slate-500">
              共 {summary?.recordCount ?? 0} 笔手动记入
            </p>
          </div>

          <div className="surface-card col-span-2 rounded-2xl border p-3.5 shadow-xs sm:col-span-1">
            <p className="text-[11px] font-semibold text-zinc-500 dark:text-slate-400">
              累计欠缺基准
            </p>
            <p className="mt-1 text-[18px] font-bold leading-tight tabular-nums text-rose-600 sm:text-[20px] dark:text-rose-400">
              {formatCurrency(summary?.accumulatedBaseline ?? 0)}
            </p>
            <p className="mt-1 truncate text-[11px] tabular-nums text-zinc-400 dark:text-slate-500">
              已计 {summary?.elapsedDays ?? 0} 天 × -{formatCurrency(goal.dailyTarget, { compact: true })}
            </p>
          </div>
        </section>

        {/* ==================== 快速记入收入表单 ==================== */}
        <section
          aria-label="记一笔收入"
          className="surface-card rounded-3xl border p-4 shadow-sm sm:p-5"
        >
          <div className="mb-3 flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
              <Wallet className="h-4 w-4" />
            </div>
            <h3 className="text-[14px] font-bold text-zinc-900 dark:text-white">记一笔收入</h3>
          </div>

          <form onSubmit={handleAddRecordSubmit} className="space-y-3">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
              <div className="relative sm:col-span-4">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[14px] font-bold text-emerald-600 dark:text-emerald-400">
                  +¥
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  aria-label="收入金额"
                  value={amountRaw}
                  onChange={(e) => {
                    setAmountRaw(e.target.value);
                    setRecordError(null);
                  }}
                  placeholder="金额（如 120）"
                  className="input-base w-full rounded-xl border py-2.5 pl-9 pr-8 text-[14px] font-semibold tabular-nums"
                />
                {amountRaw && (
                  <button
                    type="button"
                    aria-label="清空金额"
                    onClick={() => setAmountRaw('')}
                    className="absolute right-2 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-zinc-400 hover:bg-black/5 hover:text-zinc-700 dark:hover:bg-white/[0.08] dark:hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="sm:col-span-3">
                <input
                  type="date"
                  aria-label="收入日期"
                  value={recordDate}
                  onChange={(e) => {
                    setRecordDate(e.target.value);
                    setRecordError(null);
                  }}
                  className="input-base w-full rounded-xl border px-3 py-2.5 text-[13px] tabular-nums"
                />
              </div>

              <div className="sm:col-span-5">
                <input
                  type="text"
                  aria-label="收入备注"
                  value={recordNote}
                  onChange={(e) => setRecordNote(e.target.value)}
                  placeholder="来源/备注（如：外包首款）"
                  maxLength={80}
                  className="input-base w-full rounded-xl border px-3 py-2.5 text-[13px]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {QUICK_INCOME_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => handleQuickChip(chip)}
                    className="cursor-pointer rounded-lg border border-soft bg-black/[0.02] px-2.5 py-1.5 text-[12px] font-semibold tabular-nums text-emerald-700 transition-colors hover:border-emerald-500/40 hover:bg-emerald-500/12 active:scale-95 dark:bg-white/[0.04] dark:text-emerald-300"
                  >
                    +{chip}
                  </button>
                ))}
              </div>

              <button
                type="submit"
                disabled={addingRecord}
                className="inline-flex cursor-pointer items-center gap-1 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-4 py-2 text-[13px] font-bold text-white shadow-[0_4px_14px_-3px_rgba(16,185,129,0.55)] transition-all hover:brightness-105 active:scale-[0.97] disabled:opacity-60"
              >
                <Plus className="h-4 w-4" strokeWidth={2.6} />
                <span>记入收入</span>
              </button>
            </div>

            {recordError && (
              <p className="rounded-xl border border-rose-400/40 bg-rose-500/10 px-3 py-1.5 text-[12px] font-medium text-rose-700 dark:text-rose-300">
                {recordError}
              </p>
            )}
          </form>
        </section>

        {/* ==================== 收入记录 / 每日欠缺账本 ==================== */}
        <section className="surface-card overflow-hidden rounded-3xl border shadow-sm">
          <div className="flex items-center gap-1 border-b border-soft p-2">
            <button
              type="button"
              onClick={() => setActiveTab('records')}
              aria-pressed={activeTab === 'records'}
              className={`inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-[13px] font-semibold transition-colors ${
                activeTab === 'records'
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'text-zinc-500 hover:bg-black/5 dark:text-slate-400 dark:hover:bg-white/[0.05]'
              }`}
            >
              <Wallet className="h-3.5 w-3.5" />
              <span>收入记录 ({records.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('ledger')}
              aria-pressed={activeTab === 'ledger'}
              className={`inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-[13px] font-semibold transition-colors ${
                activeTab === 'ledger'
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'text-zinc-500 hover:bg-black/5 dark:text-slate-400 dark:hover:bg-white/[0.05]'
              }`}
            >
              <ScrollText className="h-3.5 w-3.5" />
              <span>每日欠缺账本 ({summary?.elapsedDays ?? 0})</span>
            </button>
          </div>

          {activeTab === 'records' ? (
            <div className="divide-y divide-black/[0.06] dark:divide-white/[0.06]">
              {records.length === 0 ? (
                <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
                  <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-2xl bg-black/[0.04] text-zinc-400 dark:bg-white/[0.05] dark:text-slate-500">
                    <Wallet className="h-5 w-5" />
                  </div>
                  <p className="text-[13px] font-semibold text-zinc-600 dark:text-slate-300">
                    还没有收入记录
                  </p>
                  <p className="mt-0.5 text-[12px] text-zinc-400 dark:text-slate-500">
                    在上方记入你的第一笔收入，当前欠缺会自动抵扣
                  </p>
                </div>
              ) : (
                records.map((record) => {
                  const isEditing = editingRecordId === record.id;
                  const isConfirmingDelete = confirmDeleteId === record.id;

                  if (isEditing) {
                    return (
                      <div key={record.id} className="space-y-2.5 bg-emerald-500/[0.04] p-3.5">
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                          <input
                            type="text"
                            inputMode="decimal"
                            aria-label="修改金额"
                            value={editAmountRaw}
                            onChange={(e) => {
                              setEditAmountRaw(e.target.value);
                              setEditError(null);
                            }}
                            className="input-base rounded-xl border px-3 py-2 text-[13px] font-semibold tabular-nums sm:col-span-3"
                          />
                          <input
                            type="date"
                            aria-label="修改日期"
                            value={editDate}
                            onChange={(e) => setEditDate(e.target.value)}
                            className="input-base rounded-xl border px-3 py-2 text-[13px] tabular-nums sm:col-span-3"
                          />
                          <input
                            type="text"
                            aria-label="修改备注"
                            value={editNote}
                            onChange={(e) => setEditNote(e.target.value)}
                            placeholder="备注"
                            maxLength={80}
                            className="input-base rounded-xl border px-3 py-2 text-[13px] sm:col-span-6"
                          />
                        </div>
                        {editError && (
                          <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                            {editError}
                          </p>
                        )}
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={cancelEditRecord}
                            className="cursor-pointer rounded-lg border border-soft px-3 py-1.5 text-[12px] font-medium text-zinc-600 dark:text-slate-300"
                          >
                            取消
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveEditRecord(record.id)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-emerald-500"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>保存</span>
                          </button>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={record.id}
                      className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.02]"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[15px] font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                            {formatCurrency(record.amount, { showPlus: true })}
                          </span>
                          <span className="rounded-md bg-black/[0.04] px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-zinc-500 dark:bg-white/[0.06] dark:text-slate-400">
                            {record.date}
                          </span>
                        </div>
                        {record.note && (
                          <p className="mt-1 truncate text-[12px] text-zinc-600 dark:text-slate-300">
                            {record.note}
                          </p>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        {isConfirmingDelete ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleDeleteRecord(record.id)}
                              className="cursor-pointer rounded-lg bg-rose-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-rose-500"
                            >
                              确认删除
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="cursor-pointer rounded-lg border border-soft px-2 py-1.5 text-[11px] text-zinc-600 dark:text-slate-300"
                            >
                              取消
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => startEditRecord(record)}
                              aria-label="编辑收入记录"
                              title="编辑"
                              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-zinc-500 hover:bg-black/5 hover:text-zinc-900 dark:text-slate-400 dark:hover:bg-white/[0.08] dark:hover:text-white"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingRecordId(null);
                                setConfirmDeleteId(record.id);
                              }}
                              aria-label="删除收入记录"
                              title="删除"
                              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-zinc-500 hover:bg-rose-500/12 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          ) : (
            <div>
              {!summary || summary.dailyLedger.length === 0 ? (
                <div className="px-6 py-10 text-center">
                  <p className="text-[13px] font-semibold text-zinc-600 dark:text-slate-300">
                    目标将在 {goal.startDate} 开始计入每日欠缺
                  </p>
                  <p className="mt-1 text-[12px] text-zinc-400 dark:text-slate-500">
                    当前尚未到达开始日期，已计天数 0 天
                  </p>
                </div>
              ) : (
                <>
                  <div className="divide-y divide-black/[0.06] dark:divide-white/[0.06]">
                    {summary.dailyLedger.map((row) => {
                      const rowDeficit = toCents(row.net) < 0;
                      const cumDeficit = toCents(row.cumulativeNet) < 0;
                      const isToday = row.date === todayKey;
                      return (
                        <div
                          key={row.date}
                          className={`flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[12px] ${
                            isToday ? 'bg-emerald-500/[0.05]' : ''
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="font-semibold tabular-nums text-zinc-800 dark:text-slate-100">
                              {formatDayHeading(row.date)}
                            </span>
                            {isToday && (
                              <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                                今天
                              </span>
                            )}
                            <span className="tabular-nums text-zinc-400 dark:text-slate-500">
                              收入 {formatCurrency(row.income, { compact: true })} / 基准 -
                              {formatCurrency(row.target, { compact: true })}
                            </span>
                          </div>

                          <div className="flex shrink-0 items-center gap-3 tabular-nums">
                            <span
                              className={`font-semibold ${
                                rowDeficit
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              当日 {formatCurrency(row.net, { showPlus: true, compact: true })}
                            </span>
                            <span
                              className={`min-w-[82px] text-right font-bold ${
                                cumDeficit
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              净 {formatCurrency(row.cumulativeNet, { showPlus: true, compact: true })}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {summary.hasMoreLedgerDays && (
                    <p className="border-t border-soft px-4 py-2.5 text-center text-[11px] text-zinc-400 dark:text-slate-500">
                      仅展示最近 60 天账本，上方净收入已包含全部 {summary.elapsedDays} 天
                    </p>
                  )}
                </>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
});
