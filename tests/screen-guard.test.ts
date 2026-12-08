import test from 'node:test';
import assert from 'node:assert/strict';
import { dismissTransientOverlays } from '../src/app/screen-guard.ts';

test('dismissTransientOverlays: tüm geçici menü/çekmeceleri kapatır ve screen:transition yayınlar', () => {
  const prevDoc = globalThis.document;
  const classes = new Map<string, Set<string>>([
    ['consoleMenuPopup', new Set(['open'])],
    ['unifiedDropdownMenu', new Set(['is-open'])],
    ['btnUnifiedTrigger', new Set(['is-expanded'])],
    ['drawerOverlay', new Set(['open'])],
    ['pdfDialogOverlay', new Set(['open'])],
  ]);
  const attrs = new Map<string, Record<string, string>>();
  const styles = new Map<string, { display: string }>([
    ['teacherDrawerOverlay', { display: 'flex' }],
    ['studentDrawerOverlay', { display: 'flex' }],
  ]);
  let transitionDispatched = false;

  const makeEl = (id: string) => ({
    classList: {
      remove(cls: string) { classes.get(id)?.delete(cls); },
    },
    setAttribute(k: string, v: string) {
      const rec = attrs.get(id) ?? {};
      rec[k] = v;
      attrs.set(id, rec);
    },
    style: styles.get(id) ?? { display: '' },
  });

  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      getElementById: (id: string) => (classes.has(id) || styles.has(id) || id === 'btnMasterConsole' ? makeEl(id) : null),
      dispatchEvent(ev: Event) {
        if (ev.type === 'screen:transition') transitionDispatched = true;
        return true;
      },
    },
  });

  try {
    dismissTransientOverlays();
    assert.equal(classes.get('consoleMenuPopup')?.has('open'), false);
    assert.equal(classes.get('unifiedDropdownMenu')?.has('is-open'), false);
    assert.equal(classes.get('btnUnifiedTrigger')?.has('is-expanded'), false);
    assert.equal(classes.get('drawerOverlay')?.has('open'), false);
    assert.equal(classes.get('pdfDialogOverlay')?.has('open'), false);
    assert.equal(attrs.get('btnMasterConsole')?.['aria-expanded'], 'false');
    assert.equal(attrs.get('btnUnifiedTrigger')?.['aria-expanded'], 'false');
    assert.equal(styles.get('teacherDrawerOverlay')?.display, 'none');
    assert.equal(styles.get('studentDrawerOverlay')?.display, 'none');
    assert.equal(transitionDispatched, true);
  } finally {
    Object.defineProperty(globalThis, 'document', { configurable: true, value: prevDoc });
  }
});
