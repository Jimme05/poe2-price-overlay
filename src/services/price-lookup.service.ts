import type {
  CurrencyUnit,
  ExchangeRates,
  FloatingPriceTag,
  GroundLootEntry,
  OcrTextBox,
  PriceItem,
  PriceTierLevel,
} from '../models/overlay.model';

export interface GroundLootSummary {
  entries: GroundLootEntry[];
  totalPrimary: string;
  totalSecondary: string;
}

export interface ParsedClipboardItem {
  name: string;
  baseType?: string;
  stackSize: number;
}

interface IndexedItem {
  item: PriceItem;
  normalized: string;
}

export class PriceLookupService {
  private cachedItemsRef: PriceItem[] | null = null;
  private exactMap = new Map<string, PriceItem>();
  private byLength = new Map<number, IndexedItem[]>();

  extractStackSize(raw: string): number {
    const cleaned = raw.trim();
    // Leading stack (including after stray Expedition icon glyph): "5x Chaos Orb", "O 6x Armourer's Scrap", "10× Exalted Orb"
    const leadMatch = cleaned.match(
      /^(?:[^\w]*|[a-zA-Z0-9]{1,2}\s+)?(\d{1,4})\s*(?:[x×]\s*|\s+)(?=[a-zA-Z])/i
    );
    if (leadMatch) {
      const n = parseInt(leadMatch[1], 10);
      if (Number.isFinite(n) && n >= 1 && n <= 5000) return n;
    }

    // Trailing stack: "Chaos Orb x5", "Chaos Orb ×5", "Chaos Orb (5)"
    const trailMatch = cleaned.match(/(?:\s+[x×]\s*|\s*\()(\d{1,4})\)?\s*$/i);
    if (trailMatch) {
      const n = parseInt(trailMatch[1], 10);
      if (Number.isFinite(n) && n >= 1 && n <= 5000) return n;
    }

    return 1;
  }

  normalizeText(raw: string): string {
    return raw
      .replace(/^[^\w]*(?:\d{1,4}|[lI|!])\s*[x×]\s+(?=[a-zA-Z])/i, '')
      .replace(/^[^\w]*\d{1,4}\s+(?=[a-zA-Z])/i, '')
      .replace(/(?:\s+[x×]\s*\d{1,4}|\s*\(\d{1,4}\))\s*$/i, '')
      .replace(/[’'`]/g, "'")
      .replace(/[^a-zA-Z0-9'\s-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  parsePoeClipboard(clipboardText: string): ParsedClipboardItem | null {
    if (!clipboardText || !clipboardText.includes('Rarity:')) {
      return null;
    }

    const lines = clipboardText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    const rarityIndex = lines.findIndex((l) => l.startsWith('Rarity:'));
    if (rarityIndex === -1 || rarityIndex + 1 >= lines.length) {
      return null;
    }

    const name = lines[rarityIndex + 1];
    const nextLine = lines[rarityIndex + 2];
    const baseType =
      nextLine && !nextLine.startsWith('---') ? nextLine : undefined;

    let stackSize = 1;
    const stackLine = lines.find((l) => l.startsWith('Stack Size:'));
    if (stackLine) {
      const match = stackLine.match(/Stack Size:\s*([\d,]+)/i);
      if (match) {
        const parsed = parseInt(match[1].replace(/,/g, ''), 10);
        if (Number.isFinite(parsed) && parsed > 0) stackSize = parsed;
      }
    }

    return { name, baseType, stackSize };
  }

  findItemByText(rawText: string, items: PriceItem[]): PriceItem | null {
    // Reject lines containing Thai/CJK/Korean characters (e.g. chat messages)
    if (/[\u0E00-\u0E7F\u3000-\u9FFF\uAC00-\uD7AF]/.test(rawText)) {
      return null;
    }

    this.ensureIndex(items);

    const normalized = this.normalizeText(rawText);
    if (normalized.length < 4) return null;

    // 1. O(1) exact match
    const exact = this.exactMap.get(normalized);
    if (exact) return exact;

    // 2. Bucketed fuzzy match (checks only lengths within +/- 2)
    let bestItem: PriceItem | null = null;
    let bestDist = Infinity;

    for (let len = normalized.length - 2; len <= normalized.length + 2; len++) {
      const bucket = this.byLength.get(len);
      if (!bucket) continue;

      for (const entry of bucket) {
        const maxAllowed = entry.normalized.length >= 10 ? 2 : 1;
        const dist = this.levenshtein(normalized, entry.normalized);
        if (dist <= maxAllowed && dist < bestDist) {
          bestDist = dist;
          bestItem = entry.item;
        }
      }
    }

    if (bestItem) return bestItem;

    // 3. Safe exact word-window match for Expedition / Ritual rows
    // Only allow surrounding tokens that are short icon glyphs, stack prefixes, numbers, or Ritual keywords
    if (!/[@:<>\[\]?]/.test(rawText)) {
      const words = normalized.split(' ').filter((w) => w.length > 0);
      const isUiNoiseToken = (tok: string): boolean =>
        /^(?:\d[\d,]*|(?:\d{1,4}|[li])[x]|deferred|tribute|favour|favor|reroll|cost|free|item|[a-z0-9]{1,2})$/i.test(
          tok
        );

      if (words.length >= 2 && words.length <= 9) {
        const maxWin = Math.min(words.length - 1, 6);
        for (let win = maxWin; win >= 2; win--) {
          for (let start = 0; start <= words.length - win; start++) {
            const candidate = words.slice(start, start + win).join(' ');
            const hit = this.exactMap.get(candidate);
            if (!hit) continue;

            const surrounding = [
              ...words.slice(0, start),
              ...words.slice(start + win),
            ];
            if (surrounding.every(isUiNoiseToken)) {
              return hit;
            }
          }
        }
      }
    }

    return null;
  }

  matchOcrBoxes(
    boxes: OcrTextBox[],
    items: PriceItem[],
    unit: CurrencyUnit,
    rates: ExchangeRates,
    minExaltedToShow: number
  ): FloatingPriceTag[] {
    const tags: FloatingPriceTag[] = [];

    for (let i = 0; i < boxes.length; i++) {
      const box = boxes[i];
      const matched = this.findItemByText(box.text, items);
      if (!matched) continue;
      if (matched.exaltedValue < minExaltedToShow) continue;

      tags.push({
        id: `ocr-${matched.id}-${box.x}-${box.y}-${i}`,
        itemId: matched.id,
        itemName: matched.name,
        primaryPrice: this.formatPrice(matched.exaltedValue, unit, rates),
        secondaryPrice: this.formatSecondaryPrice(
          matched.exaltedValue,
          unit,
          rates
        ),
        tier: this.classifyTier(matched.exaltedValue, rates),
        x: Math.round(box.x + box.width + 18),
        y: Math.round(Math.max(0, box.y - 2)),
        height: Math.max(24, Math.round(box.height + 4)),
        source: 'ocr',
      });
    }

    return tags;
  }

  summarizeGroundLoot(
    boxes: OcrTextBox[],
    items: PriceItem[],
    unit: CurrencyUnit,
    rates: ExchangeRates,
    minExaltedToShow: number,
    hiddenCategories: string[] = [],
    hiddenItemIds: string[] = []
  ): GroundLootSummary {
    const hiddenCatSet = new Set(hiddenCategories);
    const hiddenIdSet = new Set(hiddenItemIds);
    const grouped = new Map<string, { item: PriceItem; count: number }>();

    for (const box of boxes) {
      const matched = this.findItemByText(box.text, items);
      if (!matched) continue;
      if (matched.exaltedValue < minExaltedToShow) continue;
      if (hiddenCatSet.has(matched.category)) continue;
      if (hiddenIdSet.has(matched.id)) continue;

      const stackSize = this.extractStackSize(box.text);
      const existing = grouped.get(matched.id);
      if (existing) {
        existing.count += stackSize;
      } else {
        grouped.set(matched.id, { item: matched, count: stackSize });
      }
    }

    let grandTotalExalted = 0;
    const entries: GroundLootEntry[] = [];

    for (const { item, count } of grouped.values()) {
      const totalExalted = Math.round(item.exaltedValue * count * 100) / 100;
      grandTotalExalted += totalExalted;

      entries.push({
        itemId: item.id,
        itemName: item.name,
        category: item.category,
        iconUrl: item.iconUrl,
        count,
        unitExalted: item.exaltedValue,
        totalExalted,
        formattedTotal: this.formatPrice(totalExalted, unit, rates),
        secondaryTotal: this.formatSecondaryPrice(totalExalted, unit, rates),
        tier: this.classifyTier(item.exaltedValue, rates),
      });
    }

    entries.sort((a, b) => b.totalExalted - a.totalExalted);

    return {
      entries,
      totalPrimary: this.formatPrice(grandTotalExalted, unit, rates),
      totalSecondary: this.formatSecondaryPrice(grandTotalExalted, unit, rates),
    };
  }

  buildClipboardTag(
    clipboardText: string,
    items: PriceItem[],
    unit: CurrencyUnit,
    rates: ExchangeRates,
    cursorX: number,
    cursorY: number
  ): FloatingPriceTag | null {
    const parsed = this.parsePoeClipboard(clipboardText);
    if (!parsed) return null;

    const matched =
      this.findItemByText(parsed.name, items) ??
      (parsed.baseType ? this.findItemByText(parsed.baseType, items) : null);

    if (!matched) return null;

    const totalExalted = matched.exaltedValue * parsed.stackSize;
    const labelName =
      parsed.stackSize > 1
        ? `${matched.name} ×${parsed.stackSize}`
        : matched.name;

    return {
      id: `clip-${matched.id}-${Date.now()}`,
      itemId: matched.id,
      itemName: labelName,
      primaryPrice: this.formatPrice(totalExalted, unit, rates),
      secondaryPrice: this.formatSecondaryPrice(totalExalted, unit, rates),
      tier: this.classifyTier(totalExalted, rates),
      x: Math.round(cursorX + 18),
      y: Math.round(cursorY - 14),
      height: 28,
      source: 'clipboard',
    };
  }

  classifyTier(exaltedValue: number, rates: ExchangeRates): PriceTierLevel {
    if (exaltedValue >= rates.divineInExalted) return 'jackpot';
    if (exaltedValue >= 25) return 'high';
    if (exaltedValue >= 5) return 'mid';
    return 'low';
  }

  formatNumber(value: number): string {
    if (!Number.isFinite(value)) return '0';
    if (value >= 1000) return Math.round(value).toLocaleString('en-US');
    if (value >= 100) return Math.round(value).toString();
    if (value >= 10) return Number(value.toFixed(1)).toString();
    return Number(value.toFixed(2)).toString();
  }

  formatPrice(
    exaltedValue: number,
    unit: CurrencyUnit,
    rates: ExchangeRates
  ): string {
    if (unit === 'div') {
      const divRate = rates.divineInExalted > 0 ? rates.divineInExalted : 180;
      return `${this.formatNumber(exaltedValue / divRate)} Div`;
    }
    if (unit === 'chaos') {
      const chaosRate = rates.chaosInExalted > 0 ? rates.chaosInExalted : 5;
      return `${this.formatNumber(exaltedValue / chaosRate)}c`;
    }
    return `${this.formatNumber(exaltedValue)} Ex`;
  }

  formatSecondaryPrice(
    exaltedValue: number,
    unit: CurrencyUnit,
    rates: ExchangeRates
  ): string {
    if (unit === 'ex') {
      const divRate = rates.divineInExalted > 0 ? rates.divineInExalted : 180;
      if (exaltedValue >= divRate * 0.5) {
        return `${this.formatNumber(exaltedValue / divRate)} Div`;
      }
      const chaosRate = rates.chaosInExalted > 0 ? rates.chaosInExalted : 5;
      return `${this.formatNumber(exaltedValue / chaosRate)}c`;
    }
    return `${this.formatNumber(exaltedValue)} Ex`;
  }

  private ensureIndex(items: PriceItem[]): void {
    if (this.cachedItemsRef === items) return;
    this.cachedItemsRef = items;
    this.exactMap.clear();
    this.byLength.clear();

    for (const item of items) {
      const normalized = this.normalizeText(item.name);
      if (!normalized) continue;
      this.exactMap.set(normalized, item);
      const entry = { item, normalized };
      const bucket = this.byLength.get(normalized.length) ?? [];
      bucket.push(entry);
      this.byLength.set(normalized.length, bucket);
    }
  }

  private levenshtein(a: string, b: string): number {
    const m = a.length;
    const n = b.length;
    const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);

    for (let i = 1; i <= m; i++) {
      let prev = dp[0];
      dp[0] = i;
      for (let j = 1; j <= n; j++) {
        const temp = dp[j];
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
        prev = temp;
      }
    }
    return dp[n];
  }
}
