import type {
  CurrencyUnit,
  ExchangeRates,
  FloatingPriceTag,
  GameLanguage,
  GroundLootEntry,
  OcrTextBox,
  PriceItem,
  PriceTierLevel,
} from '../models/overlay.model';
import thaiItemIndex from '../models/thai-item-index.json';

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

export interface MatchedLootToken {
  item: PriceItem;
  stackSize: number;
}

interface IndexedItem {
  item: PriceItem;
  normalized: string;
}

const UI_NOISE_TOKEN_RE =
  /^(?:\d[\d,]*|(?:\d{1,4}|[li])[x]|deferred|tribute|favour|favor|reroll|cost|free|item|[a-z0-9]{1,2})$/i;

export class PriceLookupService {
  private cachedItemsRef: PriceItem[] | null = null;
  private exactMap = new Map<string, PriceItem>();
  private byLength = new Map<number, IndexedItem[]>();
  private thaiExactMap = new Map<string, PriceItem>();
  private thaiByLength = new Map<number, IndexedItem[]>();

  extractStackSize(raw: string): number {
    const cleaned = raw.trim();
    // Leading stack (supports English & Thai item names, including "3.x" OCR artifacts): "5x Chaos Orb", "3.x Exalted Orb", "2x ลางบอกเหตุคัดกรอง"
    const leadMatch = cleaned.match(
      /^(?:[^\w\u0E00-\u0E7F]*|[a-zA-Z0-9]{1,2}\s+)?(\d{1,4})\.?\s*(?:[x×]\s*|\s+)(?=[a-zA-Z\u0E00-\u0E7F])/i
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
      .replace(/^[^\w]*(?:\d{1,4}|[lI|!])\.?\s*[x×]\s+(?=[a-zA-Z])/i, '')
      .replace(/^[^\w]*\d{1,4}\s+(?=[a-zA-Z])/i, '')
      .replace(/(?:\s+[x×]\s*\d{1,4}|\s*\(\d{1,4}\))\s*$/i, '')
      .replace(/[’'`]/g, "'")
      .replace(/[^a-zA-Z0-9'\s-]/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/^['-\s]+|['-\s]+$/g, '')
      .trim()
      .toLowerCase();
  }

  normalizeThaiKey(raw: string): string {
    return raw
      .replace(/^[^\w\u0E00-\u0E7F]*(?:\d{1,4}|[lI|!])\s*[x×]\s*(?=[a-zA-Z\u0E00-\u0E7F])/i, '')
      .replace(/^[^\w\u0E00-\u0E7F]*\d{1,4}\s+(?=[a-zA-Z\u0E00-\u0E7F])/i, '')
      .replace(/(?:\s*[x×]\s*\d{1,4}|\s*\(\d{1,4}\))\s*$/i, '')
      .replace(/[^a-zA-Z0-9\u0E00-\u0E7F]/g, '')
      .toLowerCase();
  }

  parsePoeClipboard(clipboardText: string): ParsedClipboardItem | null {
    if (
      !clipboardText ||
      (!clipboardText.includes('Rarity:') && !clipboardText.includes('ความหายาก:'))
    ) {
      return null;
    }

    const lines = clipboardText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    const rarityIndex = lines.findIndex(
      (l) => l.startsWith('Rarity:') || l.startsWith('ความหายาก:')
    );
    if (rarityIndex === -1 || rarityIndex + 1 >= lines.length) {
      return null;
    }

    const name = lines[rarityIndex + 1];
    const nextLine = lines[rarityIndex + 2];
    const baseType =
      nextLine && !nextLine.startsWith('---') ? nextLine : undefined;

    let stackSize = 1;
    const stackLine = lines.find(
      (l) => l.startsWith('Stack Size:') || l.startsWith('ขนาดกอง:')
    );
    if (stackLine) {
      const match = stackLine.match(/(?:Stack Size|ขนาดกอง):\s*([\d,]+)/i);
      if (match) {
        const parsed = parseInt(match[1].replace(/,/g, ''), 10);
        if (Number.isFinite(parsed) && parsed > 0) stackSize = parsed;
      }
    }

    return { name, baseType, stackSize };
  }

  findItemByText(
    rawText: string,
    items: PriceItem[],
    allowThai = false
  ): PriceItem | null {
    // Reject CJK/Korean always
    if (/[\u3000-\u9FFF\uAC00-\uD7AF]/.test(rawText)) {
      return null;
    }

    const hasThai = /[\u0E00-\u0E7F]/.test(rawText);
    if (hasThai && !allowThai) {
      return null;
    }

    this.ensureIndex(items);

    if (hasThai) {
      const thaiKey = this.normalizeThaiKey(rawText);
      if (thaiKey.length < 3) return null;

      const thaiExact = this.thaiExactMap.get(thaiKey);
      if (thaiExact) return thaiExact;

      let bestThai: PriceItem | null = null;
      let bestThaiDist = Infinity;
      for (let len = thaiKey.length - 2; len <= thaiKey.length + 2; len++) {
        const bucket = this.thaiByLength.get(len);
        if (!bucket) continue;
        for (const entry of bucket) {
          const maxAllowed = entry.normalized.length >= 12 ? 2 : 1;
          const dist = this.levenshtein(thaiKey, entry.normalized);
          if (dist <= maxAllowed && dist < bestThaiDist) {
            bestThaiDist = dist;
            bestThai = entry.item;
          }
        }
      }
      return bestThai;
    }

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

    // 3. Safe exact word-window match for Expedition / Ritual rows and noisy border prefixes
    // Block real chat lines (@whisper, [Trade], PlayerName: msg, questions), while allowing 1-2 char OCR noise like "-V: • CHAOS ORB"
    const looksLikeChat =
      /[@<>\[\]?]/.test(rawText) || /[a-zA-Z]{3,}\s*:/.test(rawText);
    if (!looksLikeChat) {
      const words = normalized.split(' ').filter((w) => w.length > 0);

      if (words.length >= 2 && words.length <= 9) {
        const maxWin = Math.min(words.length - 1, 6);
        for (let win = maxWin; win >= 1; win--) {
          for (let start = 0; start <= words.length - win; start++) {
            const candidate = words.slice(start, start + win).join(' ');
            if (win === 1 && candidate.length < 6) continue;
            const hit = this.exactMap.get(candidate);
            if (!hit) continue;

            const surrounding = [
              ...words.slice(0, start),
              ...words.slice(start + win),
            ];
            if (surrounding.every((tok) => UI_NOISE_TOKEN_RE.test(tok))) {
              return hit;
            }
          }
        }
      }
    }

    return null;
  }

  /**
   * Finds one or more items in a single OCR box (handles adjacent ground labels
   * merged onto one horizontal line by WinRT OCR, e.g. "2x Chaos Orb 5x Exalted Orb",
   * while still rejecting chat sentences).
   */
  findAllItemsInText(
    rawText: string,
    items: PriceItem[],
    allowThai = false
  ): MatchedLootToken[] {
    // Fast path: single-item exact / fuzzy / Thai / Expedition / Ritual match
    const single = this.findItemByText(rawText, items, allowThai);
    if (single) {
      return [{ item: single, stackSize: this.extractStackSize(rawText) }];
    }

    // Multi-item path only for clean English ground label rows (block chat & CJK/Thai)
    if (
      /[\u3000-\u9FFF\uAC00-\uD7AF\u0E00-\u0E7F]/.test(rawText) ||
      /[@:<>\[\]?]/.test(rawText)
    ) {
      return [];
    }

    this.ensureIndex(items);
    const normalized = rawText
      .replace(/[’'`]/g, "'")
      .replace(/[^a-zA-Z0-9'\s-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();

    const words = normalized.split(' ').filter((w) => w.length > 0);
    if (words.length < 3 || words.length > 14) return [];

    const used = new Array<boolean>(words.length).fill(false);
    const hits: Array<{ start: number; end: number; item: PriceItem }> = [];

    const maxWin = Math.min(words.length, 6);
    for (let win = maxWin; win >= 1; win--) {
      for (let start = 0; start <= words.length - win; start++) {
        let overlap = false;
        for (let k = start; k < start + win; k++) {
          if (used[k]) {
            overlap = true;
            break;
          }
        }
        if (overlap) continue;

        const candidate = words.slice(start, start + win).join(' ');
        if (win === 1 && candidate.length < 6) continue;
        const item = this.exactMap.get(candidate);
        if (!item) continue;

        for (let k = start; k < start + win; k++) {
          used[k] = true;
        }
        hits.push({ start, end: start + win, item });
      }
    }

    if (hits.length === 0) return [];

    // Every remaining unmatched word must be UI/stack/border noise (blocks chat lines)
    for (let i = 0; i < words.length; i++) {
      if (!used[i] && !UI_NOISE_TOKEN_RE.test(words[i])) {
        return [];
      }
    }

    hits.sort((a, b) => a.start - b.start);
    return hits.map((h) => {
      let stackSize = 1;
      const prevTok = h.start > 0 && !used[h.start - 1] ? words[h.start - 1] : '';
      const nextTok =
        h.end < words.length && !used[h.end] ? words[h.end] : '';
      const prevMatch = prevTok.match(/^(\d{1,4})x?$/i);
      const nextMatch = nextTok.match(/^x(\d{1,4})$/i);
      if (prevMatch) {
        const n = parseInt(prevMatch[1], 10);
        if (n >= 1 && n <= 5000) stackSize = n;
      } else if (nextMatch) {
        const n = parseInt(nextMatch[1], 10);
        if (n >= 1 && n <= 5000) stackSize = n;
      }
      return { item: h.item, stackSize };
    });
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
    hiddenItemIds: string[] = [],
    gameLanguage: GameLanguage = 'en'
  ): GroundLootSummary {
    const hiddenCatSet = new Set(hiddenCategories);
    const hiddenIdSet = new Set(hiddenItemIds);
    const grouped = new Map<string, { item: PriceItem; count: number }>();
    const allowThai = gameLanguage === 'th';

    for (const box of boxes) {
      const matches = this.findAllItemsInText(box.text, items, allowThai);
      for (const { item: matched, stackSize } of matches) {
        if (matched.exaltedValue < minExaltedToShow) continue;
        if (hiddenCatSet.has(matched.category)) continue;
        if (hiddenIdSet.has(matched.id)) continue;

        const existing = grouped.get(matched.id);
        if (existing) {
          existing.count += stackSize;
        } else {
          grouped.set(matched.id, { item: matched, count: stackSize });
        }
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
      this.findItemByText(parsed.name, items, true) ??
      (parsed.baseType ? this.findItemByText(parsed.baseType, items, true) : null);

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
    this.thaiExactMap.clear();
    this.thaiByLength.clear();

    const noApostropheMap = new Map<string, PriceItem>();

    for (const item of items) {
      const normalized = this.normalizeText(item.name);
      if (!normalized) continue;
      this.exactMap.set(normalized, item);
      const noApos = normalized.replace(/'/g, '');
      noApostropheMap.set(noApos, item);
      if (noApos !== normalized && !this.exactMap.has(noApos)) {
        this.exactMap.set(noApos, item);
      }

      const entry = { item, normalized };
      const bucket = this.byLength.get(normalized.length) ?? [];
      bucket.push(entry);
      this.byLength.set(normalized.length, bucket);
    }

    for (const [thaiName, englishName] of Object.entries(
      thaiItemIndex as Record<string, string>
    )) {
      const enNorm = this.normalizeText(englishName);
      const matched =
        this.exactMap.get(enNorm) ??
        noApostropheMap.get(enNorm.replace(/'/g, ''));
      if (!matched) continue;

      const thaiKey = this.normalizeThaiKey(thaiName);
      if (thaiKey.length < 3 || this.thaiExactMap.has(thaiKey)) continue;
      this.thaiExactMap.set(thaiKey, matched);

      const bucket = this.thaiByLength.get(thaiKey.length) ?? [];
      bucket.push({ item: matched, normalized: thaiKey });
      this.thaiByLength.set(thaiKey.length, bucket);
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
