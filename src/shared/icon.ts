import type { IconNode } from 'lucide';

/** Yalnızca Lucide paketindeki sabit SVG düğümleri için. */
export function icon(nodes: IconNode, size = 18, variant?: 'flame-idle-icon' | 'revans-flame' | 'filled'): string {
  const content = nodes.map(([tag, attrs]) => {
    const props = Object.entries(attrs).map(([key, value]) => `${key}="${value}"`).join(' ');
    return `<${tag} ${props}/>`;
  }).join('');
  return `<svg class="lucide ${variant ?? ''}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${content}</svg>`;
}
