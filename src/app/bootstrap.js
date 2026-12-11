import { initializeStudySession } from '../features/welcome/study-session.ts';
import { state, store } from './state.ts';
import { readString } from './storage.ts';
import { updatePrayerCountdown } from '../features/prayer/prayer.js';
import { initBookletCanvasZoom, initTheme, initAccentColor, setColumnCount } from '../features/appearance/preferences.ts';
import { StorageKeys } from '../shared/storage-keys.ts';
import { loadSavedChoices } from '../features/answers/marking.ts';
import { initChoiceElimination } from '../features/annotations/eliminate-choice.ts';
import { initRoomFeature } from '../features/classroom/room-ui.ts';
import { initEnglish } from '../features/english/init.ts';
import { loadLibraryData } from '../features/library/library-model.ts';
import { initCatalog } from '../features/library/catalog-init.ts';
import { initQuestionAids } from '../features/library/question-aids.ts';
import { LIBRARY_CATALOG_ENABLED } from '../shared/library-catalog-config.ts';
import { initLibrary } from '../features/library/init.ts';
import { initAnswers } from '../features/answers/init.ts';
import { initAppearance } from '../features/appearance/init.ts';
import { initBooklet } from '../features/booklet/init.ts';
import { initSubjects } from '../features/subjects/init.ts';
import { initBoard } from '../features/board/init.ts';
import { initPrint } from '../features/print/init.ts';
import { initSearch } from '../features/search/init.ts';
import { initTde } from '../features/tde/init.ts';
import { initLessons } from '../features/lessons/init.ts';
import { initMascot } from '../features/mascot/init.ts';
import { MASCOT_ENABLED } from '../shared/mascot-config.ts';
import { initGamification } from '../features/gamification/init.ts';
import { loadStreak } from '../features/gamification/streak.ts';
import { loadSessionSnapshot } from '../features/booklet/resume.ts';
import { initWelcome } from '../features/welcome/init.ts';
import { requireResponsibleCourses } from '../features/welcome/profile-screen.ts';
import { parseRecoveryTokenFromHash } from '../features/welcome/auth-recovery.ts';
import { setUnifiedMode } from '../features/booklet/filter.ts';
import { roomService } from '../features/classroom/room-service.ts';
import { closeSubjectDrawer, openSubjectDrawer } from '../features/subjects/drawer.ts';
import { setSubject } from '../features/subjects/selection.js';
import { initAppUpdate } from './update.ts';
import { initYoutubeFeed } from '../features/youtube/init.ts';
import { initAiAssistant } from '../features/ai/init.ts';

export async function startApp() {
  initializeStudySession();
  // Bulut senkronu tamamlanmadan kullanıcıyı hemen ders seçimine atma
  if (!parseRecoveryTokenFromHash(window.location.hash)) {
    setTimeout(() => requireResponsibleCourses(), 1400);
  }
  initAnswers();
  initAppearance();
  initBooklet();
  initSubjects();
  initBoard();
  initPrint();
  initSearch();
  initTde();
  const LESSONS_ENABLED = false;
  if (LESSONS_ENABLED) initLessons();
  if (MASCOT_ENABLED) initMascot();
  if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
  loadSavedChoices();
  loadLibraryData();
  loadStreak();
  initGamification();
  initTheme();
  initAccentColor();
  initEnglish();
  initBookletCanvasZoom();
  initChoiceElimination();
  initRoomFeature();
  initLibrary();
  initQuestionAids();
  if (LIBRARY_CATALOG_ENABLED) initCatalog();
  try {
    initApp();
    const hasActiveRoom = await roomService.restoreSessionIfActive().catch(error => {
      console.error('[Classroom restore]', error);
      return false;
    });

    initWelcome({
      closeSubjectDrawer,
      getSavedSession: loadSessionSnapshot,
      createRoom: (roomName) => roomService.createRoom(roomName),
      joinRoom: (target) => roomService.joinRoom(target),
      listOpenRooms: () => roomService.listOpenRooms(),
      leaveRoom: () => roomService.leaveRoom(),
      getRoomState: () => roomService.getState(),
      subscribeRoom: (listener) => roomService.subscribe(listener),
      loadSubject: setSubject,
      openSubjectDrawer,
      setUnifiedMode,
    }, { autoShow: !hasActiveRoom });
    initAppUpdate(roomService);
    initYoutubeFeed();
    initAiAssistant();
  } catch (error) {
    console.error(error);
  }
  updatePrayerCountdown();
  setInterval(updatePrayerCountdown, 1000);
}

export function initApp() {
  const savedCols = readString(StorageKeys.COLUMN_COUNT);
  if (savedCols) store.setColumnCount(parseInt(savedCols, 10) || 2, false);
  setColumnCount(state.currentColumnCount);
}
