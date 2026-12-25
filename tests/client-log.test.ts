import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OverlayController } from '../src/controllers/overlay.controller';
import { MarketRepository } from '../src/models/market.repository';
import {
  formatAreaIdFallback,
  isTownOrHideoutArea,
  parseClientLogLine,
} from '../src/services/client-log.service';
import { PriceLookupService } from '../src/services/price-lookup.service';
import type { ScreenOcrService } from '../src/services/screen-ocr.service';
import { TagTrackerService } from '../src/services/tag-tracker.service';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const d = tempDirs.pop();
    if (d) rmSync(d, { recursive: true, force: true });
  }
});

describe('ClientLogService parser', () => {
  it('parses PoE2 area generation, loading screen, and death lines accurately', () => {
    const mapLine =
      '2025/12/24 15:07:17 446864828 2caa22d9 [DEBUG Client 14096] Generating level 79 area "MapMarrow" with seed 457594720';
    const parsedMap = parseClientLogLine(mapLine);
    expect(parsedMap).toEqual({
      type: 'area',
      areaId: 'MapMarrow',
      seed: '457594720',
      areaLevel: 79,
      isTownOrHideout: false,
    });

    const hideoutLine =
      '2025/12/24 14:58:42 446349093 2caa22d9 [DEBUG Client 14096] Generating level 65 area "HideoutShrine" with seed 1';
    const parsedHideout = parseClientLogLine(hideoutLine);
    expect(parsedHideout?.type).toBe('area');
    if (parsedHideout?.type === 'area') {
      expect(parsedHideout.isTownOrHideout).toBe(true);
    }

    const loadLine =
      '2026/10/16 10:20:29 91681281 4cba6a94 [INFO Client 43956] [LOADING SCREEN] (Jungle Ruins) Duration = 1.99336 seconds';
    expect(parseClientLogLine(loadLine)).toEqual({
      type: 'area_name',
      name: 'Jungle Ruins',
    });

    const deathLine =
      '2025/12/24 15:08:25 446932515 3ef232c2 [INFO Client 14096] : ExileHero has been slain.';
    expect(parseClientLogLine(deathLine)).toEqual({
      type: 'death',
      characterName: 'ExileHero',
    });

    expect(isTownOrHideoutArea('G3_town')).toBe(true);
    expect(isTownOrHideoutArea('MapMarrow')).toBe(false);
  });
});

describe('Map Timer session tracking', () => {
  it('tracks map runs, deaths, Hideout pause/resume on same seed, and history archiving', () => {
    const dir = mkdtempSync(join(tmpdir(), 'poe2-map-timer-test-'));
    tempDirs.push(dir);

    const controller = new OverlayController(
      new MarketRepository(dir),
      new PriceLookupService(),
      {
        start: vi.fn().mockResolvedValue(undefined),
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

    // 1. Enter Map 1 + record 1 death
    controller.handleClientLogEvent({
      type: 'area',
      areaId: 'MapMarrow',
      seed: '111',
      areaLevel: 79,
      isTownOrHideout: false,
    });
    controller.handleClientLogEvent({ type: 'death', characterName: 'ExileHero' });

    expect(controller.getState().mapSession.currentMap?.mapName).toBe('Marrow');
    expect(controller.getState().mapSession.currentMap?.deaths).toBe(1);
    expect(controller.getState().mapSession.currentMap?.inMap).toBe(true);

    // 2. Portal to Hideout -> pauses, does NOT archive
    controller.handleClientLogEvent({
      type: 'area',
      areaId: 'HideoutShrine',
      seed: '1',
      areaLevel: 65,
      isTownOrHideout: true,
    });
    expect(controller.getState().mapSession.currentMap?.inMap).toBe(false);
    expect(controller.getState().mapSession.history).toHaveLength(0);

    // 3. Re-enter SAME portal (seed 111) -> resumes same map
    controller.handleClientLogEvent({
      type: 'area',
      areaId: 'MapMarrow',
      seed: '111',
      areaLevel: 79,
      isTownOrHideout: false,
    });
    expect(controller.getState().mapSession.currentMap?.inMap).toBe(true);
    expect(controller.getState().mapSession.totalMaps).toBe(1);

    // 4. Enter NEW map (seed 222) -> archives Map 1 into history
    controller.handleClientLogEvent({
      type: 'area',
      areaId: 'MapSandspit',
      seed: '222',
      areaLevel: 81,
      isTownOrHideout: false,
    });
    expect(controller.getState().mapSession.totalMaps).toBe(2);
    expect(controller.getState().mapSession.history).toHaveLength(1);
    expect(controller.getState().mapSession.history[0].mapName).toBe('Marrow');
    expect(controller.getState().mapSession.history[0].deaths).toBe(1);
  });

  it.each([
    ['HideoutShrine', true],
    ['G1_town', true],
    ['G2_town', true],
    ['G3_town', true],
    ['ZigguratRefuge', true],
    ['ClearfellEncampment', true],
    ['MapSavannah', false],
    ['MapBloodwood', false],
    ['EndgameCitadel', false],
  ])('isTownOrHideoutArea("%s") -> %s', (areaId, expected) => {
    expect(isTownOrHideoutArea(areaId)).toBe(expected);
  });

  it('parses Thai death line, ignores irrelevant log lines, and formats area fallback IDs', () => {
    const thaiDeath =
      '2025/12/24 15:08:25 446932515 3ef232c2 [INFO Client 14096] : นักรบไทย ถูกสังหารแล้ว';
    expect(parseClientLogLine(thaiDeath)).toEqual({
      type: 'death',
      characterName: 'นักรบไทย',
    });

    expect(parseClientLogLine('')).toBeNull();
    expect(parseClientLogLine('[INFO Client 123] Connected to server')).toBeNull();

    expect(formatAreaIdFallback('MapJungleRuins')).toBe('Jungle Ruins');
    expect(formatAreaIdFallback('Map_Sandspit')).toBe('Sandspit');
  });

  it('caps map history at 50 entries and updates current map display name on area_name event', () => {
    const dir = mkdtempSync(join(tmpdir(), 'poe2-map-cap-test-'));
    tempDirs.push(dir);
    const controller = new OverlayController(
      new MarketRepository(dir),
      new PriceLookupService(),
      {
        start: vi.fn().mockResolvedValue(undefined),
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

    for (let i = 1; i <= 55; i++) {
      controller.handleClientLogEvent({
        type: 'area',
        areaId: `MapRun${i}`,
        seed: String(i),
        areaLevel: 80,
        isTownOrHideout: false,
      });
    }
    controller.handleClientLogEvent({ type: 'area_name', name: 'Savannah' });
    expect(controller.getState().mapSession.currentMap?.mapName).toBe('Savannah');
    expect(controller.getState().mapSession.history).toHaveLength(50);
  });
});
