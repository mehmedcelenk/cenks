import { state, notifyStateChange } from './state.ts';
import { readString, writeString } from './storage.ts';
import { isInstitutionalStaff } from '../shared/entitlements.ts';
import { StorageKeys } from '../shared/storage-keys.ts';

export const AI_QUERY_COST = 50;
export const INITIAL_POINTS = 100;
export const RANK_UP_POINT_BONUS = 500;

export const POINT_ICON_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#f59e0b" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="rgba(245,158,11,0.22)"/><path d="M12 7v10"/><path d="M14.8 9.6A2.3 2.3 0 0 0 12.6 8h-1.2a1.9 1.9 0 0 0 0 3.8h1.2a1.9 1.9 0 0 1 0 3.8h-1.2a2.3 2.3 0 0 1-2.2-1.6"/></svg>';
export const COIN_ICON_SVG = POINT_ICON_SVG;

export function hasUnlimitedPoints(): boolean {
  return isInstitutionalStaff(state.organization);
}

export function computeQuestionPoints(credit?: number): number {
  const c = typeof credit === 'number' && Number.isFinite(credit) && credit > 0 ? Math.round(credit) : 2;
  return c * 25;
}

export function getPoints(): number {
  const raw = readString(StorageKeys.AI_POINTS);
  if (raw === null || raw === '') return INITIAL_POINTS;
  const parsed = parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : INITIAL_POINTS;
}

function setPoints(next: number): number {
  const clamped = Math.max(0, Math.round(next));
  writeString(StorageKeys.AI_POINTS, String(clamped));
  return clamped;
}

export function setPointsFromCloud(next: number): number {
  const clamped = Math.max(0, Math.round(next));
  writeString(StorageKeys.AI_POINTS, String(clamped));
  updatePointsUI();
  return clamped;
}

export function addPoints(amount: number): number {
  if (amount <= 0 || hasUnlimitedPoints()) return getPoints();
  const next = setPoints(getPoints() + amount);
  updatePointsUI(amount);
  notifyStateChange('progress:changed');
  return next;
}

export function spendPoints(amount: number): boolean {
  if (hasUnlimitedPoints()) return true;
  const current = getPoints();
  if (current < amount) return false;
  setPoints(current - amount);
  updatePointsUI(-amount);
  notifyStateChange('progress:changed');
  return true;
}

function ensurePointsSlot(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  document.getElementById('topPointsPill')?.remove();
  const streakPill = document.getElementById('topStreakPill');
  if (!streakPill) return null;
  let slot = document.getElementById('topPointsInline');
  if (!slot) {
    slot = document.createElement('span');
    slot.id = 'topPointsInline';
    slot.className = 'top-points-inline';
    streakPill.appendChild(slot);
  }
  return slot;
}

function spawnPointDelta(slot: HTMLElement, delta: number): void {
  const badge = document.createElement('span');
  badge.className = `points-float-delta ${delta > 0 ? 'is-gain' : 'is-spend'}`;
  badge.textContent = delta > 0 ? `+${delta}` : `${delta}`;
  slot.appendChild(badge);
  setTimeout(() => badge.remove(), 1100);
}

export function updatePointsUI(delta = 0): void {
  if (typeof document === 'undefined') return;
  const slot = ensurePointsSlot();
  if (!slot) return;
  const unlimited = hasUnlimitedPoints();
  const pts = getPoints();
  slot.innerHTML = `<span class="top-points-sep" aria-hidden="true"></span>${POINT_ICON_SVG}<span>${unlimited ? '∞' : pts}</span>`;
  if (delta !== 0) {
    slot.classList.remove('is-pop');
    void slot.offsetWidth;
    slot.classList.add('is-pop');
    spawnPointDelta(slot, delta);
  }
}
