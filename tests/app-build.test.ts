import test from 'node:test';
import assert from 'node:assert/strict';
import { APP_BUILD, CLIENT_INFO_HEADER, clientInfoValue } from '../src/shared/app-build.ts';

test('istemci sürüm başlığı sunucunun ayrıştırdığı biçimde üretilir', () => {
  assert.equal(CLIENT_INFO_HEADER, 'x-client-info');
  assert.equal(clientInfoValue(1764500000), 'ortaklar-build/1764500000');
  assert.match(clientInfoValue(), /^ortaklar-build\/\d+$/);
  assert.equal(APP_BUILD, 0, 'derleme dışında sürüm 0 olmalı');
});
