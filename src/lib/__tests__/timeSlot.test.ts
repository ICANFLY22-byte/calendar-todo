import { beforeEach, describe, expect, it } from 'vitest';
import type { TodoItem } from '../../types/todo';
import {
  addMinutesToTime,
  computeReminderTimestamp,
  formatReminderLabel,
  formatTimeRange,
  getNextSlotSuggestion,
  isTimeSlotActiveNow,
  isValidTimeString,
  normalizeTimeFields,
} from '../timeSlot';
import {
  buildUpcomingReminders,
  hashNotificationId,
  NOTIFICATION_ID_MAX,
  NOTIFICATION_ID_MIN,
} from '../notifications';
import { expandTodosForRange } from '../recurrence';
import {
  clearLocalTodos,
  createLocalTodo,
  getLocalTodos,
  LOCAL_TODOS_STORAGE_KEY,
  updateLocalTodo,
} from '../todoRepository';

function makeTodo(overrides: Partial<TodoItem>): TodoItem {
  return {
    id: 'todo-1',
    userId: 'u1',
    title: '任务',
    date: '2027-01-02',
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
    createdAt: '2027-01-02T00:00:00.000Z',
    updatedAt: '2027-01-02T00:00:00.000Z',
    ...overrides,
  };
}

describe('timeSlot helpers', () => {
  it('validates HH:mm strings and computes duration safely', () => {
    expect(isValidTimeString('00:00')).toBe(true);
    expect(isValidTimeString('09:30')).toBe(true);
    expect(isValidTimeString('23:59')).toBe(true);
    expect(isValidTimeString('24:00')).toBe(false);
    expect(isValidTimeString('9:30')).toBe(false);
    expect(isValidTimeString('12:60')).toBe(false);

    expect(addMinutesToTime('09:30', 60)).toBe('10:30');
    expect(addMinutesToTime('23:30', 60)).toBe('23:59');
    expect(addMinutesToTime('23:59', 30)).toBeNull();
    expect(addMinutesToTime('bad', 30)).toBeNull();
  });

  it('suggests next half-hour slot cleanly including late-night boundaries', () => {
    expect(getNextSlotSuggestion(new Date(2027, 0, 2, 10, 5))).toEqual({
      startTime: '10:30',
      endTime: '11:30',
    });
    expect(getNextSlotSuggestion(new Date(2027, 0, 2, 22, 40))).toEqual({
      startTime: '23:00',
      endTime: '23:59',
    });
    expect(getNextSlotSuggestion(new Date(2027, 0, 2, 23, 35))).toEqual({
      startTime: '09:00',
      endTime: '10:00',
    });
  });

  it('normalizes time fields and rejects invalid ranges', () => {
    expect(normalizeTimeFields('', '', 15)).toEqual({
      startTime: null,
      endTime: null,
      reminderMinutes: null,
    });
    expect(normalizeTimeFields('09:00', '10:30', 15)).toEqual({
      startTime: '09:00',
      endTime: '10:30',
      reminderMinutes: 15,
    });
    expect(() => normalizeTimeFields('', '10:00', null)).toThrow('请先选择开始时间');
    expect(() => normalizeTimeFields('15:00', '14:00', 0)).toThrow('结束时间必须晚于开始时间');
    expect(() => normalizeTimeFields('15:00', '15:00', 0)).toThrow('结束时间必须晚于开始时间');
  });

  it('formats time range and reminder labels', () => {
    expect(formatTimeRange(null, null)).toBe('');
    expect(formatTimeRange('09:00', null)).toBe('09:00');
    expect(formatTimeRange('09:00', '10:30')).toBe('09:00 - 10:30');
    expect(formatReminderLabel(null)).toBe('不提醒');
    expect(formatReminderLabel(0)).toBe('准点');
    expect(formatReminderLabel(15)).toBe('提前15分');
    expect(formatReminderLabel(60)).toBe('提前1小时');
  });

  it('computes reminder timestamps including midnight cross-over', () => {
    const sameDay = computeReminderTimestamp('2027-01-02', '09:30', 15);
    expect(sameDay).toBe(new Date(2027, 0, 2, 9, 15, 0, 0).getTime());

    const crossMidnight = computeReminderTimestamp('2027-01-02', '00:10', 15);
    expect(crossMidnight).toBe(new Date(2027, 0, 1, 23, 55, 0, 0).getTime());
  });

  it('detects whether a time slot is active right now', () => {
    const now = new Date(2027, 0, 2, 10, 15, 0);
    expect(isTimeSlotActiveNow('2027-01-02', '09:00', '11:00', now)).toBe(true);
    expect(isTimeSlotActiveNow('2027-01-02', '10:15', '11:00', now)).toBe(true);
    expect(isTimeSlotActiveNow('2027-01-02', '09:00', '10:15', now)).toBe(false);
    expect(isTimeSlotActiveNow('2027-01-02', '10:15', null, now)).toBe(true);
    expect(isTimeSlotActiveNow('2027-01-02', '10:16', null, now)).toBe(false);
    expect(isTimeSlotActiveNow('2027-01-03', '09:00', '11:00', now)).toBe(false);
  });
});

describe('notifications & chronological sorting', () => {
  it('hashNotificationId stays deterministic and inside Android safe bounds', () => {
    const id1 = hashNotificationId('abc::2027-01-02::09:00::15');
    const id2 = hashNotificationId('abc::2027-01-02::09:00::15');
    const id3 = hashNotificationId('abc::2027-01-02::10:00::15');
    expect(id1).toBe(id2);
    expect(id1).not.toBe(id3);
    expect(id1).toBeGreaterThanOrEqual(NOTIFICATION_ID_MIN);
    expect(id1).toBeLessThanOrEqual(NOTIFICATION_ID_MAX);
  });

  it('buildUpcomingReminders filters completed/untimed/no-reminder, expands recurring, sorts and caps', () => {
    const nowMs = new Date(2027, 0, 2, 8, 0, 0).getTime();
    const todos: TodoItem[] = [
      makeTodo({
        id: 'completed-1',
        title: '已完成',
        completed: true,
        startTime: '09:00',
        reminderMinutes: 0,
      }),
      makeTodo({
        id: 'allday-1',
        title: '全天任务',
        startTime: null,
        reminderMinutes: null,
      }),
      makeTodo({
        id: 'no-remind',
        title: '无提醒时段',
        startTime: '11:00',
        reminderMinutes: null,
      }),
      makeTodo({
        id: 'late-1',
        title: '下午会议',
        startTime: '14:00',
        endTime: '15:00',
        reminderMinutes: 15,
      }),
      makeTodo({
        id: 'rec-1',
        title: '每日复盘',
        date: '2027-01-02',
        repeatType: 'daily',
        startTime: '10:00',
        endTime: '10:30',
        reminderMinutes: 5,
      }),
    ];

    const list = buildUpcomingReminders(todos, nowMs, 3, 3);
    expect(list).toHaveLength(3);
    expect(list.map((r) => `${r.occurrenceDate} ${r.startTime} ${r.title}`)).toEqual([
      '2027-01-02 10:00 每日复盘',
      '2027-01-02 14:00 下午会议',
      '2027-01-03 10:00 每日复盘',
    ]);
  });

  it('sorts timed tasks chronologically before all-day tasks while preserving priority order', () => {
    const todos: TodoItem[] = [
      makeTodo({ id: 'all-high', title: '全天高优', priority: 'high' }),
      makeTodo({
        id: 'pm-low',
        title: '下午低优',
        priority: 'low',
        startTime: '14:00',
        endTime: '15:30',
      }),
      makeTodo({
        id: 'am-none',
        title: '上午无优',
        priority: 'none',
        startTime: '09:00',
        endTime: '10:00',
      }),
      makeTodo({ id: 'all-low', title: '全天低优', priority: 'low' }),
    ];
    const expanded = expandTodosForRange(todos, '2027-01-02', '2027-01-02');
    expect(expanded.map((i) => i.todo.id)).toEqual(['am-none', 'pm-low', 'all-high', 'all-low']);
  });
});

describe('todoRepository time slots (local mode)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('creates, updates, clears, and normalizes legacy todos with time-slot fields', () => {
    clearLocalTodos();
    const created = createLocalTodo({
      title: '专注编码',
      date: '2027-01-02',
      startTime: '09:00',
      endTime: '11:00',
      reminderMinutes: 15,
    });
    expect(created.startTime).toBe('09:00');
    expect(created.endTime).toBe('11:00');
    expect(created.reminderMinutes).toBe(15);

    expect(() =>
      createLocalTodo({
        title: '非法时间段',
        date: '2027-01-02',
        startTime: '15:00',
        endTime: '14:00',
      })
    ).toThrow('结束时间必须晚于开始时间');

    const cleared = updateLocalTodo(created.id, { startTime: null });
    expect(cleared.startTime).toBeNull();
    expect(cleared.endTime).toBeNull();
    expect(cleared.reminderMinutes).toBeNull();

    localStorage.setItem(
      LOCAL_TODOS_STORAGE_KEY,
      JSON.stringify([
        {
          id: 'legacy-2',
          title: '旧数据',
          date: '2027-01-02',
          startTime: '25:00',
          endTime: '10:00',
          reminderMinutes: 5,
        },
      ])
    );
    const normalized = getLocalTodos();
    expect(normalized[0].startTime).toBeNull();
    expect(normalized[0].endTime).toBeNull();
    expect(normalized[0].reminderMinutes).toBeNull();
  });
});
