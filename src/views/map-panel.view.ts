import type { OverlayState } from '../models/overlay.model';

export type MapConfirmAction = 'start' | 'reset' | null;

export interface MapPanelViewOptions {
  historyOpen: boolean;
  armedAction: MapConfirmAction;
}

const PIN_SVG = `
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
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

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const min = Math.floor((totalSec % 3600) / 60);
  const sec = totalSec % 60;
  if (hrs > 0) {
    return `${hrs}:${min.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`;
  }
  return `${min.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`;
}

export function renderMapPanel(
  state: OverlayState,
  options: MapPanelViewOptions
): string {
  if (!state.mapPanelOpen) return '';

  const { settings, mapSession: ms } = state;
  const isPinned = settings.mapPanelPinned;
  const { historyOpen, armedAction } = options;

  const posStyle =
    settings.mapPanelX !== null && settings.mapPanelY !== null
      ? `style="left:${settings.mapPanelX}px; top:${settings.mapPanelY}px; right:auto; transform-origin:top left;"`
      : '';

  const mapTitle = ms.currentMap
    ? `${escapeHtml(ms.currentMap.mapName)} <span class="pill-count">Lv.${ms.currentMap.areaLevel}</span>`
    : `<span class="map-idle-label">${ms.clientLogFound ? 'รอเข้าแมพ...' : 'ไม่พบ Client.txt'}</span>`;

  const statusTag = ms.currentMap
    ? `<span class="map-status-pill ${ms.currentMap.inMap ? 'is-running' : ''}">${ms.currentMap.inMap ? 'วิ่ง' : 'พัก'}</span>`
    : '';

  const clockText = ms.currentMap ? formatDuration(ms.currentMap.durationMs) : '00:00';
  const deathsText =
    ms.currentMap && ms.currentMap.deaths > 0
      ? ` · <span class="map-death-inline">ตาย ${ms.currentMap.deaths}</span>`
      : '';

  const summaryText = `${ms.totalMaps} แมพ · เฉลี่ย ${formatDuration(ms.avgDurationMs)}${deathsText}`;

  const historyRowsHtml =
    ms.history.length === 0
      ? `<div class="loot-more-hint">ยังไม่มีประวัติ</div>`
      : ms.history
          .slice(0, 10)
          .map(
            (m) => `
          <div class="map-history-row">
            <div class="map-history-left">
              <span class="filter-item-name">${escapeHtml(m.mapName)}</span>
              <span class="pill-count">Lv.${m.areaLevel}${m.deaths > 0 ? ` · ตาย ${m.deaths}` : ''}</span>
            </div>
            <strong class="map-history-val">${formatDuration(m.durationMs)}</strong>
          </div>
        `
          )
          .join('');

  const drawerHtml =
    !isPinned && historyOpen
      ? `
        <div class="map-drawer">
          <div class="map-history-list">${historyRowsHtml}</div>
          <div class="map-confirm-row">
            <button
              type="button"
              class="hud-btn ${armedAction === 'start' ? 'is-armed' : ''}"
              data-action="start-manual-map"
              title="กด 2 ครั้งเพื่อเริ่มจับเวลาใหม่ (กันกดพลาด)"
            >${armedAction === 'start' ? 'ยืนยันเริ่มใหม่?' : '+ เริ่มใหม่'}</button>
            <button
              type="button"
              class="hud-btn hud-btn-danger ${armedAction === 'reset' ? 'is-armed' : ''}"
              data-action="reset-map-session"
              title="กด 2 ครั้งเพื่อล้างประวัติทั้งหมด (กันกดพลาด)"
            >${armedAction === 'reset' ? 'ยืนยันล้าง?' : 'ล้างประวัติ'}</button>
          </div>
        </div>
      `
      : '';

  return `
    <div
      class="map-panel ${isPinned ? 'is-pinned' : ''} ${!isPinned && historyOpen ? 'is-expanded' : ''}"
      id="map-panel"
      ${posStyle}
      ${isPinned ? '' : 'data-interactive="true"'}
    >
      <div
        class="loot-panel-header map-panel-header"
        ${isPinned ? '' : 'data-drag-target="map" title="ลากเพื่อย้ายหน้าต่าง Map Timer"'}
      >
        <div class="loot-header-left">
          <span class="drag-handle ${isPinned ? 'is-locked' : ''}">⋮⋮</span>
          <button
            type="button"
            class="pin-icon-btn ${isPinned ? 'is-pinned' : ''}"
            data-interactive="true"
            data-action="toggle-map-panel-pin"
            title="${isPinned ? 'ปลดล็อกตำแหน่ง Map Timer' : 'Pin ล็อกตำแหน่งและคลิกทะลุไปที่เกม'}"
          >${PIN_SVG}</button>
          <span class="loot-panel-title">TIMER</span>
        </div>

        <div class="loot-header-right">
          <span class="hud-dot ${ms.clientLogFound ? 'active' : ''}" title="${ms.clientLogFound ? 'เชื่อมต่อ Client.txt แล้ว' : 'ไม่พบ Client.txt'}"></span>
          ${
            isPinned
              ? ''
              : '<button type="button" class="hud-btn hud-btn-danger map-close-btn" data-action="toggle-map-panel" title="ปิดหน้าต่างจับเวลา">×</button>'
          }
        </div>
      </div>

      <div class="map-panel-body">
        <div class="map-compact-top">
          <div class="map-compact-name">${mapTitle}</div>
          ${statusTag}
        </div>

        <div class="map-clock-row">
          <div class="map-timer-clock">${clockText}</div>
          ${
            isPinned
              ? `<button type="button" class="pin-icon-btn is-pinned map-pinned-unpin" data-interactive="true" data-action="toggle-map-panel-pin" title="คลิกเพื่อปลด Pin Map Timer">${PIN_SVG}</button>`
              : ''
          }
        </div>

        <div class="map-compact-footer">
          <span class="map-compact-stats">${summaryText}</span>
          ${
            isPinned
              ? ''
              : `<button type="button" class="map-drawer-toggle ${historyOpen ? 'is-open' : ''}" data-action="toggle-map-history" title="เปิดดูประวัติและปุ่มจัดการ">ประวัติ ${historyOpen ? '▴' : '▾'}</button>`
          }
        </div>

        ${drawerHtml}
      </div>
    </div>
  `;
}
