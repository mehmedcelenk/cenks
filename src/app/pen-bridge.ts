import type { DrawingStroke, StrokePoint } from '../data/question-drawings.ts';

export interface QuestionPenSessionConfig {
  readonly card: HTMLElement;
  readonly initialStrokes: readonly DrawingStroke[];
  readonly toolbar: HTMLElement;
  readonly onLivePoint: (strokeIdx: number, color: string, width: number, pt: StrokePoint) => void;
  readonly onSyncStrokes: (strokes: DrawingStroke[]) => void;
  readonly onClose: () => void;
}

export interface QuestionPenSessionHandle {
  readonly getStrokes: () => DrawingStroke[];
  readonly clear: () => void;
  readonly resetTimer: () => void;
  readonly close: () => void;
}

type Opener = (config: QuestionPenSessionConfig) => QuestionPenSessionHandle | null;
let opener: Opener | null = null;

export function registerQuestionPenOpener(fn: Opener): void {
  opener = fn;
}

export function openQuestionPenSession(config: QuestionPenSessionConfig): QuestionPenSessionHandle | null {
  return opener ? opener(config) : null;
}
