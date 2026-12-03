import { state, store } from '../../app/state.ts';
import { readJson, remove, writeJson } from '../../app/storage.ts';
import {
  isInstitutionalStaff,
  isOrganizationMembership,
  type OrganizationMembership,
} from '../../shared/entitlements.ts';
import { StorageKeys } from '../../shared/storage-keys.ts';

/** Aktif hesap için önbellekteki son bilinen kurum üyeliğini okur. */
export function readCachedOrganization(): OrganizationMembership | null {
  if (!state.progressOwner.startsWith('account:')) return null;
  return readJson<OrganizationMembership | null>(
    StorageKeys.ORGANIZATION_CACHE,
    isOrganizationMembership,
    null,
  );
}

/** Aktif hesabın kurum bilgisini hesap bazlı yerel depolamada tazeler veya temizler. */
export function writeCachedOrganization(org: OrganizationMembership | null): void {
  if (!state.progressOwner.startsWith('account:')) return;
  if (org) {
    writeJson(StorageKeys.ORGANIZATION_CACHE, org);
  } else {
    remove(StorageKeys.ORGANIZATION_CACHE);
  }
}

/** Kurumsal personel sınıfını ilk çizimden önce gövdeye anında uygular (FOUC önleme). */
export function syncInstitutionalStaffBodyClass(org: OrganizationMembership | null): void {
  if (typeof document === 'undefined' || !document.body) return;
  document.body.classList.toggle('is-institutional-staff', isInstitutionalStaff(org));
}

/** Kurum durumunu store, hesap önbelleği ve gövde sınıfıyla eşzamanlı günceller. */
export function applyOrganizationState(org: OrganizationMembership | null, persist = true): void {
  store.setOrganization(org);
  if (persist) writeCachedOrganization(org);
  syncInstitutionalStaffBodyClass(org);
}
