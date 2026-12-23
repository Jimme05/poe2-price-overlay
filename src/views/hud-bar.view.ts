import {
  ALL_CONTENT_CATEGORIES,
  POE_NINJA_CATEGORY_GROUPS,
} from '../models/default-prices.data';
import type {
  CurrencyUnit,
  ExchangeRates,
  OverlayHotkeys,
  OverlayState,
} from '../models/overlay.model';
import { renderCurrencyUnitSvg, renderItemIcon } from './item-icons.view';

export type SettingsTab = 'general' | 'filters' | 'ui';
export type DemoCaseId = 'jackpot' | 'stacks' | 'duplicates' | 'contents' | 'low' | 'thai';

function formatNum(value: number): string {
  if (!Number.isFinite(value)) return '0';
  if (value >= 1000) return Math.round(value).toLocaleString('en-US');
  if (value >= 100) return Math.round(value).toString();
  if (value >= 10) return Number(value.toFixed(1)).toString();
  return Number(value.toFixed(2)).toString();
}

function formatUnitPrice(
  exaltedValue: number,
  unit: CurrencyUnit,
  rates: ExchangeRates
): string {
  if (unit === 'div') {
    const divRate = rates.divineInExalted > 0 ? rates.divineInExalted : 312;
    return `${formatNum(exaltedValue / divRate)} Div`;
  }
  if (unit === 'chaos') {
    const chaosRate = rates.chaosInExalted > 0 ? rates.chaosInExalted : 11.3;
    return `${formatNum(exaltedValue / chaosRate)}c`;
  }
  return `${formatNum(exaltedValue)} Ex`;
}

const PIN_SVG = `
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M12 17v5"/>
    <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>
  </svg>
`;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function formatHudStats(state: OverlayState): string {
  const { snapshot, groundLoot, scanLatencyMs, settings } = state;
  const count = groundLoot.reduce((sum, item) => sum + item.count, 0);
  const rateText =
    settings.unit === 'chaos'
      ? `1D=${formatUnitPrice(snapshot.rates.divineInExalted, 'chaos', snapshot.rates)}`
      : `1D=${formatNum(snapshot.rates.divineInExalted)}Ex`;
  return `${rateText} · ${count} ชิ้น${scanLatencyMs > 0 ? ` · ${scanLatencyMs}ms` : ''}`;
}

export function renderToast(state: OverlayState): string {
  if (!state.toast) return '';
  return `
    <div class="overlay-toast toast-${state.toast.type}">
      <span class="toast-dot"></span>
      <span>${escapeHtml(state.toast.message)}</span>
    </div>
  `;
}

function renderDemoDropBox(demoCase: DemoCaseId): string {
  const cases: Array<{ id: DemoCaseId; label: string }> = [
    { id: 'jackpot', label: 'Jackpot' },
    { id: 'stacks', label: 'Stack' },
    { id: 'duplicates', label: 'ซ้ำ & ข้างกัน' },
    { id: 'contents', label: 'หลายคอนเทนต์' },
    { id: 'low', label: 'ราคาเล็ก' },
    { id: 'thai', label: 'ไทย' },
  ];

  const tabsHtml = cases
    .map(
      (c) => `
      <button
        type="button"
        class="pill-btn ${demoCase === c.id ? 'is-active' : ''}"
        data-action="set-demo-case"
        data-case="${c.id}"
      >${c.label}</button>
    `
    )
    .join('');

  let platesHtml = '';
  if (demoCase === 'stacks') {
    platesHtml = `
      <div class="demo-plate demo-jackpot">2x Divine Orb</div>
      <div class="demo-plate demo-mid">5x Chaos Orb</div>
      <div class="demo-plate demo-low">10x Exalted Orb</div>
      <div class="demo-plate demo-low">3x Vaal Orb</div>
      <div class="demo-plate demo-mid">2x Soul Core of Azcapa</div>
    `;
  } else if (demoCase === 'duplicates') {
    platesHtml = `
      <div class="demo-row-split">
        <div class="demo-plate demo-mid">Chaos Orb</div>
        <div class="demo-plate demo-low">Exalted Orb</div>
      </div>
      <div class="demo-row-split">
        <div class="demo-plate demo-mid">Chaos Orb</div>
        <div class="demo-plate demo-low">Vaal Orb</div>
      </div>
      <div class="demo-row-split">
        <div class="demo-plate demo-mid">Chaos Orb</div>
        <div class="demo-plate demo-low">Exalted Orb</div>
      </div>
      <div class="demo-plate demo-low">Vaal Orb</div>
    `;
  } else if (demoCase === 'contents') {
    platesHtml = `
      <div class="demo-plate demo-jackpot">Distilled Isolation</div>
      <div class="demo-plate demo-jackpot">Omen of Whittling</div>
      <div class="demo-plate demo-high">Greater Essence of Haste</div>
      <div class="demo-plate demo-mid">Soul Core of Azcapa</div>
      <div class="demo-plate demo-low">Iron Rune</div>
      <div class="demo-plate demo-low">Flesh Catalyst</div>
    `;
  } else if (demoCase === 'low') {
    platesHtml = `
      <div class="demo-plate demo-low">Regal Orb</div>
      <div class="demo-plate demo-low">Artificer's Orb</div>
      <div class="demo-plate demo-low">Lesser Jeweller's Orb</div>
      <div class="demo-plate demo-low">Blacksmith's Whetstone</div>
      <div class="demo-plate demo-low">Armourer's Scrap</div>
      <div class="demo-plate demo-low">Orb of Transmutation</div>
    `;
  } else if (demoCase === 'thai') {
    platesHtml = `
      <div class="demo-plate demo-jackpot">Divine Orb</div>
      <div class="demo-plate demo-high">ลางบอกเหตุคัดกรอง</div>
      <div class="demo-plate demo-mid">แกนวิญญาณแห่งแอซคาพา</div>
      <div class="demo-plate demo-mid">2x อักขระช่ำชองชั้นสูง</div>
      <div class="demo-plate demo-low">Chaos Orb</div>
    `;
  } else {
    platesHtml = `
      <div class="demo-plate demo-jackpot">Mirror of Kalandra</div>
      <div class="demo-plate demo-jackpot">Divine Orb</div>
      <div class="demo-plate demo-high">An Audience with the King</div>
      <div class="demo-plate demo-mid">Chaos Orb</div>
      <div class="demo-plate demo-mid">Soul Core of Azcapa</div>
    `;
  }

  return `
    <div class="demo-drop-box" id="demo-drop-box" data-interactive="true">
      <div class="demo-drop-header" data-drag-target="demo" title="ลากเพื่อย้าย">
        <div class="demo-drop-title">⋮⋮ ทดสอบ OCR</div>
        <button type="button" class="hud-btn" data-action="toggle-demo">ปิด</button>
      </div>
      <div class="pill-group demo-case-tabs">${tabsHtml}</div>
      ${platesHtml}
    </div>
  `;
}

export function renderHudBar(
  state: OverlayState,
  activeSettingsTab: SettingsTab,
  filterCategoryView: string,
  demoCase: DemoCaseId
): string {
  const { settings, syncStatus, settingsOpen, demoDropOpen } = state;

  if (!settings.hudVisible) {
    return !state.isPackaged && demoDropOpen ? renderDemoDropBox(demoCase) : '';
  }

  const unitLabel =
    settings.unit === 'div' ? 'Div' : settings.unit === 'chaos' ? 'Chaos' : 'Ex';

  const settingsPopoverHtml = settingsOpen
    ? renderSettingsPopover(state, activeSettingsTab, filterCategoryView)
    : '';

  const demoPanelHtml =
    !state.isPackaged && demoDropOpen ? renderDemoDropBox(demoCase) : '';

  const hudPosStyle =
    settings.hudX !== null && settings.hudY !== null
      ? `style="left:${settings.hudX}px; top:${settings.hudY}px; right:auto; transform-origin:top left;"`
      : '';

  return `
    <div class="hud-bar ${settingsOpen ? 'is-awake' : ''}" id="hud-bar" ${hudPosStyle} data-interactive="true">
      <span
        class="drag-handle ${settings.hudPinned ? 'is-locked' : ''}"
        ${settings.hudPinned ? 'title="ล็อกอยู่"' : 'data-drag-target="hud" title="ลากเพื่อย้าย"'}
      >⋮⋮</span>
      <button
        type="button"
        class="pin-icon-btn ${settings.hudPinned ? 'is-pinned' : ''}"
        data-action="toggle-hud-pin"
        title="${settings.hudPinned ? 'ปลดล็อก HUD' : 'ล็อก HUD'}"
      >${PIN_SVG}</button>

      <span class="hud-divider"></span>
      <span class="hud-dot ${syncStatus === 'syncing' ? 'syncing' : settings.autoScanEnabled ? 'active' : ''}"></span>
      <span class="hud-brand">POE2</span>
      <span class="hud-label" id="hud-live-stats">${escapeHtml(formatHudStats(state))}</span>

      <button type="button" class="hud-btn ${settings.autoScanEnabled ? 'is-on' : ''}" data-action="toggle-scan" title="สแกน OCR (${escapeHtml(settings.hotkeys.toggleScan)})">
        OCR: ${settings.autoScanEnabled ? 'ON' : 'OFF'}
      </button>

      <button type="button" class="hud-btn hud-unit-btn" data-action="cycle-unit" title="หน่วยราคา (${escapeHtml(settings.hotkeys.cycleUnit)})">
        ${renderCurrencyUnitSvg(settings.unit, 13)}
        <span>${escapeHtml(unitLabel)}</span>
      </button>

      <button type="button" class="hud-btn ${state.mapPanelOpen ? 'is-on' : ''}" data-action="toggle-map-panel" title="จับเวลาแมพ">
        จับเวลา
      </button>

      ${
        state.isPackaged
          ? ''
          : `<button type="button" class="hud-btn ${demoDropOpen ? 'is-on' : ''}" data-action="toggle-demo" title="ทดสอบ OCR (Alt+T)">ทดสอบ</button>`
      }

      <button type="button" class="hud-btn ${settingsOpen ? 'is-on' : ''}" data-action="toggle-settings" title="ตั้งค่า">
        ตั้งค่า
      </button>

      <button type="button" class="hud-btn" data-action="sync-now" title="ซิงค์ราคา (${escapeHtml(settings.hotkeys.syncNow)})">
        ${syncStatus === 'syncing' ? 'ซิงค์...' : 'ซิงค์'}
      </button>

      ${
        state.updateInfo.hasUpdate && state.updateInfo.latestVersion
          ? `<button type="button" class="hud-btn is-on" data-action="open-update" title="ดาวน์โหลด v${escapeHtml(state.updateInfo.latestVersion)}">อัปเดต v${escapeHtml(state.updateInfo.latestVersion)}</button>`
          : ''
      }

      <button type="button" class="hud-btn" data-action="toggle-hud" title="ซ่อน HUD (${escapeHtml(settings.hotkeys.toggleHud)})">
        ซ่อน
      </button>

      <button type="button" class="hud-btn hud-btn-danger" data-action="quit" title="ออก">
        ×
      </button>
    </div>
    ${settingsPopoverHtml}
    ${demoPanelHtml}
  `;
}

function renderSettingsPopover(
  state: OverlayState,
  tab: SettingsTab,
  filterCategoryView: string
): string {
  const { settings, snapshot } = state;

  const tabsHtml = `
    <div class="settings-header">
      <span class="settings-title">ตั้งค่า</span>
      <button type="button" class="hud-btn hud-btn-danger" data-action="toggle-settings" title="ปิด">×</button>
    </div>
    <div class="settings-tabs">
      <button type="button" class="settings-tab-btn ${tab === 'general' ? 'is-active' : ''}" data-action="set-settings-tab" data-tab="general">
        ทั่วไป
      </button>
      <button type="button" class="settings-tab-btn ${tab === 'filters' ? 'is-active' : ''}" data-action="set-settings-tab" data-tab="filters">
        ตัวกรอง
      </button>
      <button type="button" class="settings-tab-btn ${tab === 'ui' ? 'is-active' : ''}" data-action="set-settings-tab" data-tab="ui">
        หน้าตา UI
      </button>
    </div>
  `;

  if (tab === 'filters') {
    const hiddenCatSet = new Set(settings.hiddenCategories);
    const hiddenIdSet = new Set(settings.hiddenItemIds);

    const countByCat = new Map<string, number>();
    for (const item of snapshot.items) {
      countByCat.set(item.category, (countByCat.get(item.category) ?? 0) + 1);
    }

    const groupsHtml = POE_NINJA_CATEGORY_GROUPS.map((group) => {
      const allHidden = group.categories.every((c) => hiddenCatSet.has(c.id));
      const pills = group.categories
        .map((c) => {
          const isHidden = hiddenCatSet.has(c.id);
          const count = countByCat.get(c.id) ?? 0;
          return `
            <button
              type="button"
              class="pill-btn ${isHidden ? 'is-hidden-cat' : 'is-active'}"
              data-action="toggle-category"
              data-category="${escapeHtml(c.id)}"
              title="${isHidden ? 'คลิกเพื่อเปิดแสดงหมวดนี้' : 'คลิกเพื่อซ่อนหมวดนี้'}"
            >${escapeHtml(c.label)} <span class="pill-count">${count}</span></button>
          `;
        })
        .join('');

      return `
        <div class="filter-group-box">
          <div class="filter-group-head">
            <span class="filter-group-title">${escapeHtml(group.label)}</span>
            <button
              type="button"
              class="filter-group-toggle"
              data-action="toggle-group"
              data-group-id="${group.id}"
            >${allHidden ? 'เปิดทั้งกลุ่ม' : 'ซ่อนทั้งกลุ่ม'}</button>
          </div>
          <div class="pill-group">${pills}</div>
        </div>
      `;
    }).join('');

    const itemViews = [
      { id: 'hidden', label: `ที่ซ่อน (${settings.hiddenItemIds.length})` },
      ...ALL_CONTENT_CATEGORIES.map((c) => ({ id: c.id, label: c.label })),
    ];

    const filteredItems = snapshot.items
      .filter((item) =>
        filterCategoryView === 'hidden'
          ? hiddenIdSet.has(item.id)
          : item.category === filterCategoryView
      )
      .sort((a, b) => b.exaltedValue - a.exaltedValue)
      .slice(0, 50);

    const itemRowsHtml =
      filteredItems.length === 0
        ? `<div class="loot-more-hint">${filterCategoryView === 'hidden' ? 'ยังไม่มีไอเทมที่ถูกซ่อนไว้' : 'ไม่พบรายการในหมวดนี้'}</div>`
        : filteredItems
            .map((item) => {
              const isHidden = hiddenIdSet.has(item.id);
              const priceLabel = formatUnitPrice(
                item.exaltedValue,
                settings.unit,
                snapshot.rates
              );
              return `
                <div class="filter-item-row ${isHidden ? 'is-hidden-item' : ''}">
                  <div class="filter-item-left">
                    ${renderItemIcon(item.id, item.category, item.iconUrl, 18)}
                    <span class="filter-item-name">${escapeHtml(item.name)}</span>
                  </div>
                  <div class="filter-item-meta">
                    <span>${escapeHtml(priceLabel)}</span>
                    <button
                      type="button"
                      class="pill-btn ${isHidden ? '' : 'is-active'}"
                      data-action="toggle-item-hidden"
                      data-item-id="${escapeHtml(item.id)}"
                    >${isHidden ? 'ซ่อนอยู่' : 'แสดง'}</button>
                  </div>
                </div>
              `;
            })
            .join('');

    return `
      <div class="settings-popover settings-popover-wide" id="settings-popover" data-interactive="true">
        ${tabsHtml}

        <div class="filter-groups-scroll">
          ${groupsHtml}
        </div>

        <div class="settings-block">
          <span class="settings-label">รายไอเทม</span>
          <div class="filter-view-strip">
            ${itemViews
              .map(
                (v) => `
              <button
                type="button"
                class="pill-btn ${filterCategoryView === v.id ? 'is-active' : ''}"
                data-action="set-filter-view"
                data-view="${escapeHtml(v.id)}"
              >${escapeHtml(v.label)}</button>
            `
              )
              .join('')}
          </div>
          <div class="filter-item-list">
            ${itemRowsHtml}
          </div>
        </div>

        <div class="settings-actions-row">
          <span class="settings-label">ซ่อน ${settings.hiddenCategories.length} หมวด · ${settings.hiddenItemIds.length} ชิ้น</span>
          <button type="button" class="hud-btn" data-action="clear-hidden-items">แสดงทั้งหมด</button>
        </div>
      </div>
    `;
  }

  if (tab === 'ui') {
    const opacityOptions = [
      { v: 0.6, label: '60%' },
      { v: 0.75, label: '75%' },
      { v: 0.92, label: '92%' },
      { v: 1, label: '100%' },
    ];
    const idleOptions = [
      { v: 0.25, label: '25%' },
      { v: 0.4, label: '40%' },
      { v: 0.65, label: '65%' },
      { v: 1, label: 'ไม่จาง' },
    ];
    const scaleOptions = [
      { v: 0.85, label: '0.85x' },
      { v: 1, label: '1.0x' },
      { v: 1.15, label: '1.15x' },
    ];
    const borderOptions = [
      { v: 1, label: '1px' },
      { v: 1.5, label: '1.5px' },
      { v: 2, label: '2px' },
    ];
    const rowOptions = [
      { v: 5, label: '5 ชิ้น' },
      { v: 8, label: '8 ชิ้น' },
      { v: 12, label: '12 ชิ้น' },
      { v: 0, label: 'ทั้งหมด' },
    ];

    return `
      <div class="settings-popover" id="settings-popover" data-interactive="true">
        ${tabsHtml}

        <div class="settings-block">
          <span class="settings-label">ความทึบ</span>
          <div class="pill-group">
            ${opacityOptions
              .map(
                (o) => `
              <button type="button" class="pill-btn ${Math.abs(settings.uiOpacity - o.v) < 0.04 ? 'is-active' : ''}" data-action="set-opacity" data-value="${o.v}">${o.label}</button>
            `
              )
              .join('')}
          </div>
        </div>

        <div class="settings-block">
          <span class="settings-label">ความจางเมื่อไม่ชี้</span>
          <div class="pill-group">
            ${idleOptions
              .map(
                (o) => `
              <button type="button" class="pill-btn ${Math.abs(settings.idleOpacity - o.v) < 0.05 ? 'is-active' : ''}" data-action="set-idle-opacity" data-value="${o.v}">${o.label}</button>
            `
              )
              .join('')}
          </div>
        </div>

        <div class="settings-block">
          <span class="settings-label">ขนาด UI</span>
          <div class="pill-group">
            ${scaleOptions
              .map(
                (o) => `
              <button type="button" class="pill-btn ${Math.abs(settings.uiScale - o.v) < 0.04 ? 'is-active' : ''}" data-action="set-scale" data-value="${o.v}">${o.label}</button>
            `
              )
              .join('')}
          </div>
        </div>

        <div class="settings-block">
          <span class="settings-label">เส้นขอบ</span>
          <div class="pill-group">
            ${borderOptions
              .map(
                (o) => `
              <button type="button" class="pill-btn ${Math.abs(settings.borderWidthPx - o.v) < 0.1 ? 'is-active' : ''}" data-action="set-border" data-value="${o.v}">${o.label}</button>
            `
              )
              .join('')}
          </div>
        </div>

        <div class="settings-block">
          <span class="settings-label">แสดงสูงสุด</span>
          <div class="pill-group">
            ${rowOptions
              .map(
                (o) => `
              <button type="button" class="pill-btn ${settings.maxLootRows === o.v ? 'is-active' : ''}" data-action="set-max-rows" data-value="${o.v}">${o.label}</button>
            `
              )
              .join('')}
          </div>
        </div>

        <label class="settings-check">
          <input type="checkbox" ${settings.panelPinned ? 'checked' : ''} data-action="set-panel-pin" />
          <span>ล็อกหน้าต่าง Loot</span>
        </label>

        <label class="settings-check">
          <input type="checkbox" ${settings.hudPinned ? 'checked' : ''} data-action="set-hud-pin" />
          <span>ล็อกแถบ HUD</span>
        </label>

        <div class="settings-actions-row">
          <span class="settings-label">ตำแหน่ง</span>
          <button type="button" class="hud-btn" data-action="reset-positions">รีเซ็ตตำแหน่ง</button>
        </div>
      </div>
    `;
  }

  const leaguePills = state.availableLeagues
    .map(
      (lg) => `
      <button type="button" class="pill-btn ${settings.league === lg ? 'is-active' : ''}" data-action="set-league" data-league="${escapeHtml(lg)}">${escapeHtml(lg)}</button>
    `
    )
    .join('');

  const speedOptions = [
    { ms: 15, label: 'Turbo (15ms)' },
    { ms: 120, label: 'เร็ว (120ms)' },
    { ms: 350, label: 'ประหยัด (350ms)' },
  ];
  const activeSpeed =
    settings.scanIntervalMs <= 60
      ? 15
      : settings.scanIntervalMs <= 220
        ? 120
        : 350;

  const hotkeyPresets: Array<{
    key: keyof OverlayHotkeys;
    label: string;
    choices: string[];
  }> = [
    { key: 'toggleScan', label: 'เปิด/ปิด OCR', choices: ['Alt+S', 'F2', 'F6'] },
    { key: 'toggleHud', label: 'ซ่อน/แสดง HUD', choices: ['Alt+H', 'F3', 'F7'] },
    { key: 'cycleUnit', label: 'สลับหน่วยราคา', choices: ['Alt+U', 'F4', 'F8'] },
    { key: 'syncNow', label: 'ซิงค์ราคาล่าสุด', choices: ['Alt+R', 'F5', 'F9'] },
  ];

  return `
    <div class="settings-popover" id="settings-popover" data-interactive="true">
      ${tabsHtml}

      <div class="settings-block">
        <span class="settings-label">League</span>
        <div class="pill-group">${leaguePills}</div>
      </div>

      <div class="settings-block">
        <span class="settings-label">ภาษาเกม</span>
        <div class="pill-group">
          <button type="button" class="pill-btn ${settings.gameLanguage === 'en' ? 'is-active' : ''}" data-action="set-game-lang" data-lang="en">English</button>
          <button type="button" class="pill-btn ${settings.gameLanguage === 'th' ? 'is-active' : ''}" data-action="set-game-lang" data-lang="th">ไทย (OCR)</button>
        </div>
      </div>

      <div class="settings-block">
        <span class="settings-label">ความเร็วสแกน</span>
        <div class="pill-group">
          ${speedOptions
            .map(
              (opt) => `
            <button type="button" class="pill-btn ${activeSpeed === opt.ms ? 'is-active' : ''}" data-action="set-speed" data-speed="${opt.ms}">${opt.label}</button>
          `
            )
            .join('')}
        </div>
      </div>

      <div class="settings-block">
        <span class="settings-label">ราคาขั้นต่ำ (${settings.unit === 'div' ? 'Div' : settings.unit === 'chaos' ? 'Chaos' : 'Ex'})</span>
        <div class="pill-group">
          ${(() => {
            const divRate = snapshot.rates.divineInExalted || 312;
            const chaosRate = snapshot.rates.chaosInExalted || 11.3;
            const presets =
              settings.unit === 'div'
                ? [
                    { ex: 0, label: 'ทั้งหมด' },
                    { ex: Number((0.1 * divRate).toFixed(2)), label: '0.1+ Div' },
                    { ex: Number((0.5 * divRate).toFixed(2)), label: '0.5+ Div' },
                    { ex: Number(divRate.toFixed(2)), label: '1+ Div' },
                    { ex: Number((2 * divRate).toFixed(2)), label: '2+ Div' },
                  ]
                : settings.unit === 'chaos'
                  ? [
                      { ex: 0, label: 'ทั้งหมด' },
                      { ex: Number(chaosRate.toFixed(2)), label: '1c+' },
                      { ex: Number((5 * chaosRate).toFixed(2)), label: '5c+' },
                      { ex: Number((10 * chaosRate).toFixed(2)), label: '10c+' },
                      { ex: Number((25 * chaosRate).toFixed(2)), label: '25c+' },
                    ]
                  : [
                      { ex: 0, label: 'ทั้งหมด' },
                      { ex: 1, label: '1+ Ex' },
                      { ex: 5, label: '5+ Ex' },
                      { ex: 10, label: '10+ Ex' },
                      { ex: 25, label: '25+ Ex' },
                    ];
            return presets
              .map(
                (p) => `
              <button type="button" class="pill-btn ${Math.abs(settings.minExaltedToShow - p.ex) < 0.2 ? 'is-active' : ''}" data-action="set-min-ex" data-min-ex="${p.ex}">${p.label}</button>
            `
              )
              .join('');
          })()}
        </div>
      </div>

      ${
        state.isPackaged
          ? ''
          : `<label class="settings-check">
        <input type="checkbox" ${settings.onlyWhenGameFocused ? 'checked' : ''} data-action="set-only-game" />
        <span>สแกนเฉพาะในเกม</span>
      </label>`
      }

      <div class="settings-block">
        <span class="settings-label">คีย์ลัด</span>
        <div class="hotkey-list">
          ${hotkeyPresets
            .map(
              (row) => `
            <div class="hotkey-row">
              <span>${row.label}</span>
              <div class="pill-group">
                ${row.choices
                  .map(
                    (accel) => `
                  <button
                    type="button"
                    class="pill-btn ${settings.hotkeys[row.key] === accel ? 'is-active' : ''}"
                    data-action="set-hotkey-preset"
                    data-hotkey-key="${row.key}"
                    data-hotkey-val="${accel}"
                  >${accel}</button>
                `
                  )
                  .join('')}
              </div>
            </div>
          `
            )
            .join('')}
        </div>
      </div>

      <div class="settings-actions-row">
        <span class="settings-label">v${escapeHtml(state.updateInfo.currentVersion)}</span>
        <div class="pill-group">
          <button type="button" class="hud-btn" data-action="check-update">${state.updateInfo.status === 'checking' ? 'เช็ก...' : 'เช็กอัปเดต'}</button>
          <button type="button" class="hud-btn" data-action="reset-hotkeys">รีเซ็ต</button>
        </div>
      </div>
    </div>
  `;
}
