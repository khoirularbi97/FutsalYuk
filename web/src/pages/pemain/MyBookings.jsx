import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import { NotificationBell } from '../../components/Notifications.jsx';
import { api } from '../../lib/api.js';
import { courtLabel, dLabel, rp, timeRange, todayWib } from '../../lib/format.js';
import { useCountdown } from '../../lib/pendingPay.js';
import { Loadable, Modal, StarInput, Stars, StatusChip, useLoad, useToast } from '../../components/ui.jsx';

export default function MyBookings() {
  const state = useLoad(() => api('/bookings/me'), []);
  const toast = useToast();
  const [ticket, setTicket] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [review, setReview] = useState(null);
  const today = todayWib();

  async function cancel(b) {
    try {
      const r = await api(`/bookings/${b.id}/cancel`, { method: 'POST', body: b.status === 'hold' ? { only_unpaid: true } : undefined });
      toast(r.refund ? `Booking dibatalkan. Refund ${rp(r.refund)} diproses.` : 'Booking dibatalkan.');
      setConfirm(null);
      state.reload();
    } catch (e) { toast(e.message); }
  }

  return (
    <>
      <div className="ptop"><div className="row"><h1 style={{ fontSize: 22, fontWeight: 800 }}>Booking saya</h1><NotificationBell /></div></div>
      <div className="pbody">
        <Loadable state={state}>{(d) => {
          const up = d.bookings.filter((b) => b.status === 'aktif' && !b.ended && b.play_date >= today).reverse();
          const hold = d.bookings.filter((b) => b.status === 'hold');
          const past = d.bookings.filter((b) => !up.includes(b) && !hold.includes(b));
          const card = (b, act) => (
            <div key={b.id} className="glass" style={{ borderRadius: 20, padding: 16, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div className="row"><b style={{ fontSize: 15 }}>{b.venue_name}</b>{b.checked_in_at ? <span className="chip c-ok">Sudah check-in</span> : b.status === 'aktif' && b.ended ? <span className="chip c-mute">Selesai</span> : <StatusChip b={b} />}</div>
              <span style={{ color: '#DCE7FF', fontSize: 13 }}>{b.code} · {dLabel(b.play_date)} · {timeRange(b)} · {courtLabel(b.court_name)}</span>
              {b.status === 'batal' && b.refund_amount > 0 && <span style={{ fontSize: 13, color: '#FDE68A' }}>Refund {rp(b.refund_amount)} diproses</span>}
              {act === 'aktif' && (
                <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                  <button className="btn pri sm" style={{ flex: 1 }} onClick={() => setTicket(b)}>Lihat tiket</button>
                  <button className="btn sm red" style={{ flex: 1 }} onClick={() => setConfirm(b)}>Batalkan</button>
                </div>
              )}
              {act === 'hold' && <HoldActions b={b} onCancel={() => setConfirm(b)} />}
              {b.status === 'aktif' && !b.ended && b.total > b.paid_amount && <span style={{ fontSize: 13, color: '#FDE68A' }}>Sisa {rp(b.total - b.paid_amount)} dibayar di kasir saat datang</span>}
              {b.my_rating != null && <span className="small" style={{ display: 'flex', gap: 6, alignItems: 'center' }}><span className="mute">Ulasanmu</span><Stars value={b.my_rating} size={12} /></span>}
              {b.can_review && <button className="btn pri sm" onClick={() => setReview(b)}>Beri rating & ulasan</button>}
            </div>
          );
          return (
            <>
              {hold.length > 0 && <span className="small" style={{ fontWeight: 700, color: '#FDE68A' }}>Belum dibayar ({hold.length}) · slot hanya ditahan 10 menit</span>}
              {hold.map((b) => card(b, 'hold'))}
              <span className="mute small" style={{ fontWeight: 700 }}>Akan datang</span>
              {up.length ? up.map((b) => card(b, 'aktif')) : <div className="glass empty">Belum ada booking.</div>}
              <span className="mute small" style={{ fontWeight: 700, marginTop: 6 }}>Riwayat</span>
              {past.length ? past.map((b) => card(b)) : <span className="mute">Belum ada riwayat.</span>}
            </>
          );
        }}</Loadable>
      </div>
      {ticket && <Ticket b={ticket} onClose={() => setTicket(null)} />}
      {review && <ReviewModal b={review} onClose={() => setReview(null)} onDone={() => { setReview(null); toast('Terima kasih atas ulasanmu!'); state.reload(); }} />}
      {confirm && (
        <Modal onClose={() => setConfirm(null)} label="Batalkan booking">
          <h2 style={{ fontSize: 20 }}>Batalkan booking?</h2>
          <p style={{ margin: 0, color: '#DCE7FF' }}>{confirm.code} · {dLabel(confirm.play_date)} {timeRange(confirm)}. {confirm.status === 'hold' ? 'Belum ada pembayaran, jadi slot langsung dilepas untuk pemain lain.' : 'Lebih dari 24 jam sebelum main: refund penuh. Kurang dari itu: refund 50%.'}</p>
          <div style={{ display: 'flex', gap: 8 }}><button className="btn" style={{ flex: 1 }} onClick={() => setConfirm(null)}>Tidak jadi</button><button className="btn pri" style={{ flex: 1 }} onClick={() => cancel(confirm)}>Ya, batalkan</button></div>
        </Modal>
      )}
    </>
  );
}

function Ticket({ b, onClose }) {
  const [qr, setQr] = useState('');
  useEffect(() => { QRCode.toDataURL(b.ticket || `FUTSALYUK:${b.code}`, { margin: 0, width: 400, errorCorrectionLevel: 'M' }).then(setQr); }, [b.code, b.ticket]);
  return (
    <Modal onClose={onClose} label="Tiket masuk">
      <span className="mute small">Tiket masuk</span>
      <b style={{ fontSize: 24, color: 'var(--lime)' }}>{b.code}</b>
      <b>{b.venue_name} · {courtLabel(b.court_name)}</b>
      <span style={{ color: '#DCE7FF' }}>{dLabel(b.play_date)} · {timeRange(b)}</span>
      <div className="qr" style={{ alignSelf: 'center' }}>{qr && <img src={qr} alt={`QR tiket ${b.code}`} />}</div>
      <span className="note">Tunjukkan QR ini ke kasir saat datang. Naikkan kecerahan layar supaya mudah dipindai.</span>
      <button className="btn pri" onClick={onClose}>Tutup</button>
    </Modal>
  );
}

function ReviewModal({ b, onClose, onDone }) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function send(e) {
    e.preventDefault();
    if (!rating) return setErr('Pilih jumlah bintang dulu.');
    setBusy(true);
    try { await api(`/bookings/${b.id}/review`, { method: 'POST', body: { rating, comment } }); onDone(); }
    catch (x) { setErr(x.message); setBusy(false); }
  }
  return (
    <Modal onClose={onClose} label="Beri ulasan">
      <form onSubmit={send} className="col" style={{ gap: 12 }}>
        <h2 style={{ fontSize: 20 }}>{b.venue_name}</h2>
        <span className="mute small">{dLabel(b.play_date)} · {timeRange(b)} · {courtLabel(b.court_name)}</span>
        <StarInput value={rating} onChange={setRating} />
        <label className="fld">Ceritakan pengalamanmu (opsional)
          <textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} rows={4}
            style={{ borderRadius: 12, border: '1px solid rgba(255,255,255,.28)', background: 'rgba(255,255,255,.10)', padding: 12, fontSize: 16, color: '#fff', font: 'inherit', resize: 'vertical' }}
            placeholder="Lapangan, kebersihan, pelayanan…" />
        </label>
        {err && <span className="err" role="alert">{err}</span>}
        <div style={{ display: 'flex', gap: 8 }}><button type="button" className="btn" style={{ flex: 1 }} onClick={onClose}>Nanti saja</button><button className="btn pri" style={{ flex: 1 }} disabled={busy}>Kirim ulasan</button></div>
      </form>
    </Modal>
  );
}

function HoldActions({ b, onCancel }) {
  const left = useCountdown(b.hold_expires_at);
  const due = (b.pay_type === 'dp' ? Math.round(b.total / 2) : b.total) + b.service_fee;
  if (!left) return <span className="mute small">Waktu bayar habis, slot dilepas.</span>;
  return (
    <>
      <span style={{ fontSize: 13, color: '#FDE68A' }}>Bayar {rp(due)} sebelum <b>{left}</b> habis</span>
      <div style={{ display: 'flex', gap: 8, marginTop: 2 }}>
        <Link className="btn pri sm" style={{ flex: 2 }} to={`/app/bayar/${b.id}`}>Bayar sekarang</Link>
        <button className="btn sm red" style={{ flex: 1 }} onClick={onCancel}>Batalkan</button>
      </div>
    </>
  );
}
