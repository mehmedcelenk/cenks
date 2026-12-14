import { readString, writeString } from '../../app/storage.ts';
import { StorageKeys } from '../../shared/storage-keys.ts';

export type DockPosition = 'bottom' | 'left' | 'top' | 'right';
export const DOCK_POSITIONS: readonly DockPosition[] = ['bottom', 'left', 'top', 'right'];
let currentDockPosition: DockPosition = 'bottom';
let dockCollapsed = false;
let dockFree = false;
let freeX = 0;
let freeY = 0;

export function isDockFree(): boolean { return dockFree; }
export function getDockFreeCoords(): { x: number; y: number } { return { x: freeX, y: freeY }; }

export function clampDockFreeCoords(x: number, y: number): { x: number; y: number } {
  if (typeof window === 'undefined' || typeof document === 'undefined') return { x, y };
  const nav = document.querySelector<HTMLElement>('.bottom-navigation');
  const rect = nav?.getBoundingClientRect();
  const pad = 8;
  const maxAllowedW = Math.max(56, window.innerWidth - pad * 2);
  const maxAllowedH = Math.max(56, window.innerHeight - pad * 2);
  const rawW = (nav?.offsetWidth || rect?.width || 56);
  const rawH = (nav?.offsetHeight || rect?.height || 56);
  const w = Math.min(rawW, maxAllowedW);
  const h = Math.min(rawH, maxAllowedH);
  const maxX = Math.max(pad, window.innerWidth - w - pad);
  const maxY = Math.max(pad, window.innerHeight - h - pad);
  return {
    x: Math.min(maxX, Math.max(pad, x)),
    y: Math.min(maxY, Math.max(pad, y)),
  };
}

export function setDockFreePosition(x: number, y: number): { x: number; y: number } {
  dockFree = true;
  if (typeof document !== 'undefined') {
    document.body.dataset.dockFree = 'true';
    document.documentElement.dataset.dockFree = 'true';
  }
  const clamped = clampDockFreeCoords(x, y);
  freeX = clamped.x;
  freeY = clamped.y;
  if (typeof document !== 'undefined') {
    document.documentElement.style.setProperty('--dock-free-x', `${Math.round(freeX)}px`);
    document.documentElement.style.setProperty('--dock-free-y', `${Math.round(freeY)}px`);
  }
  return clamped;
}

export function clearDockFreePosition(): void {
  if (!dockFree) return;
  dockFree = false;
  if (typeof document !== 'undefined') {
    delete document.body.dataset.dockFree;
    delete document.documentElement.dataset.dockFree;
    document.documentElement.style.removeProperty('--dock-free-x');
    document.documentElement.style.removeProperty('--dock-free-y');
  }
}

export function isDockCollapsed(): boolean { return dockCollapsed; }
export function setDockCollapsed(collapsed: boolean): boolean {
  dockCollapsed = collapsed;
  if (typeof document !== 'undefined') {
    document.body.dataset.dockCollapsed = String(collapsed);
    document.documentElement.dataset.dockCollapsed = String(collapsed);
    const button = document.getElementById('btnDockCollapse');
    if (button) {
      const label = collapsed ? 'Menüyü Göster' : 'Menüyü Gizle';
      button.setAttribute('aria-expanded', String(!collapsed));
      button.title = label;
      button.setAttribute('aria-label', label);
    }
    if (collapsed) {
      if (document.getElementById('consoleMenuPopup')?.classList.contains('open')) document.getElementById('btnMasterConsole')?.click();
      if (document.getElementById('unifiedDropdownMenu')?.classList.contains('is-open')) document.getElementById('btnUnifiedTrigger')?.click();
    }
    if (dockFree) {
      requestAnimationFrame(() => { if (dockFree) setDockFreePosition(freeX, freeY); });
    }
    document.dispatchEvent(new Event('booklet:layoutchange'));
  }
  return collapsed;
}
export function toggleDockCollapsed(): boolean { return setDockCollapsed(!dockCollapsed); }

export function normalizeDockPosition(value: string | null | undefined): DockPosition {
  return DOCK_POSITIONS.find(position => position === value) ?? 'bottom';
}
export function getNextDockPosition(current: DockPosition): DockPosition {
  return DOCK_POSITIONS[(DOCK_POSITIONS.indexOf(current) + 1) % DOCK_POSITIONS.length];
}
export function getDockPosition(): DockPosition { return currentDockPosition; }

const labels: Record<DockPosition, [string, string]> = {
  bottom: ['Alt', 'Sola al'], left: ['Sol', 'Üste al'],
  top: ['Üst', 'Sağa al'], right: ['Sağ', 'Alta al'],
};
export function setDockPosition(position: DockPosition | string, persist = true): DockPosition {
  clearDockFreePosition();
  const next = normalizeDockPosition(position);
  currentDockPosition = next;
  if (persist) {
    try { writeString(StorageKeys.DOCK_POSITION, next); } catch { /* Keep the in-memory preference. */ }
  }
  if (typeof document !== 'undefined') {
    document.body.dataset.dockPosition = next;
    document.documentElement.dataset.dockPosition = next;
    document.querySelectorAll?.<HTMLButtonElement>('[data-action="set-dock-position"]')?.forEach(btn => {
      const active = btn.dataset.pos === next;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    const button = document.getElementById('btnConsoleDockPosition');
    if (button) {
      const [label, action] = labels[next];
      button.dataset.dockPosition = next;
      const span = button.querySelector('span');
      if (span) span.textContent = `Menü Konumu: ${label}`;
      const description = `Menü Konumu: ${label} (${action})`;
      button.title = description;
      button.setAttribute('aria-label', description);
    }
    document.dispatchEvent(new Event('booklet:layoutchange'));
  }
  return next;
}
export function initDockPosition(): DockPosition {
  setDockCollapsed(false);
  let saved: string | null = null;
  try { saved = readString(StorageKeys.DOCK_POSITION); } catch { /* Use the default. */ }
  return setDockPosition(normalizeDockPosition(saved), false);
}
export function cycleDockPosition(): DockPosition {
  return setDockPosition(getNextDockPosition(currentDockPosition), true);
}
