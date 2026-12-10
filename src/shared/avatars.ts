export interface AvatarOption {
  readonly id: string;
  readonly label: string;
  readonly bg: string;
  readonly fg: string;
  readonly path: string;
}

/** Türk Savunma Sanayii ürünlerinden oluşan 12 stilize rozet avatarı. */
export const AVATAR_OPTIONS: readonly AvatarOption[] = [
  {
    id: 'kizilelma', label: 'Kızılelma', bg: '#dc2626', fg: '#ffffff',
    path: 'M12 2l2 6 7 6-1 2-6-2-1 5 3 2v1l-4-1-4 1v-1l3-2-1-5-6 2-1-2 7-6 2-6zM9 7l-2 1M15 7l2 1',
  },
  {
    id: 'tb2', label: 'TB2', bg: '#0284c7', fg: '#ffffff',
    path: 'M12 4v11M3 10h18M9 15l-3 5M15 15l3 5M9 19l3-2 3 2',
  },
  {
    id: 'akinci', label: 'Akıncı', bg: '#1d4ed8', fg: '#ffffff',
    path: 'M12 3v16M2 12l5-2h10l5 2M8 9v4M16 9v4M9 19h6',
  },
  {
    id: 'kaan', label: 'KAAN', bg: '#334155', fg: '#f8fafc',
    path: 'M12 2l2.5 7 6.5 5-2 2-5-1.5V19l2.5 2-4.5-1-4.5 1L10 19v-4.5L5 16l-2-2 6.5-5L12 2z',
  },
  {
    id: 'hurjet', label: 'HÜRJET', bg: '#0ea5e9', fg: '#ffffff',
    path: 'M12 3l2 6 6 4-1 2-5-1v5l3 2H7l3-2v-5l-5 1-1-2 6-4 2-6z',
  },
  {
    id: 'atak', label: 'ATAK', bg: '#0f766e', fg: '#ffffff',
    path: 'M3 6h18M12 6v4M5 13h9l4-2 2 1-2 3H8l-3-2zM7 18h10M9 15v3M14 15v3',
  },
  {
    id: 'altay', label: 'ALTAY', bg: '#4d7c0f', fg: '#ffffff',
    path: 'M13 9h8M7 11l2-3h5l2 3M4 13h16l-1 4H5l-1-4zM6 17h12M6 15h.01M10 15h.01M14 15h.01M18 15h.01',
  },
  {
    id: 'anadolu', label: 'TCG Anadolu', bg: '#1e3a8a', fg: '#ffffff',
    path: 'M3 15l3-3h14l1 3-2 4H5l-2-4zM13 12V7h4v5M15 7V5',
  },
  {
    id: 'tayfun', label: 'TAYFUN', bg: '#ea580c', fg: '#ffffff',
    path: 'M16 4l4 4-9 9-4-4 9-9zM7 13l-3 1 2 2-1 3 3-1 2 2 1-3',
  },
  {
    id: 'hisar', label: 'HİSAR', bg: '#7c3aed', fg: '#ffffff',
    path: 'M12 3l2.5 5v8l3.5 3h-3l-3-2-3 2H6l3.5-3V8L12 3zM5 8a9 9 0 0 1 2-3M19 8a9 9 0 0 0-2-3',
  },
  {
    id: 'siper', label: 'SİPER', bg: '#059669', fg: '#ffffff',
    path: 'M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6l7-3zm0 4v8m-2-3l2-2 2 2',
  },
  {
    id: 'koral', label: 'KORAL', bg: '#d97706', fg: '#ffffff',
    path: 'M12 19v-7M8 19h8M9 9a4.5 4.5 0 0 1 6 0M6 6.5a8.5 8.5 0 0 1 12 0M12 12a1 1 0 1 0 0-2 1 1 0 0 0 0 2z',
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
  return `<svg class="avatar-emblem-svg" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" style="background:${opt.bg};color:${opt.fg};border-radius:50%;padding:4px;box-sizing:border-box;"><path d="${opt.path}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
