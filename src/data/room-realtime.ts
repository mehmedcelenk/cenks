import { getSupabaseConfig } from './supabase-client.ts';

export interface RoomBroadcastHandle {
  send: (event: string, payload: Record<string, unknown>) => void;
  close: () => void;
}

/**
 * Veritabanına yazmadan (sıfır DB yükü) Supabase Realtime Broadcast + BroadcastChannel
 * üzerinden anlık oda sinyalleri iletir.
 */
export function createRoomBroadcastChannel(
  roomId: string,
  onEvent: (event: string, payload: Record<string, unknown>) => void,
): RoomBroadcastHandle {
  const topic = `realtime:classroom_pulse_${roomId}`;
  let closed = false;
  let ws: WebSocket | null = null;
  let joined = false;
  let ref = 0;
  let hbTimer: ReturnType<typeof setInterval> | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(topic) : null;
  if (bc) {
    bc.onmessage = (ev: MessageEvent) => {
      const data = ev.data as { event?: string; payload?: Record<string, unknown> } | null;
      if (data?.event && data.payload) onEvent(data.event, data.payload);
    };
  }

  const sendRaw = (msg: Record<string, unknown>) => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      try { ws.send(JSON.stringify(msg)); } catch { /* ignore */ }
    }
  };

  const connect = () => {
    if (closed || typeof WebSocket === 'undefined') return;
    const cfg = getSupabaseConfig();
    if (!cfg) return;
    const wsUrl = cfg.url.replace(/^http/, 'ws')
      + `/realtime/v1/websocket?apikey=${encodeURIComponent(cfg.anonKey)}&vsn=1.0.0`;
    try {
      ws = new WebSocket(wsUrl);
    } catch {
      return;
    }

    ws.onopen = () => {
      if (closed) { ws?.close(); return; }
      joined = false;
      sendRaw({
        topic,
        event: 'phx_join',
        payload: { config: { broadcast: { self: false, ack: false } } },
        ref: String(++ref),
      });
      if (hbTimer) clearInterval(hbTimer);
      hbTimer = setInterval(() => {
        sendRaw({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(++ref) });
      }, 25000);
    };

    ws.onmessage = (ev: MessageEvent) => {
      try {
        const msg = JSON.parse(String(ev.data)) as {
          event?: string;
          payload?: { status?: string; event?: string; payload?: Record<string, unknown> };
        };
        if (msg.event === 'phx_reply' && msg.payload?.status === 'ok') {
          joined = true;
          return;
        }
        if (msg.event === 'broadcast' && msg.payload?.event && msg.payload.payload) {
          onEvent(msg.payload.event, msg.payload.payload);
        }
      } catch { /* ignore malformed frame */ }
    };

    ws.onclose = () => {
      joined = false;
      if (hbTimer) { clearInterval(hbTimer); hbTimer = null; }
      if (!closed) {
        reconnectTimer = setTimeout(connect, 4000);
      }
    };
    ws.onerror = () => { /* handled by onclose */ };
  };

  connect();

  const send = (event: string, payload: Record<string, unknown>) => {
    if (closed) return;
    try { bc?.postMessage({ event, payload }); } catch { /* ignore */ }
    if (joined) {
      sendRaw({
        topic,
        event: 'broadcast',
        payload: { type: 'broadcast', event, payload },
        ref: String(++ref),
      });
    }
  };

  const close = () => {
    closed = true;
    if (hbTimer) { clearInterval(hbTimer); hbTimer = null; }
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
    try { bc?.close(); } catch { /* ignore */ }
    try { ws?.close(); } catch { /* ignore */ }
    ws = null;
  };

  return { send, close };
}
