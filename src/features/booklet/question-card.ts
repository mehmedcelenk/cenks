import { state, onStateChange, notifyStateChange } from '../../app/state.ts';
import { getShortCourseName } from '../../data/subjects.js';
import { getQuestionDifficulty } from '../../shared/difficulty.ts';
import { canUseInstitutionalFeature } from '../../shared/entitlements.ts';
import { renderMathWithXray } from '../../shared/math-render.ts';
import { escapeHtml } from '../../shared/escape.ts';
import type { Question, Choice } from '../../data/question.ts';
import { renderQuestionStatBadge } from './card-stat-badge.ts';
import { isQuestionSoundOpen, svgXraySoundOn } from './features-bar.ts';
import {
  applyStemHooks,
  renderBelowExtraHooks,
  renderHeaderExtraHooks,
  renderToolbarExtraHooks,
} from './card-hooks.ts';

const svgBoard = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/></svg>`;
const svgBookmark = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>`;
const svgEliminate = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/></svg>`;
function hasSoundEvents(q: Question): boolean {
  return Boolean(
    (q.soru_xray && (q.soru_xray.includes('sound-word') || q.soru_xray.includes('has-sound')))
    || Object.values(q.secenekler_xray || {}).some(v => v && (v.includes('sound-word') || v.includes('has-sound')))
  );
}

/** Soru kartının üst başlık satırını ve araç butonlarını üretir. */
export function renderCardHeader(q: Question, globalIdx: number, isPassive: boolean): string {
  const soonBadge = isPassive ? '<span class="q-soon-badge">🔒 Yakında</span>' : '';
  const headerExtraHtml = renderHeaderExtraHooks(q);
  const toolbarExtraHtml = renderToolbarExtraHooks(q);

  const diff = getQuestionDifficulty(q);
  const diffBadgeHtml = `
    <span class="q-difficulty-badge difficulty-${diff.level}" title="Zorluk: ${diff.label}">
      ${diff.badge}
    </span>
  `;

  const isEliminatedWrong = Boolean(state.eliminatedWrongChoices && state.eliminatedWrongChoices[q.id]);
  const eliminateWrongBtnHtml = isPassive ? '' : `
    <button class="btn-companion-icon btn-eliminate-wrong ${isEliminatedWrong ? 'active' : ''}" data-action="eliminate-wrong-choice" data-qid="${q.id}" title="${isEliminatedWrong ? 'Elenen Yanlış Şıkkı Geri Al' : 'Bir Yanlış Şıkkı Ele'}">
      ${svgEliminate}
    </button>
  `;

  const canUseBoard = canUseInstitutionalFeature(state.organization, 'canvas');
  const boardBtnHtml = canUseBoard ? `
    <button class="btn-companion-icon btn-board-mode" data-action="open-board-focus" data-qid="${q.id}" title="Akıllı Tahta Modu">
      ${svgBoard}
    </button>
  ` : '';

  const isStarred = Boolean(state.starredQuestionIds && state.starredQuestionIds.has(q.id));
  const saveButtonLabel = isStarred ? 'Kaydı Kaldır' : 'Soruyu Kaydet';
  const starBtnHtml = `
    <button class="btn-companion-icon btn-star-action ${isStarred ? 'is-starred' : ''}" data-action="toggle-star-question" data-qid="${q.id}" title="${saveButtonLabel}" aria-label="${saveButtonLabel}">
      ${svgBookmark}
    </button>
  `;

  const hasSound = hasSoundEvents(q);
  const isSoundOpen = hasSound && isQuestionSoundOpen(q.id);
  const soundBtnHtml = hasSound ? `
    <button class="btn-companion-icon btn-xray-sound ${isSoundOpen ? 'active' : ''}" data-action="toggle-xray-sound" data-qid="${q.id}" aria-pressed="${isSoundOpen}" title="Ses Olaylarını Göster/Gizle">
      ${svgXraySoundOn}
    </button>
  ` : '';

  const isExpanded = Boolean(state.isFeaturesExpanded) || (Boolean(state.expandedQuestionIds) && state.expandedQuestionIds.has(q.id));
  const pointsStr = typeof q.puan === 'number' ? q.puan.toFixed(2) : '5.00';
  const krediStr = q.kredi ? String(q.kredi) : '2';

  return `
    <div class="q-top-row">
      <div class="q-header-meta">
        <span class="q-number" data-role="qnum">
          ${globalIdx}.
        </span>
        ${soonBadge}
        ${headerExtraHtml}
        ${diffBadgeHtml}
        ${renderQuestionStatBadge(q)}
        <span class="q-point-pill" title="Kredi: ${krediStr}">${pointsStr} Puan</span>
      </div>
      <button class="btn-features-toggle" data-action="toggle-question-features" data-qid="${q.id}" title="Özellik Çubuğu">
        <span class="features-toggle-icon">${isExpanded ? '‹' : '›'}</span>
      </button>
      <div class="${isExpanded ? 'q-features-drawer is-expanded' : 'q-features-drawer'}">
        <span class="q-toolbar-extras" data-role="toolbar-extras">${toolbarExtraHtml}</span>
        ${soundBtnHtml}
        ${eliminateWrongBtnHtml}
        ${starBtnHtml}
        ${boardBtnHtml}
      </div>
    </div>
  `;
}

/** Sınav kaynağı etiketini üretir. */
export function renderCardSourceTag(q: Question): string {
  const shortCourse = getShortCourseName(q.ders);
  if (q.sinav_kodu) {
    const label = `${shortCourse} • ${q.sinav_kodu}`;
    return `<div class="q-source-tag" title="Sınav: ${escapeHtml(label)}">${escapeHtml(label)}</div>`;
  }
  if (q.yil === 'AÖF Alıştırma Soruları') {
    const label = `${shortCourse} • ${q.donem || 'Alıştırma'}`;
    return `<div class="q-source-tag" title="Sınav: ${escapeHtml(label)}">${escapeHtml(label)}</div>`;
  }
  if (state.programMode === 'ILMIHAL' || (q.sinav_adi && q.sinav_adi.includes('İlmihal'))) {
    const label = `${shortCourse} • Soru ${q.soru_no || ''}`;
    return `<div class="q-source-tag" title="Sınav: ${escapeHtml(label)}">${escapeHtml(label)}</div>`;
  }
  const isYks = ['TYT', 'AYT', 'YDT'].includes(state.programMode) || ['TYT', 'AYT', 'YDT'].includes(q.sinav_adi || '');
  if (isYks) {
    const examYear = q.yil || '2024';
    const examName = q.sinav_adi || state.programMode;
    const label = `${shortCourse} • ${examYear} ${examName}`;
    return `<div class="q-source-tag" title="Sınav: ${escapeHtml(label)}">${escapeHtml(label)}</div>`;
  }
  const year = q.yil ? q.yil.substring(2, 4) : '24';
  const term = q.donem ? String(q.donem) : '1';
  const label = `${shortCourse} • ${year}-D${term}`;
  return `<div class="q-source-tag" title="Sınav: ${escapeHtml(label)}">${escapeHtml(label)}</div>`;
}

/** Soru kökünü dersin türüne göre zenginleştirir. */
export function renderCardStem(q: Question): string {
  const isMath = (state.currentSubject === 'MAT') || Boolean(q.ders && q.ders.includes('MATEMATİK'));
  const hasFormula = isMath || Boolean(q.soru && q.soru.includes('$'));

  if (hasFormula) return renderMathWithXray(q.soru, q.soru_xray).trim();
  const baseHtml = q.soru_xray || escapeHtml(q.soru);
  return applyStemHooks(q, baseHtml).trim();
}

/** Şekilli / pasif soru için bilgilendirme afişi üretir. */
export function renderSoonBanner(isPassive: boolean): string {
  if (!isPassive) return '';
  return `
    <div class="q-soon-banner">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
      <span>Bu soru şekil / görsel içerdiğinden geçici olarak çözüme kapatılmıştır (Yakında).</span>
    </div>
  `;
}

/** Soru için optik şık kartlarını ve durum sınıflarını üretir. */
export function renderCardOptions(q: Question, isPassive: boolean): string {
  const hidePriorAnswer = state.bookletFilterMode === 'review' || state.bookletFilterMode === 'rematch' || state.bookletFilterMode === 'room';
  const userMark = hidePriorAnswer ? undefined : state.userMarkedChoices[q.id];
  const pendingMark = !userMark ? state.pendingMarkedChoices[q.id] : undefined;
  const isRevealed = state.revealedAnswers.has(q.id);
  const isMath = (state.currentSubject === 'MAT') || Boolean(q.ders && q.ders.includes('MATEMATİK'));
  const hasFormula = isMath || Boolean(q.soru && q.soru.includes('$'));
  const isRematchOrMistakes = (state.bookletFilterMode === 'incorrect' || (state.isLibraryMode && state.libraryTab === 'rematch'));

  const availableChoices: Choice[] = (q.secenekler && q.secenekler['E'])
    ? ['A', 'B', 'C', 'D', 'E']
    : ['A', 'B', 'C', 'D'];

  let optHtml = '';
  availableChoices.forEach(letter => {
    const optText = (q.secenekler && q.secenekler[letter]) || '';
    const isMarked = (userMark === letter);
    const isPending = (pendingMark === letter);
    const isCorrect = (q.dogru_cevap === letter);
    const isUserCorrect = (userMark === q.dogru_cevap);

    const isEliminated = Boolean(state.eliminatedChoices[q.id]?.includes(letter));
    const isEliminatedWrong = Boolean(state.eliminatedWrongChoices && state.eliminatedWrongChoices[q.id] === letter);

    let rowClass = 'optical-choice-row';
    if (isEliminated) {
      rowClass += ' eliminated';
    }
    if (isEliminatedWrong) {
      rowClass += ' marked-incorrect';
    }
    if (isMarked) {
      rowClass += ' marked';
      if (!isRematchOrMistakes) {
        rowClass += isUserCorrect ? ' marked-correct' : ' marked-incorrect';
      }
    } else if (isPending) {
      rowClass += ' marked';
    } else if (isRevealed && isCorrect) {
      rowClass += ' revealed-correct';
    }

    const actionAttrs = isPassive ? '' : `data-action="select-optical-choice" data-qid="${q.id}" data-letter="${letter}"`;
    const optXray = q.secenekler_xray?.[letter];
    const baseOptContent = optXray || escapeHtml(optText);
    const renderedOptContent = (hasFormula || optText.includes('$'))
      ? renderMathWithXray(optText, optXray)
      : applyStemHooks(q, baseOptContent);

    optHtml += `
      <div class="${rowClass}" data-letter="${letter}" ${actionAttrs}>
        <div class="optical-bubble" data-qid="${q.id}" data-letter="${letter}" title="Basılı tut: Şıkkı ele / geri al">${letter}</div>
        <div class="choice-text-content">${renderedOptContent}</div>
      </div>
    `;
  });

  return optHtml;
}

/** Soru kartının cevap anahtarı afişini üretir. */
export function renderCardBanners(q: Question, _isPassive: boolean): string {
  const hidePriorAnswer = state.bookletFilterMode === 'review' || state.bookletFilterMode === 'rematch' || state.bookletFilterMode === 'room';
  const userMark = hidePriorAnswer ? undefined : state.userMarkedChoices[q.id];
  const isRevealed = state.revealedAnswers.has(q.id);
  const isRematchOrMistakes = (state.bookletFilterMode === 'incorrect' || (state.isLibraryMode && state.libraryTab === 'rematch'));
  const isWrongAnswered = Boolean(userMark && userMark !== q.dogru_cevap && !isRematchOrMistakes);
  const bannerDisplay = (isRevealed || isWrongAnswered) ? 'flex' : 'none';

  const topicLabel = (q.ana_konu && q.alt_konu && q.ana_konu !== q.alt_konu)
    ? `${escapeHtml(q.ana_konu)} <span class="topic-slash">/</span> ${escapeHtml(q.alt_konu)}`
    : escapeHtml(q.alt_konu || q.ana_konu || '');

  return `
    <div class="single-answer-banner" data-role="answer-banner" style="display:${bannerDisplay};">
      <span>Doğru Cevap: <strong style="color:var(--brand-accent); font-size:13px;">${q.dogru_cevap}</strong></span>
      <span style="opacity:0.85; font-size:10.5px;">${topicLabel}</span>
    </div>
  `;
}

/** Tek bir sorunun tam kitapçık kartı HTML'ini üretir. */
export function renderQuestionCardHtml(q: Question, globalIdx: number): string {
  const isPassive = !!q.sekilli;
  const stemHtml = renderCardStem(q);
  let questionClass = isPassive ? 'booklet-question is-passive-question' : 'booklet-question';
  if (stemHtml.includes('class="interlinear-word"')) {
    questionClass += ' has-interlinear';
  }
  if (hasSoundEvents(q) && !isQuestionSoundOpen(q.id)) {
    questionClass += ' hide-sound';
  }
  const hidePriorAnswer = state.bookletFilterMode === 'review' || state.bookletFilterMode === 'rematch' || state.bookletFilterMode === 'room';
  const effectiveMark = hidePriorAnswer ? undefined : state.userMarkedChoices[q.id];
  const userMark = effectiveMark || state.pendingMarkedChoices[q.id] || '';
  const isRevealed = state.revealedAnswers.has(q.id);
  const statusAttr = effectiveMark
    ? `data-user-status="${effectiveMark === q.dogru_cevap ? 'correct' : 'incorrect'}"`
    : '';
  const openedAt = Date.now();

  return `
    <div class="${questionClass}" data-qid="${q.id}" data-opened-at="${openedAt}" data-correct="${q.dogru_cevap}" data-user-mark="${userMark}" data-revealed="${isRevealed ? 'true' : 'false'}" ${statusAttr}>
      ${renderCardHeader(q, globalIdx, isPassive)}
      ${renderSoonBanner(isPassive)}
      <div class="q-stem-text" data-role="stem">${stemHtml}</div>
      <div class="q-optical-options">
        ${renderCardOptions(q, isPassive)}
      </div>
      ${q.tema && q.tema !== 'duz' ? `<span class="variant-theme" data-role="variant-theme">${escapeHtml(q.tema)}</span>` : ''}
      ${renderCardSourceTag(q)}
      ${renderCardBanners(q, isPassive)}
      ${renderBelowExtraHooks(q)}
    </div>
  `;
}

// Akıllı Tahta (board-mode) için soru render olayı
onStateChange('board:render-question', (payload) => {
  const stage = document.getElementById('boardQuestionStage');
  if (stage && payload && typeof payload === 'object' && 'q' in payload) {
    const q = payload.q as Question;
    const currentNum = (payload as { currentNum?: number }).currentNum || 1;
    stage.innerHTML = renderQuestionCardHtml(q, currentNum);
    const cards = Array.from(stage.querySelectorAll<HTMLElement>('.booklet-question'));
    if (cards.length > 0) notifyStateChange('booklet:rendered', { cards });
  }
});

onStateChange('organization:changed', () => {
  if (typeof document === 'undefined') return;
  const allowCanvas = canUseInstitutionalFeature(state.organization, 'canvas');
  const penBtn = document.getElementById('btnScreenPen');
  if (penBtn) penBtn.hidden = !allowCanvas;
  document.querySelectorAll<HTMLElement>('.btn-board-mode').forEach(btn => { btn.hidden = !allowCanvas; });
});

onStateChange('booklet:refresh-hooks', () => {
  if (typeof document === 'undefined') return;
  document.querySelectorAll<HTMLElement>('.booklet-question[data-qid]').forEach(card => {
    const qid = Number(card.dataset.qid);
    const slot = card.querySelector<HTMLElement>('[data-role="toolbar-extras"]');
    if (!slot || Number.isNaN(qid)) return;
    const q = state.bookletQuestions.find(item => item.id === qid) || state.allData.find(item => item.id === qid);
    if (q) slot.innerHTML = renderToolbarExtraHooks(q);
  });
});
