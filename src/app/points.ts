import { state } from './state.ts';
import { readString, writeString } from './storage.ts';
import { isInstitutionalPlanActive, isInstitutionalStaff } from '../shared/entitlements.ts';
import { StorageKeys } from '../shared/storage-keys.ts';

export const AI_QUERY_COST = 20;
export const INITIAL_POINTS = 40;
export const RANK_UP_POINT_BONUS = 100;

export const COIN_ICON_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v10"/><path d="M14.5 9.5a2.5 2.5 0 0 0-5 0c0 2 5 1.5 5 3.5a2.5 2.5 0 0 1-5 0"/></svg>';

export function hasUnlimitedPoints(): boolean {
  return isInstitutionalStaff(state.organization) || isInstitutionalPlanActive(state.organization);
}

export function computeQuestionPoints(credit?: number): number {
  const c = typeof credit === 'number' && Number.isFinite(credit) && credit > 0 ? Math.round(credit) : 2;
  return c * 10;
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

function ensurePointsPill(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  let pill = document.getElementById('topPointsPill');
  if (pill) return pill;
  const container = document.querySelector('.top-center-badge-container');
  if (!container) return null;
  pill = document.createElement('span');
  pill.id = 'topPointsPill';
  pill.className = 'top-points-pill';
  pill.title = 'Yapay Zeka Puanı';
  container.appendChild(pill);
  return pill;
}

function spawnPointDelta(pill: HTMLElement, delta: number): void {
  const badge = document.createElement('span');
  badge.className = `points-float-delta ${delta > 0 ? 'is-gain' : 'is-spend'}`;
  badge.textContent = delta > 0 ? `+${delta}` : `${delta}`;
  pill.appendChild(badge);
  setTimeout(() => badge.remove(), 1100);
}

export function updatePointsUI(delta = 0): void {
  if (typeof document === 'undefined') return;
  const pill = ensurePointsPill();
  if (!pill) return;
  if (hasUnlimitedPoints()) {
    pill.hidden = true;
    return;
  }
  pill.hidden = false;
  const pts = getPoints();
  pill.innerHTML = `${COIN_ICON_SVG}<span>${pts}</span>`;
  if (delta !== 0) {
    pill.classList.remove('is-pop');
    void pill.offsetWidth;
    pill.classList.add('is-pop');
    spawnPointDelta(pill, delta);
  }
}
