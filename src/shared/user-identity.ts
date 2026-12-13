/** Kullanıcı adının yalnızca harf ve rakamlardan (3-24 karakter) oluştuğunu doğrular. */
export const STRICT_USERNAME_RE = /^[a-zA-Z0-9]{3,24}$/;

/** Ad Soyad ile kullanıcı adını tek standart biçimde birleştirir: "Ad Soyad (@kullanici)". */
export function formatUserIdentity(fullName: string, username?: string): string {
  const cleanName = fullName.trim().replace(/\s+/g, ' ');
  const cleanUser = (username || '').trim().toLowerCase();
  if (!cleanUser) return cleanName || 'Kullanıcı';
  const suffix = `(@${cleanUser})`;
  if (!cleanName) return suffix;
  if (cleanName.toLowerCase().endsWith(suffix)) return cleanName;
  const stripped = cleanName.replace(/\s*\(@[a-z0-9_-]+\)\s*$/i, '').trim();
  return stripped ? `${stripped} ${suffix}` : suffix;
}

/** Düzenleme kutusu için "Ad Soyad (@kullanici)" biçiminden yalnız "Ad Soyad" kısmını çıkarır. */
export function extractEditableFullName(displayName?: string, username?: string): string {
  const raw = (displayName || '').trim();
  if (!raw) return '';
  const stripped = raw.replace(/\s*\(@[a-z0-9_-]+\)\s*$/i, '').trim();
  if (username && stripped.toLowerCase() === username.trim().toLowerCase()) return '';
  return stripped;
}

/** Sınıfta yöneticiye yalnız Ad Soyad, öğrenciye ise yalnız @kullaniciadi gösterir. */
export function formatVisibleRoomName(rawName: string, viewerIsManager: boolean): string {
  const raw = (rawName || '').trim();
  if (!raw) return 'Katılımcı';
  const handleMatch = raw.match(/\(@([a-z0-9_-]+)\)\s*$/i) ?? raw.match(/^@([a-z0-9_-]+)$/i);
  const handle = handleMatch ? `@${handleMatch[1].toLowerCase()}` : '';
  const full = extractEditableFullName(raw);
  if (viewerIsManager) return full || handle || raw;
  return handle || (raw.includes(' ') ? `@${raw.split(/\s+/)[0].toLowerCase()}` : `@${raw.replace(/^@+/, '').toLowerCase()}`);
}
