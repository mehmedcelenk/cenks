import { getSupabaseConfig } from '../../data/supabase-client.ts';
import { ensureFreshSession } from '../../app/auth-bridge.ts';

function getVapidPublicKey(): string {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  return env?.VITE_VAPID_PUBLIC_KEY?.trim() || '';
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
}

export function isPushSupported(): boolean {
  return typeof window !== 'undefined'
    && 'serviceWorker' in navigator
    && 'PushManager' in window
    && 'Notification' in window;
}

export async function isPushSubscribed(): Promise<boolean> {
  if (!isPushSupported()) return false;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return Boolean(sub);
}

/** Öğretmenin cihazını PWA arka plan bildirimlerine abone eder ve Supabase'e kaydeder. */
export async function enableRoomPushNotifications(): Promise<{ ok: boolean; message: string }> {
  if (!isPushSupported()) return { ok: false, message: 'Bu tarayıcı arka plan bildirimlerini desteklemiyor.' };
  const vapidKey = getVapidPublicKey();
  if (!vapidKey) {
    console.warn('[push] Push sunucu anahtarı (VAPID) henüz tanımlanmamış.');
    return { ok: false, message: '' };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return { ok: false, message: 'Bildirim izni verilmedi.' };

  const reg = await navigator.serviceWorker.register('./sw.js');
  await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(vapidKey) as BufferSource,
  });

  const json = sub.toJSON();
  const endpoint = json.endpoint || '';
  const p256dh = json.keys?.p256dh || '';
  const auth = json.keys?.auth || '';
  if (!endpoint || !p256dh || !auth) return { ok: false, message: 'Cihaz bildirim anahtarı alınamadı.' };

  const session = await ensureFreshSession();
  const config = getSupabaseConfig();
  if (!session || !config) return { ok: false, message: 'Oturum veya sunucu yapılandırması eksik.' };

  const res = await fetch(`${config.url}/rest/v1/push_subscriptions`, {
    method: 'POST',
    headers: {
      apikey: config.anonKey,
      Authorization: `Bearer ${session.accessToken}`,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates',
    },
    body: JSON.stringify({ user_id: session.user.id, endpoint, p256dh, auth }),
  });
  if (!res.ok) return { ok: false, message: 'Bildirim aboneliği kaydedilemedi.' };
  return { ok: true, message: 'Arka plan bildirimleri açıldı.' };
}

/** Cihazın PWA arka plan bildirim aboneliğini kapatır. */
export async function disableRoomPushNotifications(): Promise<{ ok: boolean; message: string }> {
  if (!isPushSupported()) return { ok: true, message: 'Bildirimler kapalı.' };
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return { ok: true, message: 'Bildirimler zaten kapalı.' };

  const endpoint = sub.endpoint;
  await sub.unsubscribe().catch(() => {});

  const session = await ensureFreshSession();
  const config = getSupabaseConfig();
  if (session && config) {
    await fetch(`${config.url}/rest/v1/push_subscriptions?endpoint=eq.${encodeURIComponent(endpoint)}`, {
      method: 'DELETE',
      headers: { apikey: config.anonKey, Authorization: `Bearer ${session.accessToken}` },
    }).catch(() => {});
  }
  return { ok: true, message: 'Arka plan bildirimleri kapatıldı.' };
}

/** Odadaki PWA abonelerine arka plan Web Push duyurusu gönderir (hata durumunda sessiz geçer). */
export async function sendRoomPushBroadcast(roomId: string, title: string, body: string): Promise<void> {
  if (!roomId || !body) return;
  const session = await ensureFreshSession();
  if (!session) return;
  await fetch('/api/push-broadcast', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.accessToken}` },
    body: JSON.stringify({ roomId, title, body }),
  }).catch(() => {});
}
