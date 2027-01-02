import { describe, expect, it } from 'vitest';
import type { TodoItem } from '../../types/todo';
import {
  countPendingOnDate,
  excludeOccurrenceDate,
  expandTodosForRange,
  formatRepeatSummary,
  isTodoRelevantToRange,
  matchesRecurrenceDate,
  toggleOccurrenceCompleted,
} from '../recurrence';

function makeTodo(overrides: Partial<TodoItem>): TodoItem {
  return {
    id: 'todo-1',
    userId: 'u1',
    title: '重复任务',
    date: '2027-01-01',
    completed: false,
    color: 'emerald',
    priority: 'none',
    note: '',
    repeatType: 'none',
    repeatEndDate: null,
    completedDates: [],
    excludedDates: [],
    startTime: null,
    endTime: null,
    reminderMinutes: null,
    createdAt: '2027-01-01T00:00:00.000Z',
    updatedAt: '2027-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('recurrence engine', () => {
  it('expands daily todos within bounds and respects excludedDates & repeatEndDate', () => {
    const todo = makeTodo({
      date: '2027-01-02',
      repeatType: 'daily',
      repeatEndDate: '2027-01-05',
      excludedDates: ['2027-01-04'],
      completedDates: ['2027-01-03'],
    });

    const expanded = expandTodosForRange([todo], '2027-01-01', '2027-01-10');
    expect(expanded.map((i) => i.occurrenceDate)).toEqual([
      '2027-01-02',
      '2027-01-03',
      '2027-01-05',
    ]);
    expect(expanded[0].completed).toBe(false);
    expect(expanded[1].completed).toBe(true);
    expect(expanded[2].completed).toBe(false);
    expect(expanded[0].instanceKey).toBe('todo-1::2027-01-02');
  });

  it('skips weekends for weekdays rule', () => {
    // 2027-01-01 Friday, 02 Saturday, 03 Sunday, 04 Monday
    const todo = makeTodo({ date: '2027-01-01', repeatType: 'weekdays' });
    const expanded = expandTodosForRange([todo], '2027-01-01', '2027-01-05');
    expect(expanded.map((i) => i.occurrenceDate)).toEqual([
      '2027-01-01',
      '2027-01-04',
      '2027-01-05',
    ]);
  });

  it('matches weekly rule on exact day of week', () => {
    // 2027-01-04 is Monday
    const todo = makeTodo({ date: '2027-01-04', repeatType: 'weekly' });
    const expanded = expandTodosForRange([todo], '2027-01-01', '2027-01-31');
    expect(expanded.map((i) => i.occurrenceDate)).toEqual([
      '2027-01-04',
      '2027-01-11',
      '2027-01-18',
      '2027-01-25',
    ]);
  });

  it('clamps monthly rule safely on shorter months and leap years', () => {
    const todo = makeTodo({ date: '2027-01-31', repeatType: 'monthly' });
    expect(matchesRecurrenceDate(todo, '2027-02-28')).toBe(true);
    expect(matchesRecurrenceDate(todo, '2027-02-27')).toBe(false);
    expect(matchesRecurrenceDate(todo, '2027-03-31')).toBe(true);
    expect(matchesRecurrenceDate(todo, '2027-04-30')).toBe(true);
    // 2028 is a leap year
    expect(matchesRecurrenceDate(todo, '2028-02-29')).toBe(true);
    expect(matchesRecurrenceDate(todo, '2028-02-28')).toBe(false);
  });

  it('toggles completion and excludes occurrences independently', () => {
    const todo = makeTodo({
      date: '2027-01-01',
      repeatType: 'daily',
      completedDates: ['2027-01-01'],
      excludedDates: [],
    });

    expect(toggleOccurrenceCompleted(todo, '2027-01-02')).toEqual({
      completedDates: ['2027-01-01', '2027-01-02'],
    });
    expect(toggleOccurrenceCompleted(todo, '2027-01-01')).toEqual({
      completedDates: [],
    });
    expect(excludeOccurrenceDate(todo, '2027-01-03')).toEqual({
      excludedDates: ['2027-01-03'],
    });
  });

  it('determines range relevance for recurring tasks started in prior months', () => {
    const openEnded = makeTodo({ date: '2026-10-15', repeatType: 'monthly', repeatEndDate: null });
    expect(isTodoRelevantToRange(openEnded, '2027-01-01', '2027-01-31')).toBe(true);

    const endedEarlier = makeTodo({
      date: '2026-10-15',
      repeatType: 'monthly',
      repeatEndDate: '2026-12-31',
    });
    expect(isTodoRelevantToRange(endedEarlier, '2027-01-01', '2027-01-31')).toBe(false);
  });

  it('formats friendly Chinese repeat summaries', () => {
    expect(formatRepeatSummary('none', '2027-01-01')).toBe('不重复');
    expect(formatRepeatSummary('daily', '2027-01-01')).toBe('每天');
    expect(formatRepeatSummary('weekdays', '2027-01-01', '2027-06-30')).toBe(
      '工作日（周一至周五） · 截止 2027-06-30'
    );
    expect(formatRepeatSummary('weekly', '2027-01-04')).toBe('每周一');
    expect(formatRepeatSummary('monthly', '2027-01-15')).toBe('每月15日');
  });

  it('sorts same-day instances by priority (high > medium > low > none) then createdAt', () => {
    const items: TodoItem[] = [
      makeTodo({ id: 'n', title: '无', priority: 'none', createdAt: '2027-01-01T01:00:00Z' }),
      makeTodo({ id: 'l', title: '低', priority: 'low', createdAt: '2027-01-01T02:00:00Z' }),
      makeTodo({ id: 'h2', title: '高2', priority: 'high', createdAt: '2027-01-01T04:00:00Z' }),
      makeTodo({ id: 'm', title: '中', priority: 'medium', createdAt: '2027-01-01T00:00:00Z' }),
      makeTodo({ id: 'h1', title: '高1', priority: 'high', createdAt: '2027-01-01T03:00:00Z' }),
    ];
    const expanded = expandTodosForRange(items, '2027-01-01', '2027-01-01');
    expect(expanded.map((i) => i.todo.id)).toEqual(['h1', 'h2', 'm', 'l', 'n']);
  });

  it('expands 60 recurring todos across a 42-day grid quickly and accurately', () => {
    const types: TodoItem['repeatType'][] = ['daily', 'weekdays', 'weekly', 'monthly'];
    const batch = Array.from({ length: 60 }, (_, idx) =>
      makeTodo({
        id: `perf-${idx}`,
        title: `任务${idx}`,
        date: '2026-12-28',
        repeatType: types[idx % types.length],
        completedDates: idx % 2 === 0 ? ['2027-01-05'] : [],
        excludedDates: idx % 3 === 0 ? ['2027-01-10'] : [],
      })
    );
    const t0 = performance.now();
    const result = expandTodosForRange(batch, '2026-12-28', '2027-02-07');
    const elapsed = performance.now() - t0;
    expect(result.length).toBeGreaterThan(500);
    expect(elapsed).toBeLessThan(100);
  });

  it('includes the final endDate reliably across month and spring-forward transitions', () => {
    const todo = makeTodo({
      date: '2027-03-01',
      repeatType: 'daily',
    });
    const expanded = expandTodosForRange([todo], '2027-03-01', '2027-03-31');
    expect(expanded.length).toBe(31);
    expect(expanded[0].occurrenceDate).toBe('2027-03-01');
    expect(expanded[expanded.length - 1].occurrenceDate).toBe('2027-03-31');
  });

  it('counts pending tasks on a date accurately without expanding full range arrays', () => {
    const items: TodoItem[] = [
      makeTodo({ id: 's1', date: '2027-01-05', completed: false }),
      makeTodo({ id: 's2', date: '2027-01-05', completed: true }),
      makeTodo({ id: 's3', date: '2027-01-06', completed: false }),
      makeTodo({
        id: 'r1',
        date: '2027-01-01',
        repeatType: 'daily',
        completedDates: [],
        excludedDates: [],
      }),
      makeTodo({
        id: 'r2',
        date: '2027-01-01',
        repeatType: 'daily',
        completedDates: ['2027-01-05'],
      }),
      makeTodo({
        id: 'r3',
        date: '2027-01-01',
        repeatType: 'daily',
        excludedDates: ['2027-01-05'],
      }),
    ];
    expect(countPendingOnDate(items, '2027-01-05')).toBe(2);
    expect(formatRepeatSummary('daily', '2027-01-01')).toBe('每天');
    expect(formatRepeatSummary('daily', '2027-01-01')).toBe('每天');
  });
});
