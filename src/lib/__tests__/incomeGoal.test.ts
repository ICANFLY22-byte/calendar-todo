import { beforeEach, describe, expect, it } from 'vitest';
import type { IncomeGoalConfig, IncomeRecord } from '../../types/income';
import {
  computeIncomeGoalSummary,
  diffDaysInclusive,
  formatCurrency,
  MAX_LEDGER_DAYS,
  parseMoneyInput,
} from '../incomeGoal';
import {
  createLocalIncomeRecord,
  deleteLocalIncomeGoal,
  deleteLocalIncomeRecord,
  getLocalIncomeGoal,
  getLocalIncomeRecords,
  LOCAL_INCOME_GOAL_STORAGE_KEY,
  LOCAL_INCOME_RECORDS_STORAGE_KEY,
  updateLocalIncomeRecord,
  upsertLocalIncomeGoal,
} from '../incomeGoalRepository';

function makeGoal(overrides: Partial<IncomeGoalConfig> = {}): IncomeGoalConfig {
  const now = '2027-01-01T00:00:00.000Z';
  return {
    userId: 'local-user',
    title: '每日赚钱目标',
    dailyTarget: 200,
    startDate: '2027-01-01',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeRecord(overrides: Partial<IncomeRecord> = {}): IncomeRecord {
  const now = '2027-01-01T10:00:00.000Z';
  return {
    id: 'r-1',
    userId: 'local-user',
    date: '2027-01-01',
    amount: 120,
    note: '测试收入',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('incomeGoal calculation engine', () => {
  it('第 1 天无收入时默认为负数欠缺 (-200)', () => {
    const goal = makeGoal({ startDate: '2027-01-01', dailyTarget: 200 });
    const summary = computeIncomeGoalSummary(goal, [], '2027-01-01');
    expect(summary.elapsedDays).toBe(1);
    expect(summary.totalIncome).toBe(0);
    expect(summary.todayIncome).toBe(0);
    expect(summary.accumulatedBaseline).toBe(-200);
    expect(summary.netIncome).toBe(-200);
    expect(summary.todayNet).toBe(-200);
    expect(summary.currentDeficit).toBe(-200);
    expect(summary.dailyLedger).toHaveLength(1);
    expect(summary.dailyLedger[0]).toMatchObject({
      date: '2027-01-01',
      income: 0,
      target: 200,
      net: -200,
      cumulativeNet: -200,
    });
  });

  it('部分收入抵扣当日欠缺 (+120 - 200 = -80)', () => {
    const goal = makeGoal({ startDate: '2027-01-01', dailyTarget: 200 });
    const records = [makeRecord({ date: '2027-01-01', amount: 120 })];
    const summary = computeIncomeGoalSummary(goal, records, '2027-01-01');
    expect(summary.totalIncome).toBe(120);
    expect(summary.todayIncome).toBe(120);
    expect(summary.netIncome).toBe(-80);
    expect(summary.todayNet).toBe(-80);
    expect(summary.currentDeficit).toBe(-80);
  });

  it('第 2 天未赚到的钱叠加为欠缺 (+120 - 400 = -280)', () => {
    const goal = makeGoal({ startDate: '2027-01-01', dailyTarget: 200 });
    const records = [makeRecord({ date: '2027-01-01', amount: 120 })];
    const summary = computeIncomeGoalSummary(goal, records, '2027-01-02');
    expect(summary.elapsedDays).toBe(2);
    expect(summary.accumulatedBaseline).toBe(-400);
    expect(summary.netIncome).toBe(-280);
    expect(summary.todayIncome).toBe(0);
    expect(summary.todayNet).toBe(-200);
    expect(summary.currentDeficit).toBe(-280);
    // ledger 新 -> 旧
    expect(summary.dailyLedger.map((r) => r.date)).toEqual(['2027-01-02', '2027-01-01']);
    expect(summary.dailyLedger[0].cumulativeNet).toBe(-280);
    expect(summary.dailyLedger[1].cumulativeNet).toBe(-80);
  });

  it('超额收入后转为正净收入且 currentDeficit 归零 (+500 - 400 = +100)', () => {
    const goal = makeGoal({ startDate: '2027-01-01', dailyTarget: 200 });
    const records = [
      makeRecord({ id: 'r-1', date: '2027-01-01', amount: 120 }),
      makeRecord({ id: 'r-2', date: '2027-01-02', amount: 380 }),
    ];
    const summary = computeIncomeGoalSummary(goal, records, '2027-01-02');
    expect(summary.totalIncome).toBe(500);
    expect(summary.accumulatedBaseline).toBe(-400);
    expect(summary.netIncome).toBe(100);
    expect(summary.todayNet).toBe(180);
    expect(summary.currentDeficit).toBe(0);
  });

  it('整数分运算杜绝浮点误差 (19.99 + 0.01 - 20 = 0)', () => {
    const goal = makeGoal({ startDate: '2027-01-01', dailyTarget: 20 });
    const records = [
      makeRecord({ id: 'r-1', date: '2027-01-01', amount: 19.99 }),
      makeRecord({ id: 'r-2', date: '2027-01-01', amount: 0.01 }),
    ];
    const summary = computeIncomeGoalSummary(goal, records, '2027-01-01');
    expect(summary.totalIncome).toBe(20);
    expect(summary.netIncome).toBe(0);
    expect(Object.is(summary.netIncome, -0)).toBe(false);
    expect(summary.currentDeficit).toBe(0);
    expect(formatCurrency(summary.netIncome, { showPlus: true })).toBe('¥0.00');
  });

  it('开始日期晚于今天时 elapsedDays 为 0，不提前计入欠缺', () => {
    const goal = makeGoal({ startDate: '2027-01-10', dailyTarget: 300 });
    expect(diffDaysInclusive('2027-01-10', '2027-01-05')).toBe(0);
    const summary = computeIncomeGoalSummary(goal, [], '2027-01-05');
    expect(summary.elapsedDays).toBe(0);
    expect(summary.accumulatedBaseline).toBe(0);
    expect(summary.netIncome).toBe(0);
    expect(summary.dailyLedger).toHaveLength(0);
    expect(summary.hasMoreLedgerDays).toBe(false);
  });

  it('超过 60 天时 dailyLedger 仅保留最近 60 天但累计净收入包含全部天数', () => {
    const goal = makeGoal({ startDate: '2026-10-01', dailyTarget: 100 });
    const records = [makeRecord({ id: 'r-1', date: '2026-10-05', amount: 500 })];
    const summary = computeIncomeGoalSummary(goal, records, '2027-01-02');
    expect(summary.elapsedDays).toBe(94);
    expect(summary.hasMoreLedgerDays).toBe(true);
    expect(summary.dailyLedger).toHaveLength(MAX_LEDGER_DAYS);
    expect(summary.accumulatedBaseline).toBe(-9400);
    expect(summary.netIncome).toBe(-8900);
    // 最新一天的累计净收入应与总体净收入严格一致
    expect(summary.dailyLedger[0].cumulativeNet).toBe(-8900);
  });

  it('parseMoneyInput 与 formatCurrency 边界校验', () => {
    expect(parseMoneyInput('120')).toBe(120);
    expect(parseMoneyInput('¥ 1,234.50')).toBe(1234.5);
    expect(parseMoneyInput('0')).toBeNull();
    expect(parseMoneyInput('-50')).toBeNull();
    expect(parseMoneyInput('12.345')).toBeNull();
    expect(parseMoneyInput('abc')).toBeNull();

    expect(formatCurrency(-200)).toBe('-¥200.00');
    expect(formatCurrency(-200, { compact: true })).toBe('-¥200');
    expect(formatCurrency(70.5, { showPlus: true, compact: true })).toBe('+¥70.50');
    expect(formatCurrency(70, { showPlus: true, compact: true })).toBe('+¥70');
  });
});

describe('incomeGoalRepository (local preview)', () => {
  beforeEach(() => {
    localStorage.removeItem(LOCAL_INCOME_GOAL_STORAGE_KEY);
    localStorage.removeItem(LOCAL_INCOME_RECORDS_STORAGE_KEY);
  });

  it('支持本地目标保存/更新/清除与收入记录增改删', () => {
    expect(getLocalIncomeGoal()).toBeNull();
    const saved = upsertLocalIncomeGoal({
      title: '自由职业目标',
      dailyTarget: 250,
      startDate: '2027-01-02',
    });
    expect(saved.dailyTarget).toBe(250);
    expect(getLocalIncomeGoal()?.title).toBe('自由职业目标');

    const r1 = createLocalIncomeRecord({ date: '2027-01-02', amount: 120.5, note: '首款' });
    const r2 = createLocalIncomeRecord({ date: '2027-01-03', amount: 80, note: '尾款' });
    expect(getLocalIncomeRecords().map((r) => r.id)).toEqual([r2.id, r1.id]);

    const updated = updateLocalIncomeRecord(r1.id, { amount: 150, note: '首款加急' });
    expect(updated.amount).toBe(150);
    expect(updated.note).toBe('首款加急');

    deleteLocalIncomeRecord(r2.id);
    expect(getLocalIncomeRecords()).toHaveLength(1);
    expect(getLocalIncomeRecords()[0].id).toBe(r1.id);

    deleteLocalIncomeGoal();
    expect(getLocalIncomeGoal()).toBeNull();
  });
});
