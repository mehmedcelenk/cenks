export interface AvatarOption {
  readonly id: string;
  readonly label: string;
  readonly bg: string;
  readonly fg: string;
  readonly path: string;
}

/** İnsan yüzü içermeyen, LoL simge seçimi tarzında 12 rozet avatarı. */
export const AVATAR_OPTIONS: readonly AvatarOption[] = [
  {
    id: 'eagle', label: 'Kartal', bg: '#0ea5e9', fg: '#ffffff',
    path: 'M3 16c4-6 7-9 10-9 2 0 4 1 7 0-2 3-4 5-7 6l5 4-6-1-3 3-1-4-5 1z',
  },
  {
    id: 'wolf', label: 'Kurt', bg: '#475569', fg: '#f8fafc',
    path: 'M5 4l3 5h8l3-5 1 9-4 7-4 2-4-2-4-7 1-9zm4 8l2 2m4-2l-2 2',
  },
  {
    id: 'owl', label: 'Baykuş', bg: '#7c3aed', fg: '#ffffff',
    path: 'M6 5l3 2h6l3-2 1 8a7 7 0 0 1-14 0l1-8zm3.5 6a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm5 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM12 14l-1.5 2h3L12 14z',
  },
  {
    id: 'fox', label: 'Tilki', bg: '#ea580c', fg: '#ffffff',
    path: 'M4 4l5 5h6l5-5-1 10-7 6-7-6L4 4zm5 8h1m4 0h1m-3 4l-1-1h2l-1 1z',
  },
  {
    id: 'lion', label: 'Aslan', bg: '#d97706', fg: '#ffffff',
    path: 'M12 3l3 2 3-1 1 3 3 2-1 3 1 3-3 2-1 3-3-1-3 2-3-2-3 1-1-3-3-2 1-3-1-3 3-2 1-3 3 1 3-2zm-2 8h.01M14 11h.01M10 15c1.2 1 2.8 1 4 0',
  },
  {
    id: 'compass', label: 'Pusula', bg: '#0284c7', fg: '#ffffff',
    path: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm4.2 5.8l-2.4 6.4-6.4 2.4 2.4-6.4 6.4-2.4z',
  },
  {
    id: 'book', label: 'Kitap', bg: '#059669', fg: '#ffffff',
    path: 'M4 5.5A2.5 2.5 0 0 1 6.5 3H12v17H6.5A2.5 2.5 0 0 0 4 22V5.5zm16 0A2.5 2.5 0 0 0 17.5 3H12v17h5.5a2.5 2.5 0 0 1 2.5 2V5.5z',
  },
  {
    id: 'pen', label: 'Kalem', bg: '#2563eb', fg: '#ffffff',
    path: 'M16.5 3.5l4 4L8 20H4v-4L16.5 3.5zM14 6l4 4',
  },
  {
    id: 'shield', label: 'Kalkan', bg: '#0f766e', fg: '#ffffff',
    path: 'M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6l7-3zm-2 9l1.5 1.5L15 10',
  },
  {
    id: 'bolt', label: 'Şimşek', bg: '#eab308', fg: '#1e293b',
    path: 'M13 2L4 14h6l-1 8 9-12h-6l1-8z',
  },
  {
    id: 'crescent', label: 'Hilal', bg: '#1d4ed8', fg: '#fef08a',
    path: 'M18 14.5A7.5 7.5 0 0 1 9.5 6a7.5 7.5 0 1 0 8.5 8.5zM16 5l.6 1.8L18.4 7l-1.5 1 .5 1.8L16 8.8l-1.4 1 .5-1.8-1.5-1 1.8-.2L16 5z',
  },
  {
    id: 'rocket', label: 'Roket', bg: '#e11d48', fg: '#ffffff',
    path: 'M14 4c3 0 6 3 6 6-2 3-5 6-8 7l-4-4c1-3 4-6 6-9zm-6 9l-3 1 2 2-1 3 3-1 2 2 1-3',
  },
];

const AVATAR_MAP = new Map<string, AvatarOption>(AVATAR_OPTIONS.map(opt => [opt.id, opt]));

export function isValidAvatarId(id: string | null | undefined): id is string {
  return typeof id === 'string' && AVATAR_MAP.has(id);
}

export function getAvatarOption(id: string | null | undefined): AvatarOption | null {
  if (!id) return null;
  return AVATAR_MAP.get(id) ?? null;
}

export function renderAvatarSvg(avatarId: string | null | undefined, size = 32): string {
  const opt = getAvatarOption(avatarId);
  if (!opt) return '';
  return `<svg class="avatar-emblem-svg" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" style="background:${opt.bg};color:${opt.fg};border-radius:50%;padding:4px;box-sizing:border-box;"><path d="${opt.path}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
