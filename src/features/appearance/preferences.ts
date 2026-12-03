import { state, store } from '../../app/state.ts';
import { readString, writeString } from '../../app/storage.ts';
import { StorageKeys } from '../../shared/storage-keys.ts';

export const ACCENT_COLORS: Record<string, { light: string; dark: string }> = {
  blue:    { light: '#0284c7', dark: '#38bdf8' },
  emerald: { light: '#059669', dark: '#34d399' },
  indigo:  { light: '#6366f1', dark: '#818cf8' },
  amber:   { light: '#d97706', dark: '#fbbf24' },
  rose:    { light: '#e11d48', dark: '#fb7185' },
  slate:   { light: '#475569', dark: '#94a3b8' },
};

export const ACCENT_KEYS = ['blue', 'emerald', 'indigo', 'amber', 'rose', 'slate'];
export let currentAccent = 'blue';

export const zoomScales = ['12px', '13.5px', '15px', '17px', '19.5px', '22.5px', '26px', '30px', '35px', '40px', '45px', '50px'];

let panX = 0;
let panY = 0;
let pinchStartDist = 0;
let pinchStartScale = 1.0;
let pinchLastCenter = { x: 0, y: 0 };
let zoomRafId = 0;

function notifyBookletLayoutChange() {
  document.dispatchEvent(new Event('booklet:layoutchange'));
}

/* ==================== VURGU RENGİ (ACCENT) ==================== */
export function cycleAccentColor() {
  const currentIdx = ACCENT_KEYS.indexOf(currentAccent);
  const nextIdx = (currentIdx + 1) % ACCENT_KEYS.length;
  setAccentColor(ACCENT_KEYS[nextIdx]);
}

export function setAccentColor(colorKey: string) {
  if (!ACCENT_COLORS[colorKey]) colorKey = 'blue';
  currentAccent = colorKey;
  writeString(StorageKeys.ACCENT_COLOR, colorKey);

  const cfg = ACCENT_COLORS[colorKey];
  document.documentElement.style.setProperty('--user-accent', cfg.light);
  document.documentElement.style.setProperty('--user-accent-dark', cfg.dark);

  const btn = document.getElementById('btnConsoleColorCycle');
  const svg = btn?.querySelector('svg');
  if (svg) svg.style.color = cfg.light;
  const dot = document.getElementById('consoleAccentDot');
  if (dot) dot.style.backgroundColor = cfg.light;
  if (btn) btn.title = `Vurgu Rengi: ${colorKey} (Değiştirmek için tıkla)`;
}

export function initAccentColor() {
  let color = 'blue';
  const saved = readString(StorageKeys.ACCENT_COLOR);
  if (saved && ACCENT_COLORS[saved]) color = saved;
  setAccentColor(color);
}

/* ==================== TEMA (THEME) ==================== */
export function setThemeMode(mode: 'dark' | 'light') {
  const isDark = mode === 'dark';
  if (isDark) {
    document.body.classList.add('dark-mode');
  } else {
    document.body.classList.remove('dark-mode');
  }
  writeString(StorageKeys.THEME, isDark ? 'dark' : 'light');

  const btn = document.getElementById('btnConsoleThemeCycle');
  if (btn) {
    const label = btn.querySelector('span');
    if (label) label.textContent = isDark ? 'Tema: Koyu' : 'Tema: Açık';
    btn.title = isDark ? 'Koyu Tema (Açık Temaya Geç)' : 'Açık Tema (Koyu Temaya Geç)';
  }
}

export function initTheme() {
  const theme: 'dark' | 'light' = readString(StorageKeys.THEME) === 'light' ? 'light' : 'dark';
  setThemeMode(theme);
}

export function toggleTheme() {
  const isDark = document.body.classList.contains('dark-mode');
  setThemeMode(isDark ? 'light' : 'dark');
}

/* ==================== ZOOM & CANVAS ==================== */
function updateContainerTransform(animate = false) {
  const container = document.getElementById('bookletPagesContainer');
  if (!container) return;

  container.style.transition = animate ? 'transform 0.2s cubic-bezier(0.16, 1, 0.3, 1)' : 'none';
  const isDefault = Math.abs(state.canvasZoomScale - 1.0) < 0.02 && Math.abs(panX) < 1 && Math.abs(panY) < 1;
  if (isDefault) {
    container.style.transform = '';
  } else {
    container.style.transform = `translate3d(${panX.toFixed(2)}px, ${panY.toFixed(2)}px, 0) scale(${state.canvasZoomScale.toFixed(4)})`;
  }

  const indicator = document.getElementById('bookletZoomIndicator');
  if (indicator) {
    if (isDefault) {
      indicator.classList.remove('active');
    } else {
      indicator.classList.add('active');
      const textSpan = indicator.querySelector('span:first-child');
      if (textSpan) {
        textSpan.textContent = `🔍 %${Math.round(state.canvasZoomScale * 100)}`;
      }
    }
  }
}

function scheduleContainerTransformUpdate() {
  if (zoomRafId) return;
  if (typeof requestAnimationFrame === 'undefined') {
    updateContainerTransform(false);
    return;
  }
  zoomRafId = requestAnimationFrame(() => {
    zoomRafId = 0;
    updateContainerTransform(false);
  });
}

export function resetBookletCanvasZoom() {
  store.setCanvasZoomScale(1.0);
  panX = 0;
  panY = 0;
  updateContainerTransform(true);
}

export function setBookletCanvasScale(scale: number) {
  store.setCanvasZoomScale(scale);
  scheduleContainerTransformUpdate();
}

let canvasZoomInitialized = false;

export function initBookletCanvasZoom() {
  if (canvasZoomInitialized) return;
  const container = document.getElementById('bookletPagesContainer');
  if (!container) return;
  canvasZoomInitialized = true;

  window.addEventListener('wheel', (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    if (state.activeBoardQuestionId !== null) return;
    const target = e.target as HTMLElement | null;
    if (!target || (!container.contains(target) && target !== container)) return;

    e.preventDefault();
    const delta = -e.deltaY * 0.002;
    const newScale = Math.min(2.5, Math.max(0.85, state.canvasZoomScale + delta));
    if (Math.abs(newScale - state.canvasZoomScale) < 0.001) return;

    const rect = container.getBoundingClientRect();
    const scaleRatio = newScale / state.canvasZoomScale;
    panX += (e.clientX - rect.left) * (1 - scaleRatio);
    panY += (e.clientY - rect.top) * (1 - scaleRatio);
    store.setCanvasZoomScale(newScale);
    scheduleContainerTransformUpdate();
  }, { passive: false });

  container.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2) {
      const p1 = e.touches[0];
      const p2 = e.touches[1];
      pinchStartDist = Math.hypot(p1.clientX - p2.clientX, p1.clientY - p2.clientY);
      pinchStartScale = state.canvasZoomScale;
      pinchLastCenter = { x: (p1.clientX + p2.clientX) / 2, y: (p1.clientY + p2.clientY) / 2 };
    }
  }, { passive: true });

  container.addEventListener('touchmove', (e) => {
    if (e.touches.length === 2 && pinchStartDist > 0) {
      e.preventDefault();
      const p1 = e.touches[0];
      const p2 = e.touches[1];
      const dist = Math.hypot(p1.clientX - p2.clientX, p1.clientY - p2.clientY);
      const targetScale = Math.min(2.5, Math.max(0.85, pinchStartScale * (dist / pinchStartDist)));
      const currentCenter = { x: (p1.clientX + p2.clientX) / 2, y: (p1.clientY + p2.clientY) / 2 };

      const rect = container.getBoundingClientRect();
      const scaleRatio = targetScale / state.canvasZoomScale;
      panX += (currentCenter.x - rect.left) * (1 - scaleRatio) + (currentCenter.x - pinchLastCenter.x);
      panY += (currentCenter.y - rect.top) * (1 - scaleRatio) + (currentCenter.y - pinchLastCenter.y);
      pinchLastCenter = currentCenter;

      store.setCanvasZoomScale(targetScale);
      scheduleContainerTransformUpdate();
    }
  }, { passive: false });

  container.addEventListener('touchend', (e) => {
    if (e.touches.length < 2) pinchStartDist = 0;
  }, { passive: true });
}

/* ==================== SÜTUN & FONT AYARLARI ==================== */
export function cycleColumnCount() {
  const current = state.currentColumnCount || 2;
  const next = (current % 4) + 1;
  setColumnCount(next);
}

export function setColumnCount(n: number) {
  if (![1, 2, 3, 4].includes(n)) n = 2;
  store.setColumnCount(n, true);

  const cycleBtn = document.getElementById('btnConsoleColumnCycle');
  if (cycleBtn) {
    const label = cycleBtn.querySelector('span');
    if (label) label.textContent = `Sütun Düzeni: ${n}`;
    cycleBtn.dataset.columns = String(n);
    cycleBtn.title = `Sütun tercihi: ${n} (Dar ekranlarda daha az sütun gösterilir)`;
  }

  const container = document.getElementById('bookletPagesContainer');
  if (container) {
    container.classList.remove('wide-3', 'wide-4');
    if (n === 3) container.classList.add('wide-3');
    if (n === 4) container.classList.add('wide-4');
  }

  document.querySelectorAll('.page-columns-body').forEach(el => {
    el.classList.remove('cols-1', 'cols-2', 'cols-3', 'cols-4');
    el.classList.add(`cols-${n}`);
  });
  notifyBookletLayoutChange();
}

export function cycleZoomLevel() {
  const nextIdx = (state.zoomLevelIndex + 1) % zoomScales.length;
  store.setZoomLevelIndex(nextIdx);
  document.documentElement.style.setProperty('--booklet-font-size', zoomScales[state.zoomLevelIndex]);
  updateZoomCycleUI();
  notifyBookletLayoutChange();
}

export function updateZoomCycleUI() {
  const zoomBtn = document.getElementById('btnConsoleZoomCycle');
  if (zoomBtn) {
    const label = zoomBtn.querySelector('span');
    if (label) label.textContent = `Yazı Boyutu: ${zoomScales[state.zoomLevelIndex]}`;
    zoomBtn.title = `Yazı Boyutu: ${zoomScales[state.zoomLevelIndex]} (Değiştirmek için tıkla)`;
  }
}

export function zoomIn() {
  if (state.zoomLevelIndex < zoomScales.length - 1) {
    store.setZoomLevelIndex(state.zoomLevelIndex + 1);
    document.documentElement.style.setProperty('--booklet-font-size', zoomScales[state.zoomLevelIndex]);
    updateZoomCycleUI();
    notifyBookletLayoutChange();
  }
}

export function zoomOut() {
  if (state.zoomLevelIndex > 0) {
    store.setZoomLevelIndex(state.zoomLevelIndex - 1);
    document.documentElement.style.setProperty('--booklet-font-size', zoomScales[state.zoomLevelIndex]);
    updateZoomCycleUI();
    notifyBookletLayoutChange();
  }
}

/* ==================== KONSOL MENÜSÜ & FULLSCREEN ==================== */
export function toggleConsoleMenu() {
  const popup = document.getElementById('consoleMenuPopup');
  if (!popup) return;
  const isOpen = popup.classList.toggle('open');
  document.getElementById('btnMasterConsole')?.setAttribute('aria-expanded', String(isOpen));
}

export function toggleFullscreenFocusMode() {
  const isFull = document.body.classList.toggle('fullscreen-focus-mode');
  const iconSvg = document.getElementById('iconFullscreenSvg');
  if (iconSvg) {
    if (isFull) {
      iconSvg.innerHTML = `<path d="M4 14h6m0 0v6m0-6-7 7"/><path d="M20 10h-6m0 0V4m0 6 7-7"/><path d="M14 20v-6m0 0h6m-6 0 7 7"/><path d="M10 4v6m0 0H4m0 0 7-7"/>`;
    } else {
      iconSvg.innerHTML = `<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/>`;
    }
  }

  if (isFull) {
    if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  } else {
    if (document.exitFullscreen && document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
  }
}

