import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectQuickShape,
  detectScribbleGesture,
  smoothInkPoints,
  straightenHighlighterStroke,
} from '../src/shared/pen-geometry.ts';

test('pen-geometry: detects horizontal straight line and snaps angle', () => {
  const pts = Array.from({ length: 12 }, (_, i) => [100 + i * 15, 200 + (i % 2 === 0 ? 1 : -1), 4] as const);
  const shape = detectQuickShape(pts);
  assert.ok(shape);
  assert.equal(shape.shape, 'line');
  assert.equal(shape.h, 0);
});

test('pen-geometry: detects hand-drawn circle as perfect ellipse', () => {
  const pts = Array.from({ length: 32 }, (_, i) => {
    const a = (i / 31) * Math.PI * 2;
    return [200 + Math.cos(a) * 60 + (i % 3), 200 + Math.sin(a) * 58, 4] as const;
  });
  const shape = detectQuickShape(pts);
  assert.ok(shape);
  assert.equal(shape.shape, 'ellipse');
  assert.equal(Math.round(shape.w), Math.round(shape.h));
});

test('pen-geometry: detects hand-drawn rectangle', () => {
  const pts: [number, number, number][] = [];
  for (let i = 0; i <= 10; i += 1) pts.push([100 + i * 12, 100, 4]);
  for (let i = 1; i <= 10; i += 1) pts.push([220, 100 + i * 8, 4]);
  for (let i = 1; i <= 10; i += 1) pts.push([220 - i * 12, 180, 4]);
  for (let i = 1; i <= 10; i += 1) pts.push([100, 180 - i * 8, 4]);
  const shape = detectQuickShape(pts);
  assert.ok(shape);
  assert.equal(shape.shape, 'rect');
});

test('pen-geometry: detects hand-drawn triangle', () => {
  const pts: [number, number, number][] = [];
  const a: [number, number] = [200, 80];
  const b: [number, number] = [300, 220];
  const c: [number, number] = [100, 220];
  const lerp = (p1: [number, number], p2: [number, number], n: number) => {
    for (let i = 0; i < n; i += 1) {
      const t = i / n;
      pts.push([p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t, 4]);
    }
  };
  lerp(a, b, 10);
  lerp(b, c, 10);
  lerp(c, a, 10);
  pts.push([a[0], a[1], 4]);
  const shape = detectQuickShape(pts);
  assert.ok(shape);
  assert.equal(shape.shape, 'triangle');
  assert.equal(shape.vertices?.length, 3);
});

test('pen-geometry: detects scribble-to-erase zig-zag and ignores normal line', () => {
  const scribble: [number, number, number][] = [
    [100, 100, 4], [120, 102, 4], [140, 104, 4],
    [120, 112, 4], [100, 115, 4],
    [122, 120, 4], [142, 124, 4],
    [120, 130, 4], [98, 133, 4],
    [124, 138, 4], [144, 140, 4],
  ];
  const box = detectScribbleGesture(scribble, { durationMs: 360, idleMs: 25 });
  assert.ok(box);
  assert.ok(box.minX <= 100 && box.maxX >= 140);

  // Hemen bırakılmazsa veya uzun sürerse silmez (zig-zag alt çizim korunur)
  assert.equal(detectScribbleGesture(scribble, { durationMs: 950, idleMs: 20 }), null);
  assert.equal(detectScribbleGesture(scribble, { durationMs: 360, idleMs: 250 }), null);

  const normalLine: [number, number, number][] = Array.from({ length: 12 }, (_, i) => [100 + i * 14, 100 + i * 2, 4]);
  assert.equal(detectScribbleGesture(normalLine, { durationMs: 250, idleMs: 10 }), null);
});

test('pen-geometry: straightens thin horizontal highlighter but keeps wide shading freeform', () => {
  const thinHl: [number, number, number][] = [
    [100, 200, 18], [130, 204, 18], [160, 198, 18], [190, 202, 18], [220, 200, 18],
  ];
  const straight = straightenHighlighterStroke(thinHl);
  assert.equal(straight.length, 2);
  assert.equal(straight[0][1], straight[1][1]);

  const wideHl: [number, number, number][] = [
    [100, 200, 18], [220, 202, 18], [220, 232, 18], [100, 234, 18], [220, 255, 18],
  ];
  const kept = straightenHighlighterStroke(wideHl);
  assert.equal(kept.length, wideHl.length);

  const smoothed = smoothInkPoints(thinHl);
  assert.deepEqual(smoothed[0], thinHl[0]);
  assert.deepEqual(smoothed[smoothed.length - 1], thinHl[thinHl.length - 1]);
});
