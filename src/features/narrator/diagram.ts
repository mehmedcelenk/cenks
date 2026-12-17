import { isRecord } from '../../shared/guards.ts';

export interface Diagram {
  kind: 'triangle' | 'flow' | 'fraction';
  labels: string[];
}

export function diagramFrom(value: unknown): Diagram | undefined {
  if (!isRecord(value) || !Array.isArray(value.labels)) return;
  const { kind, labels } = value;
  if (kind !== 'triangle' && kind !== 'flow' && kind !== 'fraction') return;
  if (labels.length !== (kind === 'triangle' ? 3 : 2)) return;
  const max = kind === 'flow' ? 15 : 7;
  if (!labels.every(label => typeof label === 'string' && label.length > 0 && label.length <= max)) return;
  if (kind === 'fraction' && (!labels.every(v => /^\d{1,2}$/.test(v)) ||
    +labels[1] < 1 || +labels[1] > 12 || +labels[0] > +labels[1])) return;
  return { kind, labels };
}

export function sketch(parent: HTMLElement, diagram: Diagram): void {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const [a, b, c] = diagram.labels;
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', diagram.labels.join(' · '));
  svg.setAttribute('viewBox', diagram.kind === 'triangle' ? '0 0 320 140' : '0 0 320 54');
  parent.append(svg);
  function stroke(d: string, fill = 'none'): void {
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d);
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '2');
    path.setAttribute('fill', fill);
    path.setAttribute('pathLength', '1');
    svg.append(path);
  }
  function label(x: number, y: number, value: string): void {
    const text = document.createElementNS(ns, 'text');
    text.setAttribute('x', String(x));
    text.setAttribute('y', String(y));
    text.setAttribute('text-anchor', 'middle');
    text.setAttribute('fill', 'currentColor');
    text.textContent = value;
    svg.append(text);
  }
  if (diagram.kind === 'triangle') {
    stroke('M65 111 L160 27 L255 111 Z');
    label(65, 131, a);
    label(160, 19, b);
    label(255, 131, c);
  } else if (diagram.kind === 'flow') {
    label(69, 31, a);
    stroke('M138 26 H182 M173 18 L182 26 L173 34');
    label(250, 31, b);
  } else {
    const width = 288 / Number(b);
    for (let i = 0; i < Number(b); i++) {
      stroke('M' + (16 + i * width) + ' 9 h' + (width - 4) + ' v34 h-' + (width - 4) + ' Z',
        i < Number(a) ? 'currentColor' : 'none');
    }
  }
}
