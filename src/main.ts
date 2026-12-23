import {
  app,
  BrowserWindow,
  clipboard,
  globalShortcut,
  ipcMain,
  screen,
  session,
  shell,
} from 'electron';
import { join } from 'node:path';
import {
  OverlayController,
  type OverlayHostAdapter,
} from './controllers/overlay.controller';
import { TrayView } from './host/tray.view';
import { MarketRepository } from './models/market.repository';
import type {
  CurrencyUnit,
  GameLanguage,
  OverlayHotkeys,
  UiRect,
} from './models/overlay.model';
import { ClientLogService } from './services/client-log.service';
import { PriceLookupService } from './services/price-lookup.service';
import { ScreenOcrService } from './services/screen-ocr.service';
import { TagTrackerService } from './services/tag-tracker.service';
import { ThaiOcrService } from './services/thai-ocr.service';
import { UpdateCheckerService } from './services/update-checker.service';

let overlayWindow: BrowserWindow | null = null;
let controller: OverlayController | null = null;
let trayView: TrayView | null = null;

function createOverlayWindow(): BrowserWindow {
  const primary = screen.getPrimaryDisplay();
  const { x, y, width, height } = primary.bounds;

  const win = new BrowserWindow({
    x,
    y,
    width,
    height: height - 1,
    type: 'toolbar',
    transparent: true,
    backgroundColor: '#00000000',
    frame: false,
    thickFrame: false,
    roundedCorners: false,
    autoHideMenuBar: true,
    title: '',
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: false,
    hasShadow: false,
    alwaysOnTop: true,
    show: false,
    webPreferences: {
      preload: join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });

  // Block any unexpected navigation or popup windows from the overlay renderer
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => {
    event.preventDefault();
  });

  win.removeMenu();
  // Keep content protection OFF so OBS, Discord, and Screenshots can capture the overlay
  win.setContentProtection(false);
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setIgnoreMouseEvents(true, { forward: true });

  win.once('ready-to-show', () => {
    win.showInactive();
  });

  void win.loadFile(join(__dirname, 'views', 'overlay.html'));
  return win;
}

function registerHotkeys(ctrl: OverlayController): void {
  globalShortcut.unregisterAll();
  const hk = ctrl.getState().settings.hotkeys;

  const safeRegister = (accel: string, fn: () => void) => {
    if (!accel) return;
    try {
      globalShortcut.register(accel, fn);
    } catch {
      // Ignore invalid or conflicting accelerator
    }
  };

  safeRegister(hk.toggleScan, () => ctrl.toggleAutoScan());
  safeRegister(hk.cycleUnit, () => ctrl.cycleUnit());
  safeRegister(hk.toggleHud, () => ctrl.toggleHudVisibility());
  safeRegister(hk.syncNow, () => void ctrl.syncMarketPrices());
  if (!app.isPackaged) {
    safeRegister('Alt+T', () => ctrl.toggleDemoDrop());
  }
}

function registerIpc(ctrl: OverlayController, win: BrowserWindow): void {
  ipcMain.handle('overlay:get-state', () => ctrl.getState());
  ipcMain.on('overlay:toggle-scan', () => ctrl.toggleAutoScan());
  ipcMain.on('overlay:toggle-hud', () => ctrl.toggleHudVisibility());
  ipcMain.on('overlay:toggle-settings', () => ctrl.toggleSettingsOpen());
  ipcMain.on('overlay:toggle-demo', () => {
    if (!app.isPackaged) ctrl.toggleDemoDrop();
  });
  ipcMain.on('overlay:toggle-hud-pin', () => ctrl.toggleHudPin());
  ipcMain.on('overlay:toggle-panel-pin', () => ctrl.togglePanelPin());
  ipcMain.on('overlay:toggle-map-panel', () => ctrl.toggleMapPanel());
  ipcMain.on('overlay:toggle-map-panel-pin', () => ctrl.toggleMapPanelPin());
  ipcMain.on('overlay:set-map-panel-pos', (_e, x: number, y: number) =>
    ctrl.setMapPanelPosition(x, y)
  );
  ipcMain.on('overlay:reset-positions', () => ctrl.resetPositions());
  ipcMain.on('overlay:set-unit', (_e, unit: CurrencyUnit) => ctrl.setUnit(unit));
  ipcMain.on('overlay:set-league', (_e, league: string) => ctrl.setLeague(league));
  ipcMain.on('overlay:set-game-lang', (_e, lang: GameLanguage) =>
    ctrl.setGameLanguage(lang)
  );
  ipcMain.on('overlay:set-scan-interval', (_e, ms: number) =>
    ctrl.setScanInterval(ms)
  );
  ipcMain.on('overlay:set-min-exalted', (_e, value: number) =>
    ctrl.setMinExalted(value)
  );
  ipcMain.on('overlay:set-only-game', (_e, onlyGame: boolean) =>
    ctrl.setOnlyWhenGameFocused(onlyGame)
  );
  ipcMain.on('overlay:set-hud-pos', (_e, x: number, y: number) =>
    ctrl.setHudPosition(x, y)
  );
  ipcMain.on('overlay:set-panel-pos', (_e, x: number, y: number) =>
    ctrl.setPanelPosition(x, y)
  );
  ipcMain.on('overlay:set-panel-size', (_e, width: number, height: number) =>
    ctrl.setPanelSize(width, height)
  );
  ipcMain.on('overlay:set-exclude-rects', (_e, rects: UiRect[]) =>
    ctrl.setExcludeRects(rects)
  );
  ipcMain.on('overlay:set-ui-opacity', (_e, opacity: number) =>
    ctrl.setUiOpacity(opacity)
  );
  ipcMain.on('overlay:set-idle-opacity', (_e, opacity: number) =>
    ctrl.setIdleOpacity(opacity)
  );
  ipcMain.on('overlay:set-ui-scale', (_e, scale: number) =>
    ctrl.setUiScale(scale)
  );
  ipcMain.on('overlay:set-border-width', (_e, px: number) =>
    ctrl.setBorderWidth(px)
  );
  ipcMain.on('overlay:set-max-loot-rows', (_e, rows: number) =>
    ctrl.setMaxLootRows(rows)
  );
  ipcMain.on('overlay:toggle-category', (_e, category: string) =>
    ctrl.toggleCategory(category)
  );
  ipcMain.on(
    'overlay:set-categories-visibility',
    (_e, categories: string[], visible: boolean) =>
      ctrl.setCategoriesVisibility(categories, visible)
  );
  ipcMain.on('overlay:toggle-item-hidden', (_e, itemId: string) =>
    ctrl.toggleItemHidden(itemId)
  );
  ipcMain.on('overlay:clear-hidden-items', () => ctrl.clearHiddenItems());
  ipcMain.on(
    'overlay:set-hotkey',
    (_e, action: keyof OverlayHotkeys, accelerator: string) => {
      ctrl.setHotkey(action, accelerator);
      registerHotkeys(ctrl);
    }
  );
  ipcMain.on('overlay:reset-hotkeys', () => {
    ctrl.resetHotkeys();
    registerHotkeys(ctrl);
  });
  ipcMain.on('overlay:start-manual-map', () => ctrl.startManualMap());
  ipcMain.on('overlay:reset-map-session', () => ctrl.resetMapSession());
  ipcMain.on('overlay:sync-now', () => void ctrl.syncMarketPrices());
  ipcMain.on('overlay:check-update', () => void ctrl.checkForUpdates(true));
  ipcMain.on('overlay:open-update', () => ctrl.openUpdateRelease());
  ipcMain.on('overlay:ignore-mouse', (_e, ignore: boolean) => {
    if (!win.isDestroyed()) {
      win.setIgnoreMouseEvents(ignore, { forward: true });
    }
  });
  ipcMain.on('overlay:quit', () => app.quit());
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    controller?.showHud();
  });

  app.whenReady().then(() => {
  // Deny all browser permissions (camera, microphone, geolocation, notifications, etc.)
  session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => {
    cb(false);
  });

  const projectRoot = join(__dirname, '..');
  const dataDir = app.getPath('userData');
  const ALLOWED_EXTERNAL_PREFIX = 'https://github.com/Jimme05/poe2-price-overlay/';

  const hostAdapter: OverlayHostAdapter = {
    readClipboard: () => clipboard.readText(),
    getCursorPoint: () => screen.getCursorScreenPoint(),
    getScaleFactor: () => screen.getPrimaryDisplay().scaleFactor,
    getAppVersion: () => app.getVersion(),
    isPackaged: () => app.isPackaged,
    openExternal: (url: string) => {
      if (typeof url === 'string' && url.startsWith(ALLOWED_EXTERNAL_PREFIX)) {
        void shell.openExternal(url);
      }
    },
  };

  // Dependency wiring: Model -> Service -> Controller -> View
  const repository = new MarketRepository(dataDir);
  const lookup = new PriceLookupService();
  const ocr = new ScreenOcrService(projectRoot);
  const thaiOcr = new ThaiOcrService(ocr, dataDir);
  const tracker = new TagTrackerService(0, 450);
  const clientLog = new ClientLogService();
  const updateChecker = new UpdateCheckerService();
  controller = new OverlayController(
    repository,
    lookup,
    ocr,
    tracker,
    hostAdapter,
    clientLog,
    updateChecker,
    thaiOcr
  );

  overlayWindow = createOverlayWindow();
  trayView = new TrayView(controller);
  registerIpc(controller, overlayWindow);
  registerHotkeys(controller);

  controller.subscribe((state) => {
    trayView?.render(state);
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.webContents.send('overlay:state', state);
    }
  });

  overlayWindow.webContents.once('did-finish-load', () => {
    controller?.start();
  });
  });
}

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  trayView?.destroy();
  controller?.stop();
});
