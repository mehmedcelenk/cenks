import { registerActions } from '../../app/actions.ts';
import { readString, writeString } from '../../app/storage.ts';
import { StorageKeys } from '../../shared/storage-keys.ts';
import { cycleDockPosition, initDockPosition, setDockPosition, toggleDockCollapsed } from './dock-position.ts';
import { initDockFloating, shouldSuppressDockClick } from './dock-floating.ts';
import { showSiteQr } from './site-qr.ts';
import {
  cycleAccentColor,
  cycleColumnCount,
  cycleZoomLevel,
  resetBookletCanvasZoom,
  setAccentColor,
  setColumnCount,
  setThemeMode,
  toggleConsoleMenu,
  toggleFullscreenFocusMode,
  toggleTheme,
  zoomIn,
  zoomOut,
} from './preferences.ts';

let initialized = false;

function applyBookletViewMode(fullWidth: boolean): void {
  if (typeof document === 'undefined') return;
  document.body.classList.toggle('full-width-reading', fullWidth);
  const btn = document.getElementById('btnToggleBookletView');
  if (btn) {
    btn.setAttribute('aria-pressed', String(!fullWidth));
    const span = btn.querySelector('span');
    if (span) span.textContent = fullWidth ? 'Test Görünümü: Kapalı' : 'Test Görünümü: Açık';
  }
}

export function initAppearance(): void {
  if (initialized) return;
  initialized = true;
  initDockPosition();
  initDockFloating();
  applyBookletViewMode(readString(StorageKeys.BOOKLET_VIEW) === 'epub');
  registerActions({
    'toggle-booklet-view': () => {
      const nextFullWidth = !document.body.classList.contains('full-width-reading');
      writeString(StorageKeys.BOOKLET_VIEW, nextFullWidth ? 'epub' : 'booklet');
      applyBookletViewMode(nextFullWidth);
    },
    'toggle-dock-collapse': () => {
      if (shouldSuppressDockClick()) return;
      toggleDockCollapsed();
    },
    'set-dock-position': el => {
      if (el.dataset.pos) setDockPosition(el.dataset.pos, true);
    },
    'cycle-dock-position': () => { cycleDockPosition(); },
    'reset-canvas-zoom': () => resetBookletCanvasZoom(),
    'zoom-out': () => zoomOut(),
    'zoom-in': () => zoomIn(),
    'cycle-column-count': () => cycleColumnCount(),
    'cycle-zoom-level': () => cycleZoomLevel(),
    'cycle-theme-mode': () => toggleTheme(),
    'cycle-accent-color': () => cycleAccentColor(),
    'toggle-fullscreen': () => { toggleFullscreenFocusMode(); },
    'toggle-console-menu': () => toggleConsoleMenu(),
    'open-site-qr': () => {
      toggleConsoleMenu();
      showSiteQr();
    },
    'set-column-count': el => {
      if (el.dataset.cols) setColumnCount(Number(el.dataset.cols));
    },
    'set-theme-mode': el => {
      const theme = el.dataset.theme;
      if (theme === 'light' || theme === 'dark') setThemeMode(theme);
    },
    'set-accent-color': el => {
      if (el.dataset.color) setAccentColor(el.dataset.color);
    },
  });
  if (typeof document !== 'undefined') {
    document.addEventListener('click', event => {
      if (!(event.target instanceof Element) || event.target.closest('.floating-console-container')) return;
      if (document.getElementById('consoleMenuPopup')?.classList.contains('open')) toggleConsoleMenu();
    });
    window.addEventListener('keydown', event => {
      if (event.key === 'Escape' && document.getElementById('consoleMenuPopup')?.classList.contains('open')) {
        toggleConsoleMenu();
      }
    });
  }
}
