export interface ShowcaseSlide {
  readonly id: string;
  readonly tag: string;
  readonly title: string;
  readonly desc: string;
  readonly scene: string;
}

export const FEATURE_SLIDES: readonly ShowcaseSlide[] = [
  {
    id: 'pen',
    tag: '01 · AKILLI TAHTA & LAZER KALEM',
    title: 'Soruyu tahtada büyüt, lazerle vurgula',
    desc: '2 saniyede kaybolan lazer kalem, fosforlu işaretleyici, ok ve şekillerle dersi akıcı anlatın.',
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
        <div class="is-pen-dock"><span class="is-dot c1"></span><span class="is-dot c2"></span><span class="is-dot c3"></span><span class="is-dot c4"></span></div>
      </div>`,
  },
  {
    id: 'live',
    tag: '02 · CANLI SINIF & ODAK TAKİBİ',
    title: 'Derste kimin koptuğunu anında görün',
    desc: 'Canlı sınıf odasında tüm öğrencileri aynı soruda toplayın, odak durumunu gerçek zamanlı izleyin.',
    scene: `
      <div class="is-scene is-scene-live" aria-hidden="true">
        <div class="is-live-pill"><span class="is-live-dot"></span><span>12-A · 24 öğrenci odakta</span></div>
        <div class="is-live-roster">
          <span class="is-stu is-on">EY</span><span class="is-stu is-on">AK</span><span class="is-stu is-on">MS</span><span class="is-stu is-away">ZD</span><span class="is-stu is-on">+20</span>
        </div>
      </div>`,
  },
  {
    id: 'map',
    tag: '03 · KURUMSAL YANLIŞ HARİTASI',
    title: 'Kurumunuzun zayıf konularını tek bakışta yakalayın',
    desc: 'Öğrencilerinizin en çok hata yaptığı soru ve kazanımları otomatik süzün, tekrar dersini hedefe kurun.',
    scene: `
      <div class="is-scene is-scene-map" aria-hidden="true">
        <div class="is-bar-row"><span>Türev</span><div class="is-bar"><i style="--w:84%;--c:#f43f5e"></i></div></div>
        <div class="is-bar-row"><span>Paragraf</span><div class="is-bar"><i style="--w:54%;--c:#f59e0b"></i></div></div>
        <div class="is-bar-row"><span>Optik</span><div class="is-bar"><i style="--w:26%;--c:#10b981"></i></div></div>
      </div>`,
  },
  {
    id: 'invite',
    tag: '04 · QR DAVET & ROL YÖNETİMİ',
    title: 'Tek QR kodla tüm sınıfları bağlayın',
    desc: 'Kurucu, Öğretmen ve Öğrenci rollerini tek panelden yönetin; öğrencileriniz her zaman ücretsiz katılır.',
    scene: `
      <div class="is-scene is-scene-qr" aria-hidden="true">
        <div class="is-qr-box"><span></span><span></span><span></span><span></span></div>
        <div class="is-role-stack">
          <span class="is-role-chip is-owner">Kurucu</span>
          <span class="is-role-chip is-teacher">Öğretmen</span>
          <span class="is-role-chip">Öğrenci · Ücretsiz</span>
        </div>
      </div>`,
  },
  {
    id: 'pool',
    tag: '05 · TÜM DERS HAVUZU & HOCA MODU',
    title: 'Tüm programlara ve derslere sınırsız erişim',
    desc: 'AÖL, AÖO, AÖF, YKS ve özel havuzlardaki tüm soruları kısıtlamasız açın, tahtaya yansıtın.',
    scene: `
      <div class="is-scene is-scene-pool" aria-hidden="true">
        <span class="is-pool-chip">TYT</span><span class="is-pool-chip">AYT</span><span class="is-pool-chip">AOİHL</span>
        <span class="is-pool-chip">AÖO</span><span class="is-pool-chip">AÖF</span><span class="is-pool-chip">YDT</span>
      </div>`,
  },
];

export function renderFeatureSlide(slide: ShowcaseSlide, index: number, total: number): string {
  const isLast = index === total - 1;
  return `
    <article class="is-post-slide" data-post-slide="${index + 1}" hidden>
      ${slide.scene}
      <div class="is-post-copy">
        <span class="is-post-tag">${slide.tag}</span>
        <h3>${slide.title}</h3>
        <p>${slide.desc}</p>
      </div>
      <div class="is-post-foot">
        <button type="button" class="institutional-secondary" data-post-goto="${index}">← Geri</button>
        <button type="button" class="institutional-primary" data-post-goto="${isLast ? 0 : index + 2}">${isLast ? 'Fiyatı Gör & Başla →' : 'Sonraki Özellik →'}</button>
      </div>
    </article>`;
}

export function bindPostCarousel(root: HTMLElement): void {
  if (typeof root.querySelectorAll !== 'function') return;
  const slides = Array.from(root.querySelectorAll<HTMLElement>('[data-post-slide]'));
  const dots = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-post-dot]'));
  if (!slides.length) return;
  let current = 0;

  const go = (next: number) => {
    current = Math.max(0, Math.min(slides.length - 1, next));
    slides.forEach((s, i) => { s.hidden = i !== current; });
    dots.forEach((d, i) => {
      d.classList.toggle('is-active', i === current);
      d.setAttribute('aria-pressed', String(i === current));
    });
  };

  root.addEventListener('click', event => {
    const target = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-post-goto], [data-post-dot], [data-post-step]');
    if (!target) return;
    if (target.dataset.postGoto !== undefined) go(Number(target.dataset.postGoto));
    else if (target.dataset.postDot !== undefined) go(Number(target.dataset.postDot));
    else if (target.dataset.postStep === 'prev') go(current - 1);
    else if (target.dataset.postStep === 'next') go(current + 1);
  });
}
