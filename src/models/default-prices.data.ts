import type {
  ExchangeRates,
  OverlaySettings,
  PriceItem,
} from './overlay.model';

export const DEFAULT_RATES: ExchangeRates = {
  divineInExalted: 312,
  chaosInExalted: 11.3,
};

export const AVAILABLE_LEAGUES: string[] = [
  'Conquerors of Wraeclast',
  'HC Conquerors of Wraeclast',
  'Standard',
  'Hardcore',
];

export interface CategoryDefinition {
  id: string;
  label: string;
}

export interface CategoryGroupDefinition {
  id: 'general' | 'endgame' | 'league';
  label: string;
  shortLabel: string;
  categories: CategoryDefinition[];
}

export const POE_NINJA_CATEGORY_GROUPS: CategoryGroupDefinition[] = [
  {
    id: 'general',
    label: 'ดรอปทั่วไป (General Drops)',
    shortLabel: 'ดรอปทั่วไป',
    categories: [
      { id: 'Currency', label: 'Currency' },
      { id: 'Runes', label: 'Runes' },
      { id: 'UncutGems', label: 'Uncut Gems' },
      { id: 'LineageSupportGems', label: 'Lineage Gems' },
    ],
  },
  {
    id: 'endgame',
    label: 'บอส & เอนด์เกม (Endgame & Trials)',
    shortLabel: 'เอนด์เกม',
    categories: [
      { id: 'Fragments', label: 'Fragments' },
      { id: 'SoulCores', label: 'Soul Cores' },
      { id: 'Idols', label: 'Idols' },
    ],
  },
  {
    id: 'league',
    label: 'คอนเทนต์ลีก (League Mechanics)',
    shortLabel: 'คอนเทนต์',
    categories: [
      { id: 'Delirium', label: 'Delirium' },
      { id: 'Breach', label: 'Breach' },
      { id: 'Ritual', label: 'Ritual' },
      { id: 'Essences', label: 'Essences' },
      { id: 'Expedition', label: 'Expedition' },
      { id: 'Abyss', label: 'Abyss' },
    ],
  },
];

export const ALL_CONTENT_CATEGORIES: CategoryDefinition[] =
  POE_NINJA_CATEGORY_GROUPS.flatMap((g) => g.categories);

export function getCategorySourceLabel(categoryId: string): string {
  for (const group of POE_NINJA_CATEGORY_GROUPS) {
    const found = group.categories.find((c) => c.id === categoryId);
    if (found) {
      return `${group.shortLabel} · ${found.label}`;
    }
  }
  return categoryId;
}

export const DEFAULT_HOTKEYS = {
  toggleScan: 'Alt+S',
  toggleHud: 'Alt+H',
  cycleUnit: 'Alt+U',
  syncNow: 'Alt+R',
};

export const DEFAULT_SETTINGS: OverlaySettings = {
  league: 'Conquerors of Wraeclast',
  unit: 'ex',
  autoScanEnabled: true,
  scanIntervalMs: 150,
  hudVisible: true,
  minExaltedToShow: 0,
  onlyWhenGameFocused: false,
  hudX: null,
  hudY: null,
  panelX: null,
  panelY: null,
  panelWidth: null,
  panelHeight: null,
  mapPanelX: null,
  mapPanelY: null,
  mapPanelPinned: false,
  hudPinned: false,
  panelPinned: false,
  uiOpacity: 0.92,
  idleOpacity: 0.4,
  uiScale: 1,
  borderWidthPx: 1,
  maxLootRows: 8,
  hiddenCategories: [],
  hiddenItemIds: [],
  hotkeys: { ...DEFAULT_HOTKEYS },
};

export const DEFAULT_PRICE_ITEMS: PriceItem[] = [
  // Core Currency
  { id: 'mirror-of-kalandra', name: 'Mirror of Kalandra', category: 'Currency', exaltedValue: 120000 },
  { id: 'perfect-jewellers-orb', name: "Perfect Jeweller's Orb", category: 'Currency', exaltedValue: 420 },
  { id: 'divine-orb', name: 'Divine Orb', category: 'Currency', exaltedValue: 312 },
  { id: 'greater-jewellers-orb', name: "Greater Jeweller's Orb", category: 'Currency', exaltedValue: 65 },
  { id: 'orb-of-annulment', name: 'Orb of Annulment', category: 'Currency', exaltedValue: 28 },
  { id: 'orb-of-chance', name: 'Orb of Chance', category: 'Currency', exaltedValue: 14 },
  { id: 'gemcutters-prism', name: "Gemcutter's Prism", category: 'Currency', exaltedValue: 12 },
  { id: 'chaos-orb', name: 'Chaos Orb', category: 'Currency', exaltedValue: 11.3 },
  { id: 'glassblowers-bauble', name: "Glassblower's Bauble", category: 'Currency', exaltedValue: 3.2 },
  { id: 'vaal-orb', name: 'Vaal Orb', category: 'Currency', exaltedValue: 2.5 },
  { id: 'orb-of-alchemy', name: 'Orb of Alchemy', category: 'Currency', exaltedValue: 1.4 },
  { id: 'exalted-orb', name: 'Exalted Orb', category: 'Currency', exaltedValue: 1 },
  { id: 'artificers-orb', name: "Artificer's Orb", category: 'Currency', exaltedValue: 0.8 },
  { id: 'regal-orb', name: 'Regal Orb', category: 'Currency', exaltedValue: 0.6 },
  { id: 'lesser-jewellers-orb', name: "Lesser Jeweller's Orb", category: 'Currency', exaltedValue: 0.5 },
  { id: 'blacksmiths-whetstone', name: "Blacksmith's Whetstone", category: 'Currency', exaltedValue: 0.4 },
  { id: 'armourers-scrap', name: "Armourer's Scrap", category: 'Currency', exaltedValue: 0.3 },
  { id: 'arcanists-etcher', name: "Arcanist's Etcher", category: 'Currency', exaltedValue: 0.5 },
  { id: 'orb-of-transmutation', name: 'Orb of Transmutation', category: 'Currency', exaltedValue: 0.1 },
  { id: 'orb-of-augmentation', name: 'Orb of Augmentation', category: 'Currency', exaltedValue: 0.1 },
  { id: 'regal-shard', name: 'Regal Shard', category: 'Currency', exaltedValue: 0.06 },
  { id: 'exalted-shard', name: 'Exalted Shard', category: 'Currency', exaltedValue: 0.1 },
  { id: 'chance-shard', name: 'Chance Shard', category: 'Currency', exaltedValue: 1.4 },

  // Fragments & Pinnacle Keys
  { id: 'an-audience-with-the-king', name: 'An Audience with the King', category: 'Fragments', exaltedValue: 680 },
  { id: 'simulacrum', name: 'Simulacrum', category: 'Fragments', exaltedValue: 195 },
  { id: 'breachstone', name: 'Breachstone', category: 'Fragments', exaltedValue: 110 },
  { id: 'weathered-crisis-fragment', name: 'Weathered Crisis Fragment', category: 'Fragments', exaltedValue: 95 },
  { id: 'faded-crisis-fragment', name: 'Faded Crisis Fragment', category: 'Fragments', exaltedValue: 82 },
  { id: 'ancient-crisis-fragment', name: 'Ancient Crisis Fragment', category: 'Fragments', exaltedValue: 78 },
  { id: 'cowardly-fate', name: 'Cowardly Fate', category: 'Fragments', exaltedValue: 45 },
  { id: 'deadly-fate', name: 'Deadly Fate', category: 'Fragments', exaltedValue: 42 },
  { id: 'victorious-fate', name: 'Victorious Fate', category: 'Fragments', exaltedValue: 40 },

  // Distilled Emotions (Delirium)
  { id: 'distilled-isolation', name: 'Distilled Isolation', category: 'Delirium', exaltedValue: 340 },
  { id: 'distilled-suffering', name: 'Distilled Suffering', category: 'Delirium', exaltedValue: 125 },
  { id: 'distilled-fear', name: 'Distilled Fear', category: 'Delirium', exaltedValue: 54 },
  { id: 'distilled-despair', name: 'Distilled Despair', category: 'Delirium', exaltedValue: 22 },
  { id: 'distilled-disgust', name: 'Distilled Disgust', category: 'Delirium', exaltedValue: 10 },
  { id: 'distilled-envy', name: 'Distilled Envy', category: 'Delirium', exaltedValue: 4 },
  { id: 'distilled-paranoia', name: 'Distilled Paranoia', category: 'Delirium', exaltedValue: 2 },

  // Omens (Ritual)
  { id: 'omen-of-whittling', name: 'Omen of Whittling', category: 'Ritual', exaltedValue: 950 },
  { id: 'omen-of-sinistral-erasure', name: 'Omen of Sinistral Erasure', category: 'Ritual', exaltedValue: 720 },
  { id: 'omen-of-dextral-erasure', name: 'Omen of Dextral Erasure', category: 'Ritual', exaltedValue: 690 },
  { id: 'omen-of-sinistral-annulment', name: 'Omen of Sinistral Annulment', category: 'Ritual', exaltedValue: 410 },
  { id: 'omen-of-dextral-annulment', name: 'Omen of Dextral Annulment', category: 'Ritual', exaltedValue: 390 },
  { id: 'omen-of-corruption', name: 'Omen of Corruption', category: 'Ritual', exaltedValue: 18 },

  // Soul Cores & Runes
  { id: 'soul-core-of-azcapa', name: 'Soul Core of Azcapa', category: 'SoulCores', exaltedValue: 185 },
  { id: 'soul-core-of-citaqualotl', name: 'Soul Core of Citaqualotl', category: 'SoulCores', exaltedValue: 32 },
  { id: 'soul-core-of-jiquani', name: 'Soul Core of Jiquani', category: 'SoulCores', exaltedValue: 18 },
  { id: 'soul-core-of-tacati', name: 'Soul Core of Tacati', category: 'SoulCores', exaltedValue: 12 },
  { id: 'soul-core-of-zalatl', name: 'Soul Core of Zalatl', category: 'SoulCores', exaltedValue: 9 },
  { id: 'soul-core-of-puhuarte', name: 'Soul Core of Puhuarte', category: 'SoulCores', exaltedValue: 7 },
  { id: 'iron-rune', name: 'Iron Rune', category: 'Runes', exaltedValue: 1.5 },

  // Catalysts (Breach)
  { id: 'flesh-catalyst', name: 'Flesh Catalyst', category: 'Breach', exaltedValue: 2.5 },
  { id: 'neural-catalyst', name: 'Neural Catalyst', category: 'Breach', exaltedValue: 3.0 },
  { id: 'reaver-catalyst', name: 'Reaver Catalyst', category: 'Breach', exaltedValue: 4.5 },
  { id: 'adaptive-catalyst', name: 'Adaptive Catalyst', category: 'Breach', exaltedValue: 6.0 },

  // Essences
  { id: 'greater-essence-of-haste', name: 'Greater Essence of Haste', category: 'Essences', exaltedValue: 145 },
  { id: 'greater-essence-of-torment', name: 'Greater Essence of Torment', category: 'Essences', exaltedValue: 48 },
  { id: 'greater-essence-of-electricity', name: 'Greater Essence of Electricity', category: 'Essences', exaltedValue: 26 },
  { id: 'greater-essence-of-the-infinite', name: 'Greater Essence of the Infinite', category: 'Essences', exaltedValue: 20 },
  { id: 'essence-of-haste', name: 'Essence of Haste', category: 'Essences', exaltedValue: 4 },

  // Uncut Gems
  { id: 'uncut-skill-gem', name: 'Uncut Skill Gem', category: 'UncutGems', exaltedValue: 2 },
  { id: 'uncut-spirit-gem', name: 'Uncut Spirit Gem', category: 'UncutGems', exaltedValue: 3 },
];
