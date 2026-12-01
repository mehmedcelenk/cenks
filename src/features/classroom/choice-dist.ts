import type { RoomState } from './types.ts';

/** Öğretmen için bir sorunun canlı sınıf dağılım barını soru kartında açar/kapatır. */
export function toggleQuestionChoiceDist(questionId: number, triggerEl: HTMLElement, state: RoomState): void {
  const card = triggerEl.closest<HTMLElement>('.booklet-question');
  if (!card) return;
  const existing = card.querySelector<HTMLElement>('[data-role="room-choice-dist"]');
  if (existing) {
    existing.remove();
    return;
  }

  const counts: Record<string, number> = { A: 0, B: 0, C: 0, D: 0, E: 0 };
  let totalChoices = 0;
  let correct = 0;
  let wrong = 0;
  for (const s of Object.values(state.studentStats)) {
    const ch = s.choices?.[String(questionId)];
    if (ch && ch in counts) {
      counts[ch] += 1;
      totalChoices += 1;
    }
    const ans = s.answers[questionId];
    if (ans === true) correct += 1;
    else if (ans === false) wrong += 1;
  }

  const bar = document.createElement('div');
  bar.className = 'room-choice-dist-bar';
  bar.dataset.role = 'room-choice-dist';
  if (totalChoices > 0) {
    const pills = Object.entries(counts)
      .filter(([, n]) => n > 0)
      .map(([ch, n]) => `<span><strong>${ch}</strong> %${Math.round((n / totalChoices) * 100)} (${n})</span>`)
      .join('');
    bar.innerHTML = `<span class="dist-label">Canlı Dağılım:</span> ${pills}`;
  } else if (correct + wrong > 0) {
    const total = correct + wrong;
    bar.innerHTML = `<span class="dist-label">Canlı Özet:</span> <span>🟢 %${Math.round((correct / total) * 100)} (${correct})</span> <span>🔴 %${Math.round((wrong / total) * 100)} (${wrong})</span>`;
  } else {
    bar.innerHTML = `<span class="dist-label">Canlı Dağılım:</span> <span>Henüz işaretleyen yok.</span>`;
  }
  card.appendChild(bar);
}
