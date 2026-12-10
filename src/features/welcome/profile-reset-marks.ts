import { registerActions } from '../../app/actions.ts';
import { notifyStateChange, state, store } from '../../app/state.ts';
import { matchesSubject } from '../../data/subjects.js';
import { escapeHtml } from '../../shared/escape.ts';
import { saveChoicesToStorage } from '../answers/storage.ts';

let panelOpen = false;
let selectedSubjectIds = new Set<string>();
let statusMessage = '';
let rerenderCb: (() => void) | null = null;

export function resetMarksPanelState(): void {
  panelOpen = false;
  selectedSubjectIds = new Set();
  statusMessage = '';
}

export function isResetMarksOpen(): boolean {
  return panelOpen;
}

function preserveRematchAndClearMarks(qidsToClear: ReadonlySet<number>): number {
  if (qidsToClear.size === 0) return 0;
  const nextChoices = { ...state.userMarkedChoices };
  let cleared = 0;

  for (const q of state.allData) {
    if (!qidsToClear.has(q.id)) continue;
    const marked = nextChoices[q.id];
    if (!marked) continue;
    // Yanlış işaretlenmişse rövanştan düşmemesi için rövanş listesinde koru
    if (marked !== q.dogru_cevap && !state.rematchQuestionIds.has(q.id)) {
      store.addRematchQuestion(q.id, true);
    }
    delete nextChoices[q.id];
    store.clearPendingChoice(q.id);
    cleared += 1;
  }

  // Yüklü olmayan derslerdeki qid'ler de temizlensin (tümü sıfırlandıysa)
  for (const qid of qidsToClear) {
    if (nextChoices[qid]) {
      delete nextChoices[qid];
      store.clearPendingChoice(qid);
      cleared += 1;
    }
  }

  if (cleared === 0) return 0;
  store.setUserMarkedChoices(nextChoices, false);
  saveChoicesToStorage();
  notifyStateChange('progress:changed', { delayMs: 200 });
  notifyStateChange('booklet:refresh');
  return cleared;
}

export function renderResetMarksPanelHtml(subjects: readonly { readonly id: string; readonly name: string }[]): string {
  if (!panelOpen) return '';
  const totalMarked = Object.keys(state.userMarkedChoices).length;
  const chipsHtml = subjects.map((subj) => {
    const active = selectedSubjectIds.has(subj.id);
    return `<button type="button" class="ps-reset-chip ${active ? 'is-selected' : ''}" data-action="profile-toggle-reset-subject" data-subject-id="${escapeHtml(subj.id)}" aria-pressed="${active}">${escapeHtml(subj.name)}</button>`;
  }).join('');

  const statusHtml = statusMessage
    ? `<p class="ps-inline-ok" role="status">${escapeHtml(statusMessage)}</p>`
    : '';

  return `<div class="ps-inline-edit-box ps-reset-marks-box">
    <p class="ps-reset-note">Sıfırlanan işaretler <strong>Tekrar Çöz</strong> listesinden düşer, <strong>Rövanş</strong> listesinde korunur.</p>
    <div class="ps-reset-chips">${chipsHtml}</div>
    ${statusHtml}
    <div class="ps-inline-actions">
      <button type="button" class="ps-inline-cancel" data-action="profile-toggle-reset-marks">Kapat</button>
      <button type="button" class="ps-inline-cancel" data-action="profile-reset-selected-marks" ${selectedSubjectIds.size === 0 ? 'disabled' : ''}>Seçili Dersleri Sıfırla</button>
      <button type="button" class="ps-inline-save is-destructive-btn" data-action="profile-reset-all-marks" ${totalMarked === 0 ? 'disabled' : ''}>Tümünü Sıfırla (${totalMarked})</button>
    </div>
  </div>`;
}

export function initProfileResetMarks(rerender: () => void): void {
  rerenderCb = rerender;
  registerActions({
    'profile-toggle-reset-marks': () => {
      panelOpen = !panelOpen;
      statusMessage = '';
      if (!panelOpen) selectedSubjectIds.clear();
      rerenderCb?.();
    },
    'profile-toggle-reset-subject': (el) => {
      const id = el.dataset.subjectId || '';
      if (!id) return;
      if (selectedSubjectIds.has(id)) selectedSubjectIds.delete(id);
      else selectedSubjectIds.add(id);
      statusMessage = '';
      rerenderCb?.();
    },
    'profile-reset-selected-marks': () => {
      if (selectedSubjectIds.size === 0) return;
      const targets = new Set<number>();
      for (const q of state.allData) {
        if (!state.userMarkedChoices[q.id]) continue;
        for (const subjId of selectedSubjectIds) {
          if (matchesSubject(q.subject || '', subjId)) {
            targets.add(q.id);
            break;
          }
        }
      }
      const cleared = preserveRematchAndClearMarks(targets);
      selectedSubjectIds.clear();
      statusMessage = cleared > 0 ? `${cleared} sorunun işareti sıfırlandı.` : 'Seçili derslerde işaretli soru yok.';
      rerenderCb?.();
    },
    'profile-reset-all-marks': () => {
      const allIds = new Set(Object.keys(state.userMarkedChoices).map(Number).filter(Number.isFinite));
      const cleared = preserveRematchAndClearMarks(allIds);
      selectedSubjectIds.clear();
      statusMessage = cleared > 0 ? `${cleared} sorunun işareti sıfırlandı.` : 'Sıfırlanacak işaret yok.';
      rerenderCb?.();
    },
  });
}
