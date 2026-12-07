import { test } from 'node:test';
import assert from 'node:assert/strict';
import { store, state } from '../src/app/state.ts';
import { closeBoardFocusMode, openBoardFocusMode } from '../src/features/board/board-mode.ts';
import { setUnifiedMode } from '../src/features/booklet/filter.ts';
import { toggleRoomDrawer } from '../src/features/classroom/room-ui.ts';
import { roomService } from '../src/features/classroom/room-service.ts';
import type { OrganizationMembership } from '../src/shared/entitlements.ts';

interface FakeEl {
  id: string;
  className: string;
  innerHTML: string;
  textContent: string;
  style: Record<string, string>;
  dataset: Record<string, string>;
  classList: {
    add: (name: string) => void;
    remove: (name: string) => void;
    toggle: (name: string, force?: boolean) => void;
    contains: (name: string) => boolean;
  };
  setAttribute: (name: string, val: string) => void;
  querySelector: () => null;
  addEventListener: () => void;
  removeEventListener: () => void;
  appendChild: (child: FakeEl) => FakeEl;
  remove: () => void;
  focus: () => void;
}

function makeFakeEl(id = ''): FakeEl {
  const classes = new Set<string>();
  const children: FakeEl[] = [];
  const el: FakeEl = {
    id,
    className: '',
    innerHTML: '',
    textContent: '',
    style: { display: 'none' },
    dataset: {},
    classList: {
      add: name => classes.add(name),
      remove: name => classes.delete(name),
      toggle: (name, force) => (force === undefined ? !classes.has(name) : force) ? classes.add(name) : classes.delete(name),
      contains: name => classes.has(name),
    },
    setAttribute: () => {},
    querySelector: () => null,
    addEventListener: () => {},
    removeEventListener: () => {},
    appendChild: child => {
      children.push(child);
      return child;
    },
    remove: () => {
      const idx = children.indexOf(el);
      if (idx >= 0) children.splice(idx, 1);
    },
    focus: () => {},
  };
  return el;
}

function withFakeDom(fn: (elements: Map<string, FakeEl>) => void): void {
  const origDoc = globalThis.document;
  const origWin = globalThis.window;
  const elements = new Map<string, FakeEl>();
  const body = makeFakeEl('body');
  const originalAppend = body.appendChild;
  body.appendChild = child => {
    if (child.id) elements.set(child.id, child);
    return originalAppend(child);
  };

  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    writable: true,
    value: {
      body,
      createElement: () => makeFakeEl(),
      getElementById: (id: string) => elements.get(id) ?? null,
      querySelectorAll: () => [],
      addEventListener: () => {},
      removeEventListener: () => {},
    },
  });
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    writable: true,
    value: {
      addEventListener: () => {},
      removeEventListener: () => {},
    },
  });

  try {
    fn(elements);
  } finally {
    closeBoardFocusMode(true);
    store.setOrganization(null);
    store.setActiveBoardQuestionId(null);
    store.setBookletFilterMode('all');
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      writable: true,
      value: origDoc,
    });
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      writable: true,
      value: origWin,
    });
  }
}

const ORG_OWNER: OrganizationMembership = {
  id: 'org-1',
  name: 'Test Kurum',
  inviteCode: 'CODE1234',
  plan: 'institutional',
  planExpiresAt: null,
  role: 'owner',
  joinedAt: '2026-11-29T00:00:00.000Z',
};

test('Tuval (openBoardFocusMode) yetkisiz kullanıcıda engellenir ve bildirim gösterir; kurumsal yöneticiye açılır', () => {
  withFakeDom(elements => {
    const overlay = makeFakeEl('boardSpaceOverlay');
    elements.set('boardSpaceOverlay', overlay);

    store.setOrganization(null);
    openBoardFocusMode(10);
    assert.equal(state.activeBoardQuestionId, null);
    assert.equal(overlay.style.display, 'none');
    assert.ok(elements.get('institutionalUpgradeModal'));

    store.setOrganization({ ...ORG_OWNER, plan: 'free' });
    openBoardFocusMode(10);
    assert.equal(state.activeBoardQuestionId, null);

    store.setOrganization({ ...ORG_OWNER, role: 'student' });
    openBoardFocusMode(10);
    assert.equal(state.activeBoardQuestionId, null);

    store.setOrganization(ORG_OWNER);
    openBoardFocusMode(10);
    assert.equal(state.activeBoardQuestionId, 10);
    assert.equal(overlay.style.display, 'flex');
  });
});

test('Kurs analizi (setUnifiedMode institution) yetkisiz kullanıcıda engellenir', () => {
  withFakeDom(elements => {
    store.setOrganization(null);
    store.setBookletFilterMode('all');
    setUnifiedMode('institution');
    assert.equal(state.bookletFilterMode, 'all');
    assert.ok(elements.get('institutionalUpgradeModal'));

    store.setOrganization({ ...ORG_OWNER, role: 'student' });
    setUnifiedMode('institution');
    assert.equal(state.bookletFilterMode, 'all');

    store.setOrganization({ ...ORG_OWNER, role: 'teacher' });
    setUnifiedMode('institution');
    assert.equal(state.bookletFilterMode, 'institution');
  });
});

test('Sınıf yönetimi yetkisi yoksa host bile öğretmen çekmecesi yerine öğrenci çekmecesini görür', () => {
  withFakeDom(elements => {
    const teacherDrawer = makeFakeEl('teacherDrawerOverlay');
    const studentDrawer = makeFakeEl('studentDrawerOverlay');
    elements.set('teacherDrawerOverlay', teacherDrawer);
    elements.set('studentDrawerOverlay', studentDrawer);

    const origGetState = roomService.getState.bind(roomService);
    (roomService as { getState: typeof roomService.getState }).getState = () => ({
      roomId: 'room-1',
      roomName: '12-A',
      userName: 'Hoca',
      isHost: true,
      connection: 'connected',
      error: null,
      participantCount: 3,
      studentStats: {},
      feedItems: [],
      announcement: null,
    });

    try {
      store.setOrganization({ ...ORG_OWNER, plan: 'free' });
      toggleRoomDrawer();
      assert.equal(teacherDrawer.style.display, 'none');
      assert.equal(studentDrawer.style.display, 'flex');

      studentDrawer.style.display = 'none';
      store.setOrganization(ORG_OWNER);
      toggleRoomDrawer();
      assert.equal(teacherDrawer.style.display, 'flex');
      assert.equal(studentDrawer.style.display, 'none');
    } finally {
      (roomService as { getState: typeof roomService.getState }).getState = origGetState;
    }
  });
});

test('Kurumsal modal formu talebi gönderir ve kapandığında odağı geri verir', async () => {
  const { showInstitutionalUpgradeNotice } = await import('../src/app/institutional-notice.ts');
  const { setSupabaseConfigOverride } = await import('../src/data/supabase-client.ts');
  const oldDocument = globalThis.document;
  const oldFetch = globalThis.fetch;
  const handlers = new Map<string, EventListener>();
  let restored = false;
  let removed = false;
  const opener = { focus: () => { restored = true; } };
  const name = { value: 'Örnek Okul', focus: () => {} };
  const phone = { value: '5551234567' };
  const submit = { disabled: false };
  const error = { textContent: '' };
  const success = { hidden: true, focus: () => {} };
  const overview = { hidden: false, innerHTML: '', querySelector: () => null };
  const form = {
    hidden: true,
    addEventListener: (type: string, handler: EventListener) => handlers.set(type, handler),
    querySelector: (selector: string) => ({
      'input': name, '[name="organization"]': name, '[name="phone"]': phone, '[type="submit"]': submit,
    } as Record<string, unknown>)[selector] ?? null,
  };
  const overlay = {
    id: '', className: '', innerHTML: '',
    querySelector: (selector: string) => ({
      '.institutional-modal': {}, '[data-modal-view="overview"]': overview,
      '[data-modal-view="form"]': form, '[data-modal-view="success"]': success,
      '[data-modal-error]': error, '[data-modal-action="close"]': { focus: () => {} },
    } as Record<string, unknown>)[selector] ?? null,
    addEventListener: (type: string, handler: EventListener) => handlers.set(type, handler),
    remove: () => { removed = true; },
  };
  Object.defineProperty(globalThis, 'document', { configurable: true, writable: true, value: {
    body: { appendChild: () => {} }, activeElement: opener, getElementById: () => null,
    createElement: () => overlay, addEventListener: () => {}, removeEventListener: () => {},
  } });
  setSupabaseConfigOverride({ url: 'https://example.test', anonKey: 'test-key' });
  let request: Record<string, unknown> = {};
  globalThis.fetch = async (_url, init) => { request = JSON.parse(String(init?.body)) as Record<string, unknown>; return new Response('true', { status: 200 }); };
  try {
    showInstitutionalUpgradeNotice('canvas');
    assert.equal(overlay.id, 'institutionalUpgradeModal');
    assert.match(overlay.innerHTML, /1\.200 TL/);
    assert.match(overlay.innerHTML, /14 Gün Ücretsiz Dene/);
    const sliderTarget = { value: '15', dataset: { studentSlider: '' } };
    handlers.get('input')?.({ target: sliderTarget } as unknown as Event);
    const action = { dataset: { modalAction: 'select-plan', billingPeriod: 'education_term' } };
    handlers.get('click')?.({ target: { closest: () => action } } as unknown as Event);
    assert.equal(form.hidden, false);
    const submitHandler = handlers.get('submit') as unknown as (event: { preventDefault: () => void }) => Promise<void>;
    await submitHandler({ preventDefault: () => {} });
    assert.equal(success.hidden, false);
    assert.equal(request.p_student_tier, 'up_to_15');
    assert.equal(request.p_billing_period, 'education_term');
    handlers.get('click')?.({ target: overlay } as unknown as Event);
    assert.equal(removed, true);
    assert.equal(restored, true);
  } finally {
    setSupabaseConfigOverride(null);
    globalThis.fetch = oldFetch;
    Object.defineProperty(globalThis, 'document', { configurable: true, writable: true, value: oldDocument });
  }
});


test('öğrenci sayısı kaydırıcısı dönem fiyatını ve özel teklif görünümünü hesaplar', async () => {
  const { renderPricing, selectionSummary } = await import('../src/app/institutional-pricing-view.ts');
  assert.match(renderPricing(10), /400 TL/);
  assert.match(renderPricing(10, 'monthly'), /500 TL/);
  assert.match(renderPricing(50), /2\.000 TL/);
  assert.match(renderPricing(55), /2\.200 TL/);
  assert.match(renderPricing(50, 'monthly'), /2\.500 TL/);
  assert.match(renderPricing(15), /14 Gün Ücretsiz Dene/);
  assert.match(renderPricing(200), /Kuruma Özel Teklif/);
  assert.equal(selectionSummary(50, 'monthly'), 'Seçiminiz: 50 Öğrenci · 2.500 TL/ay (Aylık)');
  assert.equal(selectionSummary(200, 'education_term'), 'Seçiminiz: 200+ Öğrenci · Kuruma Özel Teklif');
});
