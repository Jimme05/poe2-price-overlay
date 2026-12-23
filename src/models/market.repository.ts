import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  DEFAULT_PRICE_ITEMS,
  DEFAULT_RATES,
  DEFAULT_SETTINGS,
} from './default-prices.data';
import type {
  MarketSnapshot,
  OverlaySettings,
  PriceItem,
} from './overlay.model';

interface PoeNinjaResponse {
  items?: Array<{ id?: string; name?: string; image?: string }>;
  lines?: Array<{
    id?: string;
    primaryValue?: number;
    exaltedValue?: number;
    currencyTypeName?: string;
  }>;
  core?: {
    primary?: string;
    rates?: Record<string, number>;
  };
}

interface PoeNinjaIndexState {
  economyLeagues?: Array<{
    name?: string;
    displayName?: string;
    indexed?: boolean;
    isPrivate?: boolean;
  }>;
}

interface Poe2ScoutItem {
  name?: string;
  exaltedValue?: number;
  primaryValue?: number;
}

const NINJA_CATEGORIES = [
  'Currency',
  'Fragments',
  'SoulCores',
  'Runes',
  'Essences',
  'Delirium',
  'Breach',
  'Ritual',
  'Expedition',
  'UncutGems',
  'LineageSupportGems',
  'Abyss',
  'Idols',
];

const USER_AGENT = 'PoE2-Price-Overlay/1.0 (Desktop Overlay)';

export class MarketRepository {
  private readonly cachePath: string;
  private readonly settingsPath: string;

  constructor(dataDir: string) {
    this.cachePath = join(dataDir, 'market-cache.json');
    this.settingsPath = join(dataDir, 'overlay-settings.json');
  }

  loadSettings(): OverlaySettings {
    try {
      if (existsSync(this.settingsPath)) {
        const raw = readFileSync(this.settingsPath, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<OverlaySettings>;
        return {
          ...DEFAULT_SETTINGS,
          ...parsed,
          hiddenCategories: Array.isArray(parsed.hiddenCategories)
            ? parsed.hiddenCategories
            : [],
          hiddenItemIds: Array.isArray(parsed.hiddenItemIds)
            ? parsed.hiddenItemIds
            : [],
          hotkeys: {
            ...DEFAULT_SETTINGS.hotkeys,
            ...(parsed.hotkeys ?? {}),
          },
        };
      }
    } catch {
      // Fallback to defaults
    }
    return {
      ...DEFAULT_SETTINGS,
      hotkeys: { ...DEFAULT_SETTINGS.hotkeys },
    };
  }

  saveSettings(settings: OverlaySettings): void {
    try {
      mkdirSync(dirname(this.settingsPath), { recursive: true });
      writeFileSync(this.settingsPath, JSON.stringify(settings, null, 2), 'utf-8');
    } catch {
      // Ignore write failures
    }
  }

  loadCachedSnapshot(): MarketSnapshot {
    try {
      if (existsSync(this.cachePath)) {
        const raw = readFileSync(this.cachePath, 'utf-8');
        const parsed = JSON.parse(raw) as MarketSnapshot;
        if (Array.isArray(parsed.items) && parsed.items.length > 0) {
          return { ...parsed, source: 'cache' };
        }
      }
    } catch {
      // Fallback to built-in prices
    }

    return {
      league: DEFAULT_SETTINGS.league,
      source: 'default',
      updatedAt: new Date().toISOString(),
      items: DEFAULT_PRICE_ITEMS.map((item) => ({ ...item })),
      rates: { ...DEFAULT_RATES },
    };
  }

  saveSnapshot(snapshot: MarketSnapshot): void {
    try {
      mkdirSync(dirname(this.cachePath), { recursive: true });
      writeFileSync(this.cachePath, JSON.stringify(snapshot, null, 2), 'utf-8');
    } catch {
      // Ignore write failures
    }
  }

  async fetchActiveLeagues(): Promise<string[]> {
    try {
      const res = await fetch('https://poe.ninja/poe2/api/data/index-state', {
        headers: {
          Accept: 'application/json',
          'User-Agent': USER_AGENT,
        },
      });
      if (!res.ok) return [];
      const data = (await res.json()) as PoeNinjaIndexState;
      const leagues = (data.economyLeagues ?? [])
        .filter((l) => l.name && !l.isPrivate)
        .sort((a, b) => Number(Boolean(b.indexed)) - Number(Boolean(a.indexed)))
        .map((l) => l.name as string);
      return Array.from(new Set(leagues)).slice(0, 6);
    } catch {
      return [];
    }
  }

  async fetchLiveMarket(league: string): Promise<MarketSnapshot> {
    const ninja = await this.tryFetchPoeNinja(league);
    if (ninja) {
      this.saveSnapshot(ninja);
      return ninja;
    }

    const scout = await this.tryFetchPoe2Scout(league);
    if (scout) {
      this.saveSnapshot(scout);
      return scout;
    }

    throw new Error('ไม่สามารถเชื่อมต่อ poe.ninja หรือ poe2scout ได้');
  }

  private async tryFetchPoeNinja(league: string): Promise<MarketSnapshot | null> {
    try {
      const collected: PriceItem[] = [];
      let divineRate = DEFAULT_RATES.divineInExalted;
      let chaosRate = DEFAULT_RATES.chaosInExalted;

      const results = await Promise.allSettled(
        NINJA_CATEGORIES.map(async (category) => {
          const url = `https://poe.ninja/poe2/api/economy/exchange/current/overview?league=${encodeURIComponent(league)}&type=${encodeURIComponent(category)}`;
          const res = await fetch(url, {
            headers: {
              Accept: 'application/json',
              'User-Agent': USER_AGENT,
            },
          });
          if (!res.ok) return null;
          const data = (await res.json()) as PoeNinjaResponse;
          return { category, data };
        })
      );

      for (const result of results) {
        if (result.status !== 'fulfilled' || !result.value) continue;
        const { category, data } = result.value;

        if (category === 'Currency' && data.core?.rates) {
          const exPerDiv = data.core.rates.exalted;
          const chaosPerDiv = data.core.rates.chaos;
          if (typeof exPerDiv === 'number' && exPerDiv > 0) {
            divineRate = Math.round(exPerDiv * 100) / 100;
          }
          if (
            typeof exPerDiv === 'number' &&
            exPerDiv > 0 &&
            typeof chaosPerDiv === 'number' &&
            chaosPerDiv > 0
          ) {
            chaosRate = Math.round((exPerDiv / chaosPerDiv) * 100) / 100;
          }
        }
      }

      for (const result of results) {
        if (result.status !== 'fulfilled' || !result.value) continue;
        const { category, data } = result.value;

        const nameById = new Map<string, string>();
        const imageById = new Map<string, string>();
        for (const meta of data.items ?? []) {
          if (meta.id && meta.name) nameById.set(meta.id, meta.name);
          if (meta.id && meta.image) imageById.set(meta.id, meta.image);
        }

        const primaryUnit = data.core?.primary?.toLowerCase() ?? 'divine';
        const exaltedMultiplier =
          primaryUnit === 'divine'
            ? (data.core?.rates?.exalted ?? divineRate)
            : primaryUnit === 'chaos'
              ? chaosRate
              : 1;

        for (const line of data.lines ?? []) {
          const name =
            line.currencyTypeName ?? (line.id ? nameById.get(line.id) : undefined);
          const rawVal = line.exaltedValue ?? line.primaryValue;
          if (!name || typeof rawVal !== 'number' || !Number.isFinite(rawVal)) {
            continue;
          }

          const exaltedValue =
            line.exaltedValue !== undefined ? rawVal : rawVal * exaltedMultiplier;

          collected.push({
            id: this.slugify(name),
            name,
            category,
            exaltedValue: Math.round(exaltedValue * 100) / 100,
            iconUrl: line.id ? imageById.get(line.id) : undefined,
          });
        }
      }

      if (collected.length < 5) return null;

      return {
        league,
        source: 'poe.ninja',
        updatedAt: new Date().toISOString(),
        items: this.mergeWithDefaults(collected),
        rates: { divineInExalted: divineRate, chaosInExalted: chaosRate },
      };
    } catch {
      return null;
    }
  }

  private async tryFetchPoe2Scout(league: string): Promise<MarketSnapshot | null> {
    try {
      const url = `https://api.poe2scout.com/pc/Leagues/${encodeURIComponent(league)}/Currencies/ByCategory`;
      const res = await fetch(url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': USER_AGENT,
        },
      });
      if (!res.ok) return null;

      const payload = (await res.json()) as
        | Record<string, Poe2ScoutItem[]>
        | Poe2ScoutItem[];
      const list = Array.isArray(payload) ? payload : Object.values(payload).flat();

      const collected: PriceItem[] = [];
      let divineRate = DEFAULT_RATES.divineInExalted;
      let chaosRate = DEFAULT_RATES.chaosInExalted;

      for (const raw of list) {
        const name = raw.name;
        const val = raw.exaltedValue ?? raw.primaryValue;
        if (!name || typeof val !== 'number' || !Number.isFinite(val)) continue;
        if (name === 'Divine Orb' && val > 0) divineRate = val;
        if (name === 'Chaos Orb' && val > 0) chaosRate = val;

        collected.push({
          id: this.slugify(name),
          name,
          category: 'Currency',
          exaltedValue: Math.round(val * 100) / 100,
        });
      }

      if (collected.length < 5) return null;

      return {
        league,
        source: 'poe2scout',
        updatedAt: new Date().toISOString(),
        items: this.mergeWithDefaults(collected),
        rates: { divineInExalted: divineRate, chaosInExalted: chaosRate },
      };
    } catch {
      return null;
    }
  }

  private mergeWithDefaults(fetched: PriceItem[]): PriceItem[] {
    const byId = new Map<string, PriceItem>();
    for (const def of DEFAULT_PRICE_ITEMS) {
      byId.set(def.id, { ...def });
    }
    for (const item of fetched) {
      byId.set(item.id, item);
    }
    return Array.from(byId.values());
  }

  private slugify(text: string): string {
    return text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
  }
}
