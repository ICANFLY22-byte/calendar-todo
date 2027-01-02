import { REMINDER_OPTIONS } from '../types/todo';
import { getTodayKey, parseDateKey } from './dateUtils';

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function isValidTimeString(value: unknown): value is string {
  return typeof value === 'string' && TIME_PATTERN.test(value);
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function minutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${pad2(h)}:${pad2(m)}`;
}

/**
 * 在 startTime 基础上叠加 deltaMinutes（上限 23:59），无效或未严格晚于 startTime 时返回 null
 */
export function addMinutesToTime(startTime: string, deltaMinutes: number): string | null {
  if (!isValidTimeString(startTime) || !Number.isFinite(deltaMinutes) || deltaMinutes <= 0) {
    return null;
  }
  const startMin = timeToMinutes(startTime);
  const endMin = Math.min(23 * 60 + 59, startMin + Math.round(deltaMinutes));
  if (endMin <= startMin) return null;
  return minutesToTime(endMin);
}

/**
 * 智能推荐「近 1 小时」时间段：向上取整到下一个 30 分钟刻度
 */
export function getNextSlotSuggestion(now: Date = new Date()): {
  startTime: string;
  endTime: string;
} {
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const nextSlotStart = Math.ceil((nowMinutes + 1) / 30) * 30;
  if (nextSlotStart >= 23 * 60 + 30) {
    return { startTime: '09:00', endTime: '10:00' };
  }
  if (nextSlotStart >= 23 * 60) {
    return { startTime: '23:00', endTime: '23:59' };
  }
  const endMinutes = Math.min(23 * 60 + 59, nextSlotStart + 60);
  return {
    startTime: minutesToTime(nextSlotStart),
    endTime: minutesToTime(endMinutes),
  };
}

export interface NormalizedTimeFields {
  startTime: string | null;
  endTime: string | null;
  reminderMinutes: number | null;
}

/**
 * 校验并标准化时间段与提前提醒字段（严格模式抛出中文错误）
 */
export function normalizeTimeFields(
  startTime?: string | null,
  endTime?: string | null,
  reminderMinutes?: number | null
): NormalizedTimeFields {
  const rawStart = typeof startTime === 'string' ? startTime.trim() : '';
  const rawEnd = typeof endTime === 'string' ? endTime.trim() : '';

  if (!rawStart) {
    if (rawEnd) {
      throw new Error('请先选择开始时间');
    }
    return { startTime: null, endTime: null, reminderMinutes: null };
  }

  if (!isValidTimeString(rawStart)) {
    throw new Error('开始时间格式无效（HH:mm）');
  }

  let normalizedEnd: string | null = null;
  if (rawEnd) {
    if (!isValidTimeString(rawEnd)) {
      throw new Error('结束时间格式无效（HH:mm）');
    }
    if (rawEnd <= rawStart) {
      throw new Error('结束时间必须晚于开始时间');
    }
    normalizedEnd = rawEnd;
  }

  let normalizedReminder: number | null = null;
  if (reminderMinutes !== null && reminderMinutes !== undefined && Number.isFinite(reminderMinutes)) {
    const rounded = Math.round(reminderMinutes);
    if (rounded >= 0 && rounded <= 1440) {
      normalizedReminder = rounded;
    }
  }

  return {
    startTime: rawStart,
    endTime: normalizedEnd,
    reminderMinutes: normalizedReminder,
  };
}

/**
 * 宽松标准化（用于读取历史/缓存/服务端行数据，不抛异常）
 */
export function coerceTimeFields(
  startTime: unknown,
  endTime: unknown,
  reminderMinutes: unknown
): NormalizedTimeFields {
  if (!isValidTimeString(startTime)) {
    return { startTime: null, endTime: null, reminderMinutes: null };
  }
  const normalizedEnd = isValidTimeString(endTime) && endTime > startTime ? endTime : null;
  let normalizedReminder: number | null = null;
  if (typeof reminderMinutes === 'number' && Number.isFinite(reminderMinutes)) {
    const rounded = Math.round(reminderMinutes);
    if (rounded >= 0 && rounded <= 1440) {
      normalizedReminder = rounded;
    }
  }
  return {
    startTime,
    endTime: normalizedEnd,
    reminderMinutes: normalizedReminder,
  };
}

export function formatTimeRange(startTime: string | null, endTime: string | null): string {
  if (!startTime) return '';
  if (endTime) return `${startTime} - ${endTime}`;
  return startTime;
}

export function formatReminderLabel(reminderMinutes: number | null): string {
  if (reminderMinutes === null) return '不提醒';
  const preset = REMINDER_OPTIONS.find((opt) => opt.value === reminderMinutes);
  if (preset) return preset.shortLabel;
  if (reminderMinutes === 0) return '准点';
  if (reminderMinutes % 60 === 0) return `提前${reminderMinutes / 60}小时`;
  return `提前${reminderMinutes}分`;
}

/**
 * 计算本地时区提醒触发时间戳（支持跨零点，如 00:10 提前 15 分钟会落在前一天 23:55）
 */
export function computeReminderTimestamp(
  occurrenceDate: string,
  startTime: string,
  reminderMinutes: number
): number {
  const date = parseDateKey(occurrenceDate);
  const [h, m] = startTime.split(':').map(Number);
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    h || 0,
    (m || 0) - Math.max(0, Math.round(reminderMinutes)),
    0,
    0
  ).getTime();
}

export function isTimeSlotActiveNow(
  occurrenceDate: string,
  startTime: string | null,
  endTime: string | null,
  now: Date = new Date()
): boolean {
  if (!startTime || occurrenceDate !== getTodayKey(now)) return false;
  const currentHHMM = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
  if (endTime) {
    return currentHHMM >= startTime && currentHHMM < endTime;
  }
  return currentHHMM === startTime;
}
