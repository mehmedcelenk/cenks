import { escapeHtml } from '../../shared/escape.ts';
import { onStateChange, state } from '../../app/state.ts';
import { getActiveQuestionCard, getCardChoiceRow } from '../booklet/card-query.ts';

let activeExplanationEl: HTMLElement | null = null;
let activeExplanationTimeout: ReturnType<typeof setTimeout> | null = null;
let activeTargetEl: HTMLElement | null = null;

export function hasGenuineExplanation(text?: string | null): boolean {
  if (!text) return false;
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (trimmed.includes('konusuna göre; doğru yanıt') && trimmed.includes('seçeneğindeki')) {
    return false;
  }
  return true;
}

/**
 * Sorunun doğru şıkkına veya hedeflenen elemente sivri uçlu açıklama baloncuğu açar.
 * İngilizce vocab-bubble mantığıyla %100 birebir aynı çalışır.
 */
function resolveExplanationTarget(qid: number, correctChoice: string | undefined, targetEl?: HTMLElement | null): HTMLElement | null {
  const activeCard = getActiveQuestionCard(qid, targetEl);
  let el: HTMLElement | null = targetEl || null;
  if (el && !el.classList.contains('optical-bubble')) {
    el = el.querySelector<HTMLElement>('.optical-bubble') || el;
  }
  if (!el && correctChoice && activeCard) {
    const correctRow = getCardChoiceRow(activeCard, correctChoice);
    el = correctRow?.querySelector<HTMLElement>('.optical-bubble') || correctRow;
  }
  return el || activeCard || null;
}

function positionExplanationBubble(bubble: HTMLElement, el: HTMLElement): void {
  const rect = el.getBoundingClientRect();
  const scrollLeft = window.pageXOffset || document.documentElement.scrollLeft;
  const scrollTop = window.pageYOffset || document.documentElement.scrollTop;

  let top = rect.top + scrollTop;
  const targetCenterX = rect.left + scrollLeft + (rect.width / 2);
  if (rect.top < 70) {
    bubble.classList.add('bubble-below');
    top = rect.bottom + scrollTop;
  }
  bubble.style.top = top + 'px';

  const questionCard = el.closest<HTMLElement>('.booklet-question');
  const pageContainer = el.closest<HTMLElement>('.booklet-page, .board-question-stage') || document.body;
  const containerRect = (questionCard || pageContainer).getBoundingClientRect();
  const containerLeft = containerRect.left + scrollLeft;
  const containerRight = containerRect.right + scrollLeft;

  const maxAllowedWidth = Math.min(380, Math.max(220, containerRect.width - 8));
  bubble.style.maxWidth = `${maxAllowedWidth}px`;
  bubble.style.width = 'max-content';

  const bubbleRect = bubble.getBoundingClientRect();
  let bubbleLeft = targetCenterX - 24;
  if (bubbleLeft + bubbleRect.width > containerRight - 4) bubbleLeft = containerRight - 4 - bubbleRect.width;
  if (bubbleLeft < containerLeft + 4) bubbleLeft = containerLeft + 4;

  bubble.style.left = `${bubbleLeft}px`;
  const arrowPos = Math.max(14, Math.min(bubbleRect.width - 14, targetCenterX - bubbleLeft));
  bubble.style.setProperty('--arrow-left', `${arrowPos}px`);
}

export function showAnswerExplanationBubble(qid: number, targetEl?: HTMLElement | null): void {
  hideAnswerExplanationBubble();

  const q = state.bookletQuestions.find(item => item.id === qid)
    || state.allData.find(item => item.id === qid);
  if (!q || !q.dogru_nedeni || !hasGenuineExplanation(q.dogru_nedeni)) return;

  const el = resolveExplanationTarget(qid, q.dogru_cevap, targetEl);
  if (!el) return;

  activeTargetEl = el;
  const bubble = document.createElement('div');
  bubble.id = 'activeExplanationBubble';
  bubble.className = 'answer-explanation-bubble';
  bubble.innerHTML = `<span>${escapeHtml(q.dogru_nedeni)}</span>`;

  document.body.appendChild(bubble);
  activeExplanationEl = bubble;
  positionExplanationBubble(bubble, el);

  activeExplanationTimeout = setTimeout(() => {
    bubble.style.animation = 'explanationBubblePopOut 0.2s cubic-bezier(0.16, 1, 0.3, 1) forwards';
    setTimeout(() => hideAnswerExplanationBubble(), 180);
  }, 13500);
}

export function hideAnswerExplanationBubble(): void {
  if (activeExplanationTimeout) {
    clearTimeout(activeExplanationTimeout);
    activeExplanationTimeout = null;
  }
  if (activeExplanationEl) {
    activeExplanationEl.remove();
    activeExplanationEl = null;
  }
  activeTargetEl = null;
}

if (typeof document !== 'undefined') {
  document.addEventListener('click', (e) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    if (
      activeExplanationEl &&
      !target.closest('.answer-explanation-bubble') &&
      !target.closest('.optical-choice-row') &&
      !target.closest('[data-action="toggle-answer-reveal"]') &&
      !target.closest('.btn-conf-opt')
    ) {
      hideAnswerExplanationBubble();
    }
  });
}

onStateChange('board:render-question', () => hideAnswerExplanationBubble(), -5);
onStateChange('booklet:ensure-question', () => hideAnswerExplanationBubble(), -5);
