import { DEFAULT_MASCOT_ID } from '../shared/mascot-types.ts';
import * as storage from './storage.ts';
import { createSessionActions } from './store/session.ts';
import { createBookletActions } from './store/booklet.ts';
import { createLibraryActions } from './store/library.ts';

export type * from './state-types.ts';
import type { AppState, MutableAppState, Question } from './state-types.ts';
export { onStateChange, notifyStateChange } from './state-events.ts';
export type { StateEventType } from './state-events.ts';

const _state: MutableAppState = {
  progressOwner: 'legacy',
  progressReady: true,
  studyGeneration: 0,
  allData: [],
  variantData: [],
  questionSourceMode: 'original',
  currentSubject: 'TDE',
  programMode: 'AOIHL',
  mascotId: DEFAULT_MASCOT_ID,
  organization: null,
  responsibleCourses: {},
  selectedCourses: new Set(),
  courseFilterMode: 'OR',
  selectedTopicKeys: new Set(),
  selectedExamPeriod: null,
  bookletQuestions: [],
  bookletFilterMode: 'all',
  contentViewMode: 'questions',
  activeSearchFilter: '',
  userMarkedChoices: {},
  pendingMarkedChoices: {},
  activeBoardQuestionId: null,
  activeMealQuestionIds: new Set(),
  revealedAnswers: new Set(),
  revealedHints: new Set(),
  currentColumnCount: 2,
  zoomLevelIndex: 1,
  canvasZoomScale: 1,
  waterStreak: 0,
  starredQuestionIds: new Set(),
  rematchQuestionIds: new Set(),
  isLibraryMode: false,
  libraryTab: 'rematch',
  isFeaturesExpanded: false,
  expandedQuestionIds: new Set(),
  eliminatedChoices: {},
  eliminatedWrongChoices: {},
  ttsVoiceGender: 'female',
  ttsVoiceEngine: 1,
  institutionStats: {},
  roomQuestionStats: {},
  isRoomActive: false,
  isXraySoundEnabled: false,
};

storage.bindProgressOwner(() => _state.progressOwner);
storage.bindProgressReady(() => _state.progressReady);

/** Dışarıya açılan salt-okunur (Compile-Time Zırhlı) durum nesnesi */
export const state: AppState = _state;

/** Micro-Store: State mutasyonlarını tek merkezden yönetir ve kalıcı depolarla eşitler. */
export const store = {
  ...createSessionActions(_state),
  ...createBookletActions(_state),
  ...createLibraryActions(_state),
};

/** Seçili kitapçık, orijinal havuz ve varyant havuzu arasından soruyu kimliğiyle bulur. */
export function findQuestionById(qid: number): Question | undefined {
  const inBooklet = _state.bookletQuestions.find(q => q.id === qid);
  if (inBooklet) return inBooklet;
  const primary = qid < 0 ? _state.variantData : _state.allData;
  const secondary = qid < 0 ? _state.allData : _state.variantData;
  return primary.find(q => q.id === qid) ?? secondary.find(q => q.id === qid);
}
