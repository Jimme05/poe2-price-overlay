import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  OverlayController,
  type OverlayHostAdapter,
} from '../src/controllers/overlay.controller';
import { DEFAULT_PRICE_ITEMS, DEFAULT_RATES } from '../src/models/default-prices.data';
import { MarketRepository } from '../src/models/market.repository';
import type { OcrFrameResult } from '../src/models/overlay.model';
import { PriceLookupService } from '../src/services/price-lookup.service';
import type { ScreenOcrService } from '../src/services/screen-ocr.service';
import { TagTrackerService } from '../src/services/tag-tracker.service';

const tempDirs: string[] = [];

function createTestHarness(frameBoxes: OcrFrameResult['boxes'] = []) {
  const dir = mkdtempSync(join(tmpdir(), 'poe2-ov-test-'));
  tempDirs.push(dir);

  const repository = new MarketRepository(dir);
  const lookup = new PriceLookupService();
  const ocrMock = {
    start: vi.fn().mockResolvedValue(undefined),
    stop: vi.fn(),
    captureFrame: vi.fn().mockResolvedValue({
      windowTitle: 'Path of Exile 2',
      processName: 'PathOfExileSteam',
      boxes: frameBoxes,
      latencyMs: 32,
    } satisfies OcrFrameResult),
  } as unknown as ScreenOcrService;

  const tracker = new TagTrackerService(0, 450);
  const host: OverlayHostAdapter = {
    readClipboard: () => '',
    getCursorPoint: () => ({ x: 500, y: 500 }),
    getScaleFactor: () => 1,
  };

  const controller = new OverlayController(
    repository,
    lookup,
    ocrMock,
    tracker,
    host
  );

  return { controller, repository, ocrMock, dir };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('OverlayController full functional audit', () => {
  it('always reveals HUD on startup even if previously hidden', () => {
    const { controller, repository } = createTestHarness();
    controller.toggleHudVisibility();
    expect(controller.getState().settings.hudVisible).toBe(false);

    // Simulate reopening the app with the same saved settings file
    const reopened = new OverlayController(
      repository,
      new PriceLookupService(),
      {
        start: vi.fn(),
        stop: vi.fn(),
        captureFrame: vi.fn(),
      } as unknown as ScreenOcrService,
      new TagTrackerService(0, 450),
      {
        readClipboard: () => '',
        getCursorPoint: () => ({ x: 0, y: 0 }),
        getScaleFactor: () => 1,
      }
    );
    expect(reopened.getState().settings.hudVisible).toBe(true);
  });

  it('excludes OCR boxes inside own UI excludeRects and summarizes ground loot', async () => {
    const { controller } = createTestHarness([
      // Inside excluded Loot Panel region -> must be ignored
      { text: 'Mirror of Kalandra', x: 1620, y: 120, width: 140, height: 22 },
      // Real ground drops
      { text: '2x Divine Orb', x: 400, y: 300, width: 130, height: 24 },
      { text: '5x Chaos Orb', x: 420, y: 350, width: 120, height: 22 },
    ]);

    controller.setExcludeRects([{ x: 1600, y: 60, width: 316, height: 350 }]);
    await controller.runSingleOcrScan();

    const state = controller.getState();
    expect(state.groundLoot).toHaveLength(2);
    expect(state.groundLoot[0].itemId).toBe('divine-orb');
    expect(state.groundLoot[0].count).toBe(2);
    expect(state.groundLoot[1].itemId).toBe('chaos-orb');
    expect(state.groundLoot[1].count).toBe(5);
  });

  it('reformats groundLoot immediately on unit switch (Ex -> Div -> Chaos)', async () => {
    const { controller } = createTestHarness([
      { text: 'Divine Orb', x: 400, y: 300, width: 120, height: 24 },
    ]);
    await controller.runSingleOcrScan();
    expect(controller.getState().groundLoot[0].formattedTotal).toBe('312 Ex');

    controller.setUnit('div');
    expect(controller.getState().groundLoot[0].formattedTotal).toBe('1 Div');

    controller.setUnit('chaos');
    expect(controller.getState().groundLoot[0].formattedTotal).toBe('27.6c');
  });

  it('handles Pin locks, custom positions, resizing, and resetPositions', () => {
    const { controller } = createTestHarness();

    controller.setHudPosition(120, 40);
    controller.setPanelPosition(900, 120);
    controller.setPanelSize(420, 500);
    controller.toggleHudPin();
    controller.togglePanelPin();

    let s = controller.getState().settings;
    expect(s.hudX).toBe(120);
    expect(s.hudY).toBe(40);
    expect(s.panelX).toBe(900);
    expect(s.panelY).toBe(120);
    expect(s.panelWidth).toBe(420);
    expect(s.panelHeight).toBe(500);
    expect(s.hudPinned).toBe(true);
    expect(s.panelPinned).toBe(true);

    controller.resetPositions();
    s = controller.getState().settings;
    expect(s.hudX).toBeNull();
    expect(s.panelX).toBeNull();
    expect(s.panelWidth).toBeNull();
    expect(s.hudPinned).toBe(false);
    expect(s.panelPinned).toBe(false);
  });

  it('handles content category group visibility, per-item hiding, and clearHiddenItems', async () => {
    const { controller } = createTestHarness([
      { text: 'Divine Orb', x: 300, y: 200, width: 110, height: 24 },
      { text: 'Soul Core of Azcapa', x: 300, y: 240, width: 150, height: 22 },
      { text: 'Chaos Orb', x: 300, y: 280, width: 100, height: 22 },
    ]);

    controller.setCategoriesVisibility(['SoulCores'], false);
    controller.toggleItemHidden('chaos-orb');
    await controller.runSingleOcrScan();

    expect(controller.getState().groundLoot.map((e) => e.itemId)).toEqual([
      'divine-orb',
    ]);

    controller.clearHiddenItems();
    await controller.runSingleOcrScan();
    expect(controller.getState().groundLoot).toHaveLength(3);
  });

  it('updates UI appearance, hotkeys, and market sync toast states', async () => {
    const { controller, repository } = createTestHarness();

    controller.setUiOpacity(0.75);
    controller.setIdleOpacity(0.25);
    controller.setUiScale(1.15);
    controller.setBorderWidth(2);
    controller.setMaxLootRows(5);
    controller.setHotkey('toggleScan', 'F2');

    const s = controller.getState().settings;
    expect(s.uiOpacity).toBe(0.75);
    expect(s.idleOpacity).toBe(0.25);
    expect(s.uiScale).toBe(1.15);
    expect(s.borderWidthPx).toBe(2);
    expect(s.maxLootRows).toBe(5);
    expect(s.hotkeys.toggleScan).toBe('F2');

    controller.resetHotkeys();
    expect(controller.getState().settings.hotkeys.toggleScan).toBe('Alt+S');

    // Mock live sync success
    vi.spyOn(repository, 'fetchLiveMarket').mockResolvedValueOnce({
      league: 'Conquerors of Wraeclast',
      source: 'poe.ninja',
      updatedAt: new Date().toISOString(),
      items: DEFAULT_PRICE_ITEMS,
      rates: DEFAULT_RATES,
    });
    await controller.syncMarketPrices();
    expect(controller.getState().syncStatus).toBe('synced');
    expect(controller.getState().toast?.type).toBe('success');

    // Mock offline fallback
    vi.spyOn(repository, 'fetchLiveMarket').mockRejectedValueOnce(
      new Error('offline')
    );
    await controller.syncMarketPrices();
    expect(controller.getState().syncStatus).toBe('fallback');
    expect(controller.getState().toast?.type).toBe('warning');
  });

  it('forces game-only OCR when running in packaged production mode', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'poe2-packaged-test-'));
    tempDirs.push(dir);
    const captureFrame = vi.fn().mockResolvedValue({
      windowTitle: 'Google Chrome',
      processName: 'chrome',
      boxes: [{ text: 'Divine Orb', x: 300, y: 200, width: 110, height: 22 }],
      latencyMs: 12,
    });

    const controller = new OverlayController(
      new MarketRepository(dir),
      new PriceLookupService(),
      {
        start: vi.fn().mockResolvedValue(undefined),
        stop: vi.fn(),
        captureFrame,
      } as unknown as ScreenOcrService,
      new TagTrackerService(0, 450),
      {
        readClipboard: () => '',
        getCursorPoint: () => ({ x: 0, y: 0 }),
        getScaleFactor: () => 1,
        isPackaged: () => true,
      }
    );

    controller.setOnlyWhenGameFocused(false);
    await controller.runSingleOcrScan();

    expect(captureFrame).toHaveBeenCalledWith(true);
    expect(controller.getState().isPackaged).toBe(true);
    expect(controller.getState().groundLoot).toHaveLength(0);
  });
});
