import { useEffect, useState } from 'react';

const MD_MIN_QUERY = '(min-width: 48rem)';
const LG_MIN_QUERY = '(min-width: 64rem)';

function readQueryMatches(query: string): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia(query).matches;
}

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState<boolean>(() => readQueryMatches(query));

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mql = window.matchMedia(query);
    setMatches(mql.matches);

    const handleChange = (event: MediaQueryListEvent) => {
      setMatches(event.matches);
    };

    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', handleChange);
      return () => mql.removeEventListener('change', handleChange);
    }
    // 兼容旧版 Android WebView
    mql.addListener(handleChange);
    return () => mql.removeListener(handleChange);
  }, [query]);

  return matches;
}

/**
 * 与 Tailwind v4 `md:`（48rem）严格对齐：避免任意字体缩放或小数 DPR 下出现白屏死区
 */
export function useIsMobile(): boolean {
  return !useMediaQuery(MD_MIN_QUERY);
}

/**
 * 与 Tailwind v4 `lg:`（64rem）严格对齐：仅在桌面宽屏挂载侧边栏
 */
export function useIsDesktopLg(): boolean {
  return useMediaQuery(LG_MIN_QUERY);
}
