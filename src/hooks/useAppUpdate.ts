import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  clearSkippedVersion,
  CURRENT_APP_VERSION,
  fetchRemoteVersion,
  getSkippedVersion,
  hasNewerVersion,
  isVersionSkipped,
  setSkippedVersion,
  type RemoteVersionInfo,
} from '../lib/updateChecker';
import { checkPwaUpdate } from '../lib/pwaUpdate';

const AUTO_CHECK_INTERVAL_MS = 30 * 60 * 1000;
const ERROR_RETRY_COOLDOWN_MS = 5 * 60 * 1000;

export function useAppUpdate() {
  const isNativeAndroid = Capacitor.isNativePlatform();

  const [availableUpdate, setAvailableUpdate] = useState<RemoteVersionInfo | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);
  const [checkMessage, setCheckMessage] = useState<string | null>(null);
  const lastCheckRef = useRef<number>(0);
  const checkingRef = useRef(false);

  const checkForUpdates = useCallback(
    async (options?: { manual?: boolean }) => {
      const manual = Boolean(options?.manual);
      if (checkingRef.current) return;

      checkingRef.current = true;
      setChecking(true);
      if (manual) {
        setCheckMessage(null);
      }

      try {
        if (!isNativeAndroid && manual) {
          const pwaReady = await checkPwaUpdate();
          const now = Date.now();
          lastCheckRef.current = now;
          setLastCheckedAt(now);
          if (pwaReady) {
            setCheckMessage('发现网页新版本，请点击底部「立即刷新」更新');
            return;
          }
          const remote = await fetchRemoteVersion();
          if (hasNewerVersion(remote)) {
            setCheckMessage(`发现新版本 v${remote.version}，刷新页面即可获取最新网页版`);
          } else {
            setCheckMessage(`当前已是最新版本 v${CURRENT_APP_VERSION}`);
          }
          return;
        }

        const remote = await fetchRemoteVersion();
        const now = Date.now();
        lastCheckRef.current = now;
        setLastCheckedAt(now);

        if (hasNewerVersion(remote)) {
          setAvailableUpdate(remote);
          setCheckMessage(`发现新版本 v${remote.version}`);
          const shouldAutoPrompt =
            isNativeAndroid && (Boolean(remote.forceUpdate) || !isVersionSkipped(remote));
          if ((manual && isNativeAndroid) || shouldAutoPrompt) {
            setModalOpen(true);
          }
        } else {
          setAvailableUpdate(null);
          if (getSkippedVersion()) {
            clearSkippedVersion();
          }
          if (manual) {
            setCheckMessage(`当前已是最新版本 v${CURRENT_APP_VERSION}`);
          }
        }
      } catch (err) {
        // 失败时设置 5 分钟退避窗口，避免每次切回前台都反复触发超时请求
        lastCheckRef.current = Date.now() - AUTO_CHECK_INTERVAL_MS + ERROR_RETRY_COOLDOWN_MS;
        if (manual) {
          setCheckMessage(err instanceof Error ? err.message : '检查更新失败，请稍后重试');
        }
      } finally {
        checkingRef.current = false;
        setChecking(false);
      }
    },
    [isNativeAndroid]
  );

  // Android 客户端启动后自动静默检查更新，切回前台间隔超过 30 分钟时再次检查
  useEffect(() => {
    if (!isNativeAndroid) return;

    const timer = window.setTimeout(() => {
      void checkForUpdates({ manual: false });
    }, 1500);

    const handleVisibility = () => {
      if (
        document.visibilityState === 'visible' &&
        Date.now() - lastCheckRef.current >= AUTO_CHECK_INTERVAL_MS
      ) {
        void checkForUpdates({ manual: false });
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isNativeAndroid, checkForUpdates]);

  const dismissForNow = useCallback(() => {
    setModalOpen(false);
  }, []);

  const skipThisVersion = useCallback(() => {
    if (availableUpdate) {
      setSkippedVersion(availableUpdate.version, availableUpdate.versionCode);
    }
    setModalOpen(false);
  }, [availableUpdate]);

  const openUpdateModal = useCallback(() => {
    if (isNativeAndroid && availableUpdate) {
      setModalOpen(true);
    }
  }, [isNativeAndroid, availableUpdate]);

  return {
    isNativeAndroid,
    availableUpdate,
    modalOpen,
    checking,
    lastCheckedAt,
    checkMessage,
    checkForUpdates,
    dismissForNow,
    skipThisVersion,
    openUpdateModal,
  };
}
