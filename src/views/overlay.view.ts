import { POE_NINJA_CATEGORY_GROUPS } from '../models/default-prices.data';
import type {
  CurrencyUnit,
  FloatingPriceTag,
  OverlayHotkeys,
  OverlayState,
  UiRect,
} from '../models/overlay.model';
import type { OverlayBridgeApi } from '../preload';
import {
  formatHudStats,
  renderHudBar,
  renderToast,
  type DemoCaseId,
  type SettingsTab,
} from './hud-bar.view';
import { renderLootPanel } from './loot-panel.view';
import { renderMapPanel, type MapConfirmAction } from './map-panel.view';

declare global {
  interface Window {
    overlayApi: OverlayBridgeApi;
  }
}

interface ActiveDrag {
  targetType: 'hud' | 'panel' | 'map' | 'demo';
  el: HTMLElement;
  offsetX: number;
  offsetY: number;
  lastX: number;
  lastY: number;
}

interface ActiveResize {
  el: HTMLElement;
  startX: number;
  startY: number;
  startW: number;
  startH: number;
  lastW: number;
  lastH: number;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderClipboardTag(tag: FloatingPriceTag | null): string {
  if (!tag) return '';
  return `
    <div
      class="floating-tag tier-${tag.tier}"
      style="transform: translate3d(${tag.x}px, ${tag.y}px, 0); min-height:${tag.height}px;"
    >
      <span class="floating-tag-name">${escapeHtml(tag.itemName)}</span>
      <span>${escapeHtml(tag.primaryPrice)}</span>
      <span class="floating-tag-sub">(${escapeHtml(tag.secondaryPrice)})</span>
    </div>
  `;
}

class OverlayView {
  private readonly root: HTMLElement;
  private readonly clipboardLayer: HTMLElement;
  private readonly lootPanelLayer: HTMLElement;
  private readonly mapPanelLayer: HTMLElement;
  private readonly hudLayer: HTMLElement;
  private readonly toastLayer: HTMLElement;

  private currentState: OverlayState | null = null;
  private lastHudSignature = '';
  private lastLootSignature = '';
  private lastMapSignature = '';
  private lastClipboardId: string | null = null;
  private lastToastId: number | null = null;
  private lastExcludeSig = '';

  private activeSettingsTab: SettingsTab = 'general';
  private filterCategoryView = 'Currency';
  private activeDemoCase: DemoCaseId = 'jackpot';
  private mapHistoryOpen = false;
  private armedMapAction: MapConfirmAction = null;
  private armedMapTimer: number | null = null;

  private isMouseIgnored = true;
  private lastPointerX = -1;
  private lastPointerY = -1;
  private activeDrag: ActiveDrag | null = null;
  private activeResize: ActiveResize | null = null;
  private demoPos: { x: number; y: number } | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    root.innerHTML = `
      <div class="price-tag-layer" id="clipboard-layer"></div>
      <div id="loot-panel-layer"></div>
      <div id="map-panel-layer"></div>
      <div id="hud-layer"></div>
      <div id="toast-layer"></div>
    `;
    this.clipboardLayer = root.querySelector<HTMLElement>('#clipboard-layer')!;
    this.lootPanelLayer = root.querySelector<HTMLElement>('#loot-panel-layer')!;
    this.mapPanelLayer = root.querySelector<HTMLElement>('#map-panel-layer')!;
    this.hudLayer = root.querySelector<HTMLElement>('#hud-layer')!;
    this.toastLayer = root.querySelector<HTMLElement>('#toast-layer')!;
    this.bindEvents(root);
  }

  render(state: OverlayState): void {
    this.currentState = state;
    this.applyAppearanceTokens(state);

    const nextClipId = state.clipboardTag?.id ?? null;
    if (nextClipId !== this.lastClipboardId) {
      this.lastClipboardId = nextClipId;
      this.clipboardLayer.innerHTML = renderClipboardTag(state.clipboardTag);
    }

    const lootSig = JSON.stringify({
      on: state.settings.autoScanEnabled,
      px: state.settings.panelX,
      py: state.settings.panelY,
      pw: state.settings.panelWidth,
      ph: state.settings.panelHeight,
      pin: state.settings.panelPinned,
      max: state.settings.maxLootRows,
      gf: state.isGameFocused,
      og: state.settings.onlyWhenGameFocused || state.isPackaged,
      tot: state.groundTotalPrimary,
      items: state.groundLoot.map(
        (e) => `${e.itemId}:${e.count}:${e.formattedTotal}`
      ),
    });

    if (
      lootSig !== this.lastLootSignature &&
      this.activeDrag?.targetType !== 'panel' &&
      !this.activeResize
    ) {
      this.lastLootSignature = lootSig;
      this.lootPanelLayer.innerHTML = renderLootPanel(state);
      this.syncMousePassthrough(this.lastPointerX, this.lastPointerY);
      this.reportExcludeRects();
    }

    const mapSig = JSON.stringify({
      open: state.mapPanelOpen,
      mx: state.settings.mapPanelX,
      my: state.settings.mapPanelY,
      pin: state.settings.mapPanelPinned,
      hist: this.mapHistoryOpen,
      arm: this.armedMapAction,
      ms: state.mapPanelOpen
        ? {
            m: state.mapSession.totalMaps,
            d: state.mapSession.totalDurationMs,
            avg: state.mapSession.avgDurationMs,
            n: state.mapSession.currentMap?.mapName,
            inM: state.mapSession.currentMap?.inMap,
            deaths: state.mapSession.currentMap?.deaths ?? 0,
          }
        : null,
    });

    if (mapSig !== this.lastMapSignature && this.activeDrag?.targetType !== 'map') {
      this.lastMapSignature = mapSig;
      this.mapPanelLayer.innerHTML = renderMapPanel(state, {
        historyOpen: this.mapHistoryOpen,
        armedAction: this.armedMapAction,
      });
      this.syncMousePassthrough(this.lastPointerX, this.lastPointerY);
      this.reportExcludeRects();
    }

    const nextToastId = state.toast?.id ?? null;
    if (nextToastId !== this.lastToastId) {
      this.lastToastId = nextToastId;
      this.toastLayer.innerHTML = renderToast(state);
      this.reportExcludeRects();
    }

    const hudSig = JSON.stringify({
      s: state.settings,
      lg: state.availableLeagues,
      sync: state.syncStatus,
      so: state.settingsOpen,
      mo: state.mapPanelOpen,
      do: state.demoDropOpen,
      tab: this.activeSettingsTab,
      fv: this.filterCategoryView,
      dc: this.activeDemoCase,
      ic: state.snapshot.items.length,
      upd: `${state.updateInfo.status}:${state.updateInfo.latestVersion}:${state.updateInfo.hasUpdate}`,
    });

    if (hudSig !== this.lastHudSignature && !this.activeDrag && !this.activeResize) {
      this.lastHudSignature = hudSig;
      this.hudLayer.innerHTML = renderHudBar(
        state,
        this.activeSettingsTab,
        this.filterCategoryView,
        this.activeDemoCase
      );
      this.applyDemoPosition();
      this.positionSettingsPopover();
      this.syncMousePassthrough(this.lastPointerX, this.lastPointerY);
      this.reportExcludeRects();
    } else {
      const statsEl =
        this.hudLayer.querySelector<HTMLElement>('#hud-live-stats');
      if (statsEl) {
        statsEl.textContent = formatHudStats(state);
      }
    }
  }

  private armMapAction(action: Exclude<MapConfirmAction, null>): void {
    this.armedMapAction = action;
    if (this.armedMapTimer !== null) {
      window.clearTimeout(this.armedMapTimer);
    }
    this.armedMapTimer = window.setTimeout(() => {
      this.clearArmedMapAction();
    }, 3000);
    if (this.currentState) {
      this.lastMapSignature = '';
      this.render(this.currentState);
    }
  }

  private clearArmedMapAction(): void {
    if (this.armedMapTimer !== null) {
      window.clearTimeout(this.armedMapTimer);
      this.armedMapTimer = null;
    }
    if (this.armedMapAction !== null) {
      this.armedMapAction = null;
      if (this.currentState) {
        this.lastMapSignature = '';
        this.render(this.currentState);
      }
    }
  }

  private reportExcludeRects(): void {
    const rects: UiRect[] = [];
    const selectors = ['#hud-bar', '#settings-popover', '#loot-panel', '#map-panel', '.overlay-toast'];
    for (const sel of selectors) {
      const el = this.root.querySelector<HTMLElement>(sel);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        rects.push({
          x: Math.round(r.left),
          y: Math.round(r.top),
          width: Math.round(r.width),
          height: Math.round(r.height),
        });
      }
    }
    const sig = JSON.stringify(rects);
    if (sig !== this.lastExcludeSig) {
      this.lastExcludeSig = sig;
      window.overlayApi.setExcludeRects(rects);
    }
  }

  private applyAppearanceTokens(state: OverlayState): void {
    const { uiOpacity, idleOpacity, uiScale, borderWidthPx } = state.settings;
    this.root.style.setProperty('--ui-opacity', String(uiOpacity));
    this.root.style.setProperty('--idle-opacity', String(idleOpacity));
    this.root.style.setProperty('--ui-scale', String(uiScale));
    this.root.style.setProperty('--ui-border-w', `${borderWidthPx}px`);
  }

  private setMouseIgnored(ignore: boolean): void {
    if (this.isMouseIgnored === ignore) return;
    this.isMouseIgnored = ignore;
    window.overlayApi.setIgnoreMouse(ignore);
  }

  private syncMousePassthrough(clientX: number, clientY: number): void {
    if (this.activeDrag || this.activeResize) {
      this.setMouseIgnored(false);
      return;
    }

    if (
      clientX < 0 ||
      clientY < 0 ||
      clientX >= window.innerWidth ||
      clientY >= window.innerHeight
    ) {
      this.setMouseIgnored(true);
      return;
    }

    const elements = document.elementsFromPoint(clientX, clientY);
    const overInteractive = elements.some(
      (el) =>
        el instanceof HTMLElement &&
        el.closest('[data-interactive="true"]') !== null
    );
    this.setMouseIgnored(!overInteractive);
  }

  private applyDemoPosition(): void {
    if (!this.demoPos) return;
    const demoEl = this.hudLayer.querySelector<HTMLElement>('#demo-drop-box');
    if (demoEl) {
      demoEl.style.left = `${this.demoPos.x}px`;
      demoEl.style.top = `${this.demoPos.y}px`;
    }
  }

  private positionSettingsPopover(): void {
    const popover =
      this.hudLayer.querySelector<HTMLElement>('#settings-popover');
    const hud = this.hudLayer.querySelector<HTMLElement>('#hud-bar');
    if (!popover || !hud) return;

    const hudRect = hud.getBoundingClientRect();
    const popWidth = popover.offsetWidth || 380;

    let left = hudRect.right - popWidth;
    left = Math.max(8, Math.min(window.innerWidth - popWidth - 8, left));

    const spaceBelow = window.innerHeight - hudRect.bottom - 16;
    const spaceAbove = hudRect.top - 16;

    if (spaceBelow >= spaceAbove) {
      const top = Math.round(hudRect.bottom + 8);
      const maxH = Math.max(200, Math.round(window.innerHeight - top - 12));
      popover.style.top = `${top}px`;
      popover.style.bottom = 'auto';
      popover.style.maxHeight = `${maxH}px`;
    } else {
      const bottom = Math.round(window.innerHeight - hudRect.top + 8);
      const maxH = Math.max(200, Math.round(hudRect.top - 16));
      popover.style.top = 'auto';
      popover.style.bottom = `${bottom}px`;
      popover.style.maxHeight = `${maxH}px`;
    }

    popover.style.left = `${Math.round(left)}px`;
    popover.style.right = 'auto';
  }

  private bindEvents(root: HTMLElement): void {
    // CSP-safe fallback: remove broken remote item icons so inline SVG shows through
    root.addEventListener(
      'error',
      (event) => {
        if (event.target instanceof HTMLImageElement) {
          event.target.remove();
        }
      },
      true
    );

    window.addEventListener('pointermove', (event) => {
      this.lastPointerX = event.clientX;
      this.lastPointerY = event.clientY;

      if (this.activeResize) {
        const { el, startX, startY, startW, startH } = this.activeResize;
        const scale = this.currentState?.settings.uiScale || 1;
        const dx = (event.clientX - startX) / scale;
        const dy = (event.clientY - startY) / scale;
        const nextW = Math.max(240, Math.min(540, Math.round(startW + dx)));
        const nextH = Math.max(180, Math.min(680, Math.round(startH + dy)));
        el.style.width = `${nextW}px`;
        el.style.height = `${nextH}px`;
        this.activeResize.lastW = nextW;
        this.activeResize.lastH = nextH;
        return;
      }

      if (this.activeDrag) {
        const { el, offsetX, offsetY, targetType } = this.activeDrag;
        const rect = el.getBoundingClientRect();
        const maxX = Math.max(8, window.innerWidth - rect.width - 8);
        const maxY = Math.max(8, window.innerHeight - rect.height - 8);
        const nextX = Math.max(
          8,
          Math.min(maxX, Math.round(event.clientX - offsetX))
        );
        const nextY = Math.max(
          8,
          Math.min(maxY, Math.round(event.clientY - offsetY))
        );

        el.style.left = `${nextX}px`;
        el.style.top = `${nextY}px`;
        el.style.right = 'auto';
        el.style.transformOrigin = 'top left';
        this.activeDrag.lastX = nextX;
        this.activeDrag.lastY = nextY;

        if (targetType === 'hud') {
          this.positionSettingsPopover();
        } else if (targetType === 'demo') {
          this.demoPos = { x: nextX, y: nextY };
        }
        return;
      }

      this.syncMousePassthrough(event.clientX, event.clientY);
    });

    root.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      const targetEl = event.target as HTMLElement;

      // 1. Check resize handle first
      const resizeHandle = targetEl.closest<HTMLElement>('[data-resize-target]');
      if (resizeHandle && !this.currentState?.settings.panelPinned) {
        const panel = this.lootPanelLayer.querySelector<HTMLElement>('#loot-panel');
        if (panel) {
          this.activeResize = {
            el: panel,
            startX: event.clientX,
            startY: event.clientY,
            startW: panel.offsetWidth,
            startH: panel.offsetHeight,
            lastW: panel.offsetWidth,
            lastH: panel.offsetHeight,
          };
          this.setMouseIgnored(false);
          event.preventDefault();
          return;
        }
      }

      if (targetEl.closest('button')) return;

      // 2. Check drag handle
      const dragHandle = targetEl.closest<HTMLElement>('[data-drag-target]');
      if (!dragHandle) return;

      const rawType = dragHandle.dataset.dragTarget;
      const targetType: ActiveDrag['targetType'] =
        rawType === 'panel'
          ? 'panel'
          : rawType === 'map'
            ? 'map'
            : rawType === 'demo'
              ? 'demo'
              : 'hud';

      if (targetType === 'hud' && this.currentState?.settings.hudPinned) return;
      if (targetType === 'panel' && this.currentState?.settings.panelPinned) {
        return;
      }
      if (targetType === 'map' && this.currentState?.settings.mapPanelPinned) {
        return;
      }

      const container =
        targetType === 'panel'
          ? this.lootPanelLayer.querySelector<HTMLElement>('#loot-panel')
          : targetType === 'map'
            ? this.mapPanelLayer.querySelector<HTMLElement>('#map-panel')
            : targetType === 'demo'
              ? this.hudLayer.querySelector<HTMLElement>('#demo-drop-box')
              : this.hudLayer.querySelector<HTMLElement>('#hud-bar');
      if (!container) return;

      const rect = container.getBoundingClientRect();
      this.activeDrag = {
        targetType,
        el: container,
        offsetX: event.clientX - rect.left,
        offsetY: event.clientY - rect.top,
        lastX: Math.round(rect.left),
        lastY: Math.round(rect.top),
      };
      this.setMouseIgnored(false);
      event.preventDefault();
    });

    const finishPointerOps = () => {
      if (this.activeResize) {
        const { lastW, lastH } = this.activeResize;
        this.activeResize = null;
        window.overlayApi.setPanelSize(lastW, lastH);
        this.reportExcludeRects();
        this.syncMousePassthrough(this.lastPointerX, this.lastPointerY);
        return;
      }

      if (!this.activeDrag) return;
      const { targetType, lastX, lastY } = this.activeDrag;
      this.activeDrag = null;
      if (targetType === 'hud') {
        window.overlayApi.setHudPosition(lastX, lastY);
      } else if (targetType === 'panel') {
        window.overlayApi.setPanelPosition(lastX, lastY);
      } else if (targetType === 'map') {
        window.overlayApi.setMapPanelPosition(lastX, lastY);
      }
      this.reportExcludeRects();
      this.syncMousePassthrough(this.lastPointerX, this.lastPointerY);
    };

    window.addEventListener('pointerup', finishPointerOps);
    window.addEventListener('pointercancel', finishPointerOps);

    document.addEventListener('mouseleave', () => {
      if (!this.activeDrag && !this.activeResize) {
        this.setMouseIgnored(true);
      }
    });

    window.addEventListener('blur', () => {
      this.activeDrag = null;
      this.activeResize = null;
      this.setMouseIgnored(true);
    });

    root.addEventListener('click', (event) => {
      const btn = (event.target as HTMLElement).closest<HTMLElement>(
        '[data-action]'
      );
      if (!btn) return;

      switch (btn.dataset.action) {
        case 'toggle-scan':
          window.overlayApi.toggleAutoScan();
          break;
        case 'toggle-hud':
          this.setMouseIgnored(true);
          window.overlayApi.toggleHud();
          break;
        case 'toggle-settings':
          window.overlayApi.toggleSettings();
          break;
        case 'toggle-demo':
          window.overlayApi.toggleDemoDrop();
          break;
        case 'set-demo-case':
          if (btn.dataset.case) {
            this.activeDemoCase = btn.dataset.case as DemoCaseId;
            if (this.currentState) {
              this.lastHudSignature = '';
              this.render(this.currentState);
            }
          }
          break;
        case 'toggle-hud-pin':
          window.overlayApi.toggleHudPin();
          break;
        case 'toggle-panel-pin':
          window.overlayApi.togglePanelPin();
          break;
        case 'reset-positions':
          this.demoPos = null;
          window.overlayApi.resetPositions();
          break;
        case 'sync-now':
          window.overlayApi.syncNow();
          break;
        case 'check-update':
          window.overlayApi.checkForUpdates();
          break;
        case 'open-update':
          window.overlayApi.openUpdateRelease();
          break;
        case 'quit':
          window.overlayApi.quitApp();
          break;
        case 'set-settings-tab': {
          const t = btn.dataset.tab;
          this.activeSettingsTab =
            t === 'ui' ? 'ui' : t === 'filters' ? 'filters' : 'general';
          if (this.currentState) {
            this.lastHudSignature = '';
            this.render(this.currentState);
          }
          break;
        }
        case 'toggle-map-panel':
          window.overlayApi.toggleMapPanel();
          break;
        case 'toggle-map-panel-pin':
          window.overlayApi.toggleMapPanelPin();
          break;
        case 'toggle-map-history':
          this.mapHistoryOpen = !this.mapHistoryOpen;
          this.clearArmedMapAction();
          if (this.currentState) {
            this.lastMapSignature = '';
            this.render(this.currentState);
          }
          break;
        case 'start-manual-map':
          if (this.armedMapAction === 'start') {
            this.clearArmedMapAction();
            window.overlayApi.startManualMap();
          } else {
            this.armMapAction('start');
          }
          break;
        case 'reset-map-session':
          if (this.armedMapAction === 'reset') {
            this.clearArmedMapAction();
            window.overlayApi.resetMapSession();
          } else {
            this.armMapAction('reset');
          }
          break;
        case 'set-filter-view':
          if (btn.dataset.view) {
            this.filterCategoryView = btn.dataset.view;
            if (this.currentState) {
              this.lastHudSignature = '';
              this.render(this.currentState);
            }
          }
          break;
        case 'toggle-category':
          if (btn.dataset.category) {
            window.overlayApi.toggleCategory(btn.dataset.category);
          }
          break;
        case 'toggle-group': {
          const groupId = btn.dataset.groupId;
          const group = POE_NINJA_CATEGORY_GROUPS.find((g) => g.id === groupId);
          if (group && this.currentState) {
            const hiddenSet = new Set(
              this.currentState.settings.hiddenCategories
            );
            const catIds = group.categories.map((c) => c.id);
            const allHidden = catIds.every((id) => hiddenSet.has(id));
            window.overlayApi.setCategoriesVisibility(catIds, allHidden);
          }
          break;
        }
        case 'toggle-item-hidden':
          if (btn.dataset.itemId) {
            window.overlayApi.toggleItemHidden(btn.dataset.itemId);
          }
          break;
        case 'clear-hidden-items':
          window.overlayApi.clearHiddenItems();
          break;
        case 'set-league':
          if (btn.dataset.league) {
            window.overlayApi.setLeague(btn.dataset.league);
          }
          break;
        case 'set-game-lang':
          if (btn.dataset.lang === 'en' || btn.dataset.lang === 'th') {
            window.overlayApi.setGameLanguage(btn.dataset.lang);
          }
          break;
        case 'set-speed':
          if (btn.dataset.speed) {
            window.overlayApi.setScanInterval(Number(btn.dataset.speed));
          }
          break;
        case 'set-min-ex':
          if (btn.dataset.minEx !== undefined) {
            window.overlayApi.setMinExalted(Number(btn.dataset.minEx));
          }
          break;
        case 'set-opacity':
          if (btn.dataset.value) {
            window.overlayApi.setUiOpacity(Number(btn.dataset.value));
          }
          break;
        case 'set-idle-opacity':
          if (btn.dataset.value) {
            window.overlayApi.setIdleOpacity(Number(btn.dataset.value));
          }
          break;
        case 'set-scale':
          if (btn.dataset.value) {
            window.overlayApi.setUiScale(Number(btn.dataset.value));
          }
          break;
        case 'set-border':
          if (btn.dataset.value) {
            window.overlayApi.setBorderWidth(Number(btn.dataset.value));
          }
          break;
        case 'set-max-rows':
          if (btn.dataset.value !== undefined) {
            window.overlayApi.setMaxLootRows(Number(btn.dataset.value));
          }
          break;
        case 'set-hotkey-preset': {
          const key = btn.dataset.hotkeyKey as keyof OverlayHotkeys | undefined;
          const val = btn.dataset.hotkeyVal;
          if (key && val) {
            window.overlayApi.setHotkey(key, val);
          }
          break;
        }
        case 'reset-hotkeys':
          window.overlayApi.resetHotkeys();
          break;
        case 'cycle-unit': {
          const order: CurrencyUnit[] = ['ex', 'div', 'chaos'];
          const current = this.currentState?.settings.unit ?? 'ex';
          const next = order[(order.indexOf(current) + 1) % order.length];
          window.overlayApi.setUnit(next);
          break;
        }
      }
    });

    root.addEventListener('change', (event) => {
      const target = event.target as HTMLInputElement;
      const action = target.dataset.action;
      if (!action) return;

      switch (action) {
        case 'set-only-game':
          window.overlayApi.setOnlyWhenGameFocused(target.checked);
          break;
        case 'set-panel-pin':
          window.overlayApi.togglePanelPin();
          break;
        case 'set-hud-pin':
          window.overlayApi.toggleHudPin();
          break;
      }
    });
  }
}

const rootEl = document.getElementById('overlay-root');
if (rootEl && window.overlayApi) {
  const view = new OverlayView(rootEl);
  void window.overlayApi.getInitialState().then((state) => view.render(state));
  window.overlayApi.onStateChange((state) => view.render(state));
}
