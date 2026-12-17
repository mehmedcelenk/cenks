import { onStateChange } from '../../app/state.ts';
import { getActiveSession } from '../../app/auth-bridge.ts';
import type { AuthSession } from '../../data/supabase-auth.ts';

interface ConnectedRoom {
  getPeerId(): string;
  disconnect(auth?: AuthSession): void;
  refresh(): Promise<void>;
}

export function bindRoomLifecycle(room: ConnectedRoom): void {
  const disconnectIfOwnerChanged = () => {
    const owner = room.getPeerId();
    if (owner && owner !== getActiveSession()?.user.id) room.disconnect();
  };
  onStateChange('auth:signout', payload => {
    const session = payload && typeof payload === 'object' && 'accessToken' in payload
      ? payload as AuthSession : undefined;
    room.disconnect(session);
  });
  onStateChange('study:changed', disconnectIfOwnerChanged);
  onStateChange('auth:expired', disconnectIfOwnerChanged);
  if (typeof window === 'undefined') return;
  window.addEventListener('online', () => {
    setTimeout(() => { void room.refresh(); }, 500 + Math.floor(Math.random() * 2500));
  });
  window.addEventListener('storage', disconnectIfOwnerChanged);
}
