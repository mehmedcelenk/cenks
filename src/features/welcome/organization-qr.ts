import { closeFloatingQr, showFloatingQr } from '../../app/floating-qr.ts';

/** Kurum davet linkini sürüklenebilir, boyutlandırılabilir saf karekod penceresinde gösterir. */
export async function showOrganizationQrDialog(orgName: string, inviteUrl: string): Promise<void> {
  if (!inviteUrl) return;
  await showFloatingQr({
    id: 'org-qr',
    ariaLabel: `${orgName} davet karekodu`,
    url: inviteUrl,
  });
}

/** Açık kurum davet karekodu penceresini kapatır. */
export function closeOrganizationQrDialog(): void {
  closeFloatingQr('org-qr');
}
