import {
  PRIORITY_RANK,
  type CalendarTodoInstance,
  type RepeatType,
  type TodoItem,
  type UpdateTodoInput,
} from '../types/todo';
import { formatDateKey, parseDateKey } from './dateUtils';

const WEEKDAY_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const;

interface RangeDayDescriptor {
  dateKey: string;
  day: number;
  dow: number;
  monthMaxDay: number;
}

function daysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

function buildRangeDescriptors(startDate: string, endDate: string): RangeDayDescriptor[] {
  const start = parseDateKey(startDate);
  const result: RangeDayDescriptor[] = [];
  const monthMaxCache = new Map<number, number>();
  // 使用本地正午 12:00 步进并按日期字符串比较，避免零点夏令时跳变漏掉最后一天
  const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 12, 0, 0);

  while (true) {
    const dateKey = formatDateKey(cursor);
    if (dateKey > endDate) break;
    const y = cursor.getFullYear();
    const m = cursor.getMonth();
    const monthKey = y * 12 + m;
    let maxDay = monthMaxCache.get(monthKey);
    if (maxDay === undefined) {
      maxDay = daysInMonth(y, m);
      monthMaxCache.set(monthKey, maxDay);
    }
    result.push({
      dateKey,
      day: cursor.getDate(),
      dow: cursor.getDay(),
      monthMaxDay: maxDay,
    });
    cursor.setDate(cursor.getDate() + 1);
  }

  return result;
}

export function isTodoRelevantToRange(
  todo: Pick<TodoItem, 'date' | 'repeatType' | 'repeatEndDate'>,
  startDate: string,
  endDate: string
): boolean {
  if (todo.repeatType === 'none') {
    return todo.date >= startDate && todo.date <= endDate;
  }
  return todo.date <= endDate && (!todo.repeatEndDate || todo.repeatEndDate >= startDate);
}

export function matchesRecurrenceDate(
  todo: Pick<TodoItem, 'date' | 'repeatType' | 'repeatEndDate' | 'excludedDates'>,
  targetDateKey: string
): boolean {
  if (targetDateKey < todo.date) return false;
  if (todo.repeatEndDate && targetDateKey > todo.repeatEndDate) return false;
  if (todo.excludedDates.includes(targetDateKey)) return false;

  if (todo.repeatType === 'none') {
    return targetDateKey === todo.date;
  }
  if (todo.repeatType === 'daily') {
    return true;
  }

  const target = parseDateKey(targetDateKey);
  if (todo.repeatType === 'weekdays') {
    const dow = target.getDay();
    return dow >= 1 && dow <= 5;
  }

  const anchor = parseDateKey(todo.date);
  if (todo.repeatType === 'weekly') {
    return target.getDay() === anchor.getDay();
  }

  if (todo.repeatType === 'monthly') {
    const maxDay = daysInMonth(target.getFullYear(), target.getMonth());
    const expectedDay = Math.min(anchor.getDate(), maxDay);
    return target.getDate() === expectedDay;
  }

  return false;
}

/**
 * 高性能重复待办展开：预计算视口日期表并外提 Set / 锚点解析，避免内层循环重复 Date 分配
 */
export function expandTodosForRange(
  todos: TodoItem[],
  startDate: string,
  endDate: string
): CalendarTodoInstance[] {
  if (todos.length === 0) return [];

  let dayDescriptors: RangeDayDescriptor[] | null = null;
  const instances: CalendarTodoInstance[] = [];

  for (const todo of todos) {
    if (!isTodoRelevantToRange(todo, startDate, endDate)) continue;

    if (todo.repeatType === 'none') {
      if (todo.excludedDates.length === 0 || !todo.excludedDates.includes(todo.date)) {
        instances.push({
          todo,
          instanceKey: `${todo.id}::${todo.date}`,
          occurrenceDate: todo.date,
          completed: todo.completed,
          isRecurring: false,
        });
      }
      continue;
    }

    if (dayDescriptors === null) {
      dayDescriptors = buildRangeDescriptors(startDate, endDate);
    }

    const excludedSet = todo.excludedDates.length > 0 ? new Set(todo.excludedDates) : null;
    const completedSet = todo.completedDates.length > 0 ? new Set(todo.completedDates) : null;
    const anchor =
      todo.repeatType === 'weekly' || todo.repeatType === 'monthly'
        ? parseDateKey(todo.date)
        : null;
    const anchorDow = anchor ? anchor.getDay() : -1;
    const anchorDay = anchor ? anchor.getDate() : -1;
    const repeatEnd = todo.repeatEndDate;

    for (let i = 0; i < dayDescriptors.length; i++) {
      const desc = dayDescriptors[i];
      if (desc.dateKey < todo.date) continue;
      if (repeatEnd && desc.dateKey > repeatEnd) break;
      if (excludedSet && excludedSet.has(desc.dateKey)) continue;

      let match = false;
      switch (todo.repeatType) {
        case 'daily':
          match = true;
          break;
        case 'weekdays':
          match = desc.dow >= 1 && desc.dow <= 5;
          break;
        case 'weekly':
          match = desc.dow === anchorDow;
          break;
        case 'monthly':
          match = desc.day === (anchorDay <= desc.monthMaxDay ? anchorDay : desc.monthMaxDay);
          break;
      }

      if (match) {
        instances.push({
          todo,
          instanceKey: `${todo.id}::${desc.dateKey}`,
          occurrenceDate: desc.dateKey,
          completed: completedSet ? completedSet.has(desc.dateKey) : false,
          isRecurring: true,
        });
      }
    }
  }

  if (instances.length <= 1) return instances;

  return instances.sort((a, b) => {
    if (a.occurrenceDate !== b.occurrenceDate) {
      return a.occurrenceDate < b.occurrenceDate ? -1 : 1;
    }
    const prioDiff = PRIORITY_RANK[a.todo.priority] - PRIORITY_RANK[b.todo.priority];
    if (prioDiff !== 0) {
      return prioDiff;
    }
    return a.todo.createdAt < b.todo.createdAt
      ? -1
      : a.todo.createdAt > b.todo.createdAt
        ? 1
        : 0;
  });
}

export function formatRepeatSummary(
  repeatType: RepeatType,
  anchorDateKey: string,
  repeatEndDate?: string | null
): string {
  if (repeatType === 'none') return '不重复';

  const anchor = parseDateKey(anchorDateKey);
  let base = '重复';
  switch (repeatType) {
    case 'daily':
      base = '每天';
      break;
    case 'weekdays':
      base = '工作日（周一至周五）';
      break;
    case 'weekly':
      base = `每${WEEKDAY_NAMES[anchor.getDay()]}`;
      break;
    case 'monthly':
      base = `每月${anchor.getDate()}日`;
      break;
  }

  return repeatEndDate ? `${base} · 截止 ${repeatEndDate}` : base;
}

export function toggleOccurrenceCompleted(
  todo: TodoItem,
  occurrenceDate: string
): UpdateTodoInput {
  if (todo.repeatType === 'none') {
    return { completed: !todo.completed };
  }
  const set = new Set(todo.completedDates);
  if (set.has(occurrenceDate)) {
    set.delete(occurrenceDate);
  } else {
    set.add(occurrenceDate);
  }
  return { completedDates: Array.from(set).sort() };
}

export function excludeOccurrenceDate(
  todo: TodoItem,
  occurrenceDate: string
): UpdateTodoInput {
  const set = new Set(todo.excludedDates);
  set.add(occurrenceDate);
  return { excludedDates: Array.from(set).sort() };
}
