import { diagramFrom, type Diagram } from './diagram.ts';
import type { Question } from '../../data/question.ts';
import { isRecord } from '../../shared/guards.ts';

export interface Step {
  say: string;
  write?: string;
  diagram?: Diagram;
  letter?: string;
  focus?: string;
  reveal?: boolean;
}
function short(value: unknown, max = 600): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max;
}

export function lessonSteps(q: Question, plan: unknown): Step[] | null {
  if (!isRecord(plan) || plan.uncertain || plan.answer !== q.dogru_cevap || !isRecord(plan.reasons)
    || !Array.isArray(plan.steps) || !plan.steps.length || plan.steps.length > 3) return null;
  const steps: Step[] = [{ say: q.soru }];
  const focus = short(plan.focus, 120) && q.soru.includes(plan.focus) ? plan.focus : '';
  for (const item of plan.steps) {
    if (!isRecord(item) || !short(item.say) || !short(item.write, 140)) return null;
    steps.push({ say: item.say, write: item.write, diagram: diagramFrom(item.diagram), focus });
  }
  const answer = q.dogru_cevap;
  const letters = Object.keys(q.secenekler).filter(l => l !== answer);
  for (const letter of [answer, ...letters]) {
    const reason = plan.reasons[letter];
    if (!short(reason)) return null;
    const label = letter === answer ? 'Doğru cevap ' + letter : letter + ' seçeneği';
    steps.push({ say: label + '. ' + reason, letter, reveal: true });
  }
  return steps;
}

export function readingSteps(q: Question): Step[] {
  const steps: Step[] = [{ say: q.soru }];
  if (q.ipucu) steps.push({ say: q.ipucu });
  const answer = q.dogru_cevap;
  steps.push({ say: 'Doğru cevap ' + answer + '. ' + q.secenekler[answer] + '. ' + (q.dogru_nedeni || ''),
    letter: answer, reveal: true });
  return steps;
}
