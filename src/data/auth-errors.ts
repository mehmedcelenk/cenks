/**
 * Supabase GoTrue ve ağ hatalarını kullanıcıya dönük net Türkçe mesajlara çevirir.
 * Hiçbir durumda ekrana ham İngilizce hata metni sızdırmaz.
 */
export function translateAuthError(
  rawMessage: string,
  errorCode?: string,
  status?: number,
): string {
  const code = (errorCode || '').toLowerCase().trim();
  const msg = (rawMessage || '').toLowerCase().trim();

  if (code === 'invalid_credentials' || msg.includes('invalid login credentials')) {
    return 'Kullanıcı adı veya şifre hatalı. Lütfen kontrol edip tekrar dene.';
  }
  if (code === 'email_not_confirmed' || msg.includes('email not confirmed')) {
    return 'Hesabın henüz doğrulanmamış. Lütfen yöneticinle iletişime geç.';
  }
  if (code === 'user_already_exists' || code === 'email_exists' || msg.includes('already registered') || msg.includes('already been registered')) {
    return 'Bu kullanıcı adı zaten kayıtlı. Başka bir kullanıcı adı dene veya giriş yap.';
  }
  if (code === 'weak_password' || msg.includes('password should be at least') || msg.includes('password is too short')) {
    return 'Şifren en az 6 karakter olmalıdır.';
  }
  if (code === 'same_password' || msg.includes('new password should be different')) {
    return 'Yeni şifren mevcut şifrenden farklı olmalıdır.';
  }
  if (code === 'over_request_rate_limit' || code === 'over_email_send_rate_limit' || status === 429 || msg.includes('rate limit') || msg.includes('too many requests') || msg.includes('only request this after')) {
    return 'Çok fazla deneme yaptın. Lütfen biraz bekleyip tekrar dene.';
  }
  if (code === 'user_banned' || msg.includes('banned')) {
    return 'Bu hesap geçici olarak kısıtlanmış.';
  }
  if (code === 'signup_disabled' || msg.includes('signups not allowed')) {
    return 'Yeni kayıt işlemi şu anda kapalı.';
  }
  if (code === 'validation_failed' || msg.includes('unable to validate email') || msg.includes('invalid email')) {
    return 'Geçersiz kullanıcı adı biçimi. Yalnızca İngilizce harf ve rakam kullan.';
  }
  if (code === 'refresh_token_not_found' || code === 'refresh_token_already_used' || code === 'invalid_grant' || msg.includes('invalid refresh token')) {
    return 'Oturum süren doldu. Lütfen tekrar giriş yap.';
  }
  if (msg.includes('abort') || msg.includes('timeout') || msg.includes('timed out')) {
    return 'Sunucu yanıt vermedi. İnternet bağlantını kontrol edip tekrar dene.';
  }
  if (msg.includes('failed to fetch') || msg.includes('networkerror') || msg.includes('load failed') || msg.includes('network')) {
    return 'İnternet bağlantısı kurulamadı. Bağlantını kontrol edip tekrar dene.';
  }
  if (status && status >= 500) {
    return 'Sunucuda geçici bir sorun var. Biraz sonra tekrar dene.';
  }
  if (rawMessage && /[çğıöşüÇĞİÖŞÜ]/.test(rawMessage)) {
    return rawMessage;
  }
  return 'İşlem tamamlanamadı. Bilgilerini kontrol edip tekrar dene.';
}

export interface FieldValidationResult {
  readonly valid: boolean;
  readonly message: string;
}

const TURKISH_CHAR_RE = /[çğıöşüÇĞİÖŞÜ]/;
const STRICT_USER_RE = /^[a-z0-9]{3,24}$/;

export function validateUsernameInput(raw: string): FieldValidationResult {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: false, message: 'Kullanıcı adı boş bırakılamaz.' };
  if (/\s/.test(trimmed)) return { valid: false, message: 'Kullanıcı adında boşluk kullanılamaz.' };
  if (TURKISH_CHAR_RE.test(trimmed)) {
    return { valid: false, message: 'Türkçe karakter (ç, ğ, ı, ö, ş, ü) kullanılamaz; İngilizce harf ve rakam yaz.' };
  }
  const lower = trimmed.toLowerCase();
  if (/[^a-z0-9]/.test(lower)) {
    return { valid: false, message: 'Özel karakter kullanılamaz; yalnızca İngilizce harf ve rakam yaz.' };
  }
  if (lower.length < 3) return { valid: false, message: `Kullanıcı adı en az 3 karakter olmalı (şu an ${lower.length}).` };
  if (lower.length > 24 || !STRICT_USER_RE.test(lower)) {
    return { valid: false, message: 'Kullanıcı adı en fazla 24 karakter olabilir.' };
  }
  return { valid: true, message: '' };
}

export function validateNamePartInput(raw: string, label: 'Ad' | 'Soyad'): FieldValidationResult {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: false, message: `${label} alanı boş bırakılamaz.` };
  if (trimmed.length < 2) return { valid: false, message: `${label} en az 2 harf olmalıdır.` };
  if (trimmed.length > 30) return { valid: false, message: `${label} en fazla 30 karakter olabilir.` };
  return { valid: true, message: '' };
}

export function validatePasswordInput(raw: string): FieldValidationResult {
  if (!raw) return { valid: false, message: 'Şifre boş bırakılamaz.' };
  if (raw.length < 6) return { valid: false, message: `Şifre en az 6 karakter olmalıdır (şu an ${raw.length}).` };
  return { valid: true, message: '' };
}

export function validatePasswordConfirmInput(password: string, confirm: string): FieldValidationResult {
  if (!confirm) return { valid: false, message: 'Şifreni tekrar yaz.' };
  if (password !== confirm) return { valid: false, message: 'Girdiğin şifreler birbiriyle eşleşmiyor.' };
  return { valid: true, message: '' };
}
