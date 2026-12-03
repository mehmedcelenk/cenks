import {
  state,
  store,
  onStateChange,
  type AnswerMarkedPayload,
} from '../../app/state.ts';
import { readJson } from '../../app/storage.ts';
import { isInstitutionalStaff } from '../../shared/entitlements.ts';
import { StorageKeys } from '../../shared/storage-keys.ts';
import { isCurrentStudy, scheduleCloudSync } from '../../app/study-context.ts';

function isArray(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

function isSafeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

let initialized = false;

function isAnswerMarkedPayload(value: unknown): value is AnswerMarkedPayload {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<AnswerMarkedPayload>;
  return Number.isSafeInteger(candidate.qid)
    && typeof candidate.isCorrect === 'boolean';
}

export function initLibrary(): void {
  if (initialized) return;
  initialized = true;

  onStateChange('answer:marked', (payload) => {
    if (!isAnswerMarkedPayload(payload) || isInstitutionalStaff(state.organization)) return;
    if (payload.isCorrect) {
      if (state.rematchQuestionIds.has(payload.qid)) {
        removeFromRematch(payload.qid);
      }
    } else {
      addToRematch(payload.qid);
    }
  }, 40);

  onStateChange('booklet:refresh', () => {
    updateLibraryBadgeUI();
  }, 40);
}

export function loadLibraryData(): void {
  const starred = readJson(StorageKeys.STARRED_QUESTIONS, isArray, []).filter(isSafeInteger);
  store.setStarredQuestionIds(starred, false);
  const rematch = isInstitutionalStaff(state.organization)
    ? []
    : readJson(StorageKeys.REMATCH_QUESTIONS, isArray, []).filter(isSafeInteger);
  store.setRematchQuestionIds(rematch, false);

  updateLibraryBadgeUI();
}

export function saveStarred(): void {
  if (!isCurrentStudy()) return;
  store.setStarredQuestionIds(state.starredQuestionIds, true);
  updateLibraryBadgeUI();
  scheduleCloudSync();
}

export function saveRematch(): void {
  if (!isCurrentStudy() || isInstitutionalStaff(state.organization)) return;
  store.setRematchQuestionIds(state.rematchQuestionIds, true);
  updateLibraryBadgeUI();
  scheduleCloudSync();
}

export function saveLibraryToStorage(): void {
  saveStarred();
  saveRematch();
}

export function toggleStarQuestion(id: number): boolean {
  if (!isCurrentStudy()) return false;
  const isStarred = store.toggleStarredQuestion(id, true);
  updateLibraryBadgeUI();
  scheduleCloudSync();
  return isStarred;
}

export function addToRematch(id: number): void {
  if (!isCurrentStudy() || isInstitutionalStaff(state.organization)) return;
  store.addRematchQuestion(id, true);
  updateLibraryBadgeUI();
  scheduleCloudSync();
}

export function removeFromRematch(id: number): void {
  if (!isCurrentStudy() || isInstitutionalStaff(state.organization)) return;
  store.removeRematchQuestion(id, true);
  updateLibraryBadgeUI();
  scheduleCloudSync();
}

export function updateLibraryBadgeUI(): void {
  if (typeof document === 'undefined') return;
  const badge = document.getElementById('lblRematchBadge');
  if (badge) {
    const count = isInstitutionalStaff(state.organization) ? 0 : state.rematchQuestionIds.size;
    badge.textContent = String(count);
    badge.style.display = count > 0 ? 'inline-flex' : 'none';
  }
}
