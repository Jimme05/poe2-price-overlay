import { describe, expect, it } from 'vitest';
import {
  AVAILABLE_LEAGUES,
  DEFAULT_PRICE_ITEMS,
  DEFAULT_RATES,
  DEFAULT_SETTINGS,
} from '../src/models/default-prices.data';
import type { OverlayState } from '../src/models/overlay.model';
import { formatHudStats, renderHudBar, renderToast } from '../src/views/hud-bar.view';
import { renderCurrencyUnitSvg, renderItemIcon } from '../src/views/item-icons.view';
import { renderLootPanel } from '../src/views/loot-panel.view';
import { renderMapTimerChip, renderMapTimerSection } from '../src/views/map-panel.view';

function makeState(overrides: Partial<OverlayState> = {}): OverlayState {
  return {
    settings: { ...DEFAULT_SETTINGS, hotkeys: { ...DEFAULT_SETTINGS.hotkeys } },
    availableLeagues: [...AVAILABLE_LEAGUES],
    snapshot: {
      league: DEFAULT_SETTINGS.league,
      source: 'default',
      updatedAt: new Date().toISOString(),
      items: DEFAULT_PRICE_ITEMS,
      rates: { ...DEFAULT_RATES },
    },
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
      clientLogPath: 'C:/PoE2/logs/Client.txt',
      clientLogFound: true,
    },
    mapPanelOpen: false,
    updateInfo: {
      currentVersion: '0.1.0',
      latestVersion: null,
      hasUpdate: false,
      releaseUrl: 'https://github.com/Jimme05/poe2-price-overlay/releases',
      downloadUrl: null,
      status: 'up-to-date',
    },
    syncStatus: 'synced',
    statusMessage: 'พร้อมใช้',
    isScanning: false,
    scanLatencyMs: 42,
    isGameFocused: true,
    isPackaged: false,
    activeWindowTitle: 'Path of Exile 2',
    settingsOpen: false,
    demoDropOpen: false,
    toast: null,
    ...overrides,
  };
}

describe('Unified Loot Panel & Integrated Map Timer Views', () => {
  it('collapses to header-only with integrated timer chip when ground loot is empty', () => {
    const html = renderLootPanel(makeState(), {
      historyOpen: false,
      armedAction: null,
    });
    expect(html).toContain('id="loot-panel"');
    expect(html).toContain('is-empty');
    expect(html).toContain('GROUND LOOT');
    expect(html).toContain('loot-timer-chip');
    expect(html).toContain('00:00');
    expect(html).toContain('0 ชิ้น');
    expect(html).not.toContain('loot-list');
  });

  it('renders ground loot rows, stack counts, and overflow hint', () => {
    const state = makeState({
      settings: { ...DEFAULT_SETTINGS, maxLootRows: 1 },
      groundLoot: [
        {
          itemId: 'divine-orb',
          itemName: 'Divine Orb',
          category: 'Currency',
          count: 2,
          unitExalted: 312,
          totalExalted: 624,
          formattedTotal: '624 Ex',
          secondaryTotal: '2 Div',
          tier: 'jackpot',
        },
        {
          itemId: 'chaos-orb',
          itemName: 'Chaos Orb',
          category: 'Currency',
          count: 1,
          unitExalted: 11.3,
          totalExalted: 11.3,
          formattedTotal: '11.3 Ex',
          secondaryTotal: '1c',
          tier: 'mid',
        },
      ],
    });

    const html = renderLootPanel(state, { historyOpen: false, armedAction: null });
    expect(html).not.toContain('is-empty');
    expect(html).toContain('Divine Orb');
    expect(html).toContain('×2');
    expect(html).toContain('624 Ex');
    expect(html).toContain('+ อีก 1 รายการ');
    expect(html).toContain('3 ชิ้น');
  });

  it('expands integrated map timer section with history and 2-step confirmation state', () => {
    const state = makeState({
      mapPanelOpen: true,
      mapSession: {
        currentMap: {
          id: 'm1',
          areaId: 'MapSavannah',
          mapName: 'Savannah',
          seed: '1',
          areaLevel: 81,
          startedAt: Date.now(),
          durationMs: 135_000,
          inMap: true,
          deaths: 1,
        },
        history: [
          {
            id: 'm0',
            areaId: 'MapMarrow',
            mapName: 'Marrow',
            seed: '0',
            areaLevel: 79,
            startedAt: Date.now() - 200_000,
            durationMs: 95_000,
            inMap: false,
            deaths: 0,
          },
        ],
        totalMaps: 2,
        totalDurationMs: 230_000,
        avgDurationMs: 115_000,
        mapsPerHour: 31.3,
        clientLogPath: 'C:/PoE2/logs/Client.txt',
        clientLogFound: true,
      },
    });

    const html = renderLootPanel(state, {
      historyOpen: true,
      armedAction: 'reset',
    });
    expect(html).toContain('02:15');
    expect(html).toContain('Savannah');
    expect(html).toContain('Lv.81');
    expect(html).toContain('วิ่ง');
    expect(html).toContain('ตาย 1');
    expect(html).toContain('Marrow');
    expect(html).toContain('01:35');
    expect(html).toContain('ยืนยัน?');
    expect(html).toContain('+ เริ่มใหม่');
  });

  it('hides resize handle, item hide button, and timer toggle controls when pinned', () => {
    const state = makeState({
      settings: { ...DEFAULT_SETTINGS, panelPinned: true },
      mapPanelOpen: true,
      groundLoot: [
        {
          itemId: 'chaos-orb',
          itemName: 'Chaos Orb',
          category: 'Currency',
          count: 1,
          unitExalted: 11.3,
          totalExalted: 11.3,
          formattedTotal: '11.3 Ex',
          secondaryTotal: '1c',
          tier: 'mid',
        },
      ],
    });

    const html = renderLootPanel(state, { historyOpen: true, armedAction: null });
    expect(html).toContain('is-pinned');
    expect(html).toContain('loot-timer-chip is-static');
    expect(html).not.toContain('loot-hide-btn');
    expect(html).not.toContain('loot-resize-handle');
    expect(html).not.toContain('map-drawer');
  });

  it('escapes HTML/XSS payloads in item names and map names', () => {
    const state = makeState({
      mapPanelOpen: true,
      groundLoot: [
        {
          itemId: 'xss-item',
          itemName: '<script>alert(1)</script>',
          category: 'Currency',
          count: 1,
          unitExalted: 10,
          totalExalted: 10,
          formattedTotal: '10 Ex',
          secondaryTotal: '1c',
          tier: 'mid',
        },
      ],
      mapSession: {
        currentMap: {
          id: 'm1',
          areaId: 'MapX',
          mapName: '<img src=x onerror=alert(1)>',
          seed: '1',
          areaLevel: 80,
          startedAt: Date.now(),
          durationMs: 3661_000,
          inMap: false,
          deaths: 0,
        },
        history: [],
        totalMaps: 1,
        totalDurationMs: 3661_000,
        avgDurationMs: 3661_000,
        mapsPerHour: 1,
        clientLogPath: null,
        clientLogFound: false,
      },
    });

    const html = renderLootPanel(state, { historyOpen: false, armedAction: null });
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('1:01:01');
  });

  it('returns empty string when both OCR and mapPanelOpen are off', () => {
    const state = makeState({
      settings: { ...DEFAULT_SETTINGS, autoScanEnabled: false },
      mapPanelOpen: false,
    });
    expect(renderLootPanel(state, { historyOpen: false, armedAction: null })).toBe('');
    expect(renderMapTimerSection(state, { historyOpen: false, armedAction: null })).toBe('');
    expect(renderMapTimerChip(state)).toContain('00:00');
  });
});

describe('HUD Bar, Toast, and Icon Security Views', () => {
  it('hides dev-only demo controls and game-only checkbox in packaged production mode', () => {
    const devHtml = renderHudBar(
      makeState({ isPackaged: false, settingsOpen: true, demoDropOpen: true }),
      'general',
      'Currency',
      'jackpot'
    );
    expect(devHtml).toContain('data-action="toggle-demo"');
    expect(devHtml).toContain('demo-drop-box');
    expect(devHtml).toContain('data-action="set-only-game"');

    const prodHtml = renderHudBar(
      makeState({ isPackaged: true, settingsOpen: true, demoDropOpen: true }),
      'general',
      'Currency',
      'jackpot'
    );
    expect(prodHtml).not.toContain('data-action="toggle-demo"');
    expect(prodHtml).not.toContain('demo-drop-box');
    expect(prodHtml).not.toContain('data-action="set-only-game"');
  });

  it('renders update button when a newer version is available', () => {
    const html = renderHudBar(
      makeState({
        updateInfo: {
          currentVersion: '0.1.0',
          latestVersion: '0.2.0',
          hasUpdate: true,
          releaseUrl: 'https://github.com/Jimme05/poe2-price-overlay/releases',
          downloadUrl: null,
          status: 'available',
        },
      }),
      'general',
      'Currency',
      'jackpot'
    );
    expect(html).toContain('data-action="open-update"');
    expect(html).toContain('อัปเดต v0.2.0');
  });

  it('formats HUD stats and escapes toast messages', () => {
    const stats = formatHudStats(makeState({ scanLatencyMs: 38 }));
    expect(stats).toContain('1D=312Ex');
    expect(stats).toContain('38ms');

    const toastHtml = renderToast(
      makeState({ toast: { id: 1, type: 'success', message: '<b>Synced</b>' } })
    );
    expect(toastHtml).toContain('toast-success');
    expect(toastHtml).toContain('&lt;b&gt;Synced&lt;/b&gt;');
  });

  it('enforces icon URL allowlist and renders fallback SVGs safely', () => {
    const safeNinja = renderItemIcon(
      'divine-orb',
      'Currency',
      'https://assets.poe.ninja/poe2/items/divine.png'
    );
    expect(safeNinja).toContain('<img class="item-icon-img"');

    const safeCdn = renderItemIcon(
      'chaos-orb',
      'Currency',
      'https://web.poecdn.com/image/chaos.png'
    );
    expect(safeCdn).toContain('<img class="item-icon-img"');

    const blockedEvil = renderItemIcon(
      'divine-orb',
      'Currency',
      'https://evil.example.com/tracker.png'
    );
    expect(blockedEvil).not.toContain('<img');
    expect(blockedEvil).toContain('<svg');

    const blockedJs = renderItemIcon('divine-orb', 'Currency', 'javascript:alert(1)');
    expect(blockedJs).not.toContain('<img');

    expect(renderCurrencyUnitSvg('div')).toContain('<svg');
    expect(renderCurrencyUnitSvg('chaos')).toContain('<svg');
    expect(renderCurrencyUnitSvg('ex')).toContain('<svg');
  });
});
