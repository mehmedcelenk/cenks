import { state } from './state.ts';
import { readString, writeString } from './storage.ts';
import { isInstitutionalStaff } from '../shared/entitlements.ts';
import { StorageKeys } from '../shared/storage-keys.ts';

export const AI_QUERY_COST = 50;
export const INITIAL_POINTS = 100;
export const RANK_UP_POINT_BONUS = 500;

export const POINT_ICON_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2 4 14h7l-1 8 10-12h-7z"/></svg>';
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

export function addPoints(amount: number): number {
  if (amount <= 0 || hasUnlimitedPoints()) return getPoints();
  const next = setPoints(getPoints() + amount);
  updatePointsUI(amount);
  return next;
}

export function spendPoints(amount: number): boolean {
  if (hasUnlimitedPoints()) return true;
  const current = getPoints();
  if (current < amount) return false;
  setPoints(current - amount);
  updatePointsUI(-amount);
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
