import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';

/** Booking pemain yang masih menunggu pembayaran (status hold), diperbarui tiap 30 detik. */
export function usePendingPay() {
  const [list, setList] = useState([]);
  const load = useCallback(() => {
    api('/bookings/me').then((d) => setList(d.bookings.filter((b) => b.status === 'hold' && new Date(b.hold_expires_at) > new Date()))).catch(() => {});
  }, []);
  useEffect(() => { load(); const t = setInterval(load, 30_000); return () => clearInterval(t); }, [load]);
  return { list, reload: load };
}

/** Sisa waktu bayar "mm:ss"; null bila sudah lewat. */
export function useCountdown(iso) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const ms = new Date(iso) - now;
  if (!(ms > 0)) return null;
  const s = Math.floor(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
