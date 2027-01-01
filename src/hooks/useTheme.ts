import { useCallback, useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';

export type ThemeSkin = 'aurora' | 'nebula' | 'daylight' | 'mint';

export interface ThemeSkinMeta {
  id: ThemeSkin;
  label: string;
  description: string;
  isDark: boolean;
  statusBarColor: string;
  previewClass: string;
  accentDotClass: string;
}

export const THEME_SKIN_ORDER: readonly ThemeSkin[] = ['aurora', 'nebula', 'daylight', 'mint'];

export const THEME_SKINS: Record<ThemeSkin, ThemeSkinMeta> = {
  aurora: {
    id: 'aurora',
    label: '极光暗夜',
    description: '深邃黑曜石 + 翠绿微光',
    isDark: true,
    statusBarColor: '#0c0e13',
    previewClass: 'bg-gradient-to-br from-[#0c0e13] via-[#132220] to-[#10b981]/60',
    accentDotClass: 'bg-emerald-400',
  },
  nebula: {
    id: 'nebula',
    label: '星云暮紫',
    description: '深空靛蓝 + 柔紫星晕',
    isDark: true,
    statusBarColor: '#0d0d16',
    previewClass: 'bg-gradient-to-br from-[#0d0d16] via-[#1d1838] to-[#8b5cf6]/65',
    accentDotClass: 'bg-violet-400',
  },
  daylight: {
    id: 'daylight',
    label: '静谧晨光',
    description: '清透瓷白 + 晴空微光',
    isDark: false,
    statusBarColor: '#f4f6fb',
    previewClass: 'bg-gradient-to-br from-white via-[#edf3fc] to-[#38bdf8]/45',
    accentDotClass: 'bg-sky-500',
  },
  mint: {
    id: 'mint',
    label: '清风薄荷',
    description: '柔和雾绿 + 自然清新',
    isDark: false,
    statusBarColor: '#f0f7f4',
    previewClass: 'bg-gradient-to-br from-[#f6fbf9] via-[#e2f5ed] to-[#10b981]/45',
    accentDotClass: 'bg-emerald-500',
  },
};

const SKIN_STORAGE_KEY = 'caltodo_skin';
const LEGACY_THEME_STORAGE_KEY = 'caltodo_theme';

function readInitialSkin(): ThemeSkin {
  try {
    const saved = localStorage.getItem(SKIN_STORAGE_KEY);
    if (saved && saved in THEME_SKINS) {
      return saved as ThemeSkin;
    }
    const legacy = localStorage.getItem(LEGACY_THEME_STORAGE_KEY);
    if (legacy === 'light') return 'daylight';
    if (legacy === 'dark') return 'aurora';
  } catch {
    // 忽略存储读取异常
  }
  return 'aurora';
}

export function useTheme() {
  const [skin, setSkin] = useState<ThemeSkin>(readInitialSkin);
  const skinMeta = THEME_SKINS[skin];
  const isDark = skinMeta.isDark;

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.skin = skin;
    root.classList.toggle('dark', isDark);

    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', skinMeta.statusBarColor);
    }

    try {
      localStorage.setItem(SKIN_STORAGE_KEY, skin);
      localStorage.setItem(LEGACY_THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
    } catch {
      // 忽略存储写入异常
    }

    if (Capacitor.isNativePlatform()) {
      void StatusBar.setStyle({ style: isDark ? Style.Dark : Style.Light }).catch(() => {});
      void StatusBar.setBackgroundColor({ color: skinMeta.statusBarColor }).catch(() => {});
    }
  }, [skin, isDark, skinMeta.statusBarColor]);

  const toggleTheme = useCallback(() => {
    setSkin((prev) => (THEME_SKINS[prev].isDark ? 'daylight' : 'aurora'));
  }, []);

  return {
    skin,
    skinMeta,
    isDark,
    theme: isDark ? 'dark' : 'light',
    setSkin,
    toggleTheme,
  };
}
