import { state, store } from '../../app/state.ts';
import { isInstitutionalStaff } from '../../shared/entitlements.ts';
import { getPoints } from '../../app/points.ts';
import { formatStars, getSkyRank, renderWhiteStarSvg } from '../../shared/sky-rank.ts';

export function saveStreak(): void {
  if (isInstitutionalStaff(state.organization)) return;
  store.setWaterStreak(state.waterStreak, true);
}

export function addStreakPoints(points: number): void {
  if (isInstitutionalStaff(state.organization)) return;
  store.addWaterStreak(points, true);
  updateStreakUI(true);
}

export function resetOrDeductStreak(deduct = 1): void {
  if (isInstitutionalStaff(state.organization)) return;
  store.deductWaterStreak(deduct, true);
  updateStreakUI(false);
}

export function updateStreakUI(animate = false): void {
  if (typeof document === 'undefined' || isInstitutionalStaff(state.organization)) return;
  const rank = getSkyRank(state.waterStreak);
  const display = document.getElementById('streakCountDisplay');
  const icon = document.getElementById('streakIconDisplay');
  const pill = document.getElementById('topStreakPill');

  if (display) {
    display.textContent = formatStars(rank.stars);
  }
  if (icon) {
    icon.innerHTML = renderWhiteStarSvg(14);
  }
  if (pill) {
    pill.dataset.skyLayer = String(rank.layer);
    pill.classList.toggle('has-streak', rank.stars > 0);
    const rankText = rank.isMax
      ? `${rank.label} • ${formatStars(rank.stars)} yıldız (Zirve)`
      : `${rank.label} • ${formatStars(rank.stars)} yıldız (${rank.nextLabel} için ${formatStars(rank.remainingToNext)} kaldı)`;
    pill.title = `${rankText} • ${getPoints()} puan`;
    pill.setAttribute('aria-label', pill.title);
    if (animate) {
      pill.classList.remove('streak-pulse');
      void pill.offsetWidth;
      pill.classList.add('streak-pulse');
    }
  }
}
