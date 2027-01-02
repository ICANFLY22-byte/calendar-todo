export interface CalendarDay {
  dateKey: string; // YYYY-MM-DD (local timezone)
  dayNumber: number;
  isCurrentMonth: boolean;
  isToday: boolean;
  isWeekend: boolean;
}

const WEEKDAY_SHORT = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const;

export const WEEKDAY_HEADERS = [
  '星期一',
  '星期二',
  '星期三',
  '星期四',
  '星期五',
  '星期六',
  '星期日',
] as const;

export const WEEKDAY_HEADERS_SHORT = ['一', '二', '三', '四', '五', '六', '日'] as const;

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/**
 * 始终使用本地时区格式化 YYYY-MM-DD，避免 toISOString() 的 UTC 偏移问题
 */
export function formatDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function parseDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function getTodayKey(now: Date = new Date()): string {
  return formatDateKey(now);
}

export function addMonths(
  year: number,
  month: number,
  delta: number
): { year: number; month: number } {
  const d = new Date(year, month + delta, 1);
  return { year: d.getFullYear(), month: d.getMonth() };
}

export function addDays(dateKey: string, delta: number): string {
  const date = parseDateKey(dateKey);
  date.setDate(date.getDate() + delta);
  return formatDateKey(date);
}

/**
 * 返回指定日期之后的下一个星期一（若本身是周一，则返回 +7 天）
 */
export function getNextMondayKey(dateKey: string): string {
  const date = parseDateKey(dateKey);
  const dow = date.getDay();
  const delta = dow === 0 ? 1 : 8 - dow;
  return addDays(dateKey, delta);
}

/**
 * 生成包含指定日期的「星期一至星期日」单行周历（7 格）
 */
export function getWeekStripDays(
  anchorDateKey: string,
  todayKey: string = getTodayKey()
): CalendarDay[] {
  const anchor = parseDateKey(anchorDateKey);
  const anchorYear = anchor.getFullYear();
  const anchorMonth = anchor.getMonth();
  const offsetToMonday = (anchor.getDay() + 6) % 7;
  const monday = new Date(anchorYear, anchorMonth, anchor.getDate() - offsetToMonday);

  const cells: CalendarDay[] = [];
  for (let i = 0; i < 7; i++) {
    const current = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    const dateKey = formatDateKey(current);
    const dayOfWeek = current.getDay();
    cells.push({
      dateKey,
      dayNumber: current.getDate(),
      isCurrentMonth: current.getFullYear() === anchorYear && current.getMonth() === anchorMonth,
      isToday: dateKey === todayKey,
      isWeekend: dayOfWeek === 0 || dayOfWeek === 6,
    });
  }
  return cells;
}

export function formatMonthTitle(year: number, month: number): string {
  return `${year}年${month + 1}月`;
}

const DAY_HEADING_CACHE = new Map<string, string>();
const MAX_DAY_HEADING_CACHE = 128;

export function formatDayHeading(dateKey: string): string {
  const cached = DAY_HEADING_CACHE.get(dateKey);
  if (cached !== undefined) return cached;
  const date = parseDateKey(dateKey);
  const weekday = WEEKDAY_SHORT[date.getDay()];
  const formatted = `${date.getMonth() + 1}月${date.getDate()}日 ${weekday}`;
  if (DAY_HEADING_CACHE.size >= MAX_DAY_HEADING_CACHE) {
    DAY_HEADING_CACHE.clear();
  }
  DAY_HEADING_CACHE.set(dateKey, formatted);
  return formatted;
}

export function getMonthPrefix(year: number, month: number): string {
  return `${year}-${pad2(month + 1)}`;
}

/**
 * 生成以「星期一」为一周起始日的月历网格（35 或 42 格）
 * @param year 年份（如 2026）
 * @param month 0-indexed 月份（0 = 1月，10 = 11月）
 */
export function getMonthGridDays(
  year: number,
  month: number,
  todayKey: string = getTodayKey()
): CalendarDay[] {
  const firstDay = new Date(year, month, 1);
  // JS getDay(): 0=周日, 1=周一... -> 转为 0=周一, ..., 6=周日
  const leadingEmpty = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const totalCells = Math.ceil((leadingEmpty + daysInMonth) / 7) * 7;

  const startDate = new Date(year, month, 1 - leadingEmpty);
  const cells: CalendarDay[] = [];

  for (let i = 0; i < totalCells; i++) {
    const current = new Date(
      startDate.getFullYear(),
      startDate.getMonth(),
      startDate.getDate() + i
    );
    const dateKey = formatDateKey(current);
    const dayOfWeek = current.getDay();
    cells.push({
      dateKey,
      dayNumber: current.getDate(),
      isCurrentMonth: current.getFullYear() === year && current.getMonth() === month,
      isToday: dateKey === todayKey,
      isWeekend: dayOfWeek === 0 || dayOfWeek === 6,
    });
  }

  return cells;
}
