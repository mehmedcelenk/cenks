import { renderAvatarSvg } from '../../shared/avatars.ts';
import { escapeHtml } from '../../shared/escape.ts';
import { getSkyRank, renderSkyIconSvg } from '../../shared/sky-rank.ts';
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
    const hostBtn = canKick && !isSelf
      ? `<button type="button" class="btn-room-tool btn-host-toggle" data-action="room-toggle-host" data-target-user-id="${escapeHtml(student.id)}" data-next-host="${student.isHost ? 'false' : 'true'}">${student.isHost ? 'Hostluğu Al' : 'Host Yap'}</button>`
      : '';
    const kickBtn = canKick && !isSelf
      ? `<button type="button" class="btn-kick-member" data-action="room-kick-member" data-target-user-id="${escapeHtml(student.id)}" title="Odadan çıkar" aria-label="${escapeHtml(student.name)} kişisini odadan çıkar">Çıkar</button>`
      : '';
    const avatarHtml = student.avatarId ? renderAvatarSvg(student.avatarId, 24) : '';
    return `
      <div class="student-stat-row ${isSelf ? 'is-self' : ''}" data-student-id="${escapeHtml(student.id)}">
        <div class="student-stat-identity">
          <span class="stat-rank">#${idx + 1}</span>
          <span class="presence-dot ${dot.cls}" title="${dot.label}" aria-label="${dot.label}"></span>
          ${avatarHtml}
          <div class="student-stat-meta">
            <span class="stat-name">${escapeHtml(student.name)}${isSelf ? ' (Sen)' : ''}</span>
            <span class="stat-sky-badge" title="${escapeHtml(rank.label)}">
              ${renderSkyIconSvg(rank.layer, 15)}
              <span>${escapeHtml(rank.label)}</span>
            </span>
          </div>
        </div>
        <div class="stat-badges">
          <span class="stat-total" title="Toplam çözülen">${total} soru</span>
          <span class="stat-correct" title="Doğru sayısı">${student.correctCount} doğru</span>
          <span class="stat-incorrect" title="Yanlış sayısı">${student.incorrectCount} yanlış</span>
          ${hostBtn}
          ${kickBtn}
        </div>
      </div>
    `;
  }).join('');
}
