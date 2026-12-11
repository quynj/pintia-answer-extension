const UPDATE_CHECK_URL = 'https://api.github.com/repos/quynj/pintia-answer-extension/releases/latest';
const UPDATE_CHECK_INTERVAL = 6 * 60 * 60 * 1000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function versionParts(version: string): number[] {
  const match = /^v?(\d+(?:\.\d+){0,3})$/i.exec(version);
  if (!match) throw new Error(`GitHub Release 版本号无效：${version}`);
  return match[1].split('.').map(Number);
}

function compareVersions(left: string, right: string): number {
  const leftParts = versionParts(left);
  const rightParts = versionParts(right);
  for (let index = 0; index < Math.max(leftParts.length, rightParts.length); index += 1) {
    const difference = (leftParts[index] || 0) - (rightParts[index] || 0);
    if (difference) return Math.sign(difference);
  }
  return 0;
}

export function createUpdateCheckService(
  storage: Pick<chrome.storage.StorageArea, 'get' | 'set'>,
  getCurrentVersion: () => string,
  request: typeof fetch = fetch,
  getNow: () => number = Date.now
) {
  async function checkForUpdates(force = false) {
    const { extensionUpdateCheck } = await storage.get('extensionUpdateCheck');
    const now = getNow();
    const cachedAt = Date.parse(extensionUpdateCheck?.checkedAt);
    if (!force && Number.isFinite(cachedAt) && now - cachedAt >= 0
      && now - cachedAt < UPDATE_CHECK_INTERVAL
      && typeof extensionUpdateCheck.latestVersion === 'string'
      && typeof extensionUpdateCheck.updateAvailable === 'boolean'
      && typeof extensionUpdateCheck.releaseUrl === 'string') {
      return { ...extensionUpdateCheck, currentVersion: getCurrentVersion() };
    }

    const response = await request(UPDATE_CHECK_URL, {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-store'
    });
    if (!response.ok) {
      const reason = response.status === 403
        ? 'GitHub 暂时限制了版本检查请求，请稍后重试。'
        : `GitHub 版本检查失败（HTTP ${response.status}）。`;
      throw new Error(reason);
    }

    let release: unknown;
    try {
      release = await response.json();
    } catch {
      throw new Error('无法读取 GitHub Release 信息。');
    }

    const tagName = isRecord(release) ? release.tag_name : undefined;
    if (typeof tagName !== 'string') throw new Error('GitHub Release 未提供版本标签。');
    const latestVersion = versionParts(tagName).join('.');
    const currentVersion = getCurrentVersion();
    const update = {
      latestVersion,
      currentVersion,
      updateAvailable: compareVersions(latestVersion, currentVersion) > 0,
      releaseUrl: `https://github.com/quynj/pintia-answer-extension/releases/tag/${encodeURIComponent(tagName)}`,
      checkedAt: new Date(getNow()).toISOString()
    };
    await storage.set({ extensionUpdateCheck: update });
    return update;
  }

  return { checkForUpdates };
}
