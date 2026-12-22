/**
 * Mode tampilan: 'auto' (ikut lebar layar), 'mobile', atau 'desktop'. Disimpan per perangkat.
 *  - desktop di HP  : viewport dibuat selebar 1280px, jadi tata letak laptop tampil (bisa di-zoom).
 *  - mobile di laptop: aplikasi dibuka di dalam bingkai ponsel (iframe 390px), jadi tata letak HP asli yang tampil.
 */
const KEY = 'fy_view';
export const NARROW = 760;

export const inFrame = () => {
  try { return window.self !== window.top; } catch { return true; }
};

export function getMode() {
  try { return localStorage.getItem(KEY) || 'auto'; } catch { return 'auto'; }
}

/** Mode yang sedang terlihat (auto diterjemahkan dari lebar layar fisik). */
export function effectiveMode() {
  if (inFrame()) return 'mobile';
  const m = getMode();
  if (m !== 'auto') return m;
  return (window.screen?.width || window.innerWidth) < NARROW ? 'mobile' : 'desktop';
}

/** Pasang viewport sesuai mode. Dipanggil sebelum aplikasi dirender. */
export function applyViewport() {
  if (inFrame()) return;
  const meta = document.querySelector('meta[name="viewport"]');
  if (!meta) return;
  const phone = (window.screen?.width || 0) < NARROW;
  const w = window.screen?.width || 390;
  meta.setAttribute('content', getMode() === 'desktop' && phone
    ? `width=1280, initial-scale=${(w / 1280).toFixed(3)}, viewport-fit=cover`
    : 'width=device-width, initial-scale=1, viewport-fit=cover');
}

/** Pilih mode. Mode yang sama dengan bawaan layar dikembalikan ke 'auto'. */
export function setMode(mode) {
  const phone = (window.screen?.width || window.innerWidth) < NARROW;
  const natural = phone ? 'mobile' : 'desktop';
  const next = mode === natural ? 'auto' : mode;
  if (inFrame()) {
    // Dari dalam bingkai ponsel: minta jendela utama yang berganti mode.
    window.top.postMessage({ type: 'fy-view', mode: next, path: location.pathname + location.search }, location.origin);
    return;
  }
  try { localStorage.setItem(KEY, next); } catch { /* abaikan */ }
  location.replace(location.pathname + location.search); // muat ulang tanpa memulihkan zoom lama
}
