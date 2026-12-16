import { showFloatingQr } from '../../app/floating-qr.ts';

export function showSiteQr(): Promise<void> {
  const url = typeof window !== 'undefined' && window.location?.origin
    ? window.location.origin
    : 'https://cenks.hiyel.studio';
  return showFloatingQr({
    id: 'site-qr',
    ariaLabel: 'Site karekodu',
    url,
  });
}
