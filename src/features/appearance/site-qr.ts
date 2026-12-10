import { showFloatingQr } from '../../app/floating-qr.ts';

const qrImageUrl = new URL('./site-qr.svg', import.meta.url).href;

export function showSiteQr(): void {
  void showFloatingQr({
    id: 'site-qr',
    ariaLabel: 'Site karekodu',
    imageUrl: qrImageUrl,
  });
}
