export interface RemoteVersionInfo {
  version: string;
  versionCode: number;
  releaseNotes: string;
  downloadUrl: string;
  releasePageUrl: string;
  forceUpdate?: boolean;
}

export const CURRENT_APP_VERSION = __APP_VERSION__;
export const CURRENT_APP_VERSION_CODE = __APP_VERSION_CODE__;

export const SKIPPED_VERSION_STORAGE_KEY = 'caltodo_skipped_version';

export const VERSION_MANIFEST_URLS: readonly string[] = [
  'https://icanfly22-byte.github.io/calendar-todo/version.json',
  'https://raw.githubusercontent.com/ICANFLY22-byte/calendar-todo/main/public/version.json',
];

function parseVersionParts(raw: string): number[] {
  return raw
    .trim()
    .replace(/^v/i, '')
    .split('.')
    .map((part) => {
      const match = part.match(/^\d+/);
      return match ? Number(match[0]) : 0;
    });
}

/**
 * 比较两个语义化版本号：a > b 返回 1，a < b 返回 -1，相等返回 0
 */
export function compareSemver(a: string, b: string): number {
  const pa = parseVersionParts(a);
  const pb = parseVersionParts(b);
  const maxLen = Math.max(pa.length, pb.length);
  for (let i = 0; i < maxLen; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

export function hasNewerVersion(
  remote: Pick<RemoteVersionInfo, 'version' | 'versionCode'>,
  currentVersion: string = CURRENT_APP_VERSION,
  currentCode: number = CURRENT_APP_VERSION_CODE
): boolean {
  if (remote.versionCode > currentCode) return true;
  if (compareSemver(remote.version, currentVersion) > 0) return true;
  return false;
}

function isValidRemoteVersion(data: unknown): data is RemoteVersionInfo {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  return (
    typeof obj.version === 'string' &&
    obj.version.trim().length > 0 &&
    typeof obj.versionCode === 'number' &&
    Number.isFinite(obj.versionCode) &&
    typeof obj.downloadUrl === 'string' &&
    obj.downloadUrl.trim().length > 0
  );
}

export async function fetchRemoteVersion(
  urls: readonly string[] = VERSION_MANIFEST_URLS,
  timeoutMs = 8000
): Promise<RemoteVersionInfo> {
  const timestamp = Date.now();
  let lastError: unknown = null;

  for (const baseUrl of urls) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? window.setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const sep = baseUrl.includes('?') ? '&' : '?';
      const response = await fetch(`${baseUrl}${sep}t=${timestamp}`, {
        cache: 'no-store',
        headers: { Accept: 'application/json' },
        signal: controller?.signal,
      });
      if (!response.ok) {
        lastError = new Error(`HTTP ${response.status}`);
        continue;
      }
      const data: unknown = await response.json();
      if (!isValidRemoteVersion(data)) {
        lastError = new Error('版本信息格式无效');
        continue;
      }
      return {
        version: data.version.trim(),
        versionCode: data.versionCode,
        releaseNotes: typeof data.releaseNotes === 'string' ? data.releaseNotes : '',
        downloadUrl: data.downloadUrl.trim(),
        releasePageUrl:
          typeof data.releasePageUrl === 'string' && data.releasePageUrl.trim()
            ? data.releasePageUrl.trim()
            : data.downloadUrl.trim(),
        forceUpdate: Boolean(data.forceUpdate),
      };
    } catch (err) {
      lastError =
        err instanceof Error && err.name === 'AbortError' ? new Error('请求超时') : err;
    } finally {
      if (timer !== null) {
        window.clearTimeout(timer);
      }
    }
  }

  const detail = lastError instanceof Error ? lastError.message : '网络请求失败';
  throw new Error(`检查更新失败，请稍后重试（${detail}）`);
}

export function getSkippedVersion(): string | null {
  try {
    return localStorage.getItem(SKIPPED_VERSION_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setSkippedVersion(version: string): void {
  try {
    localStorage.setItem(SKIPPED_VERSION_STORAGE_KEY, version.trim());
  } catch {
    // 忽略存储异常
  }
}

export function clearSkippedVersion(): void {
  try {
    localStorage.removeItem(SKIPPED_VERSION_STORAGE_KEY);
  } catch {
    // 忽略存储异常
  }
}
