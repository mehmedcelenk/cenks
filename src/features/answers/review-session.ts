import { onStateChange, state, store } from '../../app/state.ts';
import type { Choice } from '../../data/question.ts';

const answers = new Map<number, Choice>();

export function resetReviewSessionAnswers(): void {
  answers.clear();
  for (const id of state.revealedAnswers) store.toggleAnswerReveal(id);
  store.clearAllPendingChoices();
}

export function recordReviewAnswer(id: number, choice: Choice): void {
  answers.set(id, choice);
}

export function visibleChoice(id: number): Choice | undefined {
  const mode = state.bookletFilterMode;
  if (mode === 'review' || mode === 'rematch') return answers.get(id);
  return mode === 'room' ? undefined : state.userMarkedChoices[id];
}

onStateChange('study:changed', resetReviewSessionAnswers);
