import { isInstitutionalStaff } from '../../shared/entitlements.ts';
import { state, notifyStateChange } from '../../app/state.ts';
import { toggleConsoleMenu } from '../appearance/layout.js';
import { isEnglishQuestion } from '../../shared/english-utils.ts';

export function openPdfDialog() {
  toggleConsoleMenu();
  const group = document.getElementById('printKeyGroup');
  if (group) group.hidden = !isInstitutionalStaff(state.organization);
  const isEnglish = (state.currentSubject === 'ING') || state.bookletQuestions.some(isEnglishQuestion);
  const engGroup = document.getElementById('pdfEnglishOptGroup');
  if (engGroup) {
    engGroup.style.display = isEnglish ? 'block' : 'none';
  }
  document.getElementById('pdfDialogOverlay')?.classList.add('open');
}

export function closePdfDialog() {
  document.getElementById('pdfDialogOverlay')?.classList.remove('open');
}

export function executePdfPrint() {
  const pages = document.getElementById('bookletPagesContainer');
  const columns = document.querySelector<HTMLSelectElement>('#printColumns');
  const size = document.querySelector<HTMLSelectElement>('#printSize');
  if (!pages || !columns || !size) return;
  const chkInterlinear = document.querySelector<HTMLInputElement>('#chkPdfInterlinear');
  const printWithInterlinear = Boolean(chkInterlinear && chkInterlinear.checked);
  closePdfDialog();

  notifyStateChange('print:before', { interlinear: printWithInterlinear });

  pages.style.setProperty('--print-columns', columns.value);
  pages.style.setProperty('--print-size', size.value + 'pt');
  const key = document.createElement('section');
  if (isInstitutionalStaff(state.organization) && document.querySelector<HTMLInputElement>('#printKey')?.checked) {
    key.id = 'printAnswers';
    const title = document.createElement('h2');
    title.textContent = 'Cevap anahtarı';
    key.append(title);
    state.bookletQuestions.forEach((question, index) => {
      const entry = document.createElement('span');
      entry.textContent = `${index + 1}. ${question.dogru_cevap ?? '–'}`;
      key.append(entry);
    });
    pages.append(key);
  }
  try {
    window.print();
  } finally {
    key.remove();
  }

  setTimeout(() => {
    notifyStateChange('print:after', { interlinear: printWithInterlinear });
  }, 1000);
}
