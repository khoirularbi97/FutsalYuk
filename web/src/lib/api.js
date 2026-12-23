export const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:3000').replace(/\/$/, '');

const KEY = 'fy_session';

export function getSession() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || null;
  } catch {
    return null;
  }
}

export function setSession(s) {
  try {
    if (s) localStorage.setItem(KEY, JSON.stringify(s));
    else localStorage.removeItem(KEY);
  } catch {
    /* penyimpanan tidak tersedia */
  }
}

/** Panggil API. Melempar Error dengan pesan dari server (bahasa Indonesia). */
export async function api(path, { method = 'GET', body, raw, headers: extra } = {}) {
  const token = getSession()?.token;
  let res;
  try {
    res = await fetch(API_URL + path, {
      method,
      headers: {
        ...(raw ? { 'Content-Type': raw.type } : body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...extra,
      },
      body: raw || (body ? JSON.stringify(body) : undefined),
    });
  } catch {
    throw new Error(navigator.onLine ? 'Server belum bisa dihubungi. Coba lagi sebentar (server gratis butuh ~1 menit untuk bangun).' : 'Kamu sedang offline.');
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token) {
    setSession(null);
    window.dispatchEvent(new Event('fy-logout'));
  }
  if (!res.ok) {
    const err = new Error(data.error || `Gagal (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}
