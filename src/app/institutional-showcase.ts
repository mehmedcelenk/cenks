export interface ShowcaseSlide {
  readonly id: string;
  readonly label: string;
  readonly isFree: boolean;
  readonly title: string;
  readonly desc: string;
  readonly scene: string;
}

export const FEATURE_SLIDES: readonly ShowcaseSlide[] = [
  {
    id: 'student-free',
    label: 'Öğrencilere Ücretsiz',
    isFree: true,
    title: 'Çıkmış sorular, kavram ipuçları ve yıldızlarla ilerleme',
    desc: '11.990+ çıkmış soru, dokununca açılan kavram tanımları ve yıldız ilerleme sistemi tüm öğrencilere sonsuza kadar ücretsizdir.',
    scene: `
      <div class="is-preview" aria-hidden="true">
        <div class="is-prev-bar">
          <span class="is-prev-meta">Türk Dili ve Edebiyatı · 2024</span>
          <span class="is-prev-star">★ 1.240</span>
        </div>
        <div class="is-prev-paper">
          <p class="is-prev-q"><strong>1.</strong> Aşağıdaki dizelerin hangisinde <span class="is-prev-term">teşhis</span> sanatı vardır?</p>
          <div class="is-prev-hint"><strong>Teşhis:</strong> İnsana ait bir özelliğin cansız varlıklara aktarılmasıdır.</div>
          <div class="is-prev-opts">
            <span>A</span>
            <span class="is-correct">B</span>
            <span>C</span>
            <span>D</span>
          </div>
        </div>
      </div>`,
  },
  {
    id: 'live-class',
    label: 'Kurumsal · Canlı Sınıf',
    isFree: false,
    title: 'Tek tıkla sınıfı topla, sessiz nabızla dersi yönet',
    desc: 'Öğrenciler QR ile katılır; tahtadaki çiziminiz anlık ekranlarına düşer. Söz bölmeden "Kaçırdım / Anlamadım" bildirebilirler.',
    scene: `
      <div class="is-preview" aria-hidden="true">
        <div class="is-prev-bar">
          <span class="is-prev-live"><i></i>12-A · 24 katılımcı</span>
          <span class="is-prev-meta">Canlı Çizim Açık</span>
        </div>
        <div class="is-prev-paper">
          <p class="is-prev-q"><strong>Soru 14</strong> · Tüm sınıf aynı soruda senkron</p>
          <div class="is-prev-pulse">
            <span class="is-prev-pulse-item"><i class="is-dot-amber"></i>Kaçırdım</span>
            <span class="is-prev-pulse-item"><i class="is-dot-rose"></i>Anlamadım</span>
          </div>
        </div>
      </div>`,
  },
  {
    id: 'focus-track',
    label: 'Kurumsal · Odak Takibi',
    isFree: false,
    title: 'Dersten kopan öğrenci hocanın paneline anında düşer',
    desc: 'Başka uygulamaya geçen öğrenci öğretmen çekmecesinde görünür; derse geri döndüğünde otomatik güncellenir.',
    scene: `
      <div class="is-preview" aria-hidden="true">
        <div class="is-prev-bar">
          <span class="is-prev-meta">Öğretmen Paneli · Canlı Akış</span>
          <span class="is-prev-ok">23 odakta · 1 ayrıldı</span>
        </div>
        <div class="is-prev-feed">
          <div class="is-feed-line is-away"><span>Zeynep D. başka uygulamaya geçti</span><time>14:12</time></div>
          <div class="is-feed-line"><span>Ahmet K. · Soru 14'ü doğru işaretledi</span><time>14:11</time></div>
          <div class="is-feed-line"><span>Meryem S. sınıfa katıldı</span><time>14:09</time></div>
        </div>
      </div>`,
  },
  {
    id: 'wrong-map',
    label: 'Kurumsal · Yanlış Haritası',
    isFree: false,
    title: 'Kurumun en çok yanlış yaptığı soruları veriden görün',
    desc: 'Öğrencilerinizin çözdüğü sorular ortak kurs havuzunda birikir; tekrar dersini tahmine değil gerçek hata oranlarına göre yaparsınız.',
    scene: `
      <div class="is-preview" aria-hidden="true">
        <div class="is-prev-bar">
          <span class="is-prev-meta">Kurs Analizi · Sıralama</span>
          <span class="is-prev-sort">En çok yanlış</span>
        </div>
        <div class="is-prev-stats">
          <div class="is-prev-stat-row">
            <span>Matematik · Türev #42</span>
            <span class="q-stat-ratio"><span class="q-stat-num is-wrong">18</span><span class="q-stat-track"><span class="q-stat-fill is-wrong" style="width:82%"></span><span class="q-stat-fill is-correct" style="width:18%"></span></span><span class="q-stat-num is-correct">4</span></span>
          </div>
          <div class="is-prev-stat-row">
            <span>Türkçe · Paragraf #19</span>
            <span class="q-stat-ratio"><span class="q-stat-num is-wrong">11</span><span class="q-stat-track"><span class="q-stat-fill is-wrong" style="width:55%"></span><span class="q-stat-fill is-correct" style="width:45%"></span></span><span class="q-stat-num is-correct">9</span></span>
          </div>
        </div>
      </div>`,
  },
];

export function renderFeatureSlide(slide: ShowcaseSlide, index: number, total: number): string {
  const isFirst = index === 0;
  const isLast = index === total - 1;
  return `
    <article class="is-post-slide" data-post-slide="${index}"${isFirst ? '' : ' hidden'}>
      ${slide.scene}
      <div class="is-post-copy">
        <span class="is-slide-kicker${slide.isFree ? ' is-free' : ''}">${slide.label}</span>
        <h3>${slide.title}</h3>
        <p>${slide.desc}</p>
      </div>
      <div class="is-post-foot">
        <button type="button" class="institutional-secondary" data-post-goto="${isFirst ? total - 1 : index - 1}"${isFirst ? ' hidden' : ''}>← Geri</button>
        <button type="button" class="institutional-primary" data-post-goto="${isLast ? 0 : index + 1}">${isLast ? 'Başa Dön' : 'Sonraki Özellik →'}</button>
      </div>
    </article>`;
}

export function bindPostCarousel(root: HTMLElement): void {
  if (typeof root.querySelectorAll !== 'function') return;
  const slides = Array.from(root.querySelectorAll<HTMLElement>('[data-post-slide]'));
  const dots = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-post-dot]'));
  const prevBtn = root.querySelector<HTMLButtonElement>('[data-post-step="prev"]');
  const nextBtn = root.querySelector<HTMLButtonElement>('[data-post-step="next"]');
  const counter = root.querySelector<HTMLElement>('[data-post-counter]');
  if (!slides.length) return;
  let current = 0;

  const syncControls = () => {
    if (prevBtn) prevBtn.disabled = current === 0;
    if (nextBtn) nextBtn.disabled = current === slides.length - 1;
    if (counter) counter.textContent = `${current + 1} / ${slides.length}`;
  };

  const go = (next: number) => {
    current = Math.max(0, Math.min(slides.length - 1, next));
    slides.forEach((s, i) => { s.hidden = i !== current; });
    dots.forEach((d, i) => {
      d.classList.toggle('is-active', i === current);
      d.setAttribute('aria-pressed', String(i === current));
    });
    syncControls();
  };
  syncControls();

  root.addEventListener('click', event => {
    const target = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-post-goto], [data-post-dot], [data-post-step]');
    if (!target) return;
    if (target.dataset.postGoto !== undefined) go(Number(target.dataset.postGoto));
    else if (target.dataset.postDot !== undefined) go(Number(target.dataset.postDot));
    else if (target.dataset.postStep === 'prev') go(current - 1);
    else if (target.dataset.postStep === 'next') go(current + 1);
  });

  const shell = root.querySelector<HTMLElement>('.is-post-shell');
  if (!shell || typeof shell.addEventListener !== 'function') return;
  let touchStartX = 0;
  let touchStartY = 0;
  let ignoreSwipe = false;

  shell.addEventListener('touchstart', event => {
    const t = event.touches[0];
    if (!t) return;
    const target = event.target as HTMLElement | null;
    ignoreSwipe = Boolean(target?.closest('input[type="range"], [data-student-slider]'));
    touchStartX = t.clientX;
    touchStartY = t.clientY;
  }, { passive: true });

  shell.addEventListener('touchend', event => {
    if (ignoreSwipe) return;
    const t = event.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - touchStartX;
    const dy = t.clientY - touchStartY;
    if (Math.abs(dx) < 40 || Math.abs(dx) <= Math.abs(dy) * 1.2) return;
    go(dx < 0 ? current + 1 : current - 1);
  }, { passive: true });
}
