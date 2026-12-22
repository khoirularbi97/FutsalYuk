import { api } from './api.js';

/** Web Push hanya tersedia di PWA (browser/aplikasi terpasang), bukan di build native Capacitor/Electron. */
export function pushSupport() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
    const standalone = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone;
    return { ok: false, reason: ios && !standalone ? 'ios-install' : 'unsupported' };
  }
  if (!window.isSecureContext) return { ok: false, reason: 'insecure' };
  return { ok: true, permission: Notification.permission };
}

async function registration() {
  const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((_, rej) => setTimeout(() => rej(new Error('Service worker belum aktif. Muat ulang halaman lalu coba lagi.')), 8000))]);
  return reg;
}

function keyBytes(b64) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export async function currentSubscription() {
  if (!pushSupport().ok) return null;
  try { return await (await registration()).pushManager.getSubscription(); } catch { return null; }
}

export async function enablePush() {
  const info = await api('/notifications/push');
  if (!info.enabled) throw new Error('Push notification belum diaktifkan di server (VAPID belum diisi).');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error(perm === 'denied' ? 'Izin notifikasi diblokir. Buka pengaturan situs di browser untuk mengizinkannya.' : 'Izin notifikasi belum diberikan.');
  const reg = await registration();
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(info.public_key) });
  await api('/notifications/push/subscribe', { method: 'POST', body: { subscription: sub.toJSON() } });
  return sub;
}

export async function disablePush() {
  const sub = await currentSubscription();
  if (!sub) return;
  await api('/notifications/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } }).catch(() => {});
  await sub.unsubscribe();
}

/** Saat keluar akun: lepas perangkat ini supaya notifikasi akun lama tidak muncul. */
export async function forgetDevice() {
  try { await disablePush(); } catch { /* abaikan */ }
}
