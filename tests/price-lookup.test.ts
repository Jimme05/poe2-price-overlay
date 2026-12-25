import { describe, expect, it } from 'vitest';
import { DEFAULT_PRICE_ITEMS } from '../src/models/default-prices.data';
import type { ExchangeRates } from '../src/models/overlay.model';
import { PriceLookupService } from '../src/services/price-lookup.service';
import { TagTrackerService } from '../src/services/tag-tracker.service';

const TEST_RATES: ExchangeRates = {
  divineInExalted: 312,
  chaosInExalted: 11.3,
};

describe('PriceLookupService', () => {
  const lookup = new PriceLookupService();

  it('matches exact and fuzzy OCR ground labels and positions tag to the right edge', () => {
    const tags = lookup.matchOcrBoxes(
      [
        { text: 'Divine Orb', x: 400, y: 300, width: 120, height: 26 },
        { text: '3x Chaos 0rb', x: 500, y: 360, width: 110, height: 24 },
        { text: 'Random Wall Text', x: 100, y: 100, width: 90, height: 20 },
      ],
      DEFAULT_PRICE_ITEMS,
      'ex',
      TEST_RATES,
      0.5
    );

    expect(tags).toHaveLength(2);

    const divTag = tags[0];
    expect(divTag.itemId).toBe('divine-orb');
    expect(divTag.itemName).toBe('Divine Orb');
    expect(divTag.primaryPrice).toBe('312 Ex');
    expect(divTag.secondaryPrice).toBe('1 Div');
    expect(divTag.tier).toBe('jackpot');
    expect(divTag.x).toBe(538);
    expect(divTag.y).toBe(298);

    const chaosTag = tags[1];
    expect(chaosTag.itemId).toBe('chaos-orb');
    expect(chaosTag.primaryPrice).toBe('11.3 Ex');
    expect(chaosTag.secondaryPrice).toBe('1c');
    expect(chaosTag.tier).toBe('mid');
  });

  it('parses PoE2 Ctrl+C clipboard text including stack size', () => {
    const clip = [
      'Item Class: Stackable Currency',
      'Rarity: Currency',
      'Chaos Orb',
      '--------',
      'Stack Size: 4/20',
    ].join('\r\n');

    const tag = lookup.buildClipboardTag(
      clip,
      DEFAULT_PRICE_ITEMS,
      'ex',
      TEST_RATES,
      800,
      450
    );

    expect(tag).not.toBeNull();
    expect(tag?.itemName).toBe('Chaos Orb ×4');
    expect(tag?.primaryPrice).toBe('45.2 Ex');
    expect(tag?.x).toBe(818);
    expect(tag?.y).toBe(436);
    expect(tag?.source).toBe('clipboard');
  });

  it('converts display prices cleanly to Chaos and Divine units', () => {
    expect(lookup.formatPrice(226, 'chaos', TEST_RATES)).toBe('20c');
    expect(lookup.formatPrice(312, 'div', TEST_RATES)).toBe('1 Div');
  });

  it('matches noisy OCR labels with border artifacts or stack counts', () => {
    const found = lookup.findItemByText(
      '| 2x Exalted Orb .',
      DEFAULT_PRICE_ITEMS
    );
    expect(found?.id).toBe('exalted-orb');

    const whetstone = lookup.findItemByText(
      "Blacksmith's Whetstone (3)",
      DEFAULT_PRICE_ITEMS
    );
    expect(whetstone?.id).toBe('blacksmiths-whetstone');

    const borderWrapped = lookup.findItemByText(
      'I EXALTED ORB I',
      DEFAULT_PRICE_ITEMS
    );
    expect(borderWrapped?.id).toBe('exalted-orb');

    const missingApostrophe = lookup.findItemByText(
      'Artificers Orb',
      DEFAULT_PRICE_ITEMS
    );
    expect(missingApostrophe?.id).toBe('artificers-orb');

    expect(lookup.findItemByText('3.x EXALTED ORB', DEFAULT_PRICE_ITEMS)?.id).toBe(
      'exalted-orb'
    );
    expect(lookup.extractStackSize('3.x EXALTED ORB')).toBe(3);
  });

  it('extracts multiple items when adjacent ground plates merge into one OCR box', () => {
    const summary = lookup.summarizeGroundLoot(
      [
        { text: '2x Chaos Orb 5x Exalted Orb', x: 300, y: 200, width: 280, height: 22 },
        { text: 'I DIVINE ORB I CHAOS ORB', x: 300, y: 240, width: 260, height: 22 },
        { text: 'WTB Chaos Orb and Exalted Orb fast', x: 50, y: 500, width: 320, height: 18 },
      ],
      DEFAULT_PRICE_ITEMS,
      'ex',
      TEST_RATES,
      0
    );

    const byId = new Map(summary.entries.map((e) => [e.itemId, e.count]));
    expect(byId.get('divine-orb')).toBe(1);
    expect(byId.get('chaos-orb')).toBe(3);
    expect(byId.get('exalted-orb')).toBe(5);
    expect(summary.entries).toHaveLength(3);
  });

  it('summarizes ground loot by grouping duplicates, sorting by value, and totaling', () => {
    const summary = lookup.summarizeGroundLoot(
      [
        { text: 'Chaos Orb', x: 100, y: 100, width: 90, height: 22 },
        { text: 'Divine Orb', x: 200, y: 140, width: 110, height: 26 },
        { text: 'Chaos Orb', x: 300, y: 180, width: 90, height: 22 },
      ],
      DEFAULT_PRICE_ITEMS,
      'ex',
      TEST_RATES,
      0
    );

    expect(summary.entries).toHaveLength(2);
    expect(summary.entries[0].itemId).toBe('divine-orb');
    expect(summary.entries[0].count).toBe(1);
    expect(summary.entries[1].itemId).toBe('chaos-orb');
    expect(summary.entries[1].count).toBe(2);
    expect(summary.entries[1].formattedTotal).toBe('22.6 Ex');
    expect(summary.totalPrimary).toBe('335 Ex');
  });

  it('filters out hidden content categories and hidden individual items', () => {
    const summary = lookup.summarizeGroundLoot(
      [
        { text: 'Divine Orb', x: 100, y: 100, width: 110, height: 26 },
        { text: 'Chaos Orb', x: 100, y: 140, width: 90, height: 22 },
        { text: 'Soul Core of Azcapa', x: 100, y: 180, width: 140, height: 22 },
      ],
      DEFAULT_PRICE_ITEMS,
      'ex',
      TEST_RATES,
      0,
      ['SoulCores'],
      ['chaos-orb']
    );

    expect(summary.entries).toHaveLength(1);
    expect(summary.entries[0].itemId).toBe('divine-orb');
  });

  it('parses stacked ground drops and multiplies total value accurately', () => {
    const summary = lookup.summarizeGroundLoot(
      [
        { text: '5x Chaos Orb', x: 100, y: 100, width: 120, height: 22 },
        { text: '2x Chaos Orb', x: 100, y: 140, width: 120, height: 22 },
        { text: '10 Exalted Orb', x: 100, y: 180, width: 130, height: 22 },
      ],
      DEFAULT_PRICE_ITEMS,
      'ex',
      TEST_RATES,
      0
    );

    expect(summary.entries).toHaveLength(2);
    expect(summary.entries[0].itemId).toBe('chaos-orb');
    expect(summary.entries[0].count).toBe(7);
    expect(summary.entries[0].formattedTotal).toBe('79.1 Ex');
    expect(summary.entries[1].itemId).toBe('exalted-orb');
    expect(summary.entries[1].count).toBe(10);
    expect(summary.totalPrimary).toBe('89.1 Ex');
  });

  it('ignores chat sentences that happen to contain item names', () => {
    const summary = lookup.summarizeGroundLoot(
      [
        { text: 'WTB Chaos Orb 5 ex each', x: 50, y: 500, width: 240, height: 18 },
        { text: 'วางป้ายข้างกัน Chaos Orb x3', x: 50, y: 530, width: 260, height: 18 },
        { text: 'Divine Orb', x: 400, y: 300, width: 110, height: 24 },
      ],
      DEFAULT_PRICE_ITEMS,
      'ex',
      TEST_RATES,
      0
    );

    expect(summary.entries).toHaveLength(1);
    expect(summary.entries[0].itemId).toBe('divine-orb');
  });

  it('matches Expedition (1x/lx/Ix + icon glyphs) and Ritual (Tribute/Deferred) rows accurately', () => {
    const customItems = [
      ...DEFAULT_PRICE_ITEMS,
      { id: 'ancient-rune-of-splinters', name: 'Ancient Rune of Splinters', category: 'Runes', exaltedValue: 3.32 },
      { id: 'rune-of-vitality', name: 'Rune of Vitality', category: 'Runes', exaltedValue: 5.88 },
      { id: 'greater-adept-rune', name: 'Greater Adept Rune', category: 'Runes', exaltedValue: 1.51 },
    ];

    const summary = lookup.summarizeGroundLoot(
      [
        { text: 'lx Ancient Rune of Splinters', x: 300, y: 120, width: 220, height: 22 },
        { text: 'Ix Rune of Vitality', x: 300, y: 160, width: 180, height: 22 },
        { text: 'O 1x Greater Adept Rune', x: 300, y: 200, width: 200, height: 22 },
        { text: 'Omen of Whittling 4200 Deferred', x: 500, y: 260, width: 260, height: 22 },
        { text: 'An Audience with the King 3500 Tribute', x: 500, y: 300, width: 280, height: 22 },
      ],
      customItems,
      'ex',
      TEST_RATES,
      0
    );

    const matchedIds = summary.entries.map((e) => e.itemId);
    expect(matchedIds).toContain('ancient-rune-of-splinters');
    expect(matchedIds).toContain('rune-of-vitality');
    expect(matchedIds).toContain('greater-adept-rune');
    expect(matchedIds).toContain('omen-of-whittling');
    expect(matchedIds).toContain('an-audience-with-the-king');
  });

  it('matches Thai items via poe2db.tw/th index in TH mode and Thai Ctrl+C clipboard', () => {
    const customItems = [
      ...DEFAULT_PRICE_ITEMS,
      { id: 'greater-adept-rune', name: 'Greater Adept Rune', category: 'Runes', exaltedValue: 1.51 },
    ];

    // TH ground OCR (including Tesseract extra spacing and leading stack)
    const summary = lookup.summarizeGroundLoot(
      [
        { text: 'แกน วิญญาณ แห่ง แอซคาพา', x: 300, y: 120, width: 220, height: 22 },
        { text: 'ลางบอกเหตุคัดกรอง', x: 300, y: 160, width: 180, height: 22 },
        { text: '2x อักขระช่ำชองชั้นสูง', x: 300, y: 200, width: 200, height: 22 },
        { text: 'สวัสดีครับ มีของขายไหม', x: 50, y: 500, width: 240, height: 18 },
      ],
      customItems,
      'ex',
      TEST_RATES,
      0,
      [],
      [],
      'th'
    );

    expect(summary.entries.map((e) => e.itemId)).toEqual(
      expect.arrayContaining([
        'soul-core-of-azcapa',
        'omen-of-whittling',
        'greater-adept-rune',
      ])
    );
    expect(summary.entries).toHaveLength(3);
    expect(
      summary.entries.find((e) => e.itemId === 'greater-adept-rune')?.count
    ).toBe(2);

    // Thai Ctrl+C clipboard
    const thaiClip = [
      'ความหายาก: เงินตรา',
      'ลางบอกเหตุคัดกรอง',
      '--------',
      'ขนาดกอง: 3/10',
    ].join('\n');
    const tag = lookup.buildClipboardTag(
      thaiClip,
      customItems,
      'ex',
      TEST_RATES,
      100,
      100
    );
    expect(tag).not.toBeNull();
    expect(tag?.itemId).toBe('omen-of-whittling');
    expect(tag?.itemName).toBe('Omen of Whittling ×3');
  });
});

describe('TagTrackerService', () => {
  it('preserves tag ID across movement and prevents single-frame flicker', () => {
    const tracker = new TagTrackerService(1, 150);

    // Frame 1: Divine Orb detected
    const frame1 = tracker.update([
      {
        id: 'raw-1',
        itemId: 'divine-orb',
        itemName: 'Divine Orb',
        primaryPrice: '180 Ex',
        secondaryPrice: '1 Div',
        tier: 'jackpot',
        x: 500,
        y: 300,
        height: 26,
        source: 'ocr',
      },
    ]);
    expect(frame1).toHaveLength(1);
    const stableId = frame1[0].id;

    // Frame 2: Player walks, tag shifts by 40px -> keeps same stableId
    const frame2 = tracker.update([
      {
        id: 'raw-2',
        itemId: 'divine-orb',
        itemName: 'Divine Orb',
        primaryPrice: '180 Ex',
        secondaryPrice: '1 Div',
        tier: 'jackpot',
        x: 540,
        y: 315,
        height: 26,
        source: 'ocr',
      },
    ]);
    expect(frame2).toHaveLength(1);
    expect(frame2[0].id).toBe(stableId);
    expect(frame2[0].x).toBe(540);

    // Frame 3: Missed 1 frame (skill VFX) -> retained via grace frame
    const frame3 = tracker.update([]);
    expect(frame3).toHaveLength(1);
    expect(frame3[0].id).toBe(stableId);

    // Frame 4: Missed 2nd consecutive frame (picked up) -> removed
    const frame4 = tracker.update([]);
    expect(frame4).toHaveLength(0);
  });
});

describe('PriceLookupService exhaustive edge cases', () => {
  const lookup = new PriceLookupService();

  it.each([
    ['5x Chaos Orb', 5],
    ['20× Exalted Orb', 20],
    ['3.x EXALTED ORB', 3],
    ['O 6x Armourer\'s Scrap', 6],
    ['12 Chaos Orb', 12],
    ['Chaos Orb x7', 7],
    ['Chaos Orb ×9', 9],
    ['Chaos Orb (15)', 15],
    ['2x ลางบอกเหตุคัดกรอง', 2],
    ['Divine Orb', 1],
    ['0x Chaos Orb', 1],
    ['5001x Chaos Orb', 1],
    ['99999x Chaos Orb', 1],
  ])('extractStackSize("%s") -> %i', (input, expected) => {
    expect(lookup.extractStackSize(input)).toBe(expected);
  });

  it.each([
    ['DIVINE ORB', 'divine-orb'],
    ['| DIVINE ORB |', 'divine-orb'],
    ['I DIVINE ORB I', 'divine-orb'],
    ['l CHAOS ORB l', 'chaos-orb'],
    ['Artificers Orb', 'artificers-orb'],
    ['Blacksmiths Whetstone', 'blacksmiths-whetstone'],
    ['Greater Jewellers Orb', 'greater-jewellers-orb'],
    ['Armourers Scrap', 'armourers-scrap'],
    ['3.x EXALTED 0RB', 'exalted-orb'],
    ['Mirror of Ka1andra', 'mirror-of-kalandra'],
    ['Distilled lsolation', 'distilled-isolation'],
    ['Soul Core of Azcapa', 'soul-core-of-azcapa'],
    ['Omen of Whittling', 'omen-of-whittling'],
    ['An Audience with the King', 'an-audience-with-the-king'],
    ['  5x   Vaal   Orb  ', 'vaal-orb'],
    ["' CHAOS ORB", 'chaos-orb'],
    ['-V: • CHAOS ORB', 'chaos-orb'],
    ['5X EXALTED RB', 'exalted-orb'],
  ])('findItemByText("%s") matches %s', (raw, expectedId) => {
    expect(lookup.findItemByText(raw, DEFAULT_PRICE_ITEMS)?.id).toBe(expectedId);
  });

  it.each([
    '[Trade] WTB Divine Orb 310 ex each pm fast',
    '[Party] nice Chaos Orb drop bro!',
    '[Global] anyone selling Exalted Orb for Div?',
    '@PlayerName Hi, I would like to buy your Divine Orb listed for 312 ex',
    'Chaos Orb? no thanks',
    '中文 Chaos Orb 測試',
    '한국어 Divine Orb 테스트',
    'ลางบอกเหตุคัดกรอง', // Thai blocked when allowThai=false
    'ab',
    '   ',
    'Random Monster Name Lv 80',
  ])('rejects chat, foreign scripts, and noise: "%s"', (raw) => {
    expect(lookup.findItemByText(raw, DEFAULT_PRICE_ITEMS, false)).toBeNull();
    expect(lookup.findAllItemsInText(raw, DEFAULT_PRICE_ITEMS, false)).toEqual([]);
  });

  it('extracts 2 and 3 adjacent merged items in one OCR box with individual stack sizes', () => {
    const two = lookup.findAllItemsInText(
      '3x Exalted Orb 2x Chaos Orb',
      DEFAULT_PRICE_ITEMS
    );
    expect(two.map((m) => [m.item.id, m.stackSize])).toEqual([
      ['exalted-orb', 3],
      ['chaos-orb', 2],
    ]);

    const three = lookup.findAllItemsInText(
      'Divine Orb 4x Chaos Orb 10x Vaal Orb',
      DEFAULT_PRICE_ITEMS
    );
    expect(three.map((m) => [m.item.id, m.stackSize])).toEqual([
      ['divine-orb', 1],
      ['chaos-orb', 4],
      ['vaal-orb', 10],
    ]);
  });

  it('rejects merged line if any non-UI sentence word is mixed in', () => {
    expect(
      lookup.findAllItemsInText(
        'selling Divine Orb for Chaos Orb today',
        DEFAULT_PRICE_ITEMS
      )
    ).toEqual([]);
  });

  it('handles clipboard edge cases (missing rarity, baseType fallback, unknown item, comma stack)', () => {
    expect(lookup.parsePoeClipboard('not a poe item')).toBeNull();
    expect(lookup.parsePoeClipboard('Rarity: Currency')).toBeNull();

    const rareClip = [
      'Rarity: Rare',
      'Doom Fang',
      'Divine Orb',
      '--------',
      'Stack Size: 1,000/1,000',
    ].join('\n');
    const tag = lookup.buildClipboardTag(
      rareClip,
      DEFAULT_PRICE_ITEMS,
      'div',
      TEST_RATES,
      200,
      300
    );
    expect(tag?.itemId).toBe('divine-orb');
    expect(tag?.itemName).toBe('Divine Orb ×1000');
    expect(tag?.primaryPrice).toBe('1,000 Div');

    const unknownClip = ['Rarity: Rare', 'Unknown Helmet', 'Iron Circlet'].join('\n');
    expect(
      lookup.buildClipboardTag(
        unknownClip,
        DEFAULT_PRICE_ITEMS,
        'ex',
        TEST_RATES,
        100,
        100
      )
    ).toBeNull();
  });

  it('formats numbers, currencies, zero/NaN rates, and price tiers safely', () => {
    expect(lookup.formatNumber(NaN)).toBe('0');
    expect(lookup.formatNumber(Infinity)).toBe('0');
    expect(lookup.formatNumber(12345.6)).toBe('12,346');
    expect(lookup.formatNumber(150.4)).toBe('150');
    expect(lookup.formatNumber(12.34)).toBe('12.3');
    expect(lookup.formatNumber(1.256)).toBe('1.26');

    const zeroRates: ExchangeRates = { divineInExalted: 0, chaosInExalted: 0 };
    expect(lookup.formatPrice(180, 'div', zeroRates)).toBe('1 Div');
    expect(lookup.formatPrice(10, 'chaos', zeroRates)).toBe('2c');

    expect(lookup.classifyTier(312, TEST_RATES)).toBe('jackpot');
    expect(lookup.classifyTier(50, TEST_RATES)).toBe('high');
    expect(lookup.classifyTier(10, TEST_RATES)).toBe('mid');
    expect(lookup.classifyTier(1, TEST_RATES)).toBe('low');
  });

  it('respects minExaltedToShow threshold when summarizing ground loot', () => {
    const summary = lookup.summarizeGroundLoot(
      [
        { text: 'Divine Orb', x: 100, y: 100, width: 100, height: 22 },
        { text: 'Chaos Orb', x: 100, y: 140, width: 100, height: 22 },
        { text: 'Exalted Orb', x: 100, y: 180, width: 100, height: 22 },
      ],
      DEFAULT_PRICE_ITEMS,
      'ex',
      TEST_RATES,
      10
    );
    expect(summary.entries.map((e) => e.itemId)).toEqual([
      'divine-orb',
      'chaos-orb',
    ]);
  });
});
