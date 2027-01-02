import type {
  DailyIncomeLedgerRow,
  IncomeGoalConfig,
  IncomeGoalSummary,
  IncomeRecord,
} from '../types/income';
import { addDays } from './dateUtils';

export const MAX_LEDGER_DAYS = 60;
const MS_PER_DAY = 86_400_000;

/**
 * 金额转整数「分」，彻底消除 JS 浮点加法误差（如 19.99 + 0.01）
 */
export function toCents(amount: number): number {
  if (!Number.isFinite(amount)) return 0;
  return Math.round(amount * 100);
}

export function fromCents(cents: number): number {
  if (!Number.isFinite(cents) || cents === 0) return 0;
  return cents / 100;
}

/**
 * 解析用户手动输入的正数金额（允许小数点后两位），非法输入返回 null
 */
export function parseMoneyInput(raw: string): number | null {
  const cleaned = raw.trim().replace(/[￥¥,\s]/g, '');
  if (!cleaned) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) return null;
  const cents = toCents(num);
  if (cents <= 0 || cents > 999_999_999_00) return null;
  return fromCents(cents);
}

/**
 * 计算两个 YYYY-MM-DD 之间的包含首尾天数差（使用 UTC 正午规避夏令时偏移）
 * 若 endDate < startDate，返回 0
 */
export function diffDaysInclusive(startDate: string, endDate: string): number {
  if (!startDate || !endDate || endDate < startDate) return 0;
  const [sy, sm, sd] = startDate.split('-').map(Number);
  const [ey, em, ed] = endDate.split('-').map(Number);
  const startUtc = Date.UTC(sy, (sm || 1) - 1, sd || 1, 12, 0, 0);
  const endUtc = Date.UTC(ey, (em || 1) - 1, ed || 1, 12, 0, 0);
  const days = Math.round((endUtc - startUtc) / MS_PER_DAY) + 1;
  return days > 0 ? days : 0;
}

export function computeIncomeGoalSummary(
  goal: IncomeGoalConfig,
  records: IncomeRecord[],
  todayKey: string
): IncomeGoalSummary {
  const dailyTargetCents = Math.max(0, toCents(goal.dailyTarget));
  const elapsedDays = diffDaysInclusive(goal.startDate, todayKey);
  const accumulatedBaselineCents = -(elapsedDays * dailyTargetCents);

  let totalIncomeCents = 0;
  let todayIncomeCents = 0;

  const byDateCents = new Map<string, { cents: number; count: number }>();
  for (const record of records) {
    const cents = Math.max(0, toCents(record.amount));
    totalIncomeCents += cents;
    if (record.date === todayKey) {
      todayIncomeCents += cents;
    }
    const existing = byDateCents.get(record.date);
    if (existing) {
      existing.cents += cents;
      existing.count += 1;
    } else {
      byDateCents.set(record.date, { cents, count: 1 });
    }
  }

  const netIncomeCents = totalIncomeCents + accumulatedBaselineCents;
  const todayNetCents = todayIncomeCents - dailyTargetCents;
  const currentDeficitCents = netIncomeCents < 0 ? netIncomeCents : 0;

  const hasMoreLedgerDays = elapsedDays > MAX_LEDGER_DAYS;
  const ledgerDaysCount = Math.min(elapsedDays, MAX_LEDGER_DAYS);
  const dailyLedger: DailyIncomeLedgerRow[] = [];

  if (ledgerDaysCount > 0) {
    const priorDays = elapsedDays - ledgerDaysCount;
    const ledgerStartKey = addDays(goal.startDate, priorDays);

    let priorIncomeCents = 0;
    for (const [dateKey, entry] of byDateCents) {
      if (dateKey < ledgerStartKey) {
        priorIncomeCents += entry.cents;
      }
    }

    let runningNetCents = priorIncomeCents - priorDays * dailyTargetCents;
    for (let i = 0; i < ledgerDaysCount; i++) {
      const date = addDays(ledgerStartKey, i);
      const entry = byDateCents.get(date);
      const dayIncomeCents = entry?.cents ?? 0;
      const dayNetCents = dayIncomeCents - dailyTargetCents;
      runningNetCents += dayNetCents;
      dailyLedger.push({
        date,
        income: fromCents(dayIncomeCents),
        target: fromCents(dailyTargetCents),
        net: fromCents(dayNetCents),
        cumulativeNet: fromCents(runningNetCents),
        recordCount: entry?.count ?? 0,
      });
    }
    dailyLedger.reverse();
  }

  return {
    elapsedDays,
    totalIncome: fromCents(totalIncomeCents),
    todayIncome: fromCents(todayIncomeCents),
    accumulatedBaseline: fromCents(accumulatedBaselineCents),
    netIncome: fromCents(netIncomeCents),
    todayNet: fromCents(todayNetCents),
    currentDeficit: fromCents(currentDeficitCents),
    recordCount: records.length,
    dailyLedger,
    hasMoreLedgerDays,
  };
}

export function formatCurrency(
  amount: number,
  options?: { showPlus?: boolean; compact?: boolean }
): string {
  const cents = toCents(amount);
  const absVal = Math.abs(cents) / 100;
  const isWhole = cents % 100 === 0;
  const minFrac = options?.compact && isWhole ? 0 : 2;
  const maxFrac = options?.compact && isWhole ? 0 : 2;
  const formatted = absVal.toLocaleString('zh-CN', {
    minimumFractionDigits: minFrac,
    maximumFractionDigits: maxFrac,
  });
  if (cents < 0) return `-¥${formatted}`;
  if (cents > 0 && options?.showPlus) return `+¥${formatted}`;
  return `¥${formatted}`;
}
