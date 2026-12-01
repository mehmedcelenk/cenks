import type { InstitutionQuestionStat } from '../../data/institution-stats.ts';
import type { OrganizationMembership } from '../../shared/entitlements.ts';
import { escapeHtml } from '../../shared/escape.ts';

/** Kurumsal öğretmen/kurucu için ana sayfada yalnızca Kurs Analizi kartını üretir (Rövanş ve seri olmadan). */
export function renderInstitutionalCourseSummaryHtml(
  org: OrganizationMembership,
  stats: Readonly<Record<number, InstitutionQuestionStat>>,
): string {
  const entries = Object.values(stats);
  const questionCount = entries.length;
  const totalResponses = entries.reduce((sum, item) => sum + item.totalCount, 0);
  const subtitle = questionCount > 0
    ? `${questionCount} farklı soruda toplam ${totalResponses} kurum çözümü kayıtlı. Ders seçip "Kurs" filtresiyle en çok zorlanılan soruları açabilirsin.`
    : 'Kurum üyeleri soru çözdükçe ortak kurs analizi burada birikir.';

  return `
    <div class="arena-report">
      <div class="arena-strip is-setup">
        <div class="arena-strip-head">
          <span class="arena-strip-title">${escapeHtml(org.name)} · Kurs Analizi</span>
          <span class="arena-strip-count">${questionCount} soru · ${totalResponses} çözüm</span>
        </div>
        <p class="arena-strip-msg">${subtitle}</p>
        <button type="button" class="arena-cta-btn" data-action="welcome-open-online">
          <span>Çevrim İçi Oturum &amp; Kurum</span>
          <span aria-hidden="true">→</span>
        </button>
      </div>
    </div>
  `;
}
