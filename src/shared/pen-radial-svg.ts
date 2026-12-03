import {
  COMPASS_CATEGORIES,
  getArcBounds,
  getRing2Items,
  getRing3Items,
  INNER_MAX,
  INNER_MIN,
  RADIAL_SIZE,
  RING2_MAX,
  RING2_MIN,
  RING3_MAX,
  RING3_MIN,
  type RadialPointerState,
  type RadialRenderContext,
  type RadialSubItem,
} from './pen-radial.ts';
import { resolvePenColorHex } from './pen-tools.ts';

function sectorPath(rIn: number, rOut: number, a0: number, a1: number, gap = 0.022): string {
  const s0 = a0 + gap, s1 = a1 - gap;
  const large = s1 - s0 > Math.PI ? 1 : 0;
  const x1 = rOut * Math.cos(s0), y1 = rOut * Math.sin(s0);
  const x2 = rOut * Math.cos(s1), y2 = rOut * Math.sin(s1);
  const x3 = rIn * Math.cos(s1), y3 = rIn * Math.sin(s1);
  const x4 = rIn * Math.cos(s0), y4 = rIn * Math.sin(s0);
  return `M${x1.toFixed(1)} ${y1.toFixed(1)} A${rOut} ${rOut} 0 ${large} 1 ${x2.toFixed(1)} ${y2.toFixed(1)} L${x3.toFixed(1)} ${y3.toFixed(1)} A${rIn} ${rIn} 0 ${large} 0 ${x4.toFixed(1)} ${y4.toFixed(1)} Z`;
}

function renderIcon(name: string, x: number, y: number, color = '#f8fafc'): string {
  const g = `transform="translate(${x.toFixed(1)},${y.toFixed(1)})" fill="none" stroke="${color}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"`;
  switch (name) {
    case 'pen': return `<g ${g}><path d="M-6 6 L-2 5 L6 -3 L3 -6 L-5 2 Z"/><path d="M1 -4 L4 -1"/></g>`;
    case 'laser': return `<g ${g}><circle cx="0" cy="0" r="3" fill="${color}" stroke="none"/><path d="M0 -8 V-5 M0 5 V8 M-8 0 H-5 M5 0 H8"/></g>`;
    case 'highlighter': return `<g ${g}><path d="M-5 5 L3 -5 L6 -2 L-2 6 Z"/><path d="M-6 6 H0"/></g>`;
    case 'eraser': return `<g ${g}><path d="M-2 5 L6 -3 L2 -7 L-6 1 L-4 5 Z"/><path d="M-5 5 H6"/></g>`;
    case 'paper': return `<g ${g}><rect x="-5" y="-6" width="10" height="12" rx="1.5"/><path d="M-2.5 -2 H2.5 M-2.5 1.5 H2.5"/></g>`;
    case 'screen': return `<g ${g}><rect x="-6.5" y="-5" width="13" height="9" rx="1.5"/><path d="M-2.5 7 H2.5"/></g>`;
    case 'palette': return `<g ${g}><circle cx="-3.5" cy="-2" r="2.2" fill="#2563eb" stroke="none"/><circle cx="3.5" cy="-2" r="2.2" fill="#f97316" stroke="none"/><circle cx="0" cy="3.5" r="2.2" fill="#ec4899" stroke="none"/></g>`;
    case 'undo': return `<g ${g}><path d="M-6 -1 H2 A4 4 0 1 1 2 7 H-2"/><path d="M-3 -4 L-6 -1 L-3 2"/></g>`;
    case 'redo': return `<g ${g}><path d="M6 -1 H-2 A4 4 0 1 0 -2 7 H2"/><path d="M3 -4 L6 -1 L3 2"/></g>`;
    case 'clear': return `<g ${g}><path d="M-6 -4 H6 M-3 -4 V-6 H3 V-4 M-4 -4 L-3.5 6 H3.5 L4 -4"/></g>`;
    case 'close': return `<g ${g}><path d="M-5 -5 L5 5 M5 -5 L-5 5"/></g>`;
    case 'w0': return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.6" fill="${color}"/>`;
    case 'w1': return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.6" fill="${color}"/>`;
    case 'w2': return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="7" fill="${color}"/>`;
    default: return '';
  }
}

function renderArcRing(
  items: readonly RadialSubItem[],
  start: number,
  step: number,
  rIn: number,
  rOutBase: number,
  hoveredIdx: number | null,
): string {
  return items.map((item, idx) => {
    const a0 = start + idx * step, a1 = a0 + step, am = (a0 + a1) / 2;
    const hovered = hoveredIdx === idx;
    const rOut = hovered ? rOutBase + 6 : rOutBase;
    const fill = hovered ? (item.color ? item.color : 'rgba(255,255,255,0.92)') : item.active ? 'rgba(38,38,44,0.88)' : 'rgba(16,16,20,0.78)';
    const stroke = hovered ? '#ffffff' : item.active ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.14)';
    const midR = (rIn + rOut) / 2;
    const cx = midR * Math.cos(am), cy = midR * Math.sin(am);
    const content = item.color
      ? `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${hovered ? 11.5 : 9.5}" fill="${item.color}" stroke="#fff" stroke-width="${item.active || hovered ? '2.4' : '1.4'}"/>`
      : (item.icon ? renderIcon(item.icon, cx, cy - 6, hovered ? '#111114' : '#f8fafc') : '')
        + `<text x="${cx.toFixed(1)}" y="${(cy + 10.5).toFixed(1)}" text-anchor="middle" fill="${hovered ? '#111114' : '#f8fafc'}" font-size="9" font-weight="800" font-family="Plus Jakarta Sans,system-ui,sans-serif">${item.label}</text>`;
    return `<path d="${sectorPath(rIn, rOut, a0, a1, 0.016)}" fill="${fill}" stroke="${stroke}" stroke-width="${hovered ? '2' : '1.1'}"/>${content}`;
  }).join('');
}

export function buildPenRadialMenuSvg(ptr: RadialPointerState, ctx: RadialRenderContext): string {
  const innerHtml = COMPASS_CATEGORIES.map(cat => {
    const active = ptr.activeCategory === cat.id;
    const rOut = active ? INNER_MAX + 3 : INNER_MAX;
    const fill = active
      ? (cat.id === 'close' ? 'rgba(239,68,68,0.88)' : 'rgba(255,255,255,0.22)')
      : 'rgba(16,16,20,0.76)';
    const stroke = active ? 'rgba(255,255,255,0.82)' : 'rgba(255,255,255,0.14)';
    const midR = (INNER_MIN + rOut) / 2;
    const ix = midR * Math.cos(cat.center), iy = midR * Math.sin(cat.center);

    let glyph = '';
    if (cat.id === 'colors') glyph = `<circle cx="${ix.toFixed(1)}" cy="${(iy - 5).toFixed(1)}" r="7" fill="${ctx.color}" stroke="#fff" stroke-width="2"/>`;
    else if (cat.id === 'pens') glyph = renderIcon('pen', ix, iy - 5);
    else glyph = renderIcon(cat.id, ix, iy - 5);

    const label = `<text x="${ix.toFixed(1)}" y="${(iy + 10.5).toFixed(1)}" text-anchor="middle" fill="#f8fafc" font-size="9.5" font-weight="700" font-family="Plus Jakarta Sans,system-ui,sans-serif">${cat.label}</text>`;
    return `<path d="${sectorPath(INNER_MIN + 3, rOut, cat.a0, cat.a1)}" fill="${fill}" stroke="${stroke}" stroke-width="${active ? '1.8' : '1'}"/>${glyph}${label}`;
  }).join('');

  let ring2Html = '';
  let ring3Html = '';
  if (ptr.activeCategory) {
    const cat = COMPASS_CATEGORIES.find(c => c.id === ptr.activeCategory);
    if (cat?.hasSub) {
      const r2Items = getRing2Items(cat.id, ctx);
      const r2Bounds = getArcBounds(cat.center, r2Items.length, cat.id === 'colors' ? 32 : 28);
      ring2Html = renderArcRing(r2Items, r2Bounds.start, r2Bounds.step, RING2_MIN, RING2_MAX, ptr.hoveredRing2Idx);

      if (ptr.activeRing3) {
        const r3Items = getRing3Items(ptr.activeRing3, ctx);
        const r3Bounds = getArcBounds(cat.center, r3Items.length, ptr.activeRing3 === 'palette' ? 21 : 28);
        ring3Html = renderArcRing(r3Items, r3Bounds.start, r3Bounds.step, RING3_MIN, RING3_MAX, ptr.hoveredRing3Idx);
      }
    }
  }

  const hubColor = ptr.selection?.kind === 'color' ? resolvePenColorHex(ptr.selection.color, Boolean(ctx.isDark)) : ctx.color;
  const hubHtml = `
    <circle cx="0" cy="0" r="${INNER_MIN - 2}" fill="rgba(14,14,18,0.88)" stroke="${hubColor}" stroke-width="2.4"/>
    <text x="0" y="-2" text-anchor="middle" fill="#f8fafc" font-size="10" font-weight="800" font-family="Plus Jakarta Sans,system-ui,sans-serif">${ptr.hubTitle}</text>
    <text x="0" y="10.5" text-anchor="middle" fill="#a1a1aa" font-size="7.8" font-weight="700" font-family="Plus Jakarta Sans,system-ui,sans-serif">${ptr.hubSub}</text>
  `;

  return `<svg viewBox="${-RADIAL_SIZE / 2} ${-RADIAL_SIZE / 2} ${RADIAL_SIZE} ${RADIAL_SIZE}" width="${RADIAL_SIZE}" height="${RADIAL_SIZE}">${ring3Html}${ring2Html}${innerHtml}${hubHtml}</svg>`;
}
