export interface IncomeGoalConfig {
  userId: string;
  title: string;
  dailyTarget: number; // 每日收入目标（正数，单位：元，精确到分）
  startDate: string; // YYYY-MM-DD（开始累计欠缺的日期，含当天）
  createdAt: string;
  updatedAt: string;
}

export interface IncomeRecord {
  id: string;
  userId: string;
  date: string; // YYYY-MM-DD
  amount: number; // 收入金额（正数，单位：元，精确到分）
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface UpsertIncomeGoalInput {
  title: string;
  dailyTarget: number;
  startDate: string;
}

export interface CreateIncomeRecordInput {
  id?: string;
  date: string;
  amount: number;
  note?: string;
}

export interface UpdateIncomeRecordInput {
  date?: string;
  amount?: number;
  note?: string;
}

export interface DailyIncomeLedgerRow {
  date: string; // YYYY-MM-DD
  income: number; // 当日累计收入（元）
  target: number; // 当日基准目标（正数，元）
  net: number; // 当日净结余 = income - target（元）
  cumulativeNet: number; // 截至当日的累计净收入（元）
  recordCount: number; // 当日收入笔数
}

export interface IncomeGoalSummary {
  elapsedDays: number; // 已计入天数（startDate 至 todayKey 含首尾；未来开始为 0）
  totalIncome: number; // 累计收入总和（元）
  todayIncome: number; // 今日收入总和（元）
  accumulatedBaseline: number; // 累计欠缺基准 = -(elapsedDays * dailyTarget)（非正数，元）
  netIncome: number; // 当前净收入 = totalIncome + accumulatedBaseline（元）
  todayNet: number; // 今日净结余 = todayIncome - dailyTarget（元）
  currentDeficit: number; // 当前尚余欠缺 = Math.min(0, netIncome)（非正数，元）
  recordCount: number; // 收入记录总笔数
  dailyLedger: DailyIncomeLedgerRow[]; // 最近最多 60 个已过日期的每日账本（新→旧）
  hasMoreLedgerDays: boolean;
}
