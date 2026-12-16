import { registerActions } from '../../app/actions.ts';
import { onStateChange, state } from '../../app/state.ts';
import { closeBoardFocusMode, openBoardFocusMode, resetBoardPan, showClassroomQuestionOnBoard } from './board-mode.ts';
import { initScreenPen, toggleScreenPen } from './screen-pen.ts';

let initialized = false;

export function initBoard(): void {
  if (initialized) return;
  initialized = true;
  initScreenPen();
  onStateChange('welcome:home', () => {
    if (state.activeBoardQuestionId !== null) closeBoardFocusMode(true);
  });
  onStateChange('classroom:present-question', payload => {
    if (!payload || typeof payload !== 'object') return;
    const questionId = (payload as { questionId?: unknown }).questionId;
    if (Number.isSafeInteger(questionId)) showClassroomQuestionOnBoard(questionId as number);
  });
  registerActions({
    'reset-board-pan': () => resetBoardPan(),
    'close-board-focus': () => closeBoardFocusMode(),
    'open-board-focus': (el, ev) => {
      if (el.dataset.qid) openBoardFocusMode(Number(el.dataset.qid), ev);
    },
    'toggle-screen-pen': () => toggleScreenPen(),
  });
}
