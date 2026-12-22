import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { useAuth, HOME } from '../auth.jsx';
import { useToast } from './ui.jsx';

/**
 * Tombol Back di HP:
 *  - pop-up/panel terbuka → ditutup dulu
 *  - halaman dalam → kembali ke halaman sebelumnya
 *  - halaman utama (beranda/dasbor/login) → tekan sekali lagi dalam 2 detik untuk keluar aplikasi
 * Berlaku di aplikasi Android (Capacitor) dan PWA yang dipasang ke layar utama.
 */
const WINDOW_MS = 2000;
const ROOTS = ['/login', '/app', '/mitra', '/admin'];

function closeOverlay() {
  const pop = document.querySelector('.npop-wrap') || document.querySelector('.sheet-wrap');
  if (pop) { pop.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return true; }
  if (document.querySelector('.modal')) { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return true; }
  return false;
}

const standalone = () => window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;

export function BackExit() {
  const loc = useLocation();
  const nav = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const last = useRef(0);
  const isRoot = ROOTS.includes(loc.pathname);
  const state = useRef({ isRoot, home: '/' });
  state.current = { isRoot, home: user ? HOME[user.role] : '/login' };

  /** true = keluar sekarang; false = baru tekan pertama, tampilkan pesan. */
  function secondPress() {
    const now = Date.now();
    if (now - last.current < WINDOW_MS) return true;
    last.current = now;
    toast('Tekan sekali lagi untuk keluar');
    return false;
  }

  // --- Aplikasi native (Android) ---
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return undefined;
    let handle;
    let gone = false;
    import('@capacitor/app').then(({ App }) => {
      if (gone) return;
      App.addListener('backButton', ({ canGoBack }) => {
        if (closeOverlay()) return;
        const { isRoot: root, home } = state.current;
        if (!root) {
          if (canGoBack) window.history.back();
          else nav(home, { replace: true });
          return;
        }
        if (secondPress()) App.exitApp();
      }).then((h) => { handle = h; if (gone) h.remove(); });
    });
    return () => { gone = true; handle?.remove(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // --- PWA terpasang: satu langkah riwayat "penjaga" di halaman utama ---
  // Back pertama hanya melepas penjaga dan menampilkan pesan. Back kedua dalam 2 detik
  // keluar dari riwayat aplikasi, jadi sistem menutup aplikasi. Lewat 2 detik, penjaga dipasang lagi.
  useEffect(() => {
    if (Capacitor.isNativePlatform() || !standalone() || !isRoot || loc.pathname === '/login') return undefined;
    const arm = () => {
      if (!window.history.state?.fyGuard) window.history.pushState({ ...(window.history.state || {}), fyGuard: true }, '');
    };
    arm();
    let timer;
    const onPop = () => {
      if (closeOverlay()) { arm(); return; }
      toast('Tekan sekali lagi untuk keluar');
      clearTimeout(timer);
      timer = setTimeout(() => { if (state.current.isRoot) arm(); }, WINDOW_MS);
    };
    window.addEventListener('popstate', onPop);
    return () => { clearTimeout(timer); window.removeEventListener('popstate', onPop); };
  }, [isRoot, loc.pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  return null;
}
