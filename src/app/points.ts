import { state } from './state.ts';
import { readString, writeString } from './storage.ts';
import { isInstitutionalStaff } from '../shared/entitlements.ts';
import { StorageKeys } from '../shared/storage-keys.ts';

export const AI_QUERY_COST = 20;
export const INITIAL_POINTS = 40;
export const RANK_UP_POINT_BONUS = 100;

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
  if (amount <= 0 || isInstitutionalStaff(state.organization)) return getPoints();
  const next = setPoints(getPoints() + amount);
  updatePointsUI(amount);
  return next;
}

export function spendPoints(amount: number): boolean {
  if (isInstitutionalStaff(state.organization)) return true;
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
  if (isInstitutionalStaff(state.organization)) {
    pill.hidden = true;
    return;
  }
  pill.hidden = false;
  const pts = getPoints();
  pill.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg><span>${pts}</span>`;
  if (delta !== 0) {
    pill.classList.remove('is-pop');
    void pill.offsetWidth;
    pill.classList.add('is-pop');
    spawnPointDelta(pill, delta);
  }
}
