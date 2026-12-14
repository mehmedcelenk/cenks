import { clearDockFreePosition } from './dock-position.ts';

export function shouldSuppressDockClick(): boolean {
  return false;
}

/** Sürükleme kaldırıldı; çubuk yalnızca Seçenekler içindeki yön oklarıyla konumlanır. */
export function initDockFloating(): void {
  clearDockFreePosition();
}
