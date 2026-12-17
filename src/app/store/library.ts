import type { Choice } from '../../data/question.ts';
import { StorageKeys } from '../../shared/storage-keys.ts';
import { notifyStateChange } from '../state-events.ts';
import * as storage from '../storage.ts';
import type { MutableAppState, LibraryTab } from '../state-types.ts';

export function createLibraryActions(_state: MutableAppState) {
  function saveAnswers(): void {
    if (!_state.progressReady || _state.progressOwner === 'locked') return;
    const saved = storage.writeJson(StorageKeys.USER_CHOICES, _state.userMarkedChoices);
    notifyStateChange('answers:local-save', saved);
  }

  return {
    saveAnswers,
    setUserMarkedChoice(qid: number, choice: Choice, persist = true): void {
      _state.userMarkedChoices[qid] = choice;
      if (persist) saveAnswers();
    },
    removeUserMarkedChoice(qid: number, persist = true): void {
      delete _state.userMarkedChoices[qid];
      if (persist) saveAnswers();
    },
    clearAllUserMarkedChoices(persist = true): void {
      _state.userMarkedChoices = {};
      if (persist) saveAnswers();
    },
    setUserMarkedChoices(choices: Record<number, Choice>, persist = true): void {
      _state.userMarkedChoices = { ...choices };
      if (persist) saveAnswers();
    },
    setPendingChoice(qid: number, choice: Choice): void { _state.pendingMarkedChoices[qid] = choice; },
    clearPendingChoice(qid: number): void { delete _state.pendingMarkedChoices[qid]; },
    clearAllPendingChoices(): void { _state.pendingMarkedChoices = {}; },
    toggleEliminatedChoice(qid: number, choice: Choice, persist = true): boolean {
      const list = _state.eliminatedChoices[qid] || [];
      const idx = list.indexOf(choice);
      let isNowEliminated = false;
      if (idx > -1) {
        const updated = [...list];
        updated.splice(idx, 1);
        if (updated.length === 0) {
          delete _state.eliminatedChoices[qid];
        } else {
          _state.eliminatedChoices[qid] = updated;
        }
        isNowEliminated = false;
      } else {
        _state.eliminatedChoices[qid] = [...list, choice];
        isNowEliminated = true;
      }
      if (persist) storage.writeJson(StorageKeys.ELIMINATED_CHOICES, _state.eliminatedChoices);
      return isNowEliminated;
    },
    setEliminatedChoices(eliminated: Record<number, Choice[]>, persist = true): void {
      _state.eliminatedChoices = { ...eliminated };
      if (persist) storage.writeJson(StorageKeys.ELIMINATED_CHOICES, _state.eliminatedChoices);
    },
    clearAllEliminatedChoices(persist = true): void {
      _state.eliminatedChoices = {};
      if (persist) storage.writeJson(StorageKeys.ELIMINATED_CHOICES, _state.eliminatedChoices);
    },
    setEliminatedWrongChoice(qid: number, choice: Choice, persist = true): void {
      _state.eliminatedWrongChoices[qid] = choice;
      if (persist) storage.writeJson(StorageKeys.ELIMINATED_WRONG_CHOICES, _state.eliminatedWrongChoices);
    },
    removeEliminatedWrongChoice(qid: number, persist = true): void {
      delete _state.eliminatedWrongChoices[qid];
      if (persist) storage.writeJson(StorageKeys.ELIMINATED_WRONG_CHOICES, _state.eliminatedWrongChoices);
    },
    setEliminatedWrongChoices(map: Record<number, Choice>, persist = true): void {
      _state.eliminatedWrongChoices = { ...map };
      if (persist) storage.writeJson(StorageKeys.ELIMINATED_WRONG_CHOICES, _state.eliminatedWrongChoices);
    },
    clearAllEliminatedWrongChoices(persist = true): void {
      _state.eliminatedWrongChoices = {};
      if (persist) storage.writeJson(StorageKeys.ELIMINATED_WRONG_CHOICES, _state.eliminatedWrongChoices);
    },
    setStarredQuestionIds(ids: Iterable<number>, persist = true): void {
      _state.starredQuestionIds = new Set(ids);
      if (persist) storage.writeJson(StorageKeys.STARRED_QUESTIONS, Array.from(_state.starredQuestionIds));
    },
    toggleStarredQuestion(id: number, persist = true): boolean {
      const isNowStarred = !_state.starredQuestionIds.has(id);
      if (isNowStarred) {
        _state.starredQuestionIds.add(id);
      } else {
        _state.starredQuestionIds.delete(id);
      }
      if (persist) storage.writeJson(StorageKeys.STARRED_QUESTIONS, Array.from(_state.starredQuestionIds));
      return isNowStarred;
    },
    setRematchQuestionIds(ids: Iterable<number>, persist = true): void {
      _state.rematchQuestionIds = new Set(ids);
      if (persist) storage.writeJson(StorageKeys.REMATCH_QUESTIONS, Array.from(_state.rematchQuestionIds));
    },
    addRematchQuestion(id: number, persist = true): void {
      _state.rematchQuestionIds.add(id);
      if (persist) storage.writeJson(StorageKeys.REMATCH_QUESTIONS, Array.from(_state.rematchQuestionIds));
    },
    removeRematchQuestion(id: number, persist = true): void {
      _state.rematchQuestionIds.delete(id);
      if (persist) storage.writeJson(StorageKeys.REMATCH_QUESTIONS, Array.from(_state.rematchQuestionIds));
    },
    setLibraryMode(isLibrary: boolean, tab: LibraryTab = 'rematch'): void {
      _state.isLibraryMode = isLibrary;
      _state.libraryTab = tab;
    },
  };
}
