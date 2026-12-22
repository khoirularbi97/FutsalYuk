import { useState } from 'react';
import { api } from '../../lib/api.js';
import { courtLabel, addDays, dLabel, rp, timeRange, todayWib } from '../../lib/format.js';
import { Loadable, Modal, StatusChip, useLoad, useToast } from '../../components/ui.jsx';

/** Grid jadwal: klik slot kosong = walk-in, klik booking = detail. Dipakai di Dasbor & Jadwal. */
export function ScheduleGrid({ onChange }) {
  const today = todayWib();
  const [date, setDate] = useState(today);
  const state = useLoad(() => api(`/mitra/schedule?date=${date}`), [date]);
  const toast = useToast();
  const [walk, setWalk] = useState(null);
  const [detail, setDetail] = useState(null);
  const reload = () => { state.reload(); onChange?.(); };

  return (
    <div className="panel glass">
      <div className="phd">
        <h2>Jadwal {date === today ? 'hari ini' : dLabel(date)}</h2>
        <select className="sel" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Pilih tanggal">
          {Array.from({ length: 14 }, (_, i) => addDays(today, i)).map((d, i) => <option key={d} value={d}>{i === 0 ? 'Hari ini' : dLabel(d)}</option>)}
        </select>
      </div>
      <div className="legend">
        <span><i style={{ background: 'var(--blue)' }} />Lunas</span><span><i style={{ background: '#F2C14E' }} />DP</span>
        <span><i style={{ background: '#5EEAD4' }} />Walk-in</span><span><i style={{ background: 'rgba(96,165,250,.4)', border: '1px solid #93C5FD' }} />Menunggu bayar</span>
        <span><i style={{ border: '1px dashed rgba(255,255,255,.5)' }} />Kosong, klik untuk walk-in</span>
      </div>
      <Loadable state={state}>{(d) => {
        const hours = Array.from({ length: d.close_hour - d.open_hour }, (_, i) => d.open_hour + i);
        const past = (h) => d.date < d.now.date || (d.date === d.now.date && h <= d.now.hour);
        const row = (c) => {
          const out = [];
          for (let h = d.open_hour; h < d.close_hour; h++) {
            const b = d.bookings.find((x) => x.court_id === c.id && h >= x.start_hour && h < x.start_hour + x.duration);
            if (b) {
              const span = Math.min(b.start_hour + b.duration, d.close_hour) - h;
              const cls = b.status === 'hold' ? 'hold' : b.source === 'walkin' ? 'walk' : b.paid_amount < b.total ? 'dp' : 'lunas';
              out.push(<button key={h} className={`c ${cls}`} style={{ gridColumn: `span ${span}` }} onClick={() => setDetail(b)}>{b.checked_in_at && <span aria-label="sudah check-in">✓ </span>}{b.customer_name}{span > 1 && <><br /><span style={{ fontWeight: 500 }}>{timeRange(b)}</span></>}{b.status === 'hold' && <><br /><span style={{ fontWeight: 500 }}>menunggu bayar</span></>}</button>);
              h += span - 1;
            } else {
              out.push(<button key={h} className="c" disabled={past(h)} aria-label={`Lapangan ${c.name} jam ${h}.00 kosong, tambah walk-in`} onClick={() => setWalk({ court: c, hour: h, date: d.date, hours })}>{!past(h) && <span className="mute" style={{ fontWeight: 600 }}>+ walk-in</span>}</button>);
            }
          }
          return out;
        };
        return (
          <div className="scroll">
            <div className="grid" style={{ gridTemplateColumns: `96px repeat(${hours.length}, minmax(78px, 1fr))`, minWidth: 100 + hours.length * 84 }}>
              <span />{hours.map((h) => <span key={h} className="h">{h}.00</span>)}
              {d.courts.map((c) => [<b key={'n' + c.id} style={{ alignSelf: 'center' }}>Lapangan {c.name}</b>, ...row(c)])}
            </div>
          </div>
        );
      }}</Loadable>
      {walk && <WalkIn w={walk} onClose={() => setWalk(null)} onDone={() => { setWalk(null); reload(); toast('Booking walk-in tersimpan.'); }} />}
      {detail && <Detail b={detail} onClose={() => setDetail(null)} onDone={(m) => { setDetail(null); reload(); toast(m); }} />}
    </div>
  );
}

function WalkIn({ w, onClose, onDone }) {
  const [name, setName] = useState('');
  const [dur, setDur] = useState(1);
  const [err, setErr] = useState('');
  const max = Math.min(6, w.hours[w.hours.length - 1] + 1 - w.hour);
  async function save(e) {
    e.preventDefault();
    try {
      await api('/mitra/bookings', { method: 'POST', body: { court_id: w.court.id, date: w.date, start_hour: w.hour, duration: dur, name } });
      onDone();
    } catch (x) { setErr(x.message); }
  }
  return (
    <Modal onClose={onClose} label="Booking walk-in">
      <form onSubmit={save} className="col" style={{ gap: 14 }}>
        <h2 style={{ fontSize: 20 }}>Booking walk-in</h2>
        <span style={{ color: '#DCE7FF' }}>Lapangan {w.court.name} · {dLabel(w.date)} · mulai {w.hour}.00</span>
        <label className="fld">Nama pelanggan<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Misal: Tim Ronda" /></label>
        <label className="fld">Durasi<select value={dur} onChange={(e) => setDur(Number(e.target.value))}>{Array.from({ length: max }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n} jam ({w.hour}.00–{w.hour + n}.00)</option>)}</select></label>
        {err && <span className="err" role="alert">{err}</span>}
        <div style={{ display: 'flex', gap: 8 }}><button type="button" className="btn" style={{ flex: 1 }} onClick={onClose}>Batal</button><button className="btn pri" style={{ flex: 1 }}>Simpan (lunas)</button></div>
      </form>
    </Modal>
  );
}

function Detail({ b, onClose, onDone }) {
  const [err, setErr] = useState('');
  const act = async (path, msg) => {
    try { await api(`/mitra/bookings/${b.id}/${path}`, { method: 'POST' }); onDone(msg); } catch (x) { setErr(x.message); }
  };
  return (
    <Modal onClose={onClose} label="Detail booking">
      <h2 style={{ fontSize: 20 }}>{b.customer_name}</h2>
      <div className="kv"><span className="mute">Kode</span><b>{b.code}</b></div>
      <div className="kv"><span className="mute">Jadwal</span><b>{dLabel(b.play_date)} · {timeRange(b)} · {courtLabel(b.court_name)}</b></div>
      <div className="kv"><span className="mute">Kedatangan</span><b>{b.checked_in_at ? `Sudah check-in ${new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' }).format(new Date(b.checked_in_at))}` : 'Belum datang'}</b></div>
      <div className="kv"><span className="mute">Status</span><b><StatusChip b={b} /></b></div>
      <div className="kv"><span className="mute">Diterima</span><b>{rp(b.paid_amount)} dari {rp(b.total)}</b></div>
      {b.status === 'hold' && <span className="note">Pemain sedang membayar. Slot terbuka lagi kalau 10 menit lewat.</span>}
      {err && <span className="err" role="alert">{err}</span>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {b.status === 'aktif' && b.paid_amount < b.total && <button className="btn pri" style={{ flex: 1 }} onClick={() => act('settle', 'Sisa pembayaran dicatat lunas.')}>Sisa dibayar di lokasi</button>}
        {b.status === 'aktif' && <button className="btn red" style={{ flex: 1 }} onClick={() => act('cancel', 'Booking dibatalkan, refund penuh dicatat.')}>Batalkan</button>}
        <button className="btn" style={{ flex: 1 }} onClick={onClose}>Tutup</button>
      </div>
    </Modal>
  );
}

export default function MitraSchedule() {
  return (
    <>
      <div className="dhead"><div><h1>Jadwal</h1><span className="mute" style={{ fontSize: 13 }}>Klik slot kosong untuk mencatat pelanggan walk-in, atau klik booking untuk melihat detail.</span></div></div>
      <ScheduleGrid />
    </>
  );
}
