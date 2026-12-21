import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import { api } from '../../lib/api.js';
import { dLabel, rp, timeRange, todayWib } from '../../lib/format.js';
import { Loadable, Modal, StatusChip, useLoad, useToast } from '../../components/ui.jsx';

export default function MyBookings() {
  const state = useLoad(() => api('/bookings/me'), []);
  const toast = useToast();
  const [ticket, setTicket] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const today = todayWib();

  async function cancel(b) {
    try {
      const r = await api(`/bookings/${b.id}/cancel`, { method: 'POST' });
      toast(r.refund ? `Booking dibatalkan. Refund ${rp(r.refund)} diproses.` : 'Booking dibatalkan.');
      setConfirm(null);
      state.reload();
    } catch (e) { toast(e.message); }
  }

  return (
    <>
      <div className="ptop"><h1 style={{ fontSize: 22, fontWeight: 800 }}>Booking saya</h1></div>
      <div className="pbody">
        <Loadable state={state}>{(d) => {
          const up = d.bookings.filter((b) => b.status === 'aktif' && b.play_date >= today).reverse();
          const hold = d.bookings.filter((b) => b.status === 'hold');
          const past = d.bookings.filter((b) => !up.includes(b) && !hold.includes(b));
          const card = (b, act) => (
            <div key={b.id} className="glass" style={{ borderRadius: 20, padding: 16, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div className="row"><b style={{ fontSize: 15 }}>{b.venue_name}</b>{b.status === 'aktif' && b.play_date < today ? <span className="chip c-mute">Selesai</span> : <StatusChip b={b} />}</div>
              <span style={{ color: '#DCE7FF', fontSize: 13 }}>{b.code} · {dLabel(b.play_date)} · {timeRange(b)} · Lap. {b.court_name}</span>
              {b.status === 'batal' && b.refund_amount > 0 && <span style={{ fontSize: 13, color: '#FDE68A' }}>Refund {rp(b.refund_amount)} diproses</span>}
              {act === 'aktif' && (
                <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                  <button className="btn pri sm" style={{ flex: 1 }} onClick={() => setTicket(b)}>Lihat tiket</button>
                  <button className="btn sm red" style={{ flex: 1 }} onClick={() => setConfirm(b)}>Batalkan</button>
                </div>
              )}
              {act === 'hold' && <Link className="btn pri sm" to={`/app/bayar/${b.id}`}>Lanjutkan bayar</Link>}
            </div>
          );
          return (
            <>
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
      {confirm && (
        <Modal onClose={() => setConfirm(null)} label="Batalkan booking">
          <h2 style={{ fontSize: 20 }}>Batalkan booking?</h2>
          <p style={{ margin: 0, color: '#DCE7FF' }}>{confirm.code} · {dLabel(confirm.play_date)} {timeRange(confirm)}. Lebih dari 24 jam sebelum main: refund penuh. Kurang dari itu: refund 50%.</p>
          <div style={{ display: 'flex', gap: 8 }}><button className="btn" style={{ flex: 1 }} onClick={() => setConfirm(null)}>Tidak jadi</button><button className="btn pri" style={{ flex: 1 }} onClick={() => cancel(confirm)}>Ya, batalkan</button></div>
        </Modal>
      )}
    </>
  );
}

function Ticket({ b, onClose }) {
  const [qr, setQr] = useState('');
  useEffect(() => { QRCode.toDataURL(`FUTSALYUK:${b.code}`, { margin: 0, width: 400 }).then(setQr); }, [b.code]);
  return (
    <Modal onClose={onClose} label="Tiket masuk">
      <span className="mute small">Tiket masuk</span>
      <b style={{ fontSize: 24, color: 'var(--lime)' }}>{b.code}</b>
      <b>{b.venue_name} · Lapangan {b.court_name}</b>
      <span style={{ color: '#DCE7FF' }}>{dLabel(b.play_date)} · {timeRange(b)}</span>
      <div className="qr" style={{ alignSelf: 'center' }}>{qr && <img src={qr} alt={`QR tiket ${b.code}`} />}</div>
      <span className="note">Tunjukkan ke kasir saat datang.</span>
      <button className="btn pri" onClick={onClose}>Tutup</button>
    </Modal>
  );
}
