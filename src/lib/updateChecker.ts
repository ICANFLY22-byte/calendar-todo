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
  'https://raw.githubusercontent.com/ICANFLY22-byte/calendar-todo/release-manifest/version.json',
];

const ALLOWED_UPDATE_HOSTS = new Set([
  'github.com',
  'objects.githubusercontent.com',
  'icanfly22-byte.github.io',
  'raw.githubusercontent.com',
]);

export function isSafeUpdateUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' && ALLOWED_UPDATE_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function splitSemver(raw: string): { core: number[]; prerelease: string | null } {
  const cleaned = raw.trim().replace(/^v/i, '');
  const dashIdx = cleaned.indexOf('-');
  const coreStr = dashIdx === -1 ? cleaned : cleaned.slice(0, dashIdx);
  const prerelease = dashIdx === -1 ? null : cleaned.slice(dashIdx + 1) || null;
  const core = coreStr.split('.').map((part) => {
    const match = part.match(/^\d+/);
    return match ? Number(match[0]) : 0;
  });
  return { core, prerelease };
}

function comparePrerelease(a: string, b: string): number {
  const pa = a.split('.');
  const pb = b.split('.');
  const maxLen = Math.max(pa.length, pb.length);
  for (let i = 0; i < maxLen; i++) {
    if (pa[i] === undefined) return -1;
    if (pb[i] === undefined) return 1;
    const na = /^\d+$/.test(pa[i]) ? Number(pa[i]) : null;
    const nb = /^\d+$/.test(pb[i]) ? Number(pb[i]) : null;
    if (na !== null && nb !== null) {
      if (na !== nb) return na > nb ? 1 : -1;
    } else if (pa[i] !== pb[i]) {
      return pa[i] > pb[i] ? 1 : -1;
    }
  }
  return 0;
}

/**
 * 比较两个语义化版本号：a > b 返回 1，a < b 返回 -1，相等返回 0（稳定版高于预发布版）
 */
export function compareSemver(a: string, b: string): number {
  const sa = splitSemver(a);
  const sb = splitSemver(b);
  const maxLen = Math.max(sa.core.length, sb.core.length);
  for (let i = 0; i < maxLen; i++) {
    const va = sa.core[i] ?? 0;
    const vb = sb.core[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  if (sa.prerelease === null && sb.prerelease === null) return 0;
  if (sa.prerelease === null) return 1;
  if (sb.prerelease === null) return -1;
  return comparePrerelease(sa.prerelease, sb.prerelease);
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
  if (
    typeof obj.version !== 'string' ||
    obj.version.trim().length === 0 ||
    typeof obj.versionCode !== 'number' ||
    !Number.isFinite(obj.versionCode) ||
    typeof obj.downloadUrl !== 'string' ||
    !isSafeUpdateUrl(obj.downloadUrl)
  ) {
    return false;
  }
  if (
    obj.releasePageUrl !== undefined &&
    typeof obj.releasePageUrl === 'string' &&
    obj.releasePageUrl.trim().length > 0 &&
    !isSafeUpdateUrl(obj.releasePageUrl)
  ) {
    return false;
  }
  return true;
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

export function makeVersionKey(version: string, versionCode: number): string {
  return `${version.trim()}#${versionCode}`;
}

export function isVersionSkipped(
  remote: Pick<RemoteVersionInfo, 'version' | 'versionCode'>
): boolean {
  const skipped = getSkippedVersion();
  if (!skipped) return false;
  return skipped === makeVersionKey(remote.version, remote.versionCode);
}

export function getSkippedVersion(): string | null {
  try {
    return localStorage.getItem(SKIPPED_VERSION_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setSkippedVersion(version: string, versionCode?: number): void {
  try {
    const key =
      versionCode !== undefined ? makeVersionKey(version, versionCode) : version.trim();
    localStorage.setItem(SKIPPED_VERSION_STORAGE_KEY, key);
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
