import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import type { TodoItem } from '../types/todo';
import { getTodayKey } from '../lib/dateUtils';
import {
  buildUpcomingReminders,
  getNotificationPermission,
  playGentleChime,
  requestNotificationPermission,
  sendTestNotification,
  showWebOsNotification,
  syncAndroidNotifications,
  type NotificationPermissionState,
  type ScheduledReminderItem,
} from '../lib/notifications';
import { formatTimeRange } from '../lib/timeSlot';

interface UseTodoRemindersOptions {
  todos: TodoItem[];
  todayKey: string;
  enabled: boolean;
  onSelectDate: (dateKey: string) => void;
  onError?: (msg: string) => void;
  onSuccess?: (msg: string) => void;
}

const FIRED_STORAGE_KEY = 'caltodo_fired_reminders_v1';
const WEB_TIMER_HORIZON_MS = 24 * 60 * 60 * 1000;
const ANDROID_SYNC_DEBOUNCE_MS = 350;
const TWO_DAYS_MS = 2 * 24 * 60 * 60 * 1000;

function readFiredKeys(): Map<string, number> {
  const map = new Map<string, number>();
  try {
    const raw = localStorage.getItem(FIRED_STORAGE_KEY);
    if (!raw) return map;
    const parsed = JSON.parse(raw) as Record<string, number>;
    const cutoff = Date.now() - TWO_DAYS_MS;
    for (const [k, ts] of Object.entries(parsed)) {
      if (typeof ts === 'number' && ts >= cutoff) {
        map.set(k, ts);
      }
    }
  } catch {
    // 忽略损坏缓存
  }
  return map;
}

function writeFiredKeys(map: Map<string, number>): void {
  try {
    const cutoff = Date.now() - TWO_DAYS_MS;
    const obj: Record<string, number> = {};
    for (const [k, ts] of map) {
      if (ts >= cutoff) obj[k] = ts;
    }
    localStorage.setItem(FIRED_STORAGE_KEY, JSON.stringify(obj));
  } catch {
    // 忽略存储异常
  }
}

export function useTodoReminders({
  todos,
  todayKey,
  enabled,
  onSelectDate,
  onError,
  onSuccess,
}: UseTodoRemindersOptions) {
  const [permission, setPermission] = useState<NotificationPermissionState>('default');
  const [activeAlert, setActiveAlert] = useState<ScheduledReminderItem | null>(null);

  const onSelectDateRef = useRef(onSelectDate);
  onSelectDateRef.current = onSelectDate;
  const callbacksRef = useRef({ onError, onSuccess });
  callbacksRef.current = { onError, onSuccess };
  const todosRef = useRef(todos);
  todosRef.current = todos;

  // 初始化检测通知权限状态
  useEffect(() => {
    let mounted = true;
    void getNotificationPermission().then((state) => {
      if (mounted) setPermission(state);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const dismissAlert = useCallback(() => {
    setActiveAlert(null);
  }, []);

  const requestPermission = useCallback(async (): Promise<NotificationPermissionState> => {
    const next = await requestNotificationPermission();
    setPermission(next);
    if (next === 'granted') {
      callbacksRef.current.onSuccess?.('已开启任务时间段通知提醒');
    } else if (next === 'denied') {
      callbacksRef.current.onError?.('通知权限已被拒绝，请在浏览器或系统设置中手动开启');
    }
    return next;
  }, []);

  const triggerTestNotification = useCallback(async () => {
    const result = await sendTestNotification();
    const currentPerm = await getNotificationPermission();
    setPermission(currentPerm);

    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    setActiveAlert({
      id: 99_999,
      key: `test-${now.getTime()}`,
      todoId: '',
      occurrenceDate: getTodayKey(now),
      title: '测试提醒：时间段通知已就绪',
      timeRangeText: formatTimeRange(`${hh}:${mm}`, null),
      startTime: `${hh}:${mm}`,
      endTime: null,
      reminderMinutes: 0,
      triggerAt: now.getTime(),
      body: '到达你设定的任务时间段时，将会准点弹出横幅与系统通知。',
    });

    if (result.ok) {
      callbacksRef.current.onSuccess?.(result.message);
    } else {
      callbacksRef.current.onError?.(result.message);
    }
  }, []);

  // Native Android：监听点击通知跳转 & 前台接收通知
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let actionHandle: { remove: () => Promise<void> } | null = null;
    let receivedHandle: { remove: () => Promise<void> } | null = null;
    let disposed = false;

    void import('@capacitor/local-notifications').then(async ({ LocalNotifications }) => {
      if (disposed) return;
      const aHandle = await LocalNotifications.addListener(
        'localNotificationActionPerformed',
        (event) => {
          const extra = event.notification.extra as
            | { occurrenceDate?: string; todoId?: string }
            | undefined;
          if (extra?.occurrenceDate) {
            onSelectDateRef.current(extra.occurrenceDate);
          }
          setActiveAlert(null);
        }
      );
      const rHandle = await LocalNotifications.addListener(
        'localNotificationReceived',
        (notification) => {
          const extra = notification.extra as
            | { occurrenceDate?: string; todoId?: string }
            | undefined;
          if (!extra?.todoId) return;
          const now = Date.now();
          setActiveAlert({
            id: notification.id,
            key: `native-${notification.id}`,
            todoId: extra.todoId,
            occurrenceDate: extra.occurrenceDate ?? getTodayKey(),
            title: notification.title || '待办提醒',
            timeRangeText: '',
            startTime: '',
            endTime: null,
            reminderMinutes: 0,
            triggerAt: now,
            body: notification.body || '',
          });
        }
      );

      if (disposed) {
        void aHandle.remove();
        void rHandle.remove();
      } else {
        actionHandle = aHandle;
        receivedHandle = rHandle;
      }
    });

    return () => {
      disposed = true;
      if (actionHandle) void actionHandle.remove();
      if (receivedHandle) void receivedHandle.remove();
    };
  }, []);

  // Native Android：防抖全量重排未来 14 天最多 60 条系统级闹钟通知
  useEffect(() => {
    if (!enabled || !Capacitor.isNativePlatform() || permission !== 'granted') return;
    const timer = window.setTimeout(() => {
      const upcoming = buildUpcomingReminders(todos, Date.now(), 14, 60);
      void syncAndroidNotifications(upcoming).catch(() => {});
    }, ANDROID_SYNC_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [enabled, todos, todayKey, permission]);

  // Web / PWA：精准 setTimeout + 5 分钟宽限补发 + 去重持久化
  useEffect(() => {
    if (!enabled || Capacitor.isNativePlatform()) return;

    let timerIds: number[] = [];

    const clearTimers = () => {
      for (const id of timerIds) {
        window.clearTimeout(id);
      }
      timerIds = [];
    };

    const fireReminder = (item: ScheduledReminderItem) => {
      const fired = readFiredKeys();
      if (fired.has(item.key)) return;
      fired.set(item.key, Date.now());
      writeFiredKeys(fired);

      setActiveAlert(item);
      playGentleChime();
      void showWebOsNotification(item.title, item.body, item.key, () => {
        onSelectDateRef.current(item.occurrenceDate);
      });
    };

    const scheduleWebReminders = () => {
      clearTimers();
      const now = Date.now();
      const fired = readFiredKeys();
      const upcoming = buildUpcomingReminders(todosRef.current, now, 2, 40);

      for (const item of upcoming) {
        if (fired.has(item.key)) continue;
        const delay = item.triggerAt - now;
        if (delay <= 0) {
          // 5 分钟宽限期内且未触发过：补发提醒
          fireReminder(item);
        } else if (delay <= WEB_TIMER_HORIZON_MS) {
          const id = window.setTimeout(() => fireReminder(item), delay);
          timerIds.push(id);
        }
      }
    };

    scheduleWebReminders();
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        scheduleWebReminders();
      }
    };
    window.addEventListener('focus', scheduleWebReminders);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearTimers();
      window.removeEventListener('focus', scheduleWebReminders);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [enabled, todos, todayKey, permission]);

  return {
    permission,
    activeAlert,
    requestPermission,
    triggerTestNotification,
    dismissAlert,
  };
}
