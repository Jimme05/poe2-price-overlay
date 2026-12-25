import { AVAILABLE_LEAGUES, DEFAULT_HOTKEYS } from '../models/default-prices.data';
import type {
  CurrencyUnit,
  GameLanguage,
  GroundLootEntry,
  MapRunRecord,
  MapSessionState,
  OverlayHotkeys,
  OverlaySettings,
  OverlayState,
  UiRect,
} from '../models/overlay.model';
import { MarketRepository } from '../models/market.repository';
import {
  ClientLogService,
  formatAreaIdFallback,
  type ClientLogEvent,
} from '../services/client-log.service';
import { PriceLookupService } from '../services/price-lookup.service';
import { ScreenOcrService } from '../services/screen-ocr.service';
import { TagTrackerService } from '../services/tag-tracker.service';
import type { ThaiOcrService } from '../services/thai-ocr.service';
import {
  GITHUB_RELEASES_URL,
  UpdateCheckerService,
} from '../services/update-checker.service';

export interface OverlayHostAdapter {
  readClipboard(): string;
  getCursorPoint(): { x: number; y: number };
  getScaleFactor(): number;
  getAppVersion?(): string;
  isPackaged?(): boolean;
  openExternal?(url: string): void;
}

type StateListener = (state: OverlayState) => void;

const MARKET_REFRESH_INTERVAL_MS = 30 * 60 * 1000;
const CLIPBOARD_POLL_MS = 250;
const CLIPBOARD_TAG_TTL_MS = 4500;
const GROUND_LOOT_HOLD_MS = 1800;

export class OverlayController {
  private state: OverlayState;
  private readonly listeners = new Set<StateListener>();
  private readonly repository: MarketRepository;
  private readonly lookup: PriceLookupService;
  private readonly ocr: ScreenOcrService;
  private readonly tracker: TagTrackerService;
  private readonly host: OverlayHostAdapter;
  private readonly clientLog: ClientLogService | null;
  private readonly updateChecker: UpdateCheckerService;
  private readonly thaiOcr: ThaiOcrService | null;

  private scanLoopActive = false;
  private scanTimer: NodeJS.Timeout | null = null;
  private clipboardTimer: NodeJS.Timeout | null = null;
  private marketTimer: NodeJS.Timeout | null = null;
  private mapTickTimer: NodeJS.Timeout | null = null;
  private clipboardHideTimer: NodeJS.Timeout | null = null;
  private toastTimer: NodeJS.Timeout | null = null;
  private toastSeq = 1;
  private mapSeq = 1;
  private lastMapTickAt = Date.now();
  private lastClipboardText = '';
  private excludeRects: UiRect[] = [];
  private recentLootMap = new Map<
    string,
    { entry: GroundLootEntry; lastSeenAt: number }
  >();

  constructor(
    repository: MarketRepository,
    lookup: PriceLookupService,
    ocr: ScreenOcrService,
    tracker: TagTrackerService,
    host: OverlayHostAdapter,
    clientLog: ClientLogService | null = null,
    updateChecker: UpdateCheckerService = new UpdateCheckerService(),
    thaiOcr: ThaiOcrService | null = null
  ) {
    this.repository = repository;
    this.lookup = lookup;
    this.ocr = ocr;
    this.tracker = tracker;
    this.host = host;
    this.clientLog = clientLog;
    this.updateChecker = updateChecker;
    this.thaiOcr = thaiOcr;

    // Always reveal HUD on fresh app launch so user immediately sees it running
    const settings = { ...this.repository.loadSettings(), hudVisible: true };
    const snapshot = this.repository.loadCachedSnapshot();
    const detectedLogPath = this.clientLog?.getLogPath() ?? null;
    const currentVersion = this.host.getAppVersion?.() ?? '0.1.1';
    const isPackaged = this.host.isPackaged?.() ?? false;

    this.state = {
      settings,
      availableLeagues: [...AVAILABLE_LEAGUES],
      snapshot,
      tags: [],
      groundLoot: [],
      groundTotalPrimary: '0 Ex',
      groundTotalSecondary: '0c',
      clipboardTag: null,
      mapSession: {
        currentMap: null,
        history: [],
        totalMaps: 0,
        totalDurationMs: 0,
        avgDurationMs: 0,
        mapsPerHour: 0,
        clientLogPath: detectedLogPath,
        clientLogFound: detectedLogPath !== null,
      },
      mapPanelOpen: false,
      updateInfo: {
        currentVersion,
        latestVersion: null,
        hasUpdate: false,
        releaseUrl: GITHUB_RELEASES_URL,
        downloadUrl: null,
        status: 'idle',
      },
      syncStatus: snapshot.source === 'cache' ? 'synced' : 'idle',
      statusMessage:
        snapshot.source === 'cache'
          ? `พร้อมใช้ (${snapshot.items.length} ชิ้น)`
          : 'พร้อมใช้',
      isScanning: false,
      scanLatencyMs: 0,
      isGameFocused: false,
      isPackaged,
      activeWindowTitle: '',
      settingsOpen: false,
      demoDropOpen: false,
      toast: null,
    };
  }

  subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  getState(): OverlayState {
    return this.state;
  }

  start(): void {
    void this.ocr.start();
    void this.initializeLeaguesAndSync();
    void this.checkForUpdates(false);
    this.startClipboardWatcher();
    this.startMapLogWatcher();
    this.marketTimer = setInterval(
      () => void this.syncMarketPrices(),
      MARKET_REFRESH_INTERVAL_MS
    );
    if (this.state.settings.autoScanEnabled) {
      this.startScanLoop();
    }
  }

  private async initializeLeaguesAndSync(): Promise<void> {
    const liveLeagues = await this.repository.fetchActiveLeagues();
    if (liveLeagues.length > 0) {
      let nextSettings = this.state.settings;
      if (!liveLeagues.includes(nextSettings.league)) {
        nextSettings = { ...nextSettings, league: liveLeagues[0] };
        this.repository.saveSettings(nextSettings);
      }
      this.setState({
        ...this.state,
        availableLeagues: liveLeagues,
        settings: nextSettings,
      });
    }
    await this.syncMarketPrices();
  }

  stop(): void {
    this.stopScanLoop();
    this.ocr.stop();
    void this.thaiOcr?.stop();
    this.clientLog?.stop();
    this.tracker.reset();
    this.recentLootMap.clear();
    if (this.clipboardTimer) clearInterval(this.clipboardTimer);
    if (this.marketTimer) clearInterval(this.marketTimer);
    if (this.mapTickTimer) clearInterval(this.mapTickTimer);
    if (this.clipboardHideTimer) clearTimeout(this.clipboardHideTimer);
    if (this.toastTimer) clearTimeout(this.toastTimer);
  }

  toggleAutoScan(): void {
    const nextEnabled = !this.state.settings.autoScanEnabled;
    this.updateSettings({ ...this.state.settings, autoScanEnabled: nextEnabled });
    if (nextEnabled) {
      this.startScanLoop();
    } else {
      this.stopScanLoop();
      this.tracker.reset();
      this.recentLootMap.clear();
      this.setState({
        ...this.state,
        tags: [],
        groundLoot: [],
        groundTotalPrimary: '0 Ex',
        groundTotalSecondary: '0c',
        isScanning: false,
      });
    }
  }

  toggleHudVisibility(): void {
    this.updateSettings({
      ...this.state.settings,
      hudVisible: !this.state.settings.hudVisible,
    });
  }

  showHud(): void {
    if (!this.state.settings.hudVisible) {
      this.updateSettings({ ...this.state.settings, hudVisible: true });
    }
  }

  toggleSettingsOpen(): void {
    this.setState({
      ...this.state,
      settingsOpen: !this.state.settingsOpen,
    });
  }

  toggleMapPanel(): void {
    this.setState({
      ...this.state,
      mapPanelOpen: !this.state.mapPanelOpen,
    });
  }

  toggleMapPanelPin(): void {
    const next = !this.state.settings.mapPanelPinned;
    this.updateSettings({ ...this.state.settings, mapPanelPinned: next });
    this.showToast('info', next ? 'ล็อก Timer แล้ว' : 'ปลดล็อก Timer แล้ว');
  }

  setMapPanelPosition(x: number, y: number): void {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    this.updateSettings({
      ...this.state.settings,
      mapPanelX: Math.round(x),
      mapPanelY: Math.round(y),
    });
  }

  toggleDemoDrop(): void {
    const nextDemo = !this.state.demoDropOpen;
    this.setState({ ...this.state, demoDropOpen: nextDemo });
    if (nextDemo && this.state.settings.onlyWhenGameFocused) {
      this.updateSettings({
        ...this.state.settings,
        onlyWhenGameFocused: false,
      });
    }
    if (nextDemo && this.state.settings.autoScanEnabled) {
      setTimeout(() => void this.runSingleOcrScan(), 250);
    }
  }

  cycleUnit(): void {
    const order: CurrencyUnit[] = ['ex', 'div', 'chaos'];
    const idx = order.indexOf(this.state.settings.unit);
    const nextUnit = order[(idx + 1) % order.length];
    this.setUnit(nextUnit);
  }

  setUnit(unit: CurrencyUnit): void {
    const nextSettings = { ...this.state.settings, unit };
    this.repository.saveSettings(nextSettings);

    const rates = this.state.snapshot.rates;
    let grandTotal = 0;
    const reformattedLoot = this.state.groundLoot.map((entry) => {
      grandTotal += entry.totalExalted;
      return {
        ...entry,
        formattedTotal: this.lookup.formatPrice(entry.totalExalted, unit, rates),
        secondaryTotal: this.lookup.formatSecondaryPrice(
          entry.totalExalted,
          unit,
          rates
        ),
      };
    });

    this.setState({
      ...this.state,
      settings: nextSettings,
      groundLoot: reformattedLoot,
      groundTotalPrimary: this.lookup.formatPrice(grandTotal, unit, rates),
      groundTotalSecondary: this.lookup.formatSecondaryPrice(
        grandTotal,
        unit,
        rates
      ),
    });

    if (nextSettings.autoScanEnabled) {
      void this.runSingleOcrScan();
    }
  }

  setLeague(league: string): void {
    this.updateSettings({ ...this.state.settings, league });
    void this.syncMarketPrices();
  }

  setGameLanguage(gameLanguage: GameLanguage): void {
    if (this.state.settings.gameLanguage === gameLanguage) return;
    this.updateSettings({ ...this.state.settings, gameLanguage });
    if (gameLanguage === 'en') {
      void this.thaiOcr?.stop();
      this.showToast('info', 'ภาษาเกม: English');
    } else {
      this.showToast('info', 'ภาษาเกม: ไทย (กำลังเตรียม OCR)');
    }
    if (this.state.settings.autoScanEnabled) {
      void this.runSingleOcrScan();
    }
  }

  setScanInterval(scanIntervalMs: number): void {
    const clamped = Math.max(15, Math.min(2000, Math.round(scanIntervalMs)));
    this.updateSettings({ ...this.state.settings, scanIntervalMs: clamped });
    if (this.state.settings.autoScanEnabled) {
      this.startScanLoop();
    }
  }

  setMinExalted(minExaltedToShow: number): void {
    const safe = Math.max(0, Number.isFinite(minExaltedToShow) ? minExaltedToShow : 0);
    this.updateSettings({ ...this.state.settings, minExaltedToShow: safe });
    if (this.state.settings.autoScanEnabled) {
      void this.runSingleOcrScan();
    }
  }

  setOnlyWhenGameFocused(onlyWhenGameFocused: boolean): void {
    this.updateSettings({ ...this.state.settings, onlyWhenGameFocused });
    if (onlyWhenGameFocused) {
      this.tracker.reset();
    }
    if (this.state.settings.autoScanEnabled) {
      void this.runSingleOcrScan();
    }
  }

  setHudPosition(x: number, y: number): void {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    this.updateSettings({
      ...this.state.settings,
      hudX: Math.round(x),
      hudY: Math.round(y),
    });
  }

  setPanelPosition(x: number, y: number): void {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    this.updateSettings({
      ...this.state.settings,
      panelX: Math.round(x),
      panelY: Math.round(y),
    });
  }

  setPanelSize(width: number, height: number): void {
    if (!Number.isFinite(width) || !Number.isFinite(height)) return;
    const clampedW = Math.max(240, Math.min(540, Math.round(width)));
    const clampedH = Math.max(180, Math.min(680, Math.round(height)));
    this.updateSettings({
      ...this.state.settings,
      panelWidth: clampedW,
      panelHeight: clampedH,
    });
  }

  setExcludeRects(rects: UiRect[]): void {
    this.excludeRects = Array.isArray(rects) ? rects : [];
  }

  toggleHudPin(): void {
    const next = !this.state.settings.hudPinned;
    this.updateSettings({ ...this.state.settings, hudPinned: next });
    this.showToast('info', next ? 'ล็อก HUD แล้ว' : 'ปลดล็อก HUD แล้ว');
  }

  togglePanelPin(): void {
    const next = !this.state.settings.panelPinned;
    this.updateSettings({ ...this.state.settings, panelPinned: next });
    this.showToast('info', next ? 'ล็อก Loot แล้ว' : 'ปลดล็อก Loot แล้ว');
  }

  resetPositions(): void {
    this.updateSettings({
      ...this.state.settings,
      hudX: null,
      hudY: null,
      panelX: null,
      panelY: null,
      panelWidth: null,
      panelHeight: null,
      mapPanelX: null,
      mapPanelY: null,
      hudPinned: false,
      panelPinned: false,
      mapPanelPinned: false,
    });
    this.showToast('info', 'รีเซ็ตตำแหน่งแล้ว');
  }

  setUiOpacity(opacity: number): void {
    if (!Number.isFinite(opacity)) return;
    const clamped = Math.max(0.5, Math.min(1, Math.round(opacity * 100) / 100));
    this.updateSettings({ ...this.state.settings, uiOpacity: clamped });
  }

  setIdleOpacity(opacity: number): void {
    if (!Number.isFinite(opacity)) return;
    const clamped = Math.max(0.15, Math.min(1, Math.round(opacity * 100) / 100));
    this.updateSettings({ ...this.state.settings, idleOpacity: clamped });
  }

  toggleCategory(category: string): void {
    const current = new Set(this.state.settings.hiddenCategories);
    if (current.has(category)) {
      current.delete(category);
    } else {
      current.add(category);
    }
    this.updateSettings({
      ...this.state.settings,
      hiddenCategories: Array.from(current),
    });
    if (this.state.settings.autoScanEnabled) {
      void this.runSingleOcrScan();
    }
  }

  setCategoriesVisibility(categories: string[], visible: boolean): void {
    const current = new Set(this.state.settings.hiddenCategories);
    for (const cat of categories) {
      if (visible) {
        current.delete(cat);
      } else {
        current.add(cat);
      }
    }
    this.updateSettings({
      ...this.state.settings,
      hiddenCategories: Array.from(current),
    });
    if (this.state.settings.autoScanEnabled) {
      void this.runSingleOcrScan();
    }
  }

  toggleItemHidden(itemId: string): void {
    const current = new Set(this.state.settings.hiddenItemIds);
    const hiding = !current.has(itemId);
    if (hiding) {
      current.add(itemId);
    } else {
      current.delete(itemId);
    }
    this.updateSettings({
      ...this.state.settings,
      hiddenItemIds: Array.from(current),
    });
    if (this.state.settings.autoScanEnabled) {
      void this.runSingleOcrScan();
    }
  }

  clearHiddenItems(): void {
    this.updateSettings({
      ...this.state.settings,
      hiddenCategories: [],
      hiddenItemIds: [],
    });
    this.showToast('info', 'แสดงทั้งหมดแล้ว');
    if (this.state.settings.autoScanEnabled) {
      void this.runSingleOcrScan();
    }
  }

  setUiScale(scale: number): void {
    if (!Number.isFinite(scale)) return;
    const clamped = Math.max(0.75, Math.min(1.3, Math.round(scale * 100) / 100));
    this.updateSettings({ ...this.state.settings, uiScale: clamped });
  }

  setBorderWidth(px: number): void {
    if (!Number.isFinite(px)) return;
    const clamped = Math.max(1, Math.min(3, Math.round(px * 10) / 10));
    this.updateSettings({ ...this.state.settings, borderWidthPx: clamped });
  }

  setMaxLootRows(maxLootRows: number): void {
    if (!Number.isFinite(maxLootRows)) return;
    this.updateSettings({
      ...this.state.settings,
      maxLootRows: Math.max(0, Math.round(maxLootRows)),
    });
  }

  setHotkey(action: keyof OverlayHotkeys, accelerator: string): void {
    const clean = accelerator.trim();
    if (!clean) return;
    this.updateSettings({
      ...this.state.settings,
      hotkeys: {
        ...this.state.settings.hotkeys,
        [action]: clean,
      },
    });
    this.showToast('success', `ตั้งคีย์ลัด ${clean} แล้ว`);
  }

  resetHotkeys(): void {
    this.updateSettings({
      ...this.state.settings,
      hotkeys: { ...DEFAULT_HOTKEYS },
    });
    this.showToast('info', 'รีเซ็ตคีย์ลัดแล้ว');
  }

  handleClientLogEvent(event: ClientLogEvent): void {
    const session = this.state.mapSession;
    if (event.type === 'area_name') {
      if (session.currentMap && session.currentMap.inMap) {
        const updatedMap: MapRunRecord = {
          ...session.currentMap,
          mapName: event.name,
        };
        this.updateMapSession(updatedMap, session.history);
      }
      return;
    }

    if (event.type === 'death') {
      if (session.currentMap && session.currentMap.inMap) {
        const updatedMap: MapRunRecord = {
          ...session.currentMap,
          deaths: session.currentMap.deaths + 1,
        };
        this.updateMapSession(updatedMap, session.history);
      }
      return;
    }

    // Entered Hideout or Town -> pause current map timer (keep instance in case of re-entry)
    if (event.isTownOrHideout) {
      if (session.currentMap && session.currentMap.inMap) {
        const paused: MapRunRecord = { ...session.currentMap, inMap: false };
        this.updateMapSession(paused, session.history);
      }
      return;
    }

    // Re-entering the exact same map instance (areaId + seed) -> resume timer
    if (
      session.currentMap &&
      session.currentMap.areaId === event.areaId &&
      session.currentMap.seed === event.seed
    ) {
      const resumed: MapRunRecord = { ...session.currentMap, inMap: true };
      this.lastMapTickAt = Date.now();
      this.updateMapSession(resumed, session.history);
      return;
    }

    // New map instance -> archive previous map into history and start new run
    const nextHistory = session.currentMap
      ? [{ ...session.currentMap, inMap: false }, ...session.history].slice(0, 50)
      : session.history;

    const newMap: MapRunRecord = {
      id: `map-${this.mapSeq++}-${Date.now()}`,
      areaId: event.areaId,
      mapName: formatAreaIdFallback(event.areaId),
      seed: event.seed,
      areaLevel: event.areaLevel,
      startedAt: Date.now(),
      durationMs: 0,
      inMap: true,
      deaths: 0,
    };
    this.lastMapTickAt = Date.now();
    this.updateMapSession(newMap, nextHistory);
    this.showToast('info', `${newMap.mapName} (Lv.${newMap.areaLevel})`);
  }

  startManualMap(mapName?: string): void {
    const label = mapName?.trim() || `Map #${this.state.mapSession.totalMaps + 1}`;
    this.handleClientLogEvent({
      type: 'area',
      areaId: label,
      seed: String(Date.now()),
      areaLevel: 80,
      isTownOrHideout: false,
    });
  }

  resetMapSession(): void {
    this.setState({
      ...this.state,
      mapSession: {
        ...this.state.mapSession,
        currentMap: null,
        history: [],
        totalMaps: 0,
        totalDurationMs: 0,
        avgDurationMs: 0,
        mapsPerHour: 0,
      },
    });
    this.showToast('info', 'ล้างประวัติแล้ว');
  }

  private filterExcludedBoxes(boxes: Array<{ text: string; x: number; y: number; width: number; height: number }>) {
    const scale = this.host.getScaleFactor() || 1;
    return boxes
      .map((b) => ({
        text: b.text,
        x: Math.round(b.x / scale),
        y: Math.round(b.y / scale),
        width: Math.round(b.width / scale),
        height: Math.round(b.height / scale),
      }))
      .filter((b) => {
        const cx = b.x + b.width / 2;
        const cy = b.y + b.height / 2;
        for (const rect of this.excludeRects) {
          if (
            cx >= rect.x - 6 &&
            cx <= rect.x + rect.width + 6 &&
            cy >= rect.y - 6 &&
            cy <= rect.y + rect.height + 6
          ) {
            return false;
          }
        }
        return true;
      });
  }

  private startMapLogWatcher(): void {
    const foundPath = this.clientLog?.start((ev) => this.handleClientLogEvent(ev)) ?? null;
    if (foundPath !== this.state.mapSession.clientLogPath) {
      this.setState({
        ...this.state,
        mapSession: {
          ...this.state.mapSession,
          clientLogPath: foundPath,
          clientLogFound: foundPath !== null,
        },
      });
    }

    this.lastMapTickAt = Date.now();
    this.mapTickTimer = setInterval(() => {
      const now = Date.now();
      const delta = Math.max(0, Math.min(5000, now - this.lastMapTickAt));
      this.lastMapTickAt = now;
      const cur = this.state.mapSession.currentMap;
      if (!cur || !cur.inMap) return;
      const updated: MapRunRecord = {
        ...cur,
        durationMs: cur.durationMs + delta,
      };
      this.updateMapSession(updated, this.state.mapSession.history);
    }, 1000);
  }

  private updateMapSession(
    currentMap: MapRunRecord | null,
    history: MapRunRecord[]
  ): void {
    const allMaps = currentMap ? [currentMap, ...history] : history;
    const totalMaps = allMaps.length;
    const totalDurationMs = allMaps.reduce((s, m) => s + m.durationMs, 0);
    const avgDurationMs =
      totalMaps > 0 ? Math.round(totalDurationMs / totalMaps) : 0;
    const hours = totalDurationMs / 3_600_000;
    const mapsPerHour =
      hours > 0.001 ? Math.round((totalMaps / hours) * 10) / 10 : 0;

    const nextSession: MapSessionState = {
      ...this.state.mapSession,
      currentMap,
      history,
      totalMaps,
      totalDurationMs,
      avgDurationMs,
      mapsPerHour,
    };

    this.setState({ ...this.state, mapSession: nextSession });
  }

  async checkForUpdates(notifyIfUpToDate = false): Promise<void> {
    this.setState({
      ...this.state,
      updateInfo: {
        ...this.state.updateInfo,
        status: 'checking',
      },
    });

    const info = await this.updateChecker.checkForUpdates(
      this.state.updateInfo.currentVersion
    );
    this.setState({
      ...this.state,
      updateInfo: info,
    });

    if (info.hasUpdate && info.latestVersion) {
      this.showToast('info', `มีเวอร์ชันใหม่ v${info.latestVersion}`);
    } else if (notifyIfUpToDate) {
      this.showToast(
        info.status === 'error' ? 'warning' : 'success',
        info.status === 'error'
          ? 'เช็กอัปเดตไม่สำเร็จ'
          : `เวอร์ชันล่าสุดแล้ว (v${info.currentVersion})`
      );
    }
  }

  openUpdateRelease(): void {
    const targetUrl =
      this.state.updateInfo.downloadUrl ?? this.state.updateInfo.releaseUrl;
    if (targetUrl && this.host.openExternal) {
      this.host.openExternal(targetUrl);
    }
  }

  async syncMarketPrices(): Promise<void> {
    this.setState({
      ...this.state,
      syncStatus: 'syncing',
      statusMessage: `กำลังซิงค์ (${this.state.settings.league})...`,
    });

    try {
      const snapshot = await this.repository.fetchLiveMarket(
        this.state.settings.league
      );
      const unit = this.state.settings.unit;
      const divRateLabel =
        unit === 'chaos'
          ? `1D = ${this.lookup.formatPrice(snapshot.rates.divineInExalted, 'chaos', snapshot.rates)}`
          : `1D = ${this.lookup.formatNumber(snapshot.rates.divineInExalted)} Ex`;
      const msg = `ซิงค์แล้ว (${snapshot.items.length} ชิ้น · ${divRateLabel})`;
      this.setState({
        ...this.state,
        snapshot,
        syncStatus: 'synced',
        statusMessage: msg,
      });
      this.showToast('success', msg);
      if (this.state.settings.autoScanEnabled) {
        void this.runSingleOcrScan();
      }
    } catch {
      const msg = 'ซิงค์ไม่สำเร็จ (ใช้ราคาเดิม)';
      this.setState({
        ...this.state,
        syncStatus: 'fallback',
        statusMessage: msg,
      });
      this.showToast('warning', msg);
    }
  }

  private showToast(type: 'success' | 'warning' | 'info', message: string): void {
    const id = this.toastSeq++;
    this.setState({ ...this.state, toast: { id, type, message } });
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      if (this.state.toast?.id === id) {
        this.setState({ ...this.state, toast: null });
      }
    }, 3500);
  }

  async runSingleOcrScan(): Promise<void> {
    if (this.state.isScanning) return;
    this.setState({ ...this.state, isScanning: true });

    try {
      const onlyGame = this.state.isPackaged
        ? true
        : this.state.settings.onlyWhenGameFocused && !this.state.demoDropOpen;
      const useThaiOcr =
        this.state.settings.gameLanguage === 'th' && this.thaiOcr !== null;
      const frame = useThaiOcr
        ? await this.thaiOcr!.captureFrame(onlyGame)
        : await this.ocr.captureFrame(onlyGame);

      const isGameFocused =
        /Path of Exile/i.test(frame.windowTitle) ||
        /PathOfExile/i.test(frame.processName);

      if (onlyGame && !isGameFocused) {
        this.tracker.reset();
        this.recentLootMap.clear();
        this.setState({
          ...this.state,
          tags: [],
          groundLoot: [],
          groundTotalPrimary: '0 Ex',
          groundTotalSecondary: '0c',
          isScanning: false,
          scanLatencyMs: frame.latencyMs,
          isGameFocused: false,
          activeWindowTitle: frame.windowTitle,
        });
        return;
      }

      const dipBoxes = this.filterExcludedBoxes(frame.boxes);

      const summary = this.lookup.summarizeGroundLoot(
        dipBoxes,
        this.state.snapshot.items,
        this.state.settings.unit,
        this.state.snapshot.rates,
        this.state.settings.minExaltedToShow,
        this.state.settings.hiddenCategories,
        this.state.settings.hiddenItemIds,
        this.state.settings.gameLanguage
      );

      const stableEntries = this.stabilizeGroundLoot(summary.entries);
      const grandTotalEx = stableEntries.reduce(
        (sum, e) => sum + e.totalExalted,
        0
      );

      this.setState({
        ...this.state,
        tags: [],
        groundLoot: stableEntries,
        groundTotalPrimary: this.lookup.formatPrice(
          grandTotalEx,
          this.state.settings.unit,
          this.state.snapshot.rates
        ),
        groundTotalSecondary: this.lookup.formatSecondaryPrice(
          grandTotalEx,
          this.state.settings.unit,
          this.state.snapshot.rates
        ),
        isScanning: false,
        scanLatencyMs: frame.latencyMs,
        isGameFocused,
        activeWindowTitle: frame.windowTitle,
      });
    } catch {
      this.setState({ ...this.state, isScanning: false });
    }
  }

  private stabilizeGroundLoot(fresh: GroundLootEntry[]): GroundLootEntry[] {
    const now = Date.now();
    const {
      minExaltedToShow,
      hiddenCategories,
      hiddenItemIds,
      unit,
    } = this.state.settings;
    const rates = this.state.snapshot.rates;
    const hiddenCatSet = new Set(hiddenCategories);
    const hiddenIdSet = new Set(hiddenItemIds);

    for (const entry of fresh) {
      this.recentLootMap.set(entry.itemId, { entry, lastSeenAt: now });
    }

    const active: GroundLootEntry[] = [];
    for (const [itemId, record] of this.recentLootMap.entries()) {
      if (
        now - record.lastSeenAt > GROUND_LOOT_HOLD_MS ||
        record.entry.unitExalted < minExaltedToShow ||
        hiddenCatSet.has(record.entry.category) ||
        hiddenIdSet.has(itemId)
      ) {
        this.recentLootMap.delete(itemId);
        continue;
      }
      active.push({
        ...record.entry,
        formattedTotal: this.lookup.formatPrice(
          record.entry.totalExalted,
          unit,
          rates
        ),
        secondaryTotal: this.lookup.formatSecondaryPrice(
          record.entry.totalExalted,
          unit,
          rates
        ),
      });
    }

    active.sort((a, b) => b.totalExalted - a.totalExalted);
    return active;
  }

  private startScanLoop(): void {
    this.stopScanLoop();
    this.scanLoopActive = true;
    const step = async () => {
      if (!this.scanLoopActive) return;
      await this.runSingleOcrScan();
      if (!this.scanLoopActive) return;
      this.scanTimer = setTimeout(
        () => void step(),
        this.state.settings.scanIntervalMs
      );
    };
    void step();
  }

  private stopScanLoop(): void {
    this.scanLoopActive = false;
    if (this.scanTimer) {
      clearTimeout(this.scanTimer);
      this.scanTimer = null;
    }
  }

  private startClipboardWatcher(): void {
    this.lastClipboardText = this.host.readClipboard();
    this.clipboardTimer = setInterval(() => {
      const current = this.host.readClipboard();
      if (!current || current === this.lastClipboardText) return;
      this.lastClipboardText = current;

      const cursor = this.host.getCursorPoint();
      const tag = this.lookup.buildClipboardTag(
        current,
        this.state.snapshot.items,
        this.state.settings.unit,
        this.state.snapshot.rates,
        cursor.x,
        cursor.y
      );

      if (!tag) return;

      this.setState({ ...this.state, clipboardTag: tag });
      if (this.clipboardHideTimer) clearTimeout(this.clipboardHideTimer);
      this.clipboardHideTimer = setTimeout(() => {
        this.setState({ ...this.state, clipboardTag: null });
      }, CLIPBOARD_TAG_TTL_MS);
    }, CLIPBOARD_POLL_MS);
  }

  private updateSettings(settings: OverlaySettings): void {
    this.repository.saveSettings(settings);
    this.setState({ ...this.state, settings });
  }

  private setState(next: OverlayState): void {
    this.state = next;
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }
}
