import { state } from '../../app/state.ts';
import {
  AOIHL_SUBJECTS,
  AOO_SUBJECTS,
  AOF_SUBJECTS,
  ILMIHAL_SUBJECTS,
  GIRISIMCILIK_SUBJECTS,
  MEDRESE_SUBJECTS,
  TYT_SUBJECTS,
  AYT_ALL_SUBJECTS,
  YDT_SUBJECTS,
  matchesSubject,
} from '../../data/subjects.js';

export function getProgramSubjectList(programMode = state.programMode) {
  if (programMode === 'AOO') return AOO_SUBJECTS;
  if (programMode === 'AOF') return AOF_SUBJECTS;
  if (programMode === 'ILMIHAL') return ILMIHAL_SUBJECTS;
  if (programMode === 'GIRISIMCILIK') return GIRISIMCILIK_SUBJECTS;
  if (programMode === 'MEDRESE') return MEDRESE_SUBJECTS;
  if (programMode === 'TYT') return TYT_SUBJECTS;
  if (programMode === 'AYT') return AYT_ALL_SUBJECTS;
  if (programMode === 'YDT') return YDT_SUBJECTS;
  return AOIHL_SUBJECTS;
}

export function getActiveSubjects() {
  const currentList = getProgramSubjectList();
  const list = [];
  const seen = new Set();

  for (const c of state.selectedCourses) {
    const s = currentList.find(subj => matchesSubject({ ders: c }, subj.id));
    if (s && !seen.has(s.id)) {
      seen.add(s.id);
      list.push(s);
    }
  }

  if (list.length === 0) {
    const fallback = currentList.find(s => s.id === state.currentSubject) || currentList[0];
    list.push(fallback);
  }

  return list;
}

export function getSubjectCourses(subject: string): string[] {
  const courses = Array.from(new Set(state.allData.filter(q => matchesSubject(q, subject)).map(q => q.ders)));
  return courses.sort((a, b) => {
    const numA = Number.parseInt(a.match(/\d+$/)?.[0] || '0', 10);
    const numB = Number.parseInt(b.match(/\d+$/)?.[0] || '0', 10);
    return numA - numB;
  });
}
