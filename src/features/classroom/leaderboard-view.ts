import { renderAvatarSvg } from '../../shared/avatars.ts';
import { escapeHtml } from '../../shared/escape.ts';
import { getSkyRank, renderSkyIconSvg } from '../../shared/sky-rank.ts';
import { formatVisibleRoomName } from '../../shared/user-identity.ts';
import type { StudentStats } from './types.ts';

/** Katılımcıları doğru sayısı, toplam çözülen ve isme göre oyun sıralamasına dizer. */
export function sortLeaderboard(students: readonly StudentStats[]): StudentStats[] {
  return [...students].sort((a, b) => {
    if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
    const totalDiff = (b.correctCount + b.incorrectCount) - (a.correctCount + a.incorrectCount);
    if (totalDiff !== 0) return totalDiff;
    return a.name.localeCompare(b.name, 'tr');
  });
}

function presenceDot(student: StudentStats): { cls: string; label: string } {
  if (!student.isOnline || !student.visible) return { cls: 'is-offline', label: 'Sınıftan ayrıldı' };
  return { cls: 'is-online', label: 'Sınıfta' };
}

/** Hem öğretmen hem öğrenci oturum çekmecesinde ortak kullanılan canlı skor tablosu HTML'ini üretir. */
export function renderLeaderboardHtml(
  students: readonly StudentStats[],
  selfUserId = '',
  canKick = false,
): string {
  const ranked = sortLeaderboard(students);
  if (ranked.length === 0) {
    return '<div class="exit-log-empty">Henüz katılımcı yok.</div>';
  }
  return ranked.map((student, idx) => {
    const rank = getSkyRank(student.stars);
    const total = student.correctCount + student.incorrectCount;
    const dot = presenceDot(student);
    const isSelf = selfUserId && student.id === selfUserId;
    const hostIcon = student.isHost
      ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14"/><path d="m19 12-7 7-7-7"/></svg>'
      : '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="m5 12 7-7 7 7"/></svg>';
    const kickIcon = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>';
    const hostBtn = canKick && !isSelf
      ? `<button type="button" class="btn-room-tool btn-host-toggle ${student.isHost ? 'is-active' : ''}" data-action="room-toggle-host" data-target-user-id="${escapeHtml(student.id)}" data-next-host="${student.isHost ? 'false' : 'true'}" title="${student.isHost ? 'Hostluğu Al' : 'Host Yap'}" aria-label="${student.isHost ? 'Hostluğu Al' : 'Host Yap'}">${hostIcon}</button>`
      : '';
    const visibleName = formatVisibleRoomName(student.name, canKick);
    const kickBtn = canKick && !isSelf
      ? `<button type="button" class="btn-kick-member" data-action="room-kick-member" data-target-user-id="${escapeHtml(student.id)}" title="Odadan çıkar" aria-label="${escapeHtml(visibleName)} kişisini odadan çıkar">${kickIcon}</button>`
      : '';
    const avatarHtml = student.avatarId ? renderAvatarSvg(student.avatarId, 24) : '';
    return `
      <div class="student-stat-row ${isSelf ? 'is-self' : ''}" data-student-id="${escapeHtml(student.id)}">
        <div class="student-stat-identity">
          <span class="stat-rank">#${idx + 1}</span>
          <span class="presence-dot ${dot.cls}" title="${dot.label}" aria-label="${dot.label}"></span>
          ${avatarHtml}
          <div class="student-stat-meta" style="display:flex;align-items:center;gap:6px;flex-direction:row;flex-wrap:nowrap;min-width:0;">
            <span class="stat-name">${escapeHtml(visibleName)}</span>
            <span class="stat-sky-badge" title="${escapeHtml(rank.label)}">
              ${renderSkyIconSvg(rank.layer, 14)}
              <span>${escapeHtml(rank.label)}</span>
            </span>
          </div>
        </div>
        <div class="stat-badges" title="Toplam / Doğru / Yanlış">
          <span class="stat-total">${total}</span><span class="stat-sep">/</span><span class="stat-correct">${student.correctCount}</span><span class="stat-sep">/</span><span class="stat-incorrect">${student.incorrectCount}</span>
          ${hostBtn}
          ${kickBtn}
        </div>
      </div>
    `;
  }).join('');
}
