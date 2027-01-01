import {
  PRIORITY_RANK,
  type CalendarTodoInstance,
  type RepeatType,
  type TodoItem,
  type UpdateTodoInput,
} from '../types/todo';
import { formatDateKey, parseDateKey } from './dateUtils';

const WEEKDAY_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const;

function daysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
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

export function expandTodosForRange(
  todos: TodoItem[],
  startDate: string,
  endDate: string
): CalendarTodoInstance[] {
  const start = parseDateKey(startDate);
  const end = parseDateKey(endDate);
  const instances: CalendarTodoInstance[] = [];

  for (const todo of todos) {
    if (!isTodoRelevantToRange(todo, startDate, endDate)) continue;

    if (todo.repeatType === 'none') {
      if (!todo.excludedDates.includes(todo.date)) {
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

    const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    while (cursor <= end) {
      const dateKey = formatDateKey(cursor);
      if (matchesRecurrenceDate(todo, dateKey)) {
        instances.push({
          todo,
          instanceKey: `${todo.id}::${dateKey}`,
          occurrenceDate: dateKey,
          completed: todo.completedDates.includes(dateKey),
          isRecurring: true,
        });
      }
      cursor.setDate(cursor.getDate() + 1);
    }
  }

  return instances.sort((a, b) => {
    if (a.occurrenceDate !== b.occurrenceDate) {
      return a.occurrenceDate.localeCompare(b.occurrenceDate);
    }
    const prioDiff = PRIORITY_RANK[a.todo.priority] - PRIORITY_RANK[b.todo.priority];
    if (prioDiff !== 0) {
      return prioDiff;
    }
    return a.todo.createdAt.localeCompare(b.todo.createdAt);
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
