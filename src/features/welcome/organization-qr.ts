import QRCode from 'qrcode';
import { escapeHtml } from '../../shared/escape.ts';

/** Kurum davet linkini ortalanmış SVG karekod dialogu içinde gösterir. */
export async function showOrganizationQrDialog(orgName: string, inviteUrl: string): Promise<void> {
  if (typeof document === 'undefined' || !inviteUrl) return;
  let dialog = document.querySelector<HTMLDialogElement>('.org-qr-dialog');
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.className = 'site-qr-dialog org-qr-dialog';
    dialog.setAttribute('aria-labelledby', 'org-qr-title');
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog?.close();
    });
    document.body.appendChild(dialog);
  }

  let svgHtml = '';
  try {
    svgHtml = await QRCode.toString(inviteUrl, { type: 'svg', margin: 2, width: 320 });
  } catch {
    svgHtml = '<p>Karekod oluşturulamadı.</p>';
  }

  dialog.innerHTML = `
    <div class="site-qr-content">
      <button type="button" class="site-qr-close" aria-label="Kurum karekodunu kapat">×</button>
      <h2 id="org-qr-title">${escapeHtml(orgName)} — Davet QR</h2>
      <p>Okutarak kuruma doğrudan katılabilirsin</p>
      <div class="room-qr-svg-wrap">${svgHtml}</div>
      <a href="${escapeHtml(inviteUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(inviteUrl)}</a>
    </div>
  `;
  dialog.querySelector('.site-qr-close')?.addEventListener('click', () => dialog?.close());

  if (dialog.open) return;
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute('open', '');
}

/** Açık kurum davet karekodu penceresini kapatır. */
export function closeOrganizationQrDialog(): void {
  if (typeof document === 'undefined') return;
  const dialog = document.querySelector<HTMLDialogElement>('.org-qr-dialog');
  if (dialog?.open) dialog.close();
  else dialog?.removeAttribute('open');
}
