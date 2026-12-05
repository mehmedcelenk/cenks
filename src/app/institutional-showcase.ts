const TABS = [
  {
    id: 'pen',
    label: 'Akıllı Tahta',
    title: 'Sorunun üzerine çiz, lazerle vurgula',
    desc: 'Lazer kalem, fosforlu işaretleyici ve şekillerle dersi tahtada akıcı anlatın.',
    scene: `
      <div class="is-scene is-scene-pen" aria-hidden="true">
        <div class="is-mini-q">
          <span class="is-mini-line w70"></span>
          <span class="is-mini-line w90"></span>
          <span class="is-mini-opts"><span>A</span><span class="is-opt-hit">B</span><span>C</span><span>D</span></span>
        </div>
        <svg class="is-pen-svg" viewBox="0 0 220 96">
          <path class="is-laser-path" d="M24 58 C56 34, 92 78, 134 44 S184 56, 198 34" />
          <circle class="is-laser-dot" cx="198" cy="34" r="4.5" />
        </svg>
        <div class="is-pen-dock">
          <span class="is-dot c1"></span><span class="is-dot c2"></span><span class="is-dot c3"></span><span class="is-dot c4"></span>
        </div>
      </div>`,
  },
  {
    id: 'live',
    label: 'Canlı Sınıf',
    title: 'Kimin odakta olduğunu anında görün',
    desc: 'Tek davet linkiyle sınıfı toplayın, dikkat dağılan öğrenciyi canlı yakalayın.',
    scene: `
      <div class="is-scene is-scene-live" aria-hidden="true">
        <div class="is-live-pill"><span class="is-live-dot"></span><span>12. Sınıf · 24 bağlı</span></div>
        <div class="is-live-roster">
          <span class="is-stu is-on">EY</span>
          <span class="is-stu is-on">AK</span>
          <span class="is-stu is-on">MS</span>
          <span class="is-stu is-away">ZD</span>
          <span class="is-stu is-on">+20</span>
        </div>
      </div>`,
  },
  {
    id: 'map',
    label: 'Yanlış Haritası',
    title: 'Zorlanılan konuyu tek bakışta yakalayın',
    desc: 'Sınıfın en çok hata yaptığı kazanımları görün, tekrar dersini buna göre kurun.',
    scene: `
      <div class="is-scene is-scene-map" aria-hidden="true">
        <div class="is-bar-row"><span>Türev</span><div class="is-bar"><i style="--w:84%;--c:#f43f5e"></i></div></div>
        <div class="is-bar-row"><span>Paragraf</span><div class="is-bar"><i style="--w:52%;--c:#f59e0b"></i></div></div>
        <div class="is-bar-row"><span>Optik</span><div class="is-bar"><i style="--w:28%;--c:#10b981"></i></div></div>
      </div>`,
  },
] as const;

export function renderInstitutionalShowcase(): string {
  const buttons = TABS.map((t, i) => `
    <button type="button" class="is-tab-btn ${i === 0 ? 'is-active' : ''}" data-showcase-tab="${i}" aria-pressed="${i === 0}">${t.label}</button>`).join('');

  const panels = TABS.map((t, i) => `
    <div class="is-panel" data-showcase-panel="${i}" ${i === 0 ? '' : 'hidden'}>
      ${t.scene}
      <div class="is-slide-copy">
        <h3>${t.title}</h3>
        <p>${t.desc}</p>
      </div>
    </div>`).join('');

  return `
    <section class="is-showcase" aria-label="Kurumsal özellik önizlemesi">
      <div class="is-tabs" role="group" aria-label="Özellik seçimi">${buttons}</div>
      <div class="is-stage">${panels}</div>
    </section>`;
}

export function bindInstitutionalShowcase(root: HTMLElement): void {
  if (typeof root.querySelectorAll !== 'function') return;
  const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-showcase-tab]'));
  const panels = Array.from(root.querySelectorAll<HTMLElement>('[data-showcase-panel]'));
  if (!buttons.length || !panels.length) return;

  buttons.forEach((btn, idx) => {
    btn.addEventListener('click', () => {
      buttons.forEach((b, i) => {
        const active = i === idx;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      panels.forEach((p, i) => { p.hidden = i !== idx; });
    });
  });
}
