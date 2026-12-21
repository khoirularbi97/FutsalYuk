import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { addDays, dateParts, rp, todayWib } from '../../lib/format.js';
import { Icon, Loadable, useLoad, useToast } from '../../components/ui.jsx';

export default function VenuePage() {
  const { id } = useParams();
  const state = useLoad(() => api(`/venues/${id}`), [id]);
  return (
    <Loadable state={state}>{(d) => <VenueBody data={d} />}</Loadable>
  );
}

function VenueBody({ data }) {
  const { venue, courts, photos } = data;
  const nav = useNavigate();
  const toast = useToast();
  const today = todayWib();
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const [court, setCourt] = useState(courts[0]?.id);
  const [date, setDate] = useState(today);
  const [sel, setSel] = useState(null); // {from, to}
  const [pay, setPay] = useState('dp');
  const [avail, setAvail] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    setAvail(null);
    api(`/venues/${venue.id}/availability?date=${date}`).then((a) => live && setAvail(a)).catch((e) => toast(e.message));
    return () => { live = false; };
  }, [venue.id, date, toast]);

  const hours = Array.from({ length: venue.close_hour - venue.open_hour }, (_, i) => venue.open_hour + i);
  const taken = new Set(avail?.taken?.[court] || []);
  const blocked = (h) => taken.has(h) || h <= (avail?.past_until ?? -1);

  function tap(h) {
    if (sel && sel.from === sel.to && h === sel.from) return setSel(null);
    if (sel && sel.from === sel.to && h > sel.from) {
      for (let x = sel.from; x <= h; x++) if (blocked(x)) return toast(`Jam ${x}.00 sudah terisi. Pilih jam yang berurutan.`);
      if (h - sel.from + 1 > 6) return toast('Maksimal 6 jam per booking.');
      return setSel({ from: sel.from, to: h });
    }
    setSel({ from: h, to: h });
  }

  const dur = sel ? sel.to - sel.from + 1 : 0;
  const sewa = venue.price_per_hour * dur;

  async function book() {
    setBusy(true);
    try {
      const r = await api('/bookings', { method: 'POST', body: { court_id: court, date, start_hour: sel.from, duration: dur, pay_type: pay } });
      nav(`/app/bayar/${r.booking.id}`);
    } catch (e) {
      toast(e.message);
      if (e.status === 409) { setSel(null); setAvail(await api(`/venues/${venue.id}/availability?date=${date}`).catch(() => null)); }
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div style={{ padding: 'calc(18px + env(safe-area-inset-top)) 18px 18px', display: 'flex', flexDirection: 'column', gap: 12, position: 'relative', minHeight: 170, background: photos[0] ? `linear-gradient(rgba(5,14,40,.2),rgba(5,14,40,.75)),url(${photos[0]}) center/cover` : undefined }}>
        <Link className="back glass" to="/app" aria-label="Kembali">{Icon.back}</Link>
        {!photos[0] && <img src="/ball.png" alt="" style={{ position: 'absolute', right: 18, top: 14, width: 88 }} />}
        <div style={{ marginTop: 22 }}>
          <h1 style={{ fontSize: 24, fontWeight: 800 }}>{venue.name}</h1>
          <span className="mute" style={{ fontSize: 13 }}>{venue.area} · buka {venue.open_hour}.00–{venue.close_hour}.00</span>
        </div>
      </div>
      <div className="gdark" style={{ flex: 1, borderRadius: '26px 26px 0 0', padding: '20px 18px 110px', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div><b style={{ fontSize: 13 }}>Pilih lapangan</b>
          <div className="seg" style={{ marginTop: 8 }}>
            {courts.map((c) => <button key={c.id} aria-pressed={court === c.id} onClick={() => { setCourt(c.id); setSel(null); }}>Lapangan {c.name}<small>{c.surface || 'Indoor'}</small></button>)}
          </div>
        </div>
        <div><b style={{ fontSize: 13 }}>Tanggal</b>
          <div className="days" style={{ marginTop: 8 }}>
            {days.map((d, i) => { const p = dateParts(d); return <button key={d} aria-pressed={date === d} onClick={() => { setDate(d); setSel(null); }}><span>{i === 0 ? 'Hari ini' : p.dow}</span><b>{p.day}</b></button>; })}
          </div>
        </div>
        <div>
          <div className="row"><b style={{ fontSize: 13 }}>Jam main · {rp(venue.price_per_hour)}/jam</b><span className="mute" style={{ fontSize: 11 }}>Dicoret = tidak tersedia</span></div>
          {!avail ? <div className="spin" /> : (
            <div className="slots" style={{ marginTop: 8 }}>
              {hours.map((h) => <button key={h} disabled={blocked(h)} aria-pressed={!!sel && h >= sel.from && h <= sel.to} aria-label={`${h}.00 sampai ${h + 1}.00`} onClick={() => tap(h)}>{h}.00</button>)}
            </div>
          )}
          <div className="glass" style={{ marginTop: 10, fontSize: 13, borderRadius: 12, padding: '10px 12px' }} aria-live="polite">
            {sel ? <b style={{ color: 'var(--lime)' }}>{sel.from}.00–{sel.to + 1}.00 · {dur} jam · {rp(sewa)}{dur === 1 ? '. Ketuk jam lain sesudahnya untuk main lebih lama.' : ''}</b> : <span className="mute">Ketuk jam mulai.</span>}
          </div>
        </div>
        <div><b style={{ fontSize: 13 }}>Pembayaran</b>
          <div className="seg" style={{ marginTop: 8 }}>
            <button aria-pressed={pay === 'dp'} onClick={() => setPay('dp')}>Uang muka 50%<small>Sisa bayar di lokasi</small></button>
            <button aria-pressed={pay === 'lunas'} onClick={() => setPay('lunas')}>Bayar lunas<small>Langsung beres</small></button>
          </div>
        </div>
      </div>
      <div className="paybar gdark">
        <div style={{ flex: 1 }}>
          <div className="mute" style={{ fontSize: 11 }}>{sel ? `${dur} jam · ${pay === 'dp' ? 'DP sekarang' : 'bayar lunas'} + biaya layanan` : 'Pilih jam main dulu'}</div>
          <b style={{ fontSize: 19 }}>{sel ? rp(pay === 'dp' ? sewa / 2 : sewa) : '—'}</b>
        </div>
        <button className="btn pri" disabled={!sel || busy} onClick={book}>{busy ? 'Menahan slot…' : 'Lanjut bayar'}</button>
      </div>
    </>
  );
}
