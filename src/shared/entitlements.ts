export type OrganizationPlan = 'free' | 'institutional';
export type OrganizationRole = 'owner' | 'teacher' | 'student';
export type InstitutionalFeature = 'classroom_manage' | 'canvas' | 'course_analytics';

export interface OrganizationMembership {
  readonly id: string;
  readonly name: string;
  readonly inviteCode: string;
  readonly plan: OrganizationPlan;
  readonly planExpiresAt: string | null;
  readonly role: OrganizationRole;
  readonly joinedAt: string;
}

const INSTITUTIONAL_FEATURES: ReadonlySet<InstitutionalFeature> = new Set([
  'classroom_manage',
  'canvas',
  'course_analytics',
]);

/** Kurum adındaki fazla boşlukları sadeleştirip geçerliliği denetler. */
export function normalizeOrganizationName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

/** Geçerli kurum adıysa null, değilse kullanıcıya gösterilecek hata mesajını döner. */
export function validateOrganizationName(name: string): string | null {
  const normalized = normalizeOrganizationName(name);
  if (normalized.length < 2 || normalized.length > 80) {
    return 'Kurum adı 2 ile 80 karakter arasında olmalıdır.';
  }
  return null;
}

/** Davet kodunu büyük harfe çevirir ve boşlukları temizler. */
export function normalizeInviteCode(code: string): string {
  return code.trim().replace(/\s+/g, '').toUpperCase();
}

/** Geçerli davet koduysa null, değilse hata mesajını döner. */
export function validateInviteCode(code: string): string | null {
  const normalized = normalizeInviteCode(code);
  if (normalized.length < 4 || normalized.length > 32) {
    return 'Geçerli bir davet kodu girin.';
  }
  return null;
}

/** Kurumun ücretli kurumsal planının şu an aktif olup olmadığını döner. */
export function isInstitutionalPlanActive(
  org: OrganizationMembership | null,
  now: Date = new Date(),
): boolean {
  if (!org || org.plan !== 'institutional') return false;
  if (org.planExpiresAt === null) return true;
  const expiresMs = Date.parse(org.planExpiresAt);
  return Number.isFinite(expiresMs) && expiresMs > now.getTime();
}

/** Tek noktadan kurumsal özellik yetkisi kontrolü sağlar. Öğrenciler ücretli özelliklere erişemez. */
export function canUseInstitutionalFeature(
  org: OrganizationMembership | null,
  feature: InstitutionalFeature,
  now: Date = new Date(),
): boolean {
  if (!INSTITUTIONAL_FEATURES.has(feature)) return false;
  if (!isInstitutionalPlanActive(org, now)) return false;
  if (!org || org.role === 'student') return false;
  return org.role === 'owner' || org.role === 'teacher';
}

/** Aktif kurumsal plandaki yönetici veya öğretmen personel hesabı olup olmadığını döner. */
export function isInstitutionalStaff(
  org: OrganizationMembership | null,
  now: Date = new Date(),
): boolean {
  return canUseInstitutionalFeature(org, 'course_analytics', now);
}

export type AccountMode = 'guest' | 'student' | 'org_student' | 'org_staff';

/** Kullanıcının efektif rol/modunu tek noktadan çözer (guest | student | org_student | org_staff). */
export function resolveAccountMode(
  authenticated: boolean,
  org: OrganizationMembership | null,
  now: Date = new Date(),
): AccountMode {
  if (!authenticated) return 'guest';
  if (!isInstitutionalPlanActive(org, now)) return 'student';
  return org?.role === 'owner' || org?.role === 'teacher' ? 'org_staff' : 'org_student';
}

/** Kurum üyeliğinin gerçek değişimini (yerel UI olaylarından ayırarak) izlemek için kararlı anahtar üretir. */
export function getOrganizationKey(org: OrganizationMembership | null): string {
  if (!org) return '';
  return `${org.id}:${org.role}:${org.plan}:${org.planExpiresAt ?? ''}`;
}

/** Önbellekten okunan verinin geçerli bir OrganizationMembership olup olmadığını doğrular. */
export function isOrganizationMembership(value: unknown): value is OrganizationMembership {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<OrganizationMembership>;
  return typeof candidate.id === 'string' && candidate.id.length > 0
    && typeof candidate.name === 'string' && candidate.name.length > 0
    && typeof candidate.inviteCode === 'string'
    && (candidate.plan === 'free' || candidate.plan === 'institutional')
    && (candidate.planExpiresAt === null || typeof candidate.planExpiresAt === 'string')
    && (candidate.role === 'owner' || candidate.role === 'teacher' || candidate.role === 'student')
    && typeof candidate.joinedAt === 'string';
}
