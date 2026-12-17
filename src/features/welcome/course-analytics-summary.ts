import type { InstitutionQuestionStat } from '../../data/institution-stats.ts';
import type { OrganizationMembership } from '../../shared/entitlements.ts';
import { escapeHtml } from '../../shared/escape.ts';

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
          <button type="button" class="arena-strip-title" style="border:0;background:transparent;padding:0;cursor:pointer;color:inherit;font:inherit;" data-action="welcome-open-online" title="Kurum ve sınıf yönetimi">${escapeHtml(org.name)} ›</button>
          <span class="arena-strip-count">${questionCount} soru · ${totalResponses} kurs çözümü</span>
        </div>
      </div>
    </div>
  `;
}
