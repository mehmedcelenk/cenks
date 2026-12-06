import { state, type AppState } from '../../app/state.ts';
import { readJson, writeJson } from '../../app/storage.ts';
import { StorageKeys } from '../../shared/storage-keys.ts';

interface SessionSnapshot {
  subject: string;
  questionId?: number;
  timestamp: number;
  programMode?: AppState['programMode'];
}

export function isSessionSnapshot(value: unknown): value is SessionSnapshot {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const snapshot = value as Record<string, unknown>;
  return typeof snapshot.subject === 'string'
    && typeof snapshot.timestamp === 'number'
    && (snapshot.programMode === undefined || ['AOIHL', 'AOO', 'AOF', 'ILMIHAL', 'GIRISIMCILIK', 'MEDRESE', 'TYT', 'AYT', 'YDT'].includes(String(snapshot.programMode)))
    && (snapshot.questionId === undefined || typeof snapshot.questionId === 'number');
}

export function saveSessionSnapshot(subject: string, questionId?: number): void {
  if (!subject) return;
  const safeQuestionId = typeof questionId === 'number' && questionId > 0 ? questionId : undefined;
  const snapshot: SessionSnapshot = { subject, questionId: safeQuestionId, timestamp: Date.now(), programMode: state.programMode };
  if (!writeJson(StorageKeys.RESUME_STATE, snapshot)) console.error('Oturum kaydedilemedi.');
}

export function loadSessionSnapshot(): SessionSnapshot | null {
  return readJson(StorageKeys.RESUME_STATE, isSessionSnapshot, null);
}

