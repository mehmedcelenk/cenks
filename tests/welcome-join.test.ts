import test from 'node:test';
import assert from 'node:assert/strict';
import { runAction } from '../src/app/actions.ts';
import { initWelcome } from '../src/features/welcome/init.ts';
import { saveActiveSession, getActiveSession } from '../src/features/welcome/auth-modal.ts';
import { readString } from '../src/app/storage.ts';
import { StorageKeys } from '../src/shared/storage-keys.ts';

class ElementStub {
  value = '';
  hidden = false;
  disabled = false;
  style: Record<string, string> = {};
  dataset: Record<string, string> = {};
  innerHTML = '';
  textContent = '';
  classList = { add() {}, remove() {}, toggle() {}, contains: () => false };
  setAttribute(): void {}
  removeAttribute(): void {}
  focus(): void {}
  addEventListener(): void {}
  appendChild(): void {}
  querySelectorAll(): HTMLElement[] { return []; }
}

const settle = () => new Promise(resolve => setTimeout(resolve, 0));

test('welcome: Çevrim İçi modalı oda kur/katıl ve liste tıklamasını bekler; reddedilince portal açık kalır', async () => {
  const elements = new Map<string, ElementStub>();
  const element = (id: string): ElementStub => {
    if (!elements.has(id)) elements.set(id, new ElementStub());
    return elements.get(id)!;
  };
  const storage = new Map<string, string>();
  const original = {
    document: globalThis.document,
    window: globalThis.window,
    localStorage: globalThis.localStorage,
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => { storage.set(key, value); },
      removeItem: (key: string) => { storage.delete(key); },
    }, configurable: true,
  });
  Object.defineProperty(globalThis, 'document', {
    value: {
      getElementById: element,
      createElement: () => new ElementStub(),
      querySelector: () => null,
      querySelectorAll: () => [],
      body: { classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, appendChild() {} },
    }, configurable: true,
  });
  Object.defineProperty(globalThis, 'window', {
    value: { scrollTo() {} }, configurable: true,
  });
  saveActiveSession({
    accessToken: 'valid-token', refreshToken: 'valid-refresh',
    user: { id: 'usr-123', username: 'ogrenci_mehmet', displayName: 'Mehmet Alp' },
  });

  let acceptJoin: () => void = () => {};
  let waiting = new Promise<void>(resolve => { acceptJoin = resolve; });
  let rejectJoin = false;
  let loadSucceeds = true;
  const calls: Array<{ mode: string; arg: unknown; userName?: string }> = [];
  const clickCreate = () => runAction('online-create-room', {} as HTMLElement, new Event('click'));
  const clickJoin = () => runAction('online-join-room', {} as HTMLElement, new Event('click'));
  try {
    let failLeave = false;
    initWelcome({
      closeSubjectDrawer() {}, getSavedSession: () => null,
      listOpenRooms: async () => [{ roomId: 'room-1', roomName: '12-A', participantCount: 3, createdAt: 100 }],
      leaveRoom: async () => { if (failLeave) throw new Error('Cevaplar kaydedilemedi.'); },
      createRoom: async (roomName, userName) => {
        calls.push({ mode: 'create', arg: roomName, userName });
        if (rejectJoin) throw new Error('Oda başka sekmede açık.');
        await waiting;
      },
      joinRoom: async (target, userName) => {
        calls.push({ mode: 'join', arg: target, userName });
        if (rejectJoin) throw new Error('Oda başka sekmede açık.');
        await waiting;
      },
      loadSubject: async () => loadSucceeds,
      openSubjectDrawer() {}, setUnifiedMode() {},
    });
    const portal = element('welcomePortal');
    const roomInput = element('onlineRoomNameInput');
    roomInput.value = '  Oda-99  ';
    assert.equal(portal.innerHTML.includes('welcomeMainSection'), true);
    assert.equal(clickJoin(), true);
    await settle();
    assert.equal(portal.hidden, false, 'Sunucudan yanıt gelmeden giriş ekranı kapanmamalı');
    clickJoin();
    await settle();
    assert.equal(calls.length, 1, 'Bekleyen giriş sırasında ikinci tıklama yinelenen istek oluşturmamalı');
    acceptJoin();
    await settle();
    assert.equal(portal.hidden, true);
    assert.deepEqual(calls[0], { mode: 'join', arg: { name: 'Oda-99' }, userName: 'ogrenci_mehmet' });
    assert.equal(readString(StorageKeys.USER_NAME), 'ogrenci_mehmet');

    portal.hidden = false;
    rejectJoin = true;
    clickCreate();
    await settle();
    assert.equal(portal.hidden, false);
    assert.equal(element('onlineRoomError').textContent, 'Oda başka sekmede açık.');

    rejectJoin = false;
    waiting = Promise.resolve();
    const listedBtn = new ElementStub();
    listedBtn.dataset.roomId = 'room-1';
    runAction('online-join-listed-room', listedBtn as unknown as HTMLElement, new Event('click'));
    await settle();
    assert.deepEqual(calls.at(-1), { mode: 'join', arg: { roomId: 'room-1' }, userName: 'ogrenci_mehmet' });

    loadSucceeds = false;
    portal.hidden = false;
    clickJoin();
    await settle();
    assert.equal(portal.hidden, false);
    assert.match(element('onlineRoomError').textContent, /Ders yüklenemedi/);

    failLeave = true;
    try {
      runAction('welcome-signout', {} as HTMLElement, new Event('click'));
      await settle();
      assert.equal(getActiveSession()?.user.id, 'usr-123', 'Gönderilemeyen cevaplarla hesap kapatılmamalı');
      assert.equal(element('welcomeFormError').textContent, 'Cevaplar kaydedilemedi.');
    } finally {
      failLeave = false;
    }
  } finally {
    for (const [key, value] of Object.entries(original)) {
      Object.defineProperty(globalThis, key, { value, configurable: true });
    }
  }
});
