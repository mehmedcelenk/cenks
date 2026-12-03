import { state, store } from '../../app/state.ts';

let sourceToggleInit = false;

/** Çekmecedeki Çıkmış / Oyunlaştırılmış kaynak düğmelerinin aria-pressed durumunu günceller. */
export function syncQuestionSourceButtons(): void {
  if (typeof document === 'undefined') return;
  document.querySelectorAll<HTMLElement>('[data-question-source]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.questionSource === state.questionSourceMode));
  });
}

/** Soru kaynağı geçiş düğmelerini (orijinal <-> varyant) bağlar; hata olursa önceki moda döner. */
export function initQuestionSourceToggle(
  reloadCurrentSubject: (subj: string, courses: string[]) => Promise<boolean>,
  refreshBar: () => void,
): void {
  if (sourceToggleInit || typeof document === 'undefined') return;
  sourceToggleInit = true;
  document.querySelectorAll<HTMLElement>('[data-question-source]').forEach(button => {
    button.addEventListener('click', async () => {
      const mode = button.dataset.questionSource;
      if ((mode !== 'original' && mode !== 'variants') || mode === state.questionSourceMode) return;
      const prevMode = state.questionSourceMode;
      const prevVariants = state.variantData;
      store.setQuestionSourceMode(mode);
      store.setVariantData([]);
      refreshBar();
      if (state.currentSubject) {
        const ok = await reloadCurrentSubject(state.currentSubject, Array.from(state.selectedCourses));
        if (!ok) {
          store.setQuestionSourceMode(prevMode);
          store.setVariantData(prevVariants);
          refreshBar();
        }
      }
    });
  });
}
