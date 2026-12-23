import type { UpdateInfo } from '../models/overlay.model';

export const GITHUB_REPO = 'Jimme05/poe2-price-overlay';
export const GITHUB_RELEASES_URL = `https://github.com/${GITHUB_REPO}/releases`;
const GITHUB_LATEST_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;

interface GitHubReleaseAsset {
  name?: string;
  browser_download_url?: string;
}

interface GitHubLatestReleaseResponse {
  tag_name?: string;
  html_url?: string;
  assets?: GitHubReleaseAsset[];
}

export function normalizeVersion(raw: string): string {
  return raw.trim().replace(/^v/i, '').split('-')[0] ?? '0.0.0';
}

/**
 * Returns > 0 if latest > current, 0 if equal, < 0 if latest < current.
 */
export function compareSemver(latest: string, current: string): number {
  const a = normalizeVersion(latest)
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const b = normalizeVersion(current)
    .split('.')
    .map((n) => parseInt(n, 10) || 0);

  const len = Math.max(a.length, b.length, 3);
  for (let i = 0; i < len; i++) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    if (av !== bv) return av - bv;
  }
  return 0;
}

export function isAllowedReleaseUrl(url: string | undefined, repo: string): boolean {
  if (!url || typeof url !== 'string') return false;
  return url.startsWith(`https://github.com/${repo}/`);
}

export class UpdateCheckerService {
  private readonly repo: string;

  constructor(repo: string = GITHUB_REPO) {
    this.repo = repo;
  }

  async checkForUpdates(currentVersion: string): Promise<UpdateInfo> {
    const cleanCurrent = normalizeVersion(currentVersion);
    const defaultReleaseUrl = `https://github.com/${this.repo}/releases`;

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);

      const response = await fetch(
        this.repo === GITHUB_REPO
          ? GITHUB_LATEST_API
          : `https://api.github.com/repos/${this.repo}/releases/latest`,
        {
          headers: {
            Accept: 'application/vnd.github+json',
            'User-Agent': `poe2-price-overlay/${cleanCurrent}`,
          },
          signal: controller.signal,
        }
      );
      clearTimeout(timer);

      if (response.status === 404) {
        // No releases published yet — treat as up-to-date silently
        return {
          currentVersion: cleanCurrent,
          latestVersion: cleanCurrent,
          hasUpdate: false,
          releaseUrl: defaultReleaseUrl,
          downloadUrl: null,
          status: 'up-to-date',
        };
      }

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const data = (await response.json()) as GitHubLatestReleaseResponse;
      const latestVersion = normalizeVersion(data.tag_name ?? cleanCurrent);
      const hasUpdate = compareSemver(latestVersion, cleanCurrent) > 0;
      const exeAsset = data.assets?.find((a) =>
        /setup.*\.exe$|\.exe$/i.test(a.name ?? '')
      );

      const rawReleaseUrl = data.html_url;
      const safeReleaseUrl = isAllowedReleaseUrl(rawReleaseUrl, this.repo)
        ? rawReleaseUrl!
        : defaultReleaseUrl;
      const rawDownloadUrl = exeAsset?.browser_download_url;
      const safeDownloadUrl = isAllowedReleaseUrl(rawDownloadUrl, this.repo)
        ? rawDownloadUrl!
        : null;

      return {
        currentVersion: cleanCurrent,
        latestVersion,
        hasUpdate,
        releaseUrl: safeReleaseUrl,
        downloadUrl: safeDownloadUrl,
        status: hasUpdate ? 'available' : 'up-to-date',
      };
    } catch {
      return {
        currentVersion: cleanCurrent,
        latestVersion: null,
        hasUpdate: false,
        releaseUrl: defaultReleaseUrl,
        downloadUrl: null,
        status: 'error',
      };
    }
  }
}
