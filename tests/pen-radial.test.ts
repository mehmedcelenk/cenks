import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampRadialCenter,
  evaluateRadialPointer,
  getRing2Items,
  RADIAL_SIZE,
  type RadialRenderContext,
} from '../src/shared/pen-radial.ts';
import { buildPenRadialMenuSvg } from '../src/shared/pen-radial-svg.ts';
import {
  getEffectivePenColor,
  getNextPenMode,
  HIGHLIGHTER_COLOR,
  LASER_COLOR,
} from '../src/shared/pen-tools.ts';

const baseCtx: RadialRenderContext = {
  mode: 'pen',
  color: '#ef4444',
  widthIdx: 1,
  isDark: true,
};

test('pen radial: dead-zone center cancels cleanly', () => {
  const res = evaluateRadialPointer(5, -5, { activeCategory: 'colors', activeRing3: null }, baseCtx);
  assert.equal(res.activeCategory, null);
  assert.equal(res.selection, null);
});

test('pen radial: 3-way compass (right=tools, bottom=close, left=colors)', () => {
  const bottom = evaluateRadialPointer(0, 60, null, baseCtx);
  assert.deepEqual(bottom.selection, { kind: 'close' });

  const left = evaluateRadialPointer(-60, 0, null, baseCtx);
  assert.equal(left.activeCategory, 'colors');
  assert.equal(left.selection, null);

  const right = evaluateRadialPointer(60, 0, null, baseCtx);
  assert.equal(right.activeCategory, 'pens');
  assert.equal(right.selection, null);
});

test('pen radial: 3rd ring picks extra colors via Diğer (left) and widths via Uç (right) without modal', () => {
  // Sol (210° / -150°) -> Renk
  const colInner = evaluateRadialPointer(-52, -30, null, baseCtx);
  assert.equal(colInner.activeCategory, 'colors');

  // Halka 2 son dilim (Diğer, ~258° / -102°) -> activeRing3 = 'palette'
  const diger = evaluateRadialPointer(-25, -115, colInner, baseCtx);
  assert.equal(diger.activeRing3, 'palette');

  // Halka 3'e dışa kayınca ek renk seçilir
  const extraColor = evaluateRadialPointer(-150, -85, diger, baseCtx);
  assert.equal(extraColor.selection?.kind, 'color');

  // Sağ (-30°) -> Araç -> Halka 2 son dilim (Uç, ~+28°) -> Halka 3 kalınlık seçilir
  const penInner = evaluateRadialPointer(52, -30, null, baseCtx);
  const uc = evaluateRadialPointer(104, 56, penInner, baseCtx);
  assert.equal(uc.activeRing3, 'widths');
  const widthPick = evaluateRadialPointer(155, -80, uc, baseCtx);
  assert.equal(widthPick.selection?.kind, 'width');
});

test('pen radial: clampRadialCenter keeps menu inside viewport and SVG renders', () => {
  const half = RADIAL_SIZE / 2 + 6;
  const clamped = clampRadialCenter(10, 10, 1280, 720);
  assert.equal(clamped.x, half);
  assert.equal(clamped.y, half);

  const ptr = evaluateRadialPointer(60, 0, null, baseCtx);
  const svg = buildPenRadialMenuSvg(ptr, baseCtx);
  assert.ok(svg.startsWith('<svg '));
  assert.ok(svg.includes('Araç'));
  assert.ok(svg.includes('Renk'));
});

test('pen tools: double-tap cycles pen <-> laser with fixed colors', () => {
  assert.equal(getNextPenMode('pen'), 'laser');
  assert.equal(getNextPenMode('laser'), 'pen');
  assert.equal(getNextPenMode('highlighter'), 'pen');

  assert.equal(getEffectivePenColor('laser', '#2563eb'), LASER_COLOR);
  assert.equal(getEffectivePenColor('highlighter', '#2563eb'), HIGHLIGHTER_COLOR);
  assert.equal(getEffectivePenColor('pen', '#2563eb'), '#2563eb');
});

test('pen radial: Araç ring has Geri Al and Kılavuz, and no Silgi', () => {
  const items = getRing2Items('pens', baseCtx);
  const labels = items.map(i => i.label);
  assert.ok(labels.includes('Fosfor'));
  assert.ok(labels.includes('Geri Al'));
  assert.ok(labels.includes('Kılavuz'));
  assert.ok(!labels.includes('Silgi'));
});
