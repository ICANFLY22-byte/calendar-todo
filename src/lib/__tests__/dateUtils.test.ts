import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMonths,
  formatDateKey,
  formatDayHeading,
  formatMonthTitle,
  getMonthGridDays,
  getNextMondayKey,
  getWeekStripDays,
  parseDateKey,
} from '../dateUtils';

describe('dateUtils', () => {
  it('formats local dates without UTC offset shift', () => {
    const date = new Date(2026, 10, 1, 0, 5, 0); // 2026-11-01 00:05 local
    expect(formatDateKey(date)).toBe('2026-11-01');
  });

  it('parses YYYY-MM-DD keys to local dates', () => {
    const parsed = parseDateKey('2026-12-30');
    expect(parsed.getFullYear()).toBe(2026);
    expect(parsed.getMonth()).toBe(11);
    expect(parsed.getDate()).toBe(30);
  });

  it('generates 2026年11月 Monday-first grid matching the screenshot', () => {
    const days = getMonthGridDays(2026, 10, '2026-11-01');
    // 2026-11-01 is Sunday -> 6 leading days (Oct 26..Oct 31) + 30 days = 36 -> 42 cells (6 rows)
    expect(days.length).toBe(42);
    expect(days[0].dateKey).toBe('2026-10-26');
    expect(days[0].isCurrentMonth).toBe(false);

    expect(days[6].dateKey).toBe('2026-11-01');
    expect(days[6].isCurrentMonth).toBe(true);
    expect(days[6].isToday).toBe(true);
    expect(days[6].isWeekend).toBe(true);

    // 2026-11-30 is Monday
    expect(days[35].dateKey).toBe('2026-11-30');
    expect(days[35].isCurrentMonth).toBe(true);
    expect(days[41].dateKey).toBe('2026-12-06');
    expect(days[41].isCurrentMonth).toBe(false);
  });

  it('handles month arithmetic across year boundaries', () => {
    expect(addMonths(2026, 11, 1)).toEqual({ year: 2027, month: 0 });
    expect(addMonths(2026, 0, -1)).toEqual({ year: 2025, month: 11 });
  });

  it('formats Chinese month titles and day headings', () => {
    expect(formatMonthTitle(2026, 10)).toBe('2026年11月');
    expect(formatDayHeading('2026-11-01')).toBe('11月1日 周日');
  });

  it('adds days safely across month and year boundaries', () => {
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
    expect(addDays('2027-01-31', 1)).toBe('2027-02-01');
  });

  it('generates Monday-Sunday week strip containing anchor date', () => {
    // 2027-01-01 is Friday -> Mon 2026-12-28 .. Sun 2027-01-03
    const strip = getWeekStripDays('2027-01-01', '2027-01-01');
    expect(strip.length).toBe(7);
    expect(strip[0].dateKey).toBe('2026-12-28');
    expect(strip[0].isCurrentMonth).toBe(false);
    expect(strip[4].dateKey).toBe('2027-01-01');
    expect(strip[4].isToday).toBe(true);
    expect(strip[6].dateKey).toBe('2027-01-03');
    expect(strip[6].isWeekend).toBe(true);
  });

  it('computes the next Monday accurately across weekdays and weekends', () => {
    expect(getNextMondayKey('2027-01-04')).toBe('2027-01-11'); // Monday -> +7d
    expect(getNextMondayKey('2027-01-01')).toBe('2027-01-04'); // Friday -> +3d
    expect(getNextMondayKey('2027-01-02')).toBe('2027-01-04'); // Saturday -> +2d
    expect(getNextMondayKey('2027-01-03')).toBe('2027-01-04'); // Sunday -> +1d
  });
});
