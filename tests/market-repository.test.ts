import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ALL_CONTENT_CATEGORIES,
  DEFAULT_HOTKEYS,
  DEFAULT_PRICE_ITEMS,
  DEFAULT_RATES,
  DEFAULT_SETTINGS,
  getCategorySourceLabel,
  POE_NINJA_CATEGORY_GROUPS,
} from '../src/models/default-prices.data';
import { MarketRepository } from '../src/models/market.repository';
import thaiItemIndex from '../src/models/thai-item-index.json';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'poe2-repo-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  vi.restoreAllMocks();
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('MarketRepository & Default Data Model', () => {
  it('returns default settings when no settings file exists', () => {
    const repo = new MarketRepository(makeTempDir());
    const settings = repo.loadSettings();
    expect(settings).toEqual(DEFAULT_SETTINGS);
    expect(settings.hotkeys).toEqual(DEFAULT_HOTKEYS);
  });

  it('persists and reloads custom settings cleanly', () => {
    const dir = makeTempDir();
    const repo = new MarketRepository(dir);
    repo.saveSettings({
      ...DEFAULT_SETTINGS,
      league: 'Standard',
      unit: 'div',
      gameLanguage: 'th',
      minExaltedToShow: 10,
      hiddenCategories: ['Runes', 'Idols'],
      hiddenItemIds: ['chaos-orb'],
      hotkeys: { ...DEFAULT_HOTKEYS, toggleScan: 'F2' },
    });

    const loaded = repo.loadSettings();
    expect(loaded.league).toBe('Standard');
    expect(loaded.unit).toBe('div');
    expect(loaded.gameLanguage).toBe('th');
    expect(loaded.minExaltedToShow).toBe(10);
    expect(loaded.hiddenCategories).toEqual(['Runes', 'Idols']);
    expect(loaded.hiddenItemIds).toEqual(['chaos-orb']);
    expect(loaded.hotkeys.toggleScan).toBe('F2');
    expect(loaded.hotkeys.toggleHud).toBe(DEFAULT_HOTKEYS.toggleHud);
  });

  it('recovers gracefully from corrupted settings JSON and invalid array fields', () => {
    const dir = makeTempDir();
    writeFileSync(join(dir, 'overlay-settings.json'), '{not valid json!!!', 'utf-8');
    const repo = new MarketRepository(dir);
    expect(repo.loadSettings().league).toBe(DEFAULT_SETTINGS.league);

    writeFileSync(
      join(dir, 'overlay-settings.json'),
      JSON.stringify({
        league: 'Hardcore',
        hiddenCategories: 'not-an-array',
        hiddenItemIds: 123,
      }),
      'utf-8'
    );
    const partial = repo.loadSettings();
    expect(partial.league).toBe('Hardcore');
    expect(partial.hiddenCategories).toEqual([]);
    expect(partial.hiddenItemIds).toEqual([]);
    expect(partial.hotkeys).toEqual(DEFAULT_HOTKEYS);
  });

  it('loads built-in defaults when market cache is missing, empty, or corrupted', () => {
    const dir = makeTempDir();
    const repo = new MarketRepository(dir);

    const fresh = repo.loadCachedSnapshot();
    expect(fresh.source).toBe('default');
    expect(fresh.items.length).toBe(DEFAULT_PRICE_ITEMS.length);
    expect(fresh.rates).toEqual(DEFAULT_RATES);

    writeFileSync(join(dir, 'market-cache.json'), '{broken', 'utf-8');
    expect(repo.loadCachedSnapshot().source).toBe('default');

    writeFileSync(
      join(dir, 'market-cache.json'),
      JSON.stringify({ league: 'Standard', items: [], rates: DEFAULT_RATES }),
      'utf-8'
    );
    expect(repo.loadCachedSnapshot().source).toBe('default');
  });

  it('saves and reloads cached market snapshot with source=cache', () => {
    const dir = makeTempDir();
    const repo = new MarketRepository(dir);
    repo.saveSnapshot({
      league: 'Standard',
      source: 'poe.ninja',
      updatedAt: '2026-12-01T00:00:00.000Z',
      items: [
        { id: 'divine-orb', name: 'Divine Orb', category: 'Currency', exaltedValue: 400 },
      ],
      rates: { divineInExalted: 400, chaosInExalted: 12 },
    });

    const cached = repo.loadCachedSnapshot();
    expect(cached.source).toBe('cache');
    expect(cached.league).toBe('Standard');
    expect(cached.items[0].exaltedValue).toBe(400);
    expect(cached.rates.divineInExalted).toBe(400);
  });

  it('fetches active public leagues and excludes private leagues', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          economyLeagues: [
            { name: 'PrivateLeague', indexed: true, isPrivate: true },
            { name: 'Standard', indexed: false, isPrivate: false },
            { name: 'Conquerors of Wraeclast', indexed: true, isPrivate: false },
            { name: 'Conquerors of Wraeclast', indexed: true, isPrivate: false },
          ],
        }),
        { status: 200 }
      )
    );

    const repo = new MarketRepository(makeTempDir());
    const leagues = await repo.fetchActiveLeagues();
    expect(leagues).toEqual(['Conquerors of Wraeclast', 'Standard']);
  });

  it('returns empty league list on network or HTTP failure', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('offline'));
    const repo = new MarketRepository(makeTempDir());
    expect(await repo.fetchActiveLeagues()).toEqual([]);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('error', { status: 503 })
    );
    expect(await repo.fetchActiveLeagues()).toEqual([]);
  });

  it('falls back to poe2scout when poe.ninja fails and throws when both fail', async () => {
    const dir = makeTempDir();
    const repo = new MarketRepository(dir);

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('poe.ninja')) {
        return new Response('unavailable', { status: 503 });
      }
      return new Response(
        JSON.stringify([
          { name: 'Divine Orb', exaltedValue: 350 },
          { name: 'Chaos Orb', exaltedValue: 10 },
          { name: 'Exalted Orb', exaltedValue: 1 },
          { name: 'Vaal Orb', exaltedValue: 2.5 },
          { name: 'Regal Orb', exaltedValue: 0.4 },
        ]),
        { status: 200 }
      );
    });

    const snap = await repo.fetchLiveMarket('Standard');
    expect(snap.source).toBe('poe2scout');
    expect(snap.rates.divineInExalted).toBe(350);
    expect(snap.rates.chaosInExalted).toBe(10);

    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    await expect(repo.fetchLiveMarket('Standard')).rejects.toThrow();
  });

  it('maintains valid category definitions, source labels, and Thai item index', () => {
    expect(POE_NINJA_CATEGORY_GROUPS.length).toBeGreaterThanOrEqual(3);
    expect(ALL_CONTENT_CATEGORIES.length).toBeGreaterThanOrEqual(10);
    expect(getCategorySourceLabel('Currency')).toContain('Currency');
    expect(getCategorySourceLabel('UnknownCat')).toBe('UnknownCat');

    const entries = Object.entries(thaiItemIndex as Record<string, string>);
    expect(entries.length).toBeGreaterThan(500);
    for (const [th, en] of entries.slice(0, 50)) {
      expect(th.trim().length).toBeGreaterThan(0);
      expect(en.trim().length).toBeGreaterThan(0);
    }
  });
});
