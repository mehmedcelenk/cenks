import { normalizeMascotId, type MascotId } from '../../shared/mascot-types.ts';
import { StorageKeys, type ProgressOwner } from '../../shared/storage-keys.ts';
import * as storage from '../storage.ts';
import type {
  MutableAppState,
  OrganizationMembership,
  InstitutionQuestionStat,
  RoomQuestionStat,
} from '../state-types.ts';

export function createSessionActions(_state: MutableAppState) {
  return {
    setProgressOwner(owner: ProgressOwner, ready = true): void {
      _state.progressOwner = owner;
      _state.progressReady = ready;
      _state.studyGeneration++;
      _state.organization = null;
      _state.pendingMarkedChoices = {};
      _state.revealedAnswers.clear();
      _state.revealedHints.clear();
      _state.activeMealQuestionIds.clear();
      _state.activeBoardQuestionId = null;
      _state.isLibraryMode = false;
      _state.bookletFilterMode = 'all';
      _state.contentViewMode = 'questions';
      _state.isRoomActive = false;
      _state.institutionStats = {};
      _state.roomQuestionStats = {};
      _state.questionSourceMode = 'original';
      _state.variantData = [];
    },
    setProgramMode(mode: 'AOIHL' | 'AOO' | 'AOF' | 'TYT' | 'AYT' | 'YDT' | 'ILMIHAL' | 'GIRISIMCILIK' | 'MEDRESE'): void { _state.programMode = mode; },
    setOrganization(organization: OrganizationMembership | null): void {
      _state.organization = organization;
    },
    setMascotId(id: MascotId, persist = true): void {
      const clean = normalizeMascotId(id);
      _state.mascotId = clean;
      if (persist) storage.writeString(StorageKeys.MASCOT_ID, clean);
    },
    setResponsibleCourses(map: Readonly<Record<string, readonly string[]>>, persist = true): void {
      const clean: Record<string, string[]> = {};
      for (const [program, list] of Object.entries(map)) {
        if (Array.isArray(list)) clean[program] = [...new Set(list.filter(c => typeof c === 'string' && c.trim().length > 0))];
      }
      _state.responsibleCourses = clean;
      if (persist) storage.writeJson(StorageKeys.RESPONSIBLE_COURSES, _state.responsibleCourses);
    },
    setProgramResponsibleCourses(
      mode: 'AOIHL' | 'AOO' | 'AOF' | 'TYT' | 'AYT' | 'YDT' | 'ILMIHAL' | 'GIRISIMCILIK' | 'MEDRESE',
      courses: readonly string[],
      persist = true,
    ): void {
      const unique = [...new Set(courses.filter(c => typeof c === 'string' && c.trim().length > 0))];
      _state.responsibleCourses = { ..._state.responsibleCourses, [mode]: unique };
      if (persist) storage.writeJson(StorageKeys.RESPONSIBLE_COURSES, _state.responsibleCourses);
    },
    setWaterStreak(streak: number, persist = true): void {
      _state.waterStreak = Math.max(0, streak);
      if (persist) {
        storage.writeString(StorageKeys.WATER_STREAK, String(_state.waterStreak));
        storage.writeString(StorageKeys.LAST_STREAK_DATE, new Date().toISOString().split('T')[0]);
      }
    },
    addWaterStreak(points: number, persist = true): void { this.setWaterStreak(_state.waterStreak + points, persist); },
    deductWaterStreak(deduct = 1, persist = true): void { this.setWaterStreak(_state.waterStreak - deduct, persist); },
    setColumnCount(n: number, persist = true): void {
      const valid = [1, 2, 3, 4].includes(n) ? n : 2;
      _state.currentColumnCount = valid;
      if (persist) storage.writeString(StorageKeys.COLUMN_COUNT, String(valid));
    },
    setZoomLevelIndex(idx: number): void { _state.zoomLevelIndex = idx; },
    setCanvasZoomScale(scale: number): void { _state.canvasZoomScale = Math.min(2.5, Math.max(0.85, scale)); },
    setTtsVoiceGender(gender: 'female' | 'male', persist = true): void {
      _state.ttsVoiceGender = gender;
      if (persist) storage.writeString(StorageKeys.TTS_GENDER, gender);
    },
    setTtsVoiceEngine(engine: 1 | 2 | 3, persist = true): void {
      _state.ttsVoiceEngine = engine;
      if (persist) storage.writeString(StorageKeys.TTS_ENGINE, String(engine));
    },
    setInstitutionStats(stats: Record<number, InstitutionQuestionStat>): void { _state.institutionStats = { ...stats }; },
    setRoomQuestionStats(stats: Record<number, RoomQuestionStat>): void { _state.roomQuestionStats = { ...stats }; },
    setIsRoomActive(isActive: boolean): void { _state.isRoomActive = isActive; },
    setXraySoundEnabled(enabled: boolean): void { _state.isXraySoundEnabled = enabled; },
    toggleXraySound(): boolean { _state.isXraySoundEnabled = !_state.isXraySoundEnabled; return _state.isXraySoundEnabled; },
  };
}
