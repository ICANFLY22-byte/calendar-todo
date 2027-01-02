import { Capacitor } from '@capacitor/core';
import type { TodoItem } from '../types/todo';
import { addDays, getTodayKey } from './dateUtils';
import { expandTodosForRange } from './recurrence';
import { computeReminderTimestamp, formatReminderLabel, formatTimeRange } from './timeSlot';

export type NotificationPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

export interface ScheduledReminderItem {
  id: number;
  key: string;
  todoId: string;
  occurrenceDate: string;
  title: string;
  timeRangeText: string;
  startTime: string;
  endTime: string | null;
  reminderMinutes: number;
  triggerAt: number;
  body: string;
}

export const NOTIFICATION_CHANNEL_ID = 'todo-reminders';
export const NOTIFICATION_ID_MIN = 100_000;
export const NOTIFICATION_ID_MAX = 1_999_999_999;
const NOTIFICATION_ID_SPAN = NOTIFICATION_ID_MAX - NOTIFICATION_ID_MIN;
const GRACE_WINDOW_MS = 5 * 60_000;

/**
 * FNV-1a 32-bit 哈希，将 `${todoId}::${occurrenceDate}::${startTime}::${reminderMinutes}`
 * 稳定映射到 Android 可接受的正整数区间 [100000, 1999999999]
 */
export function hashNotificationId(key: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const positive = (hash >>> 0) % NOTIFICATION_ID_SPAN;
  return NOTIFICATION_ID_MIN + positive;
}

export function buildUpcomingReminders(
  todos: TodoItem[],
  nowMs: number = Date.now(),
  horizonDays: number = 14,
  maxItems: number = 60
): ScheduledReminderItem[] {
  if (todos.length === 0) return [];
  const todayKey = getTodayKey(new Date(nowMs));
  const startDate = addDays(todayKey, -1);
  const endDate = addDays(todayKey, horizonDays);
  const instances = expandTodosForRange(todos, startDate, endDate);

  const reminders: ScheduledReminderItem[] = [];
  for (const instance of instances) {
    if (instance.completed) continue;
    const { todo, occurrenceDate } = instance;
    if (!todo.startTime || todo.reminderMinutes === null) continue;

    const triggerAt = computeReminderTimestamp(
      occurrenceDate,
      todo.startTime,
      todo.reminderMinutes
    );
    if (triggerAt <= nowMs - GRACE_WINDOW_MS) continue;

    const timeRangeText = formatTimeRange(todo.startTime, todo.endTime);
    const reminderText = formatReminderLabel(todo.reminderMinutes);
    const key = `${todo.id}::${occurrenceDate}::${todo.startTime}::${todo.reminderMinutes}`;
    const body =
      todo.reminderMinutes === 0
        ? `现在是任务时间段：${timeRangeText}`
        : `${reminderText} · 时间段：${timeRangeText}`;

    reminders.push({
      id: hashNotificationId(key),
      key,
      todoId: todo.id,
      occurrenceDate,
      title: todo.title,
      timeRangeText,
      startTime: todo.startTime,
      endTime: todo.endTime,
      reminderMinutes: todo.reminderMinutes,
      triggerAt,
      body,
    });
  }

  reminders.sort((a, b) => a.triggerAt - b.triggerAt || a.id - b.id);
  return reminders.length > maxItems ? reminders.slice(0, maxItems) : reminders;
}

export async function getNotificationPermission(): Promise<NotificationPermissionState> {
  if (Capacitor.isNativePlatform()) {
    try {
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      const status = await LocalNotifications.checkPermissions();
      if (status.display === 'granted') return 'granted';
      if (status.display === 'denied') return 'denied';
      return 'default';
    } catch {
      return 'unsupported';
    }
  }
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission as NotificationPermissionState;
}

export async function requestNotificationPermission(): Promise<NotificationPermissionState> {
  if (Capacitor.isNativePlatform()) {
    try {
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      const status = await LocalNotifications.requestPermissions();
      if (status.display === 'granted') return 'granted';
      if (status.display === 'denied') return 'denied';
      return 'default';
    } catch {
      return 'unsupported';
    }
  }
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  try {
    const result = await Notification.requestPermission();
    return result as NotificationPermissionState;
  } catch {
    return Notification.permission as NotificationPermissionState;
  }
}

export async function syncAndroidNotifications(
  reminders: ScheduledReminderItem[]
): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  const { LocalNotifications } = await import('@capacitor/local-notifications');

  await LocalNotifications.createChannel({
    id: NOTIFICATION_CHANNEL_ID,
    name: '待办时间段提醒',
    description: '按设定的任务时间段准点或提前提醒',
    importance: 4,
    visibility: 1,
    vibration: true,
  }).catch(() => {});

  const pending = await LocalNotifications.getPending().catch(() => ({ notifications: [] }));
  const managedToCancel = pending.notifications
    .filter((n) => n.id >= NOTIFICATION_ID_MIN && n.id <= NOTIFICATION_ID_MAX)
    .map((n) => ({ id: n.id }));

  if (managedToCancel.length > 0) {
    await LocalNotifications.cancel({ notifications: managedToCancel }).catch(() => {});
  }

  const now = Date.now();
  const futureItems = reminders.filter((item) => item.triggerAt > now + 1000);
  if (futureItems.length === 0) return;

  await LocalNotifications.schedule({
    notifications: futureItems.map((item) => ({
      id: item.id,
      title: item.title,
      body: item.body,
      channelId: NOTIFICATION_CHANNEL_ID,
      smallIcon: 'ic_stat_notify',
      iconColor: '#10b981',
      schedule: {
        at: new Date(item.triggerAt),
        allowWhileIdle: true,
      },
      extra: {
        todoId: item.todoId,
        occurrenceDate: item.occurrenceDate,
      },
    })),
  });
}

export async function showWebOsNotification(
  title: string,
  body: string,
  tag: string,
  onClick?: () => void
): Promise<boolean> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return false;
  if (Notification.permission !== 'granted') return false;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          tag,
          icon: './pwa-192x192.png',
          badge: './pwa-192x192.png',
          renotify: true,
        } as NotificationOptions);
        return true;
      }
    }
  } catch {
    // 回退到普通 Notification API
  }

  try {
    const n = new Notification(title, {
      body,
      tag,
      icon: './pwa-192x192.png',
    });
    if (onClick) {
      n.onclick = () => {
        window.focus();
        onClick();
        n.close();
      };
    }
    return true;
  } catch {
    return false;
  }
}

export function playGentleChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(659.25, now); // E5
    gain1.gain.setValueAtTime(0.001, now);
    gain1.gain.exponentialRampToValueAtTime(0.09, now + 0.03);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.36);

    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(880, now + 0.14); // A5
    gain2.gain.setValueAtTime(0.001, now + 0.14);
    gain2.gain.exponentialRampToValueAtTime(0.08, now + 0.17);
    gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(now + 0.14);
    osc2.stop(now + 0.6);

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 800);
  } catch {
    // 浏览器自动播放策略阻止或无音频设备时静默忽略
  }
}

export async function sendTestNotification(): Promise<{ ok: boolean; message: string }> {
  const title = '待办清单 · 测试提醒';
  const body = '通知已就绪！到达你设定的任务时间段时将会这样提醒你。';

  if (Capacitor.isNativePlatform()) {
    try {
      const perm = await requestNotificationPermission();
      if (perm !== 'granted') {
        return { ok: false, message: '未获得系统通知权限，请在手机系统设置中开启通知' };
      }
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      await LocalNotifications.createChannel({
        id: NOTIFICATION_CHANNEL_ID,
        name: '待办时间段提醒',
        description: '按设定的任务时间段准点或提前提醒',
        importance: 4,
        visibility: 1,
        vibration: true,
      }).catch(() => {});
      await LocalNotifications.schedule({
        notifications: [
          {
            id: 99_999,
            title,
            body,
            channelId: NOTIFICATION_CHANNEL_ID,
            smallIcon: 'ic_stat_notify',
            iconColor: '#10b981',
            schedule: { at: new Date(Date.now() + 1000) },
          },
        ],
      });
      return { ok: true, message: '已发送测试通知，约 1 秒后将在状态栏弹出' };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : '发送测试通知失败',
      };
    }
  }

  playGentleChime();
  const osSent = await showWebOsNotification(title, body, 'caltodo-test-notification');
  if (osSent) {
    return { ok: true, message: '已发送桌面/系统测试通知与应用内提醒横幅' };
  }
  return { ok: true, message: '已触发应用内提醒横幅（如需系统弹窗，请先授权通知权限）' };
}
