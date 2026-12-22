import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { currentSubscription, disablePush, enablePush, pushSupport } from '../lib/push.js';

const POLL_MS = 30_000;

function ago(t) {
  const s = Math.max(0, (Date.now() - new Date(t).getTime()) / 1000);
  if (s < 60) return 'baru saja';
  if (s < 3600) return `${Math.floor(s / 60)} menit lalu`;
  if (s < 86400) return `${Math.floor(s / 3600)} jam lalu`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} hari lalu`;
  return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: 'Asia/Jakarta' }).format(new Date(t));
}

const ICON = {
  booking_paid: '🎟️', booking_new: '📅', booking_cancelled: '✖️', reminder: '⏰', review_ask: '⭐', review_new: '⭐',
  review_reply: '💬', venue_pending: '🏟️', venue_status: '🏟️', refund_needed: '↩️', payment_late: '↩️', cash_close: '💵', test: '🔔',
};

/** Lonceng notifikasi: angka belum dibaca, panel daftar, dan tombol aktifkan push di perangkat ini. */
export function NotificationBell({ dark = false }) {
  const nav = useNavigate();
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [list, setList] = useState(null);
  const btn = useRef(null);

  const refresh = useCallback(async () => {
    try { const r = await api('/notifications/unread'); setUnread(r.unread); } catch { /* offline: biarkan */ }
  }, []);

  useEffect(() => {
    refresh();
    const t = setInterval(() => document.visibilityState === 'visible' && refresh(), POLL_MS);
    const onVis = () => document.visibilityState === 'visible' && refresh();
    const onMsg = (e) => {
      if (e.data?.type === 'fy-notification') refresh();
      if (e.data?.type === 'fy-open' && e.data.url) nav(new URL(e.data.url).pathname);
    };
    document.addEventListener('visibilitychange', onVis);
    navigator.serviceWorker?.addEventListener('message', onMsg);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVis); navigator.serviceWorker?.removeEventListener('message', onMsg); };
  }, [refresh, nav]);

  // Angka di ikon aplikasi (PWA terpasang) dan judul tab.
  useEffect(() => {
    try { unread ? navigator.setAppBadge?.(unread) : navigator.clearAppBadge?.(); } catch { /* abaikan */ }
    const base = document.title.replace(/^\(\d+\+?\) /, '');
    document.title = unread ? `(${unread > 99 ? '99+' : unread}) ${base}` : base;
  }, [unread]);

  async function toggle() {
    if (open) return setOpen(false);
    setOpen(true);
    setList(null);
    try { const r = await api('/notifications'); setList(r.notifications); setUnread(r.unread); } catch (e) { setList({ error: e.message }); }
  }

  async function openItem(n) {
    setOpen(false);
    if (!n.read_at) {
      setUnread((u) => Math.max(0, u - 1));
      api('/notifications/read', { method: 'POST', body: { ids: [n.id] } }).then((r) => setUnread(r.unread)).catch(() => {});
    }
    if (n.url) nav(n.url);
  }

  async function readAll() {
    try {
      const r = await api('/notifications/read', { method: 'POST', body: { all: true } });
      setUnread(r.unread);
      setList((l) => (Array.isArray(l) ? l.map((n) => ({ ...n, read_at: n.read_at || new Date().toISOString() })) : l));
    } catch { /* abaikan */ }
  }

  return (
    <>
      <button ref={btn} type="button" className={`bell ${dark ? 'gdark' : 'glass'}`} onClick={toggle} aria-expanded={open} aria-haspopup="dialog"
        aria-label={unread ? `Notifikasi, ${unread} belum dibaca` : 'Notifikasi'}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
        {unread > 0 && <span className="bdot">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && createPortal(
        <div className="npop-wrap" onClick={(e) => e.target === e.currentTarget && setOpen(false)} onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}>
          <div className="npop" role="dialog" aria-label="Notifikasi" style={popPos(btn.current)}>
            <div className="row" style={{ padding: '14px 16px 8px' }}>
              <b style={{ fontSize: 17 }}>Notifikasi</b>
              <div style={{ display: 'flex', gap: 6 }}>
                {unread > 0 && <button className="btn sm" onClick={readAll}>Tandai semua dibaca</button>}
                <button className="btn sm" onClick={() => setOpen(false)} aria-label="Tutup">✕</button>
              </div>
            </div>
            <PushToggle />
            <div className="nlist">
              {list === null && <div className="mute" style={{ padding: 16 }}>Memuat…</div>}
              {list?.error && <div className="err" style={{ padding: 16 }}>{list.error}</div>}
              {Array.isArray(list) && !list.length && <div className="mute" style={{ padding: '24px 16px', textAlign: 'center' }}>Belum ada notifikasi.</div>}
              {Array.isArray(list) && list.map((n) => (
                <button key={n.id} className={`nitem ${n.read_at ? '' : 'unread'}`} onClick={() => openItem(n)}>
                  <span className="nic" aria-hidden="true">{ICON[n.kind] || '🔔'}</span>
                  <span className="ntx"><b>{n.title}</b>{n.body && <span>{n.body}</span>}<small>{ago(n.created_at)}</small></span>
                  {!n.read_at && <span className="ndot" aria-label="belum dibaca" />}
                </button>
              ))}
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

/** Di layar lebar panel menempel ke lonceng; di HP tampil penuh lebar di atas. */
function popPos(el) {
  if (!el || window.innerWidth < 560) return {};
  const r = el.getBoundingClientRect();
  const w = 380;
  const left = Math.min(Math.max(8, r.left), window.innerWidth - w - 8);
  return { position: 'fixed', top: r.bottom + 8, left, width: w, right: 'auto' };
}

function PushToggle() {
  const sup = pushSupport();
  const [state, setState] = useState('loading'); // loading | on | off | blocked
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!sup.ok) return;
    if (sup.permission === 'denied') { setState('blocked'); return; }
    currentSubscription().then((s) => setState(s && sup.permission === 'granted' ? 'on' : 'off'));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!sup.ok) {
    if (sup.reason === 'ios-install') return <div className="npush"><span>Di iPhone, pasang FutsalYuk ke Layar Utama (Bagikan → Tambahkan ke Layar Utama) untuk menerima notifikasi saat aplikasi tertutup.</span></div>;
    return null; // aplikasi native / browser lama: cukup lonceng di dalam aplikasi
  }

  async function on() {
    setBusy(true); setMsg('');
    try { await enablePush(); setState('on'); await api('/notifications/test', { method: 'POST' }); setMsg('Aktif. Notifikasi uji sudah dikirim.'); }
    catch (e) { setMsg(e.message); if (Notification.permission === 'denied') setState('blocked'); }
    finally { setBusy(false); }
  }
  async function off() {
    setBusy(true); setMsg('');
    try { await disablePush(); setState('off'); setMsg('Notifikasi di perangkat ini dimatikan.'); }
    catch (e) { setMsg(e.message); }
    finally { setBusy(false); }
  }

  return (
    <div className="npush">
      {state === 'on' && <><span>🔔 Notifikasi aktif di perangkat ini.</span><button className="btn sm" disabled={busy} onClick={off}>Matikan</button></>}
      {state === 'off' && <><span>Dapatkan kabar booking & pengingat main walau aplikasi ditutup.</span><button className="btn sm pri" disabled={busy} onClick={on}>{busy ? 'Mengaktifkan…' : 'Aktifkan'}</button></>}
      {state === 'blocked' && <span>Notifikasi diblokir di browser ini. Izinkan lewat ikon gembok di samping alamat situs, lalu muat ulang.</span>}
      {msg && <small style={{ flexBasis: '100%' }}>{msg}</small>}
    </div>
  );
}
