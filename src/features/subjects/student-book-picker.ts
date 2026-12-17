import { notifyStateChange, state, store } from '../../app/state.ts';
import { isInstitutionalStaff } from '../../shared/entitlements.ts';
import { escapeHtml } from '../../shared/escape.ts';
import { SUBJECTS, matchesSubject } from '../../data/subjects.js';
import type { SubjectId } from '../../data/question.ts';
import { loadSubjectData } from '../../data/questions.js';
import { renderDrawerTopics } from './topics.js';

function formatBookCoverTitle(ders: string): { name: string; num: string } {
  const m = ders.trim().match(/^(.+?)\s+(\d+)$/);
  const rawName = m ? m[1].replace(/[–—-]$/, '').trim() : ders;
  const num = m ? m[2] : '';
  const clean = rawName
    .replace(/^TÜRK DİLİ VE EDEBİYATI$/i, 'Edebiyat')
    .replace(/^T\.C\. İNKILAP TARİHİ VE ATATÜRKÇÜLÜK$/i, 'İnkılap Tarihi')
    .replace(/^DİN KÜLTÜRÜ VE AHLAK BİLGİSİ$/i, 'Din Kültürü')
    .toLocaleLowerCase('tr-TR')
    .replace(/(^|\s)\S/g, ch => ch.toLocaleUpperCase('tr-TR'));
  return { name: clean, num };
}

function findSubjectIdForCourse(ders: string): SubjectId | null {
  const hit = SUBJECTS.find(s => matchesSubject({ ders }, s.id));
  return hit ? (hit.id as SubjectId) : null;
}

async function ensureCoursesLoaded(courses: readonly string[]): Promise<void> {
  const needed = new Set<string>();
  for (const ders of courses) {
    if (state.allData.some(q => q.ders === ders)) continue;
    const sid = findSubjectIdForCourse(ders);
    if (sid) needed.add(sid);
  }
  if (needed.size === 0) return;
  await Promise.all(Array.from(needed).map(async sid => {
    try {
      const qs = await loadSubjectData(sid);
      store.appendQuestions(qs);
    } catch { /* ignore */ }
  }));
}

export function renderStudentBookPicker(): boolean {
  const normalRows = document.getElementById('drawerSubjectRowsContainer');
  const actionsRow = document.getElementById('drawerActionsRow');
  const container = document.getElementById('drawerNormalSelectorContainer');
  if (!container) return false;

  const isStaff = isInstitutionalStaff(state.organization);
  let picker = document.getElementById('studentBookPicker');

  if (isStaff) {
    if (normalRows) normalRows.style.display = '';
    if (actionsRow) actionsRow.style.display = '';
    if (picker) picker.hidden = true;
    return false;
  }

  if (normalRows) normalRows.style.display = 'none';
  if (actionsRow) actionsRow.style.display = 'none';
  if (!picker) {
    picker = document.createElement('div');
    picker.id = 'studentBookPicker';
    picker.className = 'book-picker-wrap';
    container.prepend(picker);
  }
  picker.hidden = false;

  const responsible = state.responsibleCourses[state.programMode] ?? [];
  if (responsible.length === 0) {
    picker.innerHTML = `
      <div class="book-picker-empty">
        <p>Henüz sorumlu ders seçmedin.</p>
        <button type="button" class="book-picker-missing" data-action="open-profile-screen" data-edit="true">Sorumlu derslerimi seç →</button>
      </div>
    `;
    picker.querySelector('[data-action="open-profile-screen"]')?.addEventListener('click', () => notifyStateChange('drawer:close'));
    return true;
  }

  picker.innerHTML = `
    <div class="book-cover-grid" role="group" aria-label="Sorumlu derslerin">
      ${responsible.map(ders => {
        const { name, num } = formatBookCoverTitle(ders);
        const selected = state.selectedCourses.has(ders);
        return `<button type="button" class="book-cover-card ${selected ? 'is-selected' : ''}" data-book-ders="${escapeHtml(ders)}" aria-pressed="${selected}">
          <span class="book-cover-spine" aria-hidden="true"></span>
          <span class="book-cover-name">${escapeHtml(name)}</span>
          ${num ? `<span class="book-cover-num">${escapeHtml(num)}</span>` : ''}
        </button>`;
      }).join('')}
    </div>
    <button type="button" class="book-picker-missing" data-action="open-profile-screen" data-edit="true">Eğer burada aradığın dersi bulamıyorsan buraya tıklayıp ekleyebilirsin →</button>
  `;

  picker.querySelector('[data-action="open-profile-screen"]')?.addEventListener('click', () => notifyStateChange('drawer:close'));
  picker.querySelectorAll<HTMLButtonElement>('[data-book-ders]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const ders = btn.dataset.bookDers;
      if (!ders) return;
      const responsibleSet = new Set(responsible);
      const next = new Set(Array.from(state.selectedCourses).filter(c => responsibleSet.has(c)));
      if (next.has(ders)) next.delete(ders);
      else next.add(ders);
      store.setSelectedCourses(Array.from(next));
      const firstSid = next.size > 0 ? findSubjectIdForCourse(Array.from(next)[0]) : null;
      store.setCurrentSubject(firstSid);
      renderStudentBookPicker();
      await ensureCoursesLoaded(Array.from(next));
      notifyStateChange('booklet:refresh');
      renderDrawerTopics();
    });
  });

  void ensureCoursesLoaded(Array.from(state.selectedCourses)).then(() => {
    notifyStateChange('booklet:refresh');
    renderDrawerTopics();
  });
  return true;
}
