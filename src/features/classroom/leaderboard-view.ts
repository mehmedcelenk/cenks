import { escapeHtml } from '../../shared/escape.ts';
import { getSkyRank, renderSkyIconSvg } from '../../shared/sky-rank.ts';
import { formatVisibleRoomName } from '../../shared/user-identity.ts';
import { ArrowDown, ArrowUp, Ellipsis, Check, RotateCcw, UserMinus } from 'lucide';
import { icon } from '../../shared/icon.ts';
import { formatDurationTr, SEVERITY_RANK, type StudentExitSummary } from './exit-report.ts';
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
  const roomTagHtml = opts.roomTag ? `<span class="batch-room-tag">${escapeHtml(opts.roomTag)}</span>` : '';
  const report = opts.report;
  const limit = report?.allowanceMs;
  const totalLine = report && limit && (report.totalAwayMs || report.allowed)
    ? `<li>Toplam ${formatDurationTr(report.totalAwayMs)} / ${limit === Infinity ? '∞' : formatDurationTr(limit)}</li>` : '';
  const flagsHtml = opts.report?.flags.length
    ? `<ul class="report-student-details">${totalLine}${opts.report.flags.map(f => `<li>${escapeHtml(f)}</li>`).join('')}</ul>`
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
    const hostIcon = icon(student.isHost ? ArrowDown : ArrowUp, 16);
    const report = reportMap?.get(student.id);
    const target = `data-target-user-id="${escapeHtml(student.id)}"`;
    const permit = report?.lastExit === undefined ? '' : `
      <button type="button" class="btn-room-tool" data-action="room-allow-exit" ${target} data-exit="${report.lastExit}">
        ${icon(Check, 16)}<span>${report.allowed ? 'İzni geri al' : 'Son çıkışa izin ver'}</span>
      </button>`;
    const moreMenu = canKick && !isSelf
      ? `<details class="stat-more-menu">
          <summary class="btn-room-tool stat-more-btn" aria-label="İşlemler" title="İşlemler">${icon(Ellipsis)}</summary>
          <div class="stat-more-pop">
            <button type="button" class="btn-room-tool btn-host-toggle ${student.isHost ? 'is-active' : ''}" data-action="room-toggle-host" data-target-user-id="${escapeHtml(student.id)}" data-next-host="${student.isHost ? 'false' : 'true'}">${hostIcon}<span>${student.isHost ? 'Hostluğu Al' : 'Host Yap'}</span></button>
            ${permit}
            <button type="button" class="btn-room-tool" data-action="room-reset-exits" ${target}>${icon(RotateCcw, 16)}<span>Çıkışları sıfırla</span></button>
            <button type="button" class="btn-room-tool" data-action="room-reset-member" data-target-user-id="${escapeHtml(student.id)}">${icon(RotateCcw, 16)}<span>Cevapları sıfırla</span></button>
            <button type="button" class="btn-kick-member" data-action="room-kick-member" data-target-user-id="${escapeHtml(student.id)}">${icon(UserMinus, 16)}<span>Çıkar</span></button>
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
