import { renderAvatarSvg } from '../../shared/avatars.ts';
import { escapeHtml } from '../../shared/escape.ts';
import { getSkyRank, renderSkyIconSvg } from '../../shared/sky-rank.ts';
import { formatVisibleRoomName } from '../../shared/user-identity.ts';
import { KICK_SVG, MORE_SVG } from '../../shared/icons.ts';
import { SEVERITY_RANK, type StudentExitSummary } from './exit-report.ts';
import type { StudentStats } from './types.ts';

/** Katılımcıları önce rapor önemine (kırmızı → sarı → yeşil), sonra doğru sayısına göre sıralar. */
export function sortLeaderboard(
  students: readonly StudentStats[],
  reportMap?: ReadonlyMap<string, StudentExitSummary>,
): StudentStats[] {
  return [...students].sort((a, b) => {
    if (reportMap) {
      const sa = SEVERITY_RANK[reportMap.get(a.id)?.severity ?? 'good'];
      const sb = SEVERITY_RANK[reportMap.get(b.id)?.severity ?? 'good'];
      if (sb !== sa) return sb - sa;
    }
    if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
    const totalDiff = (b.correctCount + b.incorrectCount) - (a.correctCount + a.incorrectCount);
    if (totalDiff !== 0) return totalDiff;
    return a.name.localeCompare(b.name, 'tr');
  });
}

export interface StudentStatRowOptions {
  readonly index: number;
  readonly id: string;
  readonly name: string;
  readonly isOnline: boolean;
  readonly visible: boolean;
  readonly correctCount: number;
  readonly incorrectCount: number;
  readonly canSeeFullName: boolean;
  readonly isSelf?: boolean;
  readonly avatarId?: string | null;
  readonly skyRankHtml?: string;
  readonly roomTag?: string;
  readonly actionsHtml?: string;
  readonly report?: StudentExitSummary;
}

/** Tekli sınıf ve toplu yönetim için ortak katılımcı satırı bileşeni. */
export function renderStudentStatRowHtml(opts: StudentStatRowOptions): string {
  const total = opts.correctCount + opts.incorrectCount;
  const dot = !opts.isOnline || !opts.visible
    ? { cls: 'is-offline', label: 'Sınıftan ayrıldı' }
    : { cls: 'is-online', label: 'Sınıfta' };
  const visibleName = formatVisibleRoomName(opts.name, opts.canSeeFullName);
  const sevClass = opts.report ? `is-sev-${opts.report.severity}` : '';
  const avatarHtml = opts.avatarId ? renderAvatarSvg(opts.avatarId, 24) : '';
  const roomTagHtml = opts.roomTag ? `<span class="batch-room-tag">${escapeHtml(opts.roomTag)}</span>` : '';
  const flagsHtml = opts.report
    ? `<ul class="report-student-details">${opts.report.flags.map(f => `<li>${escapeHtml(f)}</li>`).join('')}</ul>`
    : '';
  const identityMeta = opts.skyRankHtml
    ? `<div class="student-stat-meta" style="display:flex;align-items:center;gap:6px;flex-direction:row;flex-wrap:nowrap;min-width:0;"><span class="stat-name">${escapeHtml(visibleName)}</span>${opts.skyRankHtml}</div>`
    : `${roomTagHtml}<span class="stat-name">${escapeHtml(visibleName)}</span>`;

  return `
      <details class="student-stat-row ${sevClass} ${opts.isSelf ? 'is-self' : ''}" data-student-id="${escapeHtml(opts.id)}">
        <summary class="student-stat-summary">
          <div class="student-stat-identity">
            <span class="stat-rank">#${opts.index + 1}</span>
            <span class="presence-dot ${dot.cls}" title="${dot.label}" aria-label="${dot.label}"></span>
            ${avatarHtml}
            ${identityMeta}
          </div>
          <div class="stat-badges" title="Toplam / Doğru / Yanlış">
            <span class="stat-total">${total}</span><span class="stat-sep">/</span><span class="stat-correct">${opts.correctCount}</span><span class="stat-sep">/</span><span class="stat-incorrect">${opts.incorrectCount}</span>
            ${opts.actionsHtml ?? ''}
          </div>
        </summary>
        ${flagsHtml}
      </details>
    `;
}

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
    const isSelf = Boolean(selfUserId && student.id === selfUserId);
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
    return renderStudentStatRowHtml({
      index: idx,
      id: student.id,
      name: student.name,
      isOnline: student.isOnline,
      visible: student.visible,
      correctCount: student.correctCount,
      incorrectCount: student.incorrectCount,
      canSeeFullName: canKick,
      isSelf,
      avatarId: student.avatarId,
      skyRankHtml: `<span class="stat-sky-badge" title="${escapeHtml(rank.label)}">${renderSkyIconSvg(rank.layer, 14)}<span>${escapeHtml(rank.label)}</span></span>`,
      actionsHtml: moreMenu,
      report: reportMap?.get(student.id),
    });
  }).join('');
}
