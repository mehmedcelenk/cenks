import { getPoints, POINT_ICON_SVG } from '../../app/points.ts';
import { state } from '../../app/state.ts';
import { isInstitutionalStaff } from '../../shared/entitlements.ts';
import { renderSkyRankStripHtml } from '../../shared/sky-rank.ts';

export function renderProfileProgressSummary(): string {
  if (isInstitutionalStaff(state.organization)) return '';
  return `<section class="ps-group" aria-label="Puan ve yıldız">
    <div class="ps-inset-card ps-progress-card">
      <span class="ps-progress-points">${POINT_ICON_SVG}<span>${getPoints()} puan</span></span>
      ${renderSkyRankStripHtml(state.waterStreak)}
    </div>
  </section>`;
}
