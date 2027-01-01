import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearSkippedVersion,
  compareSemver,
  fetchRemoteVersion,
  getSkippedVersion,
  hasNewerVersion,
  isSafeUpdateUrl,
  isVersionSkipped,
  setSkippedVersion,
} from '../updateChecker';

describe('updateChecker', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('compares semantic versions accurately', () => {
    expect(compareSemver('1.2.0', '1.1.9')).toBe(1);
    expect(compareSemver('v2.0.0', '1.9.9')).toBe(1);
    expect(compareSemver('1.1.0', '1.1.0')).toBe(0);
    expect(compareSemver('1.0.2', '1.1.0')).toBe(-1);
    expect(compareSemver('1.1', '1.1.0')).toBe(0);
    expect(compareSemver('1.9.0', '1.9.0-beta.1')).toBe(1);
    expect(compareSemver('1.9.0-beta.2', '1.9.0-beta.1')).toBe(1);
    expect(compareSemver('1.9.0-alpha.1', '1.9.0')).toBe(-1);
  });

  it('detects newer version via versionCode or semver', () => {
    expect(hasNewerVersion({ version: '1.1.0', versionCode: 3 }, '1.1.0', 2)).toBe(true);
    expect(hasNewerVersion({ version: '1.2.0', versionCode: 2 }, '1.1.0', 2)).toBe(true);
    expect(hasNewerVersion({ version: '1.1.0', versionCode: 2 }, '1.1.0', 2)).toBe(false);
    expect(hasNewerVersion({ version: '1.0.0', versionCode: 1 }, '1.1.0', 2)).toBe(false);
  });

  it('falls back to secondary manifest URL if primary fails', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce({ ok: false, status: 500 } as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          version: '1.2.0',
          versionCode: 3,
          releaseNotes: '新功能',
          downloadUrl: 'https://github.com/ICANFLY22-byte/calendar-todo/releases/download/latest/daiban-todo-v1.2.0.apk',
          releasePageUrl: 'https://github.com/ICANFLY22-byte/calendar-todo/releases/latest',
        }),
      } as Response);

    const result = await fetchRemoteVersion([
      'https://primary.example/version.json',
      'https://fallback.example/version.json',
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.version).toBe('1.2.0');
    expect(result.versionCode).toBe(3);
  });

  it('stores and clears skipped version in localStorage', () => {
    expect(getSkippedVersion()).toBeNull();
    setSkippedVersion('1.2.0');
    expect(getSkippedVersion()).toBe('1.2.0');
    clearSkippedVersion();
    expect(getSkippedVersion()).toBeNull();
  });

  it('aborts hung requests on timeout and falls back to secondary URL', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementationOnce(
        (_url, init) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              const abortErr = new Error('aborted');
              abortErr.name = 'AbortError';
              reject(abortErr);
            });
          })
      )
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          version: '2.0.0',
          versionCode: 10,
          releaseNotes: 'fallback ok',
          downloadUrl: 'https://github.com/ICANFLY22-byte/calendar-todo/releases/download/latest/daiban-todo-v2.0.0.apk',
        }),
      } as Response);

    const result = await fetchRemoteVersion(
      ['https://slow.example/version.json', 'https://fast.example/version.json'],
      30
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.version).toBe('2.0.0');
    expect(result.versionCode).toBe(10);
  });

  it('rejects unsafe or untrusted manifest URLs', async () => {
    expect(
      isSafeUpdateUrl('https://github.com/ICANFLY22-byte/calendar-todo/releases/latest')
    ).toBe(true);
    expect(isSafeUpdateUrl('https://icanfly22-byte.github.io/calendar-todo/version.json')).toBe(
      true
    );
    expect(isSafeUpdateUrl('http://github.com/ICANFLY22-byte/calendar-todo/releases/latest')).toBe(
      false
    );
    expect(isSafeUpdateUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeUpdateUrl('intent://evil.example#Intent;end')).toBe(false);
    expect(isSafeUpdateUrl('https://evil.example/app.apk')).toBe(false);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        version: '9.9.9',
        versionCode: 99,
        releaseNotes: 'evil',
        downloadUrl: 'https://evil.example/malware.apk',
      }),
    } as Response);

    await expect(
      fetchRemoteVersion(['https://icanfly22-byte.github.io/calendar-todo/version.json'])
    ).rejects.toThrow('检查更新失败');
  });

  it('scopes skipped versions by versionCode', () => {
    setSkippedVersion('1.9.0', 11);
    expect(isVersionSkipped({ version: '1.9.0', versionCode: 11 })).toBe(true);
    expect(isVersionSkipped({ version: '1.9.0', versionCode: 12 })).toBe(false);
    expect(isVersionSkipped({ version: '1.9.1', versionCode: 12 })).toBe(false);
  });
});
