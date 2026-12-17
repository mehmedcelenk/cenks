import { closeIcon } from '../../shared/control-icons.ts';
import { attachModalShell } from '../../app/modal-shell.ts';

/** Akıllı Tahta Kalemi kullanım kılavuzu (iOS buzlu cam modal). */
const GUIDE_ITEMS: readonly { readonly title: string; readonly desc: string }[] = [
  { title: 'Çift Tık', desc: 'Kalem → Lazer (Kırmızı) → Fosfor (Sarı) arasında anında geçiş yapar.' },
  { title: 'Tıkla + Sürükle', desc: 'Kalem veya fosfordayken Lazere; lazerdeyken Kaleme kalıcı geçer.' },
  { title: '3 Hızlı Karalama (Canlı Silgi)', desc: 'Bir çizginin üstünü hızlıca 3 kez karala: parmağı kaldırmadan siler, sürükledikçe diğer çizgileri de silmeye devam eder.' },
  { title: 'Çiz & Bekle (0.4 sn)', desc: 'Çizgi, kare, daire veya üçgeni otomatik olarak düzgün geometrik şekle dönüştürür.' },
  { title: 'Kenardan Tut & Boyutlandır', desc: 'Herhangi bir kare, daire veya odak penceresinin kenarından tutup büyütebilir veya daraltabilirsin.' },
  { title: 'Odak (Spotlight)', desc: 'Kare veya daire çizip 1 sn içinde içine dokun: etrafı bulanıklaştırır. Dışına dokununca kapanır.' },
  { title: 'Basılı Tut (Hızlı Menü)', desc: 'Sol: Renkler · Sağ: Geri Al, Yinele, Temizle, Uç Kalınlığı · Alt: Kalemi Kapat.' },
  { title: 'Çift Parmak / Klavye', desc: 'Çift parmakla sayfayı kaydır; Ctrl+Z Geri Al, Ctrl+Y Yinele, Esc Kapat.' },
];

export function showPenHelpModal(host: HTMLElement): void {
  const existing = host.querySelector<HTMLElement>('.screen-pen-help-backdrop');
  if (existing) { existing.remove(); return; }

  const backdrop = document.createElement('div');
  backdrop.className = 'screen-pen-help-backdrop';
  backdrop.innerHTML = `
    <div class="screen-pen-help-card" role="dialog" aria-modal="true" aria-label="Akıllı Tahta Kalemi Kullanım Kılavuzu">
      <div class="screen-pen-help-head">
        <strong>Akıllı Tahta Kalemi</strong>
        <button type="button" class="screen-pen-help-close" aria-label="Kapat">${closeIcon}</button>
      </div>
      <ul class="screen-pen-help-list">
        ${GUIDE_ITEMS.map(item => `<li><strong>${item.title}</strong><span>${item.desc}</span></li>`).join('')}
      </ul>
    </div>
  `;

  let detach = (): void => {};
  const close = () => {
    backdrop.remove();
    detach();
  };
  detach = attachModalShell({
    overlay: backdrop,
    dialog: backdrop.querySelector<HTMLElement>('.screen-pen-help-card'),
    onClose: close,
  });
  backdrop.addEventListener('pointerdown', e => e.stopPropagation());
  backdrop.addEventListener('click', e => {
    if ((e.target as HTMLElement)?.closest('.screen-pen-help-close')) close();
  });
  host.appendChild(backdrop);
  backdrop.querySelector<HTMLElement>('.screen-pen-help-close')?.focus();
}
