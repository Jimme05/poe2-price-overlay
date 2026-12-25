import { getCategorySourceLabel } from '../models/default-prices.data';
import type { OverlayState } from '../models/overlay.model';
import { renderItemIcon } from './item-icons.view';
import {
  renderMapTimerChip,
  renderMapTimerSection,
  type MapPanelViewOptions,
} from './map-panel.view';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const PIN_SVG = `
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M12 17v5"/>
    <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>
  </svg>
`;

export function renderLootPanel(
  state: OverlayState,
  mapOptions: MapPanelViewOptions
): string {
  const { groundLoot, settings } = state;

  if (!settings.autoScanEnabled && !state.mapPanelOpen) {
    return '';
  }

  const totalCount = groundLoot.reduce((sum, item) => sum + item.count, 0);
  const maxRows = settings.maxLootRows;
  const visibleEntries =
    maxRows > 0 ? groundLoot.slice(0, maxRows) : groundLoot;
  const hiddenCount = groundLoot.length - visibleEntries.length;

  const styles: string[] = [];
  if (settings.panelX !== null && settings.panelY !== null) {
    styles.push(
      `left:${settings.panelX}px`,
      `top:${settings.panelY}px`,
      'right:auto',
      'transform-origin:top left'
    );
  }
  if (settings.panelWidth !== null) {
    styles.push(`width:${settings.panelWidth}px`);
  }
  if (settings.panelHeight !== null) {
    styles.push(`height:${settings.panelHeight}px`);
  }
  const posStyle = styles.length > 0 ? `style="${styles.join('; ')}"` : '';

  const isPinned = settings.panelPinned;

  const rowsHtml = visibleEntries
    .map(
      (entry) => `
      <div class="loot-row tier-${entry.tier}">
        <span class="loot-tier-bar"></span>
        ${renderItemIcon(entry.itemId, entry.category, entry.iconUrl, 24)}
        <div class="loot-info">
          <div class="loot-name">
            <span>${escapeHtml(entry.itemName)}</span>
            ${entry.count > 1 ? `<span class="loot-qty">×${entry.count}</span>` : ''}
          </div>
          <div class="loot-cat">${escapeHtml(getCategorySourceLabel(entry.category))}</div>
        </div>
        <div class="loot-price">
          <div class="loot-price-main">${escapeHtml(entry.formattedTotal)}</div>
          <div class="loot-price-sub">${escapeHtml(entry.secondaryTotal)}</div>
        </div>
        ${
          isPinned
            ? ''
            : `<button type="button" class="loot-hide-btn" data-action="toggle-item-hidden" data-item-id="${escapeHtml(entry.itemId)}" title="ซ่อนชิ้นนี้">×</button>`
        }
      </div>
    `
    )
    .join('');

  const moreHtml =
    hiddenCount > 0
      ? `<div class="loot-more-hint">+ อีก ${hiddenCount} รายการ</div>`
      : '';

  const hasLootRows = settings.autoScanEnabled && groundLoot.length > 0;
  const isCollapsed = !hasLootRows && !state.mapPanelOpen;
  const badgeText =
    !hasLootRows && (state.isPackaged || settings.onlyWhenGameFocused) && !state.isGameFocused
      ? 'รอเข้าเกม'
      : `${totalCount} ชิ้น`;

  const timerChipHtml = renderMapTimerChip(state);
  const timerSectionHtml = renderMapTimerSection(state, mapOptions);

  return `
    <div
      class="loot-panel ${isPinned ? 'is-pinned' : ''} ${isCollapsed ? 'is-empty' : ''}"
      id="loot-panel"
      ${posStyle}
      ${isPinned ? '' : 'data-interactive="true"'}
    >
      <div
        class="loot-panel-header"
        ${isPinned ? '' : 'data-drag-target="panel" title="ลากเพื่อย้าย"'}
      >
        <div class="loot-header-left">
          <span class="drag-handle ${isPinned ? 'is-locked' : ''}">⋮⋮</span>
          <button
            type="button"
            class="pin-icon-btn ${isPinned ? 'is-pinned' : ''}"
            data-interactive="true"
            data-action="toggle-panel-pin"
            title="${isPinned ? 'ปลดล็อก' : 'ล็อก'}"
          >${PIN_SVG}</button>
          <span class="loot-panel-title">GROUND LOOT</span>
        </div>

        <div class="loot-header-right">
          ${timerChipHtml}
          ${settings.autoScanEnabled ? `<span class="loot-count-badge">${badgeText}</span>` : ''}
        </div>
      </div>

      ${timerSectionHtml}

      ${
        !hasLootRows
          ? ''
          : `
      <div class="loot-list">
        ${rowsHtml}
        ${moreHtml}
      </div>
      ${
        isPinned
          ? ''
          : '<div class="loot-resize-handle" data-resize-target="panel" title="ปรับขนาด"></div>'
      }`
      }
    </div>
  `;
}
