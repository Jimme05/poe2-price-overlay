export type CurrencyUnit = 'ex' | 'div' | 'chaos';

export type GameLanguage = 'en' | 'th';

export type PriceTierLevel = 'jackpot' | 'high' | 'mid' | 'low';

export interface PriceItem {
  id: string;
  name: string;
  category: string;
  exaltedValue: number;
  iconUrl?: string;
}

export interface ExchangeRates {
  divineInExalted: number;
  chaosInExalted: number;
}

export interface MarketSnapshot {
  league: string;
  source: 'poe.ninja' | 'poe2scout' | 'cache' | 'default';
  updatedAt: string;
  items: PriceItem[];
  rates: ExchangeRates;
}

export interface OcrTextBox {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface OcrFrameResult {
  windowTitle: string;
  processName: string;
  boxes: OcrTextBox[];
  latencyMs: number;
}

export interface FloatingPriceTag {
  id: string;
  itemId: string;
  itemName: string;
  primaryPrice: string;
  secondaryPrice: string;
  tier: PriceTierLevel;
  x: number;
  y: number;
  height: number;
  source: 'ocr' | 'clipboard';
}

export interface GroundLootEntry {
  itemId: string;
  itemName: string;
  category: string;
  iconUrl?: string;
  count: number;
  unitExalted: number;
  totalExalted: number;
  formattedTotal: string;
  secondaryTotal: string;
  tier: PriceTierLevel;
}

export interface OverlayHotkeys {
  toggleScan: string;
  toggleHud: string;
  cycleUnit: string;
  syncNow: string;
}

export interface UiRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface OverlaySettings {
  league: string;
  unit: CurrencyUnit;
  gameLanguage: GameLanguage;
  autoScanEnabled: boolean;
  scanIntervalMs: number;
  hudVisible: boolean;
  minExaltedToShow: number;
  onlyWhenGameFocused: boolean;
  hudX: number | null;
  hudY: number | null;
  panelX: number | null;
  panelY: number | null;
  panelWidth: number | null;
  panelHeight: number | null;
  mapPanelX: number | null;
  mapPanelY: number | null;
  mapPanelPinned: boolean;
  hudPinned: boolean;
  panelPinned: boolean;
  uiOpacity: number;
  idleOpacity: number;
  uiScale: number;
  borderWidthPx: number;
  maxLootRows: number;
  hiddenCategories: string[];
  hiddenItemIds: string[];
  hotkeys: OverlayHotkeys;
}

export interface ToastNotice {
  id: number;
  type: 'success' | 'warning' | 'info';
  message: string;
}

export interface MapRunRecord {
  id: string;
  areaId: string;
  mapName: string;
  seed: string;
  areaLevel: number;
  startedAt: number;
  durationMs: number;
  inMap: boolean;
  deaths: number;
}

export interface MapSessionState {
  currentMap: MapRunRecord | null;
  history: MapRunRecord[];
  totalMaps: number;
  totalDurationMs: number;
  avgDurationMs: number;
  mapsPerHour: number;
  clientLogPath: string | null;
  clientLogFound: boolean;
}

export interface UpdateInfo {
  currentVersion: string;
  latestVersion: string | null;
  hasUpdate: boolean;
  releaseUrl: string;
  downloadUrl: string | null;
  status: 'idle' | 'checking' | 'up-to-date' | 'available' | 'error';
}

export interface OverlayState {
  settings: OverlaySettings;
  availableLeagues: string[];
  snapshot: MarketSnapshot;
  tags: FloatingPriceTag[];
  groundLoot: GroundLootEntry[];
  groundTotalPrimary: string;
  groundTotalSecondary: string;
  clipboardTag: FloatingPriceTag | null;
  mapSession: MapSessionState;
  mapPanelOpen: boolean;
  updateInfo: UpdateInfo;
  syncStatus: 'idle' | 'syncing' | 'synced' | 'fallback';
  statusMessage: string;
  isScanning: boolean;
  scanLatencyMs: number;
  isGameFocused: boolean;
  isPackaged: boolean;
  activeWindowTitle: string;
  settingsOpen: boolean;
  demoDropOpen: boolean;
  toast: ToastNotice | null;
}
