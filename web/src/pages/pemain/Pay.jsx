import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { api } from '../../lib/api.js';
import { courtLabel, dLabel, dueNow, rp, timeRange } from '../../lib/format.js';
import { Icon, Loadable, useLoad, useToast } from '../../components/ui.jsx';

export default function PayPage() {
  const { id } = useParams();
  const state = useLoad(() => api(`/bookings/${id}`), [id]);
  return <Loadable state={state}>{(d) => (d.booking.status === 'hold' ? <Waiting data={d} reload={state.reload} /> : <Done b={d.booking} />)}</Loadable>;
}

function Waiting({ data, reload }) {
  const { booking: b, payment } = data;
  const nav = useNavigate();
  const toast = useToast();
  const [qr, setQr] = useState('');
  const [left, setLeft] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => { QRCode.toDataURL(payment.qr_string, { margin: 0, width: 400 }).then(setQr); }, [payment.qr_string]);
  useEffect(() => {
    const end = new Date(b.hold_expires_at).getTime();
    const tick = () => {
      const s = Math.max(0, Math.round((end - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) { toast('Waktu bayar habis, slot dilepas lagi.'); nav(`/app/venue/${b.venue_id}`); }
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [b.hold_expires_at, b.venue_id, nav, toast]);
  // Cek status tiap 5 detik (webhook bisa datang kapan saja)
  useEffect(() => { const t = setInterval(reload, 5000); return () => clearInterval(t); }, [reload]);

  async function act(path, msg) {
    setBusy(true);
    try { await api(path, { method: 'POST' }); if (msg) toast(msg); await reload(); }
    catch (e) { toast(e.message); }
    finally { setBusy(false); }
  }
  const [ask, setAsk] = useState(false);
  async function cancel() {
    setBusy(true);
    try {
      await api(`/bookings/${b.id}/cancel`, { method: 'POST', body: { only_unpaid: true } });
      toast('Booking dibatalkan, jamnya dilepas.');
      nav(`/app/venue/${b.venue_id}`);
    } catch (e) { toast(e.message); setAsk(false); await reload(); }
    finally { setBusy(false); }
  }
  // Tombol kembali TIDAK membatalkan: booking tetap menunggu bayar dan bisa dilanjutkan dari menu Booking.
  const leave = () => { toast('Booking menunggu pembayaran. Lanjutkan dari menu Booking sebelum waktunya habis.'); nav('/app/booking'); };

  return (
    <>
      <div className="ptop"><div style={{ display: 'flex', gap: 12, alignItems: 'center' }}><button className="back glass" onClick={leave} aria-label="Kembali (booking tetap menunggu bayar)">{Icon.back}</button><h1 style={{ fontSize: 19 }}>Pembayaran</h1></div></div>
      <div className="pbody">
        <div style={{ background: 'rgba(253,224,71,.18)', border: '1px solid rgba(253,224,71,.45)', color: '#FEF3C7', borderRadius: 14, padding: '12px 14px', fontSize: 13, display: 'flex', gap: 10, alignItems: 'center' }}>
          {Icon.clock}<span>Slot ditahan untukmu. Selesaikan dalam <b>{String(Math.floor(left / 60)).padStart(2, '0')}:{String(left % 60).padStart(2, '0')}</b></span>
        </div>
        <div className="glass" style={{ borderRadius: 22, padding: 18, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
          <b style={{ letterSpacing: 3, fontSize: 13 }}>QRIS</b>
          <div className="qr">{qr ? <img src={qr} alt="Kode QRIS pembayaran" /> : <div style={{ width: 200, height: 200 }} />}</div>
          <span className="mute small" style={{ textAlign: 'center' }}>Scan dengan e-wallet atau mobile banking apa pun</span>
          <b style={{ fontSize: 26 }}>{rp(payment.amount)}</b>
        </div>
        <div className="glass" style={{ borderRadius: 18, padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="kv"><span className="mute">Venue</span><b>{b.venue_name}</b></div>
          <div className="kv"><span className="mute">Jadwal</span><b>{dLabel(b.play_date)} · {timeRange(b)} · {courtLabel(b.court_name)}</b></div>
          {b.discount > 0 && <div className="kv"><span className="mute">Harga normal</span><b><s>{rp(b.base_total)}</s></b></div>}
          {b.discount > 0 && <div className="kv"><span className="mute">Promo</span><b style={{ color: '#A7F3C0' }}>−{rp(b.discount)}</b></div>}
          <div className="kv"><span className="mute">{b.pay_type === 'dp' ? `Uang muka 50% dari ${rp(b.total)}` : 'Harga sewa'}</span><b>{rp(dueNow(b))}</b></div>
          <div className="kv"><span className="mute">Biaya layanan</span><b>{rp(b.service_fee)}</b></div>
        </div>
        {payment.sandbox && (
          <div className="glass" style={{ borderRadius: 16, padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13 }}>
            <b>Mode uji Midtrans (sandbox)</b>
            <span className="mute">QR sandbox tidak bisa dibayar pakai e-wallet sungguhan. Buka simulator Midtrans, tempel URL QR di bawah, lalu bayar.</span>
            {payment.qr_url && <button className="btn sm" onClick={() => navigator.clipboard?.writeText(payment.qr_url).then(() => toast('URL QR disalin.'), () => toast(payment.qr_url))}>Salin URL QR</button>}
            <a className="btn sm" href="https://simulator.sandbox.midtrans.com/v2/qris/index" target="_blank" rel="noreferrer">Buka simulator QRIS</a>
          </div>
        )}
        {ask ? (
          <div className="glass" style={{ borderRadius: 16, padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <b>Batalkan booking ini?</b>
            <span className="mute small">Jam yang kamu pilih dilepas untuk pemain lain. Jangan batalkan kalau kamu sudah membayar.</span>
            <div style={{ display: 'flex', gap: 8 }}><button className="btn sm" style={{ flex: 1 }} onClick={() => setAsk(false)} disabled={busy}>Tidak jadi</button><button className="btn sm red" style={{ flex: 1 }} onClick={cancel} disabled={busy}>Ya, batalkan</button></div>
          </div>
        ) : <button className="btn sm red" style={{ alignSelf: 'center' }} onClick={() => setAsk(true)}>Batalkan booking</button>}
        {payment.provider === 'mock' && (
          <>
            <button className="btn pri" style={{ minHeight: 52 }} disabled={busy} onClick={() => act(`/bookings/${b.id}/simulate-payment`, 'Pembayaran diterima.')}>Simulasikan pembayaran berhasil</button>
            <p className="note" style={{ margin: 0, textAlign: 'center' }}>Mode demo (PAYMENT_PROVIDER=mock): tidak ada uang sungguhan.</p>
          </>
        )}
      </div>
    </>
  );
}

function Done({ b }) {
  const ok = b.status === 'aktif';
  return (
    <div className="pbody" style={{ paddingTop: 'calc(44px + env(safe-area-inset-top))', alignItems: 'center', textAlign: 'center' }}>
      <div style={{ position: 'relative', width: 120, height: 120 }}>
        <img src="/ball.png" alt="" width="120" height="120" />
        {ok && <div style={{ position: 'absolute', right: -6, bottom: -2, width: 46, height: 46, borderRadius: 23, background: 'var(--lime)', border: '3px solid var(--dk)', display: 'grid', placeItems: 'center' }}>{Icon.check}</div>}
      </div>
      <h1 style={{ fontSize: 24, fontWeight: 800 }}>{ok ? 'Booking terkonfirmasi!' : b.status === 'batal' ? 'Booking dibatalkan' : 'Waktu bayar habis'}</h1>
      {ok && <span style={{ color: '#DCE7FF', maxWidth: 300 }}>Simpan kode booking ini. Pengingat dikirim 2 jam sebelum main.</span>}
      <div className="glass" style={{ width: '100%', borderRadius: 22, padding: 18, display: 'flex', flexDirection: 'column', gap: 6, textAlign: 'left' }}>
        <span className="mute small">Kode booking</span>
        <b style={{ fontSize: 24, color: 'var(--lime)' }}>{b.code}</b>
        <b>{b.venue_name}</b>
        <span style={{ color: '#DCE7FF', fontSize: 13 }}>{dLabel(b.play_date)} · {timeRange(b)} · {courtLabel(b.court_name)}</span>
        {ok && <span style={{ color: '#DCE7FF', fontSize: 13 }}>{b.paid_amount < b.total ? `DP dibayar ${rp(b.paid_amount)} · sisa ${rp(b.total - b.paid_amount)} di lokasi` : `Lunas ${rp(b.total)}`}</span>}
      </div>
      <Link className="btn pri" to="/app/booking" style={{ width: '100%', minHeight: 50 }}>Lihat booking saya</Link>
      <Link className="btn" to="/app" style={{ width: '100%' }}>Kembali ke beranda</Link>
    </div>
  );
}
