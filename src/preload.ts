import { contextBridge, ipcRenderer } from 'electron';
import type {
  CurrencyUnit,
  GameLanguage,
  OverlayHotkeys,
  OverlayState,
  UiRect,
} from './models/overlay.model';

export interface OverlayBridgeApi {
  getInitialState(): Promise<OverlayState>;
  onStateChange(callback: (state: OverlayState) => void): () => void;
  toggleAutoScan(): void;
  toggleHud(): void;
  toggleSettings(): void;
  toggleDemoDrop(): void;
  toggleHudPin(): void;
  togglePanelPin(): void;
  toggleMapPanel(): void;
  toggleMapPanelPin(): void;
  setMapPanelPosition(x: number, y: number): void;
  resetPositions(): void;
  setUnit(unit: CurrencyUnit): void;
  setLeague(league: string): void;
  setGameLanguage(lang: GameLanguage): void;
  setScanInterval(ms: number): void;
  setMinExalted(value: number): void;
  setOnlyWhenGameFocused(onlyGame: boolean): void;
  setHudPosition(x: number, y: number): void;
  setPanelPosition(x: number, y: number): void;
  setPanelSize(width: number, height: number): void;
  setExcludeRects(rects: UiRect[]): void;
  setUiOpacity(opacity: number): void;
  setIdleOpacity(opacity: number): void;
  setUiScale(scale: number): void;
  setBorderWidth(px: number): void;
  setMaxLootRows(rows: number): void;
  toggleCategory(category: string): void;
  setCategoriesVisibility(categories: string[], visible: boolean): void;
  toggleItemHidden(itemId: string): void;
  clearHiddenItems(): void;
  setHotkey(action: keyof OverlayHotkeys, accelerator: string): void;
  resetHotkeys(): void;
  startManualMap(): void;
  resetMapSession(): void;
  syncNow(): void;
  checkForUpdates(): void;
  openUpdateRelease(): void;
  setIgnoreMouse(ignore: boolean): void;
  quitApp(): void;
}

const api: OverlayBridgeApi = {
  getInitialState: () => ipcRenderer.invoke('overlay:get-state'),
  onStateChange: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, state: OverlayState) =>
      callback(state);
    ipcRenderer.on('overlay:state', listener);
    return () => ipcRenderer.removeListener('overlay:state', listener);
  },
  toggleAutoScan: () => ipcRenderer.send('overlay:toggle-scan'),
  toggleHud: () => ipcRenderer.send('overlay:toggle-hud'),
  toggleSettings: () => ipcRenderer.send('overlay:toggle-settings'),
  toggleDemoDrop: () => ipcRenderer.send('overlay:toggle-demo'),
  toggleHudPin: () => ipcRenderer.send('overlay:toggle-hud-pin'),
  togglePanelPin: () => ipcRenderer.send('overlay:toggle-panel-pin'),
  toggleMapPanel: () => ipcRenderer.send('overlay:toggle-map-panel'),
  toggleMapPanelPin: () => ipcRenderer.send('overlay:toggle-map-panel-pin'),
  setMapPanelPosition: (x, y) =>
    ipcRenderer.send('overlay:set-map-panel-pos', x, y),
  resetPositions: () => ipcRenderer.send('overlay:reset-positions'),
  setUnit: (unit) => ipcRenderer.send('overlay:set-unit', unit),
  setLeague: (league) => ipcRenderer.send('overlay:set-league', league),
  setGameLanguage: (lang) => ipcRenderer.send('overlay:set-game-lang', lang),
  setScanInterval: (ms) => ipcRenderer.send('overlay:set-scan-interval', ms),
  setMinExalted: (value) => ipcRenderer.send('overlay:set-min-exalted', value),
  setOnlyWhenGameFocused: (onlyGame) =>
    ipcRenderer.send('overlay:set-only-game', onlyGame),
  setHudPosition: (x, y) => ipcRenderer.send('overlay:set-hud-pos', x, y),
  setPanelPosition: (x, y) => ipcRenderer.send('overlay:set-panel-pos', x, y),
  setPanelSize: (width, height) =>
    ipcRenderer.send('overlay:set-panel-size', width, height),
  setExcludeRects: (rects) =>
    ipcRenderer.send('overlay:set-exclude-rects', rects),
  setUiOpacity: (opacity) => ipcRenderer.send('overlay:set-ui-opacity', opacity),
  setIdleOpacity: (opacity) =>
    ipcRenderer.send('overlay:set-idle-opacity', opacity),
  setUiScale: (scale) => ipcRenderer.send('overlay:set-ui-scale', scale),
  setBorderWidth: (px) => ipcRenderer.send('overlay:set-border-width', px),
  setMaxLootRows: (rows) => ipcRenderer.send('overlay:set-max-loot-rows', rows),
  toggleCategory: (category) =>
    ipcRenderer.send('overlay:toggle-category', category),
  setCategoriesVisibility: (categories, visible) =>
    ipcRenderer.send('overlay:set-categories-visibility', categories, visible),
  toggleItemHidden: (itemId) =>
    ipcRenderer.send('overlay:toggle-item-hidden', itemId),
  clearHiddenItems: () => ipcRenderer.send('overlay:clear-hidden-items'),
  setHotkey: (action, accelerator) =>
    ipcRenderer.send('overlay:set-hotkey', action, accelerator),
  resetHotkeys: () => ipcRenderer.send('overlay:reset-hotkeys'),
  startManualMap: () => ipcRenderer.send('overlay:start-manual-map'),
  resetMapSession: () => ipcRenderer.send('overlay:reset-map-session'),
  syncNow: () => ipcRenderer.send('overlay:sync-now'),
  checkForUpdates: () => ipcRenderer.send('overlay:check-update'),
  openUpdateRelease: () => ipcRenderer.send('overlay:open-update'),
  setIgnoreMouse: (ignore) => ipcRenderer.send('overlay:ignore-mouse', ignore),
  quitApp: () => ipcRenderer.send('overlay:quit'),
};

contextBridge.exposeInMainWorld('overlayApi', api);
