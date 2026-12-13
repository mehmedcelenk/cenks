import { onStateChange, state, findQuestionById, type AnswerMarkedPayload } from '../../app/state.ts';
import { addPoints, computeQuestionPoints, RANK_UP_POINT_BONUS, updatePointsUI } from '../../app/points.ts';
import { getCourseEntry } from '../../data/course-catalog.ts';
import { computeQuestionStarReward, formatStars, getSkyRank, renderSkyIconSvg } from '../../shared/sky-rank.ts';
import { isInstitutionalStaff } from '../../shared/entitlements.ts';
import { recordAnswerForCombo, resetComboState, showComboToast } from './combo-toast.ts';
import { addStreakPoints, updateStreakUI } from './streak.ts';
import { closeSkyRankPopover, initSkyRankPopover } from './sky-rank-popover.ts';
import { launchCoinsToBank, launchStarsToBank } from './star-flight.ts';

let initialized = false;

function isAnswerMarkedPayload(value: unknown): value is AnswerMarkedPayload {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<AnswerMarkedPayload>;
  return Number.isSafeInteger(candidate.qid)
    && ['A', 'B', 'C', 'D', 'E'].includes(candidate.choice ?? '')
    && typeof candidate.isCorrect === 'boolean';
}

function resolveQuestionCredit(qid: number): number | undefined {
  const q = findQuestionById(qid);
  if (!q) return undefined;
  if (typeof q.kredi === 'number' && Number.isFinite(q.kredi) && q.kredi > 0) return q.kredi;
  return getCourseEntry(q.ders)?.kredi;
}

export function initGamification(): void {
  if (initialized) return;
  initialized = true;
  initSkyRankPopover();
  const syncStaffClass = () => {
    const staff = isInstitutionalStaff(state.organization);
    if (typeof document !== 'undefined') {
      document.body.classList.toggle('is-institutional-staff', staff);
    }
    if (staff) {
      resetComboState();
      closeSkyRankPopover();
    } else {
      updateStreakUI();
      updatePointsUI();
    }
  };
  syncStaffClass();
  onStateChange('organization:changed', syncStaffClass);
  onStateChange('study:changed', () => { resetComboState(); updateStreakUI(); updatePointsUI(); });

  onStateChange('answer:marked', (payload) => {
    if (!isAnswerMarkedPayload(payload) || payload.isReview || isInstitutionalStaff(state.organization)) return;
    recordAnswerForCombo(payload.isCorrect);
  }, 10);

  onStateChange('answer:marked', (payload) => {
    if (!isAnswerMarkedPayload(payload) || !payload.isCorrect || payload.isReview || isInstitutionalStaff(state.organization)) return;
    const wasRematch = state.rematchQuestionIds.has(payload.qid);
    const credit = resolveQuestionCredit(payload.qid);
    const earned = computeQuestionStarReward(credit, wasRematch);
    const earnedPoints = computeQuestionPoints(credit);
    const prevLayer = getSkyRank(state.waterStreak).layer;
    addStreakPoints(earned);
    addPoints(earnedPoints);
    launchStarsToBank(payload.qid, earned);
    launchCoinsToBank(payload.qid, earnedPoints);
    const nextRank = getSkyRank(state.waterStreak);
    if (nextRank.layer > prevLayer) {
      addPoints(RANK_UP_POINT_BONUS);
      showComboToast({
        type: 'combo',
        title: `${nextRank.label}'a Yükseldin`,
        subtitle: `${formatStars(nextRank.stars)} yıldız · +${RANK_UP_POINT_BONUS} puan`,
        icon: renderSkyIconSvg(nextRank.layer, 28),
        badgeClass: 'combo-tier',
        skyLayer: nextRank.layer,
      });
    }
  }, 30);
}
