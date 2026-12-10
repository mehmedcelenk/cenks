import assert from 'node:assert/strict';
import test from 'node:test';
import {
  translateAuthError,
  validateNamePartInput,
  validatePasswordConfirmInput,
  validatePasswordInput,
  validateUsernameInput,
} from '../src/data/auth-errors.ts';
import { AVATAR_OPTIONS, isValidAvatarId, renderAvatarSvg } from '../src/shared/avatars.ts';
import { generateMeaningfulPassword, generateMeaningfulUsername } from '../src/shared/random-credentials.ts';
import { STRICT_USERNAME_RE } from '../src/shared/user-identity.ts';

test('translateAuthError tüm İngilizce auth ve ağ hatalarını Türkçeye çevirir', () => {
  assert.match(translateAuthError('Invalid login credentials'), /hatalı/i);
  assert.match(translateAuthError('User already registered'), /zaten kayıtlı/i);
  assert.match(translateAuthError('Failed to fetch'), /İnternet bağlantısı/i);
  assert.match(translateAuthError('The operation was aborted'), /yanıt vermedi/i);
  assert.match(translateAuthError('', 'over_request_rate_limit', 429), /Çok fazla deneme/i);
});

test('form doğrulayıcıları Türkçe karakter, boşluk, uzunluk ve şifre eşleşmesini yakalar', () => {
  assert.equal(validateUsernameInput('şahin').valid, false);
  assert.match(validateUsernameInput('şahin').message, /Türkçe karakter/);
  assert.equal(validateUsernameInput('ali veli').valid, false);
  assert.equal(validateUsernameInput('ab').valid, false);
  assert.equal(validateUsernameInput('mavikartal').valid, true);

  assert.equal(validateNamePartInput('A', 'Ad').valid, false);
  assert.equal(validateNamePartInput('Emin', 'Ad').valid, true);
  assert.equal(validatePasswordInput('12345').valid, false);
  assert.equal(validatePasswordInput('145323').valid, true);
  assert.equal(validatePasswordConfirmInput('145323', '145324').valid, false);
  assert.equal(validatePasswordConfirmInput('145323', '145323').valid, true);
});

test('rastgele anlamlı kullanıcı adı ve sayısal şifre kurallara uyar', () => {
  for (let i = 0; i < 10; i++) {
    const user = generateMeaningfulUsername(i % 2 === 1);
    const pass = generateMeaningfulPassword();
    assert.equal(STRICT_USERNAME_RE.test(user), true, `invalid username: ${user}`);
    assert.match(pass, /^\d{6}$/, `invalid numeric password: ${pass}`);
  }
});

test('avatar simgeleri geçerli SVG üretir', () => {
  assert.equal(AVATAR_OPTIONS.length >= 12, true);
  assert.equal(isValidAvatarId('kizilelma'), true);
  assert.equal(isValidAvatarId('tb2'), true);
  assert.equal(isValidAvatarId('nonexistent'), false);
  assert.match(renderAvatarSvg('kizilelma', 32), /<svg/);
});
