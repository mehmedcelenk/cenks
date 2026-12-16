import { renderAvatarSvg } from '../../shared/avatars.ts';
import { escapeHtml } from '../../shared/escape.ts';
import { getSkyRank, renderSkyIconSvg } from '../../shared/sky-rank.ts';
import { formatVisibleRoomName } from '../../shared/user-identity.ts';
import type { StudentExitSummary } from './exit-report.ts';
import type { StudentStats } from './types.ts';

const SEV_RANK = { critical: 2, warn: 1, good: 0 } as const;

/** Katılımcıları önce rapor önemine (kırmızı → sarı → yeşil), sonra doğru sayısına göre sıralar. */
export function sortLeaderboard(
  students: readonly StudentStats[],
  reportMap?: ReadonlyMap<string, StudentExitSummary>,
): StudentStats[] {
  return [...students].sort((a, b) => {
    if (reportMap) {
      const sa = SEV_RANK[reportMap.get(a.id)?.severity ?? 'good'];
      const sb = SEV_RANK[reportMap.get(b.id)?.severity ?? 'good'];
      if (sb !== sa) return sb - sa;
    }
    if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
    const totalDiff = (b.correctCount + b.incorrectCount) - (a.correctCount + a.incorrectCount);
    if (totalDiff !== 0) return totalDiff;
    return a.name.localeCompare(b.name, 'tr');
  });
}

function presenceDot(student: StudentStats): { cls: string; label: string } {
  if (!student.isOnline) return { cls: 'is-offline', label: 'Çevrim dışı' };
  if (!student.visible) return { cls: 'is-offline', label: 'Sekme arka planda' };
  return { cls: 'is-online', label: 'Sınıfta' };
}

const MORE_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/></svg>';
const KICK_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>';

/** Birleşik Katılımcılar + Odak Raporu listesi: nokta = anlık durum, çerçeve = hak durumu, tıklayınca detay açılır. */
export function renderLeaderboardHtml(
  students: readonly StudentStats[],
  selfUserId = '',
  canKick = false,
  reportMap?: ReadonlyMap<string, StudentExitSummary>,
): string {
  const ranked = sortLeaderboard(students, reportMap);
  if (ranked.length === 0) return '<div class="exit-log-empty">Henüz katılımcı yok.</div>';

  return ranked.map((student, idx) => {
    const rank = getSkyRank(student.stars);
    const total = student.correctCount + student.incorrectCount;
    const dot = presenceDot(student);
    const isSelf = selfUserId && student.id === selfUserId;
    const visibleName = formatVisibleRoomName(student.name, canKick);
    const rep = reportMap?.get(student.id);
    const sevClass = rep ? `is-sev-${rep.severity}` : '';
    const hostIcon = student.isHost
      ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14"/><path d="m19 12-7 7-7-7"/></svg>'
      : '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="m5 12 7-7 7 7"/></svg>';
    const moreMenu = canKick && !isSelf
      ? `<details class="stat-more-menu">
          <summary class="btn-room-tool stat-more-btn" onclick="event.stopPropagation()" aria-label="İşlemler" title="İşlemler">${MORE_SVG}</summary>
          <div class="stat-more-pop">
            <button type="button" class="btn-room-tool btn-host-toggle ${student.isHost ? 'is-active' : ''}" data-action="room-toggle-host" data-target-user-id="${escapeHtml(student.id)}" data-next-host="${student.isHost ? 'false' : 'true'}">${hostIcon}<span>${student.isHost ? 'Hostluğu Al' : 'Host Yap'}</span></button>
            <button type="button" class="btn-kick-member" data-action="room-kick-member" data-target-user-id="${escapeHtml(student.id)}">${KICK_SVG}<span>Çıkar</span></button>
          </div>
        </details>`
      : '';
    const avatarHtml = student.avatarId ? renderAvatarSvg(student.avatarId, 24) : '';
    const flagsHtml = rep
      ? `<ul class="report-student-details">${rep.flags.map(f => `<li>${escapeHtml(f)}</li>`).join('')}</ul>`
      : '';

    return `
      <details class="student-stat-row ${sevClass} ${isSelf ? 'is-self' : ''}" data-student-id="${escapeHtml(student.id)}">
        <summary class="student-stat-summary">
          <div class="student-stat-identity">
            <span class="stat-rank">#${idx + 1}</span>
            <span class="presence-dot ${dot.cls}" title="${dot.label}" aria-label="${dot.label}"></span>
            ${avatarHtml}
            <div class="student-stat-meta" style="display:flex;align-items:center;gap:6px;flex-direction:row;flex-wrap:nowrap;min-width:0;">
              <span class="stat-name">${escapeHtml(visibleName)}</span>
              <span class="stat-sky-badge" title="${escapeHtml(rank.label)}">${renderSkyIconSvg(rank.layer, 14)}<span>${escapeHtml(rank.label)}</span></span>
            </div>
          </div>
          <div class="stat-badges" title="Toplam / Doğru / Yanlış">
            <span class="stat-total">${total}</span><span class="stat-sep">/</span><span class="stat-correct">${student.correctCount}</span><span class="stat-sep">/</span><span class="stat-incorrect">${student.incorrectCount}</span>
            ${moreMenu}
          </div>
        </summary>
        ${flagsHtml}
      </details>
    `;
  }).join('');
}
