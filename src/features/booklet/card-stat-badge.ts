import { getActiveSortMode } from './multi-filter.ts';
import type { Question } from '../../data/question.ts';
import { state } from '../../app/state.ts';
import { getQuestionInstitutionMetrics, getQuestionRoomMetrics } from '../../shared/question-filter.ts';

export function renderQuestionStatBadge(q: Question): string {
  const roomStat = state.roomQuestionStats[q.id];
  const roomMetrics = getQuestionRoomMetrics(roomStat);

  const instStat = state.institutionStats[q.id];
  const instMetrics = getQuestionInstitutionMetrics(q, instStat);

  const showInstitution = state.bookletFilterMode === 'institution' || getActiveSortMode() === 'most-wrong';
  let html = '';

  if (!showInstitution && state.isRoomActive && roomMetrics.total > 0) {
    if (roomMetrics.wrong > 0) {
      html += `<span class="q-stat-badge q-stat-badge-room has-error" title="Oda İstatistiği: ${roomMetrics.wrong} Yanlış, ${roomMetrics.correct} Doğru (%${roomMetrics.wrongRate} Hata)">👥 Oda: 🔴 ${roomMetrics.wrong}Y · 🟢 ${roomMetrics.correct}D</span>`;
    } else {
      html += `<span class="q-stat-badge q-stat-badge-room all-correct" title="Oda İstatistiği: ${roomMetrics.correct} Doğru">👥 Oda: 🟢 ${roomMetrics.correct}D</span>`;
    }
  }

  if (showInstitution && instMetrics.total > 0) {
    const wrongPct = Math.round((instMetrics.wrong / instMetrics.total) * 100);
    const correctPct = 100 - wrongPct;
    html += `<span class="q-stat-ratio" title="${instMetrics.wrong} Yanlış · ${instMetrics.correct} Doğru"><span class="q-stat-num is-wrong">${instMetrics.wrong}</span><span class="q-stat-track" aria-hidden="true"><span class="q-stat-fill is-wrong" style="width:${wrongPct}%"></span><span class="q-stat-fill is-correct" style="width:${correctPct}%"></span></span><span class="q-stat-num is-correct">${instMetrics.correct}</span></span>`;
  }

  return html;
}
