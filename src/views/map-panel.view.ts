import type { OverlayState } from '../models/overlay.model';

export type MapConfirmAction = 'start' | 'reset' | null;

export interface MapPanelViewOptions {
  historyOpen: boolean;
  armedAction: MapConfirmAction;
}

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

export function renderMapTimerChip(state: OverlayState): string {
  const { settings, mapSession: ms, mapPanelOpen } = state;
  const isPinned = settings.panelPinned;
  const clockText = ms.currentMap ? formatDuration(ms.currentMap.durationMs) : '00:00';
  const isRunning = Boolean(ms.currentMap?.inMap);

  const dotClass = isRunning
    ? 'active'
    : ms.clientLogFound
      ? 'ready'
      : '';
  const titleText = ms.currentMap
    ? `${ms.currentMap.mapName} (Lv.${ms.currentMap.areaLevel}) · คลิกเพื่อ${mapPanelOpen ? 'ย่อ' : 'ดูรายละเอียด'}`
    : ms.clientLogFound
      ? 'จับเวลาแมพ (เชื่อมต่อ Client.txt แล้ว)'
      : 'จับเวลาแมพ (ไม่พบ Client.txt)';

  if (isPinned) {
    return `
      <span class="loot-timer-chip is-static ${isRunning ? 'is-running' : ''}" title="${escapeHtml(titleText)}">
        <span class="hud-dot ${dotClass}"></span>
        <span>${clockText}</span>
      </span>
    `;
  }

  return `
    <button
      type="button"
      class="loot-timer-chip ${mapPanelOpen ? 'is-open' : ''} ${isRunning ? 'is-running' : ''}"
      data-action="toggle-map-panel"
      title="${escapeHtml(titleText)}"
    >
      <span class="hud-dot ${dotClass}"></span>
      <span>${clockText}</span>
      <span class="loot-timer-caret">${mapPanelOpen ? '▴' : '▾'}</span>
    </button>
  `;
}

export function renderMapTimerSection(
  state: OverlayState,
  options: MapPanelViewOptions
): string {
  if (!state.mapPanelOpen) return '';

  const { settings, mapSession: ms } = state;
  const isPinned = settings.panelPinned;
  const { historyOpen, armedAction } = options;

  const mapTitle = ms.currentMap
    ? `${escapeHtml(ms.currentMap.mapName)} <span class="pill-count">Lv.${ms.currentMap.areaLevel}</span>`
    : `<span class="map-idle-label">${ms.clientLogFound ? 'รอเข้าแมพ...' : 'ไม่พบ Client.txt'}</span>`;

  const statusTag = ms.currentMap
    ? `<span class="map-status-pill ${ms.currentMap.inMap ? 'is-running' : ''}">${ms.currentMap.inMap ? 'วิ่ง' : 'พัก'}</span>`
    : '';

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
              title="กด 2 ครั้งเพื่อเริ่มใหม่"
            >${armedAction === 'start' ? 'ยืนยัน?' : '+ เริ่มใหม่'}</button>
            <button
              type="button"
              class="hud-btn hud-btn-danger ${armedAction === 'reset' ? 'is-armed' : ''}"
              data-action="reset-map-session"
              title="กด 2 ครั้งเพื่อล้าง"
            >${armedAction === 'reset' ? 'ยืนยัน?' : 'ล้าง'}</button>
          </div>
        </div>
      `
      : '';

  return `
    <div class="loot-timer-section">
      <div class="map-compact-top">
        <div class="map-compact-name">${mapTitle}</div>
        ${statusTag}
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
  `;
}
