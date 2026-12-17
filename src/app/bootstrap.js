import { initializeStudySession } from '../features/welcome/study-session.ts';
import { state, store } from './state.ts';
import { readString } from './storage.ts';
import { initBookletCanvasZoom, initTheme, initAccentColor, setColumnCount } from '../features/appearance/preferences.ts';
import { StorageKeys } from '../shared/storage-keys.ts';
import { initChoiceElimination } from '../features/annotations/eliminate-choice.ts';
import { initRoomFeature } from '../features/classroom/room-ui.ts';
import { initEnglish } from '../features/english/init.ts';
import { initQuestionAids } from '../features/library/question-aids.ts';
import { initLibrary } from '../features/library/init.ts';
import { initAnswers } from '../features/answers/init.ts';
import { initAppearance } from '../features/appearance/init.ts';
import { initNarrator } from '../features/narrator/player.ts';
import { initBooklet } from '../features/booklet/init.ts';
import { initSubjects } from '../features/subjects/init.ts';
import { initBoard } from '../features/board/init.ts';
import { initPrint } from '../features/print/init.ts';
import { initSearch } from '../features/search/init.ts';
import { initGamification } from '../features/gamification/init.ts';
import { loadSessionSnapshot } from '../features/booklet/resume.ts';
import { initWelcome } from '../features/welcome/init.ts';
import { setUnifiedMode } from '../features/booklet/filter.ts';
import { roomService } from '../features/classroom/room-service.ts';
import { closeSubjectDrawer, openSubjectDrawer } from '../features/subjects/drawer.ts';
import { setSubject } from '../features/subjects/selection.js';
import { initAppUpdate } from './update.ts';
import { initYoutubeFeed } from '../features/youtube/init.ts';

function startOptional(name, start) {
  try {
    start();
    return true;
  } catch (error) {
    console.error(`[${name}] Başlatılamadı`, error);
    return false;
  }
}

async function startClassroom() {
  if (!startOptional('Sınıf', initRoomFeature)) return false;
  try {
    return await roomService.restoreSessionIfActive();
  } catch (error) {
    console.error('[Sınıf] Oturum geri yüklenemedi', error);
    return false;
  }
}

export async function startApp() {
  initializeStudySession();
  initAnswers();
  initAppearance();
  initBooklet();
  startOptional('Anlatıcı', initNarrator);
  initSubjects();
  startOptional('Tahta', initBoard);
  startOptional('Yazdırma', initPrint);
  startOptional('Arama', initSearch);
  if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(error => console.warn('[Bildirimler]', error));
  }
  startOptional('Puan', initGamification);
  initTheme();
  initAccentColor();
  startOptional('İngilizce', initEnglish);
  initBookletCanvasZoom();
  initChoiceElimination();
  initLibrary();
  startOptional('Soru yardımcıları', initQuestionAids);
  initApp();

  const hasActiveRoom = await startClassroom();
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
  startOptional('Güncelleme', () => initAppUpdate(roomService));
  startOptional('YouTube', initYoutubeFeed);
}

export function initApp() {
  const savedCols = readString(StorageKeys.COLUMN_COUNT);
  if (savedCols) store.setColumnCount(parseInt(savedCols, 10) || 2, false);
  setColumnCount(state.currentColumnCount);
}
