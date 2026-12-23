import { createPortal } from 'react-dom';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

/* ---------- ikon (garis, tanpa emoji) ---------- */
const svg = (d, size = 22) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">{d}</svg>
);
export const Icon = {
  back: svg(<path d="M15 5l-7 7 7 7" />, 20),
  search: svg(<><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></>, 18),
  home: svg(<path d="M4 11l8-7 8 7v9H4z" />),
  cal: svg(<><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M9 3v4M15 3v4" /></>),
  out: svg(<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10" />),
  clock: svg(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>, 18),
  download: svg(<path d="M12 4v11M7 10l5 5 5-5M5 20h14" />, 18),
  check: (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#0B1B3F" strokeWidth="3" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
  ),
  pin: svg(<><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></>, 16),
  nav: svg(<path d="M3 11l18-8-8 18-2-8z" />, 18),
  phone: svg(<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" />, 18),
  locate: svg(<><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /><circle cx="12" cy="12" r="7" /></>, 18),
  pitch: (
    <svg width="60" height="42" viewBox="0 0 64 44" fill="none" stroke="#fff" strokeWidth="1.6" aria-hidden="true"><rect x="2" y="2" width="60" height="40" rx="2" /><path d="M32 2v40" /><circle cx="32" cy="22" r="7" /><path d="M2 12a10 10 0 0 1 0 20M62 12a10 10 0 0 0 0 20" /></svg>
  ),
};

/* ---------- bintang rating ---------- */
const starPath = 'M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z';
export function Stars({ value = 0, size = 14 }) {
  return (
    <span role="img" aria-label={`${value} dari 5 bintang`} style={{ display: 'inline-flex', gap: 1, verticalAlign: '-2px' }}>
      {[1, 2, 3, 4, 5].map((i) => {
        const fill = Math.max(0, Math.min(1, value - i + 1));
        return (
          <svg key={i} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
            <defs><linearGradient id={`s${i}-${Math.round(fill * 10)}`}><stop offset={fill} stopColor="#FACC15" /><stop offset={fill} stopColor="rgba(255,255,255,.25)" /></linearGradient></defs>
            <path d={starPath} fill={`url(#s${i}-${Math.round(fill * 10)})`} />
          </svg>
        );
      })}
    </span>
  );
}

/** Pilih bintang 1–5 (tombol, bisa keyboard). */
export function StarInput({ value, onChange }) {
  return (
    <div role="radiogroup" aria-label="Rating" style={{ display: 'flex', gap: 6 }}>
      {[1, 2, 3, 4, 5].map((i) => (
        <button key={i} type="button" role="radio" aria-checked={value === i} aria-label={`${i} bintang`} onClick={() => onChange(i)}
          style={{ width: 44, height: 44, border: 0, background: 'none', padding: 0 }}>
          <svg width="34" height="34" viewBox="0 0 24 24" aria-hidden="true"><path d={starPath} fill={i <= value ? '#FACC15' : 'rgba(255,255,255,.25)'} /></svg>
        </button>
      ))}
    </div>
  );
}

export const Logo = ({ size = 42 }) => <img src="/logo.png" alt="Logo FutsalYuk" width={size} height={size} style={{ borderRadius: size * 0.22 }} />;
export const Word = () => <span className="word">Futsal<span>Yuk</span></span>;
/** Lencana venue terverifikasi (dokumen usaha lengkap & diperiksa admin). */
export const VerifiedBadge = ({ small }) => (
  <span className="vbadge" title="Dokumen usaha (NIB & bukti tempat) sudah diperiksa tim FutsalYuk" style={small ? { fontSize: 10.5 } : undefined}>
    <svg viewBox="0 0 24 24" width={small ? 12 : 14} height={small ? 12 : 14} aria-hidden="true"><path fill="currentColor" d="M12 2l2.4 2.1 3.2-.4.9 3.1 2.8 1.6-1 3 1 3-2.8 1.6-.9 3.1-3.2-.4L12 22l-2.4-2.1-3.2.4-.9-3.1-2.8-1.6 1-3-1-3 2.8-1.6.9-3.1 3.2.4z" /><path d="M8 12.2l2.6 2.6L16 9.4" stroke="#0B1E3F" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
    Terverifikasi
  </span>
);
export const Spinner = () => <div className="spin" role="status" aria-label="Memuat" />;

export function StatusChip({ b }) {
  if (b.status === 'batal') return <span className="chip c-no">Dibatalkan</span>;
  if (b.status === 'hold') return <span className="chip c-hold">Menunggu bayar</span>;
  if (b.status === 'expired') return <span className="chip c-mute">Kedaluwarsa</span>;
  if (b.source === 'walkin') return b.paid_amount < b.total ? <span className="chip c-dp">Walk-in · belum bayar</span> : <span className="chip c-walk">Walk-in</span>;
  if (b.paid_amount < b.total) return <span className="chip c-dp">DP</span>;
  return <span className="chip c-ok">Lunas</span>;
}

/* ---------- toast ---------- */
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const push = useCallback((msg) => {
    const id = Math.random();
    setItems((x) => [...x, { id, msg }]);
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), 3500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" aria-live="polite">{items.map((i) => <div key={i.id}>{i.msg}</div>)}</div>
    </ToastCtx.Provider>
  );
}

/* ---------- modal ---------- */
export function Modal({ onClose, children, label }) {
  const box = useRef(null);
  useEffect(() => {
    box.current?.querySelector('input,select,button')?.focus();
    const k = (e) => e.key === 'Escape' && onClose();
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [onClose]);
  // Portal ke <body> supaya selalu di atas sidebar/top bar (tidak terjebak stacking context panel kaca).
  return createPortal(
    <div className="modal" role="dialog" aria-modal="true" aria-label={label} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="box" ref={box}>{children}</div>
    </div>,
    document.body,
  );
}

/* ---------- PWA: tombol pasang & status offline ---------- */
export function InstallButton() {
  const [evt, setEvt] = useState(null);
  const [iosTip, setIosTip] = useState(false);
  const standalone = typeof window !== 'undefined' && (matchMedia('(display-mode: standalone)').matches || navigator.standalone);
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const native = window.Capacitor?.isNativePlatform?.() || /Electron/.test(navigator.userAgent);
  useEffect(() => {
    const h = (e) => { e.preventDefault(); setEvt(e); };
    addEventListener('beforeinstallprompt', h);
    return () => removeEventListener('beforeinstallprompt', h);
  }, []);
  if (native || standalone || (!evt && !ios)) return null;
  return (
    <>
      <button className="btn sm" type="button" onClick={() => (evt ? evt.prompt() : setIosTip(true))}>{Icon.download}Pasang aplikasi</button>
      {iosTip && (
        <Modal onClose={() => setIosTip(false)} label="Cara memasang di iPhone">
          <h2 style={{ fontSize: 20 }}>Pasang di iPhone/iPad</h2>
          <p style={{ margin: 0, color: '#DCE7FF' }}>Buka di Safari, ketuk tombol Bagikan, lalu pilih “Tambah ke Layar Utama”.</p>
          <button className="btn pri" onClick={() => setIosTip(false)}>Mengerti</button>
        </Modal>
      )}
    </>
  );
}

export function OfflineBanner() {
  const [on, setOn] = useState(navigator.onLine);
  useEffect(() => {
    const u = () => setOn(navigator.onLine);
    addEventListener('online', u);
    addEventListener('offline', u);
    return () => { removeEventListener('online', u); removeEventListener('offline', u); };
  }, []);
  return on ? null : <div className="offline" role="status">Kamu sedang offline. Jadwal dan pembayaran butuh internet.</div>;
}

/** Ambil data sekali + fungsi muat ulang. */
export function useLoad(fn, deps) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const run = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      setState({ data: await fn(), error: null, loading: false });
    } catch (e) {
      setState({ data: null, error: e.message, loading: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { run(); }, [run]);
  return { ...state, reload: run };
}

export function Loadable({ state, children }) {
  if (state.loading && !state.data) return <Spinner />;
  if (state.error) return (
    <div className="glass empty col" style={{ alignItems: 'center' }}>
      <span className="err">{state.error}</span>
      <button className="btn sm" onClick={state.reload}>Coba lagi</button>
    </div>
  );
  return children(state.data);
}
