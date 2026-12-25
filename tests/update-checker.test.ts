import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  compareSemver,
  normalizeVersion,
  UpdateCheckerService,
} from '../src/services/update-checker.service';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('UpdateCheckerService', () => {
  it('compares semantic versions accurately', () => {
    expect(normalizeVersion('v1.2.3')).toBe('1.2.3');
    expect(compareSemver('1.0.1', '1.0.0')).toBeGreaterThan(0);
    expect(compareSemver('v1.10.0', 'v1.2.9')).toBeGreaterThan(0);
    expect(compareSemver('1.0.0', '1.0.0')).toBe(0);
    expect(compareSemver('0.9.9', '1.0.0')).toBeLessThan(0);
  });

  it('detects available updates and .exe installer asset from GitHub Releases API', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          tag_name: 'v1.2.0',
          html_url: 'https://github.com/Jimme05/poe2-price-overlay/releases/tag/v1.2.0',
          assets: [
            {
              name: 'PoE2-Price-Overlay-Setup-1.2.0.exe',
              browser_download_url:
                'https://github.com/Jimme05/poe2-price-overlay/releases/download/v1.2.0/PoE2-Price-Overlay-Setup-1.2.0.exe',
            },
          ],
        }),
        { status: 200 }
      )
    );

    const checker = new UpdateCheckerService();
    const info = await checker.checkForUpdates('1.0.0');

    expect(info.status).toBe('available');
    expect(info.hasUpdate).toBe(true);
    expect(info.latestVersion).toBe('1.2.0');
    expect(info.downloadUrl).toContain('PoE2-Price-Overlay-Setup-1.2.0.exe');
  });

  it('treats 404 (no releases yet) as up-to-date gracefully', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 })
    );

    const checker = new UpdateCheckerService();
    const info = await checker.checkForUpdates('1.0.0');

    expect(info.status).toBe('up-to-date');
    expect(info.hasUpdate).toBe(false);
  });

  it('rejects untrusted non-GitHub URLs from release responses', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          tag_name: 'v9.9.9',
          html_url: 'https://evil.example.com/phish',
          assets: [
            {
              name: 'PoE2-Price-Overlay-Setup-9.9.9.exe',
              browser_download_url: 'file:///C:/Windows/System32/calc.exe',
            },
          ],
        }),
        { status: 200 }
      )
    );

    const checker = new UpdateCheckerService();
    const info = await checker.checkForUpdates('0.1.0');

    expect(info.hasUpdate).toBe(true);
    expect(info.releaseUrl).toBe('https://github.com/Jimme05/poe2-price-overlay/releases');
    expect(info.downloadUrl).toBeNull();
  });

  it('handles prerelease tags, missing patch numbers, and equal versions', () => {
    expect(normalizeVersion('v0.1.0-beta.1')).toBe('0.1.0');
    expect(compareSemver('1.2', '1.2.0')).toBe(0);
    expect(compareSemver('2.0.0', '1.99.99')).toBeGreaterThan(0);
    expect(compareSemver('0.1.0', '0.1.1')).toBeLessThan(0);
  });

  it('returns status=error on HTTP 500 or network exception', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('server error', { status: 500 })
    );
    const checker = new UpdateCheckerService();
    const err500 = await checker.checkForUpdates('0.1.0');
    expect(err500.status).toBe('error');
    expect(err500.hasUpdate).toBe(false);

    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('ETIMEDOUT'));
    const errNet = await checker.checkForUpdates('0.1.0');
    expect(errNet.status).toBe('error');
    expect(errNet.hasUpdate).toBe(false);
  });

  it('handles release with no .exe asset or spoofed github subdomain safely', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          tag_name: 'v0.2.0',
          html_url: 'https://github.com.evil.com/Jimme05/poe2-price-overlay/releases/tag/v0.2.0',
          assets: [
            {
              name: 'SHA256SUMS.txt',
              browser_download_url:
                'https://github.com/Jimme05/poe2-price-overlay/releases/download/v0.2.0/SHA256SUMS.txt',
            },
          ],
        }),
        { status: 200 }
      )
    );
    const checker = new UpdateCheckerService();
    const info = await checker.checkForUpdates('0.1.0');
    expect(info.hasUpdate).toBe(true);
    expect(info.downloadUrl).toBeNull();
    expect(info.releaseUrl).toBe('https://github.com/Jimme05/poe2-price-overlay/releases');
  });

  it('returns up-to-date when latest release equals or is older than current version', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          tag_name: 'v0.1.0',
          html_url: 'https://github.com/Jimme05/poe2-price-overlay/releases/tag/v0.1.0',
          assets: [],
        }),
        { status: 200 }
      )
    );
    const checker = new UpdateCheckerService();
    const info = await checker.checkForUpdates('0.1.0');
    expect(info.status).toBe('up-to-date');
    expect(info.hasUpdate).toBe(false);
  });
});
