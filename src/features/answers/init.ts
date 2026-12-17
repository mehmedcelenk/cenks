import { isCurrentStudy } from '../../app/study-context.ts';
import { onStateChange, store } from '../../app/state.ts';
import { registerActions } from '../../app/actions.ts';
import type { Choice } from '../../data/question.ts';
import { clearAllMarks, handleSelectOpticalBubble, toggleSingleAnswerReveal } from './marking.ts';
import { initAnswerRateLimit } from './rate-limit.ts';

let initialized = false;

export function initAnswers(): void {
  if (initialized) return;
  initialized = true;
  initAnswerRateLimit();
  if (typeof window !== 'undefined') initSaveWarning();
  registerAnswerActions();
}

function initSaveWarning(): void {
  let warning: HTMLElement | null = null;
  function clearWarning(): void {
    warning?.remove();
    warning = null;
  }
  onStateChange('study:changed', clearWarning);
  onStateChange('answers:local-save', saved => {
    if (saved) return clearWarning();
    if (warning || typeof document === 'undefined') return;
    warning = document.createElement('div');
    warning.className = 'answer-rate-warning is-visible';
    warning.setAttribute('role', 'alert');
    warning.textContent = 'Cevaplar bu cihaza kaydedilemedi. Sayfayı kapatırsan değişiklikler kaybolabilir.';
    document.body.appendChild(warning);
  });
  window.addEventListener('focus', () => {
    if (warning && isCurrentStudy()) store.saveAnswers();
  });
}

function registerAnswerActions(): void {
  registerActions({
    'clear-all-marks': () => clearAllMarks(),
    'select-optical-choice': el => {
      const qid = el.dataset.qid ? Number(el.dataset.qid) : NaN;
      const letter = el.dataset.letter as Choice | undefined;
      if (!Number.isNaN(qid) && letter) {
        handleSelectOpticalBubble(qid, letter, el);
      }
    },
    'toggle-answer-reveal': el => {
      if (el.dataset.qid) toggleSingleAnswerReveal(Number(el.dataset.qid), el);
    },
  });
}
