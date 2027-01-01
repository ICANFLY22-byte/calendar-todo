import { Capacitor } from '@capacitor/core';
import { registerSW } from 'virtual:pwa-register';

type NeedRefreshListener = (needRefresh: boolean) => void;

const listeners = new Set<NeedRefreshListener>();
let needRefreshState = false;
let initialized = false;
let updateServiceWorkerFn: ((reloadPage?: boolean) => Promise<void>) | null = null;
let registrationRef: ServiceWorkerRegistration | null = null;

function emit(next: boolean): void {
  needRefreshState = next;
  for (const listener of listeners) {
    listener(next);
  }
}

/**
 * 在 Web/PWA 环境下以 prompt 模式注册 Service Worker，避免表单填写或乐观同步中途强制刷新
 */
export function initPwaUpdater(): void {
  if (initialized || Capacitor.isNativePlatform()) return;
  initialized = true;

  updateServiceWorkerFn = registerSW({
    immediate: true,
    onNeedRefresh() {
      emit(true);
    },
    onRegisteredSW(_swUrl, registration) {
      registrationRef = registration ?? null;
    },
  });
}

export function subscribePwaNeedRefresh(listener: NeedRefreshListener): () => void {
  listeners.add(listener);
  listener(needRefreshState);
  return () => {
    listeners.delete(listener);
  };
}

export function dismissPwaUpdateBanner(): void {
  emit(false);
}

export async function applyPwaUpdate(): Promise<void> {
  if (updateServiceWorkerFn) {
    await updateServiceWorkerFn(true);
  } else if (typeof window !== 'undefined') {
    window.location.reload();
  }
}

export async function checkPwaUpdate(): Promise<boolean> {
  if (Capacitor.isNativePlatform() || !registrationRef) {
    return needRefreshState;
  }
  try {
    await registrationRef.update();
  } catch {
    // 忽略离线检测失败
  }
  return needRefreshState;
}
