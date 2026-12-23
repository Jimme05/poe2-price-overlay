import { app, Menu, nativeImage, Tray } from 'electron';
import type { OverlayController } from '../controllers/overlay.controller';
import type { OverlayState } from '../models/overlay.model';

function createTrayIcon(): Electron.NativeImage {
  const size = 32;
  const buf = Buffer.alloc(size * size * 4);
  const cx = (size - 1) / 2;
  const cy = (size - 1) / 2;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.hypot(dx, dy);
      const manhattan = Math.abs(dx) + Math.abs(dy);

      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;

      if (dist <= 14.5) {
        // Deep crimson orb background
        r = 153;
        g = 27;
        b = 27;
        a = 255;

        // Outer gold ring
        if (dist >= 12.2) {
          r = 245;
          g = 158;
          b = 11;
        }
        // Center gold diamond emblem
        else if (manhattan <= 6.2) {
          r = 253;
          g = 224;
          b = 71;
        } else if (manhattan <= 7.8) {
          r = 217;
          g = 119;
          b = 6;
        }
      }

      // Electron createFromBitmap uses BGRA byte order on Windows
      buf[idx] = b;
      buf[idx + 1] = g;
      buf[idx + 2] = r;
      buf[idx + 3] = a;
    }
  }

  return nativeImage.createFromBitmap(buf, { width: size, height: size });
}

export class TrayView {
  private readonly tray: Tray;
  private readonly controller: OverlayController;
  private lastMenuSignature = '';

  constructor(controller: OverlayController) {
    this.controller = controller;
    this.tray = new Tray(createTrayIcon());
    this.tray.setToolTip('PoE2 Price Overlay — กำลังทำงาน');

    // Left-click toggles the top-right HUD bar
    this.tray.on('click', () => {
      this.controller.toggleHudVisibility();
    });

    this.render(controller.getState());
  }

  render(state: OverlayState): void {
    const { settings, syncStatus, snapshot, updateInfo } = state;

    const sig = JSON.stringify({
      scan: settings.autoScanEnabled,
      hud: settings.hudVisible,
      hudPin: settings.hudPinned,
      panelPin: settings.panelPinned,
      unit: settings.unit,
      lang: settings.gameLanguage,
      onlyGame: settings.onlyWhenGameFocused,
      demo: state.demoDropOpen,
      sync: syncStatus,
      div: snapshot.rates.divineInExalted,
      hk: settings.hotkeys,
      upd: `${updateInfo.currentVersion}:${updateInfo.latestVersion}:${updateInfo.hasUpdate}`,
    });

    if (sig === this.lastMenuSignature) return;
    this.lastMenuSignature = sig;

    const ocrLabel = settings.autoScanEnabled ? 'ON' : 'OFF';
    this.tray.setToolTip(
      `PoE2 Price Overlay (OCR: ${ocrLabel} · 1D=${snapshot.rates.divineInExalted}Ex)`
    );

    const menu = Menu.buildFromTemplate([
      {
        label: `PoE2 Price Overlay v${updateInfo.currentVersion}`,
        enabled: false,
      },
      ...(updateInfo.hasUpdate && updateInfo.latestVersion
        ? [
            {
              label: `อัปเดตใหม่ v${updateInfo.latestVersion}`,
              click: () => this.controller.openUpdateRelease(),
            },
          ]
        : []),
      {
        label: `1 Div = ${snapshot.rates.divineInExalted} Ex`,
        enabled: false,
      },
      { type: 'separator' },
      {
        label: `สแกน OCR [${settings.hotkeys.toggleScan}]`,
        type: 'checkbox',
        checked: settings.autoScanEnabled,
        click: () => this.controller.toggleAutoScan(),
      },
      {
        label: `แสดง HUD [${settings.hotkeys.toggleHud}]`,
        type: 'checkbox',
        checked: settings.hudVisible,
        click: () => this.controller.toggleHudVisibility(),
      },
      {
        label: 'ล็อก Loot',
        type: 'checkbox',
        checked: settings.panelPinned,
        click: () => this.controller.togglePanelPin(),
      },
      {
        label: 'ล็อก HUD',
        type: 'checkbox',
        checked: settings.hudPinned,
        click: () => this.controller.toggleHudPin(),
      },
      {
        label: 'รีเซ็ตตำแหน่ง',
        click: () => this.controller.resetPositions(),
      },
      ...(!state.isPackaged
        ? [
            {
              label: 'สแกนเฉพาะในเกม',
              type: 'checkbox' as const,
              checked: settings.onlyWhenGameFocused,
              click: () =>
                this.controller.setOnlyWhenGameFocused(
                  !settings.onlyWhenGameFocused
                ),
            },
            {
              label: 'ทดสอบ OCR [Alt+T]',
              type: 'checkbox' as const,
              checked: state.demoDropOpen,
              click: () => this.controller.toggleDemoDrop(),
            },
          ]
        : []),
      { type: 'separator' },
      {
        label: 'หน่วยราคา',
        submenu: [
          {
            label: 'Exalted (Ex)',
            type: 'radio',
            checked: settings.unit === 'ex',
            click: () => this.controller.setUnit('ex'),
          },
          {
            label: 'Divine (Div)',
            type: 'radio',
            checked: settings.unit === 'div',
            click: () => this.controller.setUnit('div'),
          },
          {
            label: 'Chaos (c)',
            type: 'radio',
            checked: settings.unit === 'chaos',
            click: () => this.controller.setUnit('chaos'),
          },
        ],
      },
      {
        label: 'ภาษาเกม',
        submenu: [
          {
            label: 'English (เร็ว)',
            type: 'radio',
            checked: settings.gameLanguage === 'en',
            click: () => this.controller.setGameLanguage('en'),
          },
          {
            label: 'ภาษาไทย (OCR)',
            type: 'radio',
            checked: settings.gameLanguage === 'th',
            click: () => this.controller.setGameLanguage('th'),
          },
        ],
      },
      {
        label: 'ซิงค์ราคา [Alt+R]',
        click: () => void this.controller.syncMarketPrices(),
      },
      {
        label: 'เช็กอัปเดต',
        click: () => void this.controller.checkForUpdates(true),
      },
      { type: 'separator' },
      {
        label: 'ออก',
        click: () => app.quit(),
      },
    ]);

    this.tray.setContextMenu(menu);
  }

  destroy(): void {
    if (!this.tray.isDestroyed()) {
      this.tray.destroy();
    }
  }
}
