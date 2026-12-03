import type { InstitutionQuestionStat } from '../../data/institution-stats.ts';
import type { OrganizationMembership } from '../../shared/entitlements.ts';
import { escapeHtml } from '../../shared/escape.ts';

/** Kurumsal öğretmen/kurucu için ultra sade ana sayfa: yalnızca 3 net eylem (Kurs Çözümleri, Tüm Sorular, Çevrim İçi). */
export function renderInstitutionalCourseSummaryHtml(
  org: OrganizationMembership,
  stats: Readonly<Record<number, InstitutionQuestionStat>>,
): string {
  const entries = Object.values(stats);
  const questionCount = entries.length;
  const totalResponses = entries.reduce((sum, item) => sum + item.totalCount, 0);

  return `
    <div class="arena-report">
      <div class="arena-strip is-setup">
        <div class="arena-strip-head">
          <span class="arena-strip-title">${escapeHtml(org.name)}</span>
          <span class="arena-strip-count">${questionCount} soru · ${totalResponses} kurs çözümü</span>
        </div>
        <div class="inst-home-actions">
          <button type="button" class="arena-cta-btn" data-action="set-filter-mode" data-mode="institution">
            <span>Kurs Çözümlerine Git</span>
            <span aria-hidden="true">→</span>
          </button>
          <button type="button" class="arena-cta-btn" data-action="set-filter-mode" data-mode="all">
            <span>Tüm Sorulara Git</span>
            <span aria-hidden="true">→</span>
          </button>
          <button type="button" class="arena-cta-btn" data-action="welcome-open-online">
            <span>Çevrim İçi</span>
            <span aria-hidden="true">→</span>
          </button>
        </div>
      </div>
    </div>
  `;
}
