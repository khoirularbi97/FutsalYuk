import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { addDays, dateParts, rp, todayWib } from '../../lib/format.js';
import { Icon, Loadable, Stars, useLoad, useToast, VerifiedBadge } from '../../components/ui.jsx';
import { CourtGallery, CourtVisual } from '../../components/CourtVisual.jsx';

export default function VenuePage() {
  const { id } = useParams();
  const state = useLoad(() => api(`/venues/${id}`), [id]);
  return <Loadable state={state}>{(d) => <VenueBody data={d} />}</Loadable>;
}

const fmtDate = (s) => new Date(s).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
const courtInfo = (c) => [c.surface, c.indoor === false ? 'Outdoor' : 'Indoor', c.size].filter(Boolean).join(' · ');

function VenueBody({ data }) {
  const { venue, courts, photos, rating } = data;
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
  const [q, setQ] = useState(null);          // perkiraan harga dari server (promo dihitung di sana)
  const [code, setCode] = useState('');       // kode promo yang sudah diterapkan
  const [codeInput, setCodeInput] = useState('');
  const [codeOpen, setCodeOpen] = useState(false);
  const [codeErr, setCodeErr] = useState('');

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
  const priceOf = (h) => avail?.prices?.[court]?.[h] ?? selectedPrice;
  const selectedPrice = courts.find((c) => c.id === court)?.price_per_hour ?? venue.price_per_hour;
  const sewa = sel ? Array.from({ length: dur }, (_, i) => priceOf(sel.from + i)).reduce((a, x) => a + x, 0) : 0;
  const dayPrices = hours.map((h) => priceOf(h));
  const varies = new Set(dayPrices).size > 1;
  const promoHours = new Set(avail?.promo_hours || []);

  // Hitung ulang harga setiap pilihan berubah. Kode yang tidak lagi berlaku dilepas dengan pesan.
  useEffect(() => {
    if (!sel) { setQ(null); return undefined; }
    let live = true;
    const body = { court_id: court, date, start_hour: sel.from, duration: sel.to - sel.from + 1, ...(code ? { code } : {}) };
    api('/bookings/quote', { method: 'POST', body })
      .then((r) => { if (live) { setQ(r); setCodeErr(''); } })
      .catch((e) => {
        if (!live) return;
        if (code) { setCodeErr(`${code}: ${e.message}`); setCode(''); } else setQ(null);
      });
    return () => { live = false; };
  }, [court, date, sel?.from, sel?.to, code]); // eslint-disable-line react-hooks/exhaustive-deps

  async function applyCode(e) {
    e.preventDefault();
    const c = codeInput.trim().toUpperCase();
    if (!c) return;
    if (!sel) { setCodeErr('Pilih jam main dulu, lalu terapkan kode.'); return; }
    setCodeErr('');
    try {
      const r = await api('/bookings/quote', { method: 'POST', body: { court_id: court, date, start_hour: sel.from, duration: dur, code: c } });
      setQ(r); setCode(c); setCodeOpen(false); toast(`Kode ${c} dipakai: hemat ${rp(r.discount)}.`);
    } catch (x) { setCodeErr(x.message); }
  }
  const total = q ? q.total : sewa;
  const discount = q?.discount || 0;
  const selectedCourt = courts.find((c) => c.id === court);
  const courtName = selectedCourt?.name;

  async function book() {
    setBusy(true);
    try {
      const r = await api('/bookings', { method: 'POST', body: { court_id: court, date, start_hour: sel.from, duration: dur, pay_type: pay, ...(code ? { code } : {}) } });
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
      {/* Foto & judul */}
      <div style={{ position: 'relative' }}>
        {photos.length > 0 ? (
          <div style={{ display: 'flex', overflowX: 'auto', scrollSnapType: 'x mandatory', height: 220 }} aria-label="Foto venue">
            {photos.map((p, i) => <img key={p} src={p} alt={`Foto ${venue.name} ${i + 1}`} style={{ flex: '0 0 100%', width: '100%', height: 220, objectFit: 'cover', scrollSnapAlign: 'start' }} />)}
          </div>
        ) : <div style={{ height: 120 }} />}
        <Link className="back glass" to="/app" aria-label="Kembali" style={{ position: 'absolute', top: 'calc(14px + env(safe-area-inset-top))', left: 16 }}>{Icon.back}</Link>
        {!photos.length && <img src="/ball.png" alt="" style={{ position: 'absolute', right: 18, top: 14, width: 88 }} />}
        {photos.length > 1 && <span className="chip c-mute" style={{ position: 'absolute', right: 12, bottom: 12 }}>{photos.length} foto · geser</span>}
      </div>
      <div style={{ padding: '10px 18px 16px', display: 'flex', flexDirection: 'column', gap: 6 }}>
        <h1 style={{ fontSize: 24, fontWeight: 800 }}>{venue.name}</h1>
        {venue.verified && <VerifiedBadge />}
        <a href="#ulasan" className="small" style={{ display: 'flex', gap: 6, alignItems: 'center', color: '#fff', textDecoration: 'none' }}>
          {rating.count ? <><Stars value={rating.avg} /><b>{String(rating.avg).replace('.', ',')}</b><span className="mute">({rating.count} ulasan)</span></> : <span className="mute">Belum ada ulasan</span>}
        </a>
        <span className="mute" style={{ fontSize: 13 }}>{venue.area} · buka {venue.open_hour}.00–{venue.close_hour}.00 · {courts.length} lapangan</span>
        <div style={{ display: 'flex', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
          {venue.maps?.directions && <a className="btn sm" href={venue.maps.directions} target="_blank" rel="noreferrer">{Icon.nav}Petunjuk arah</a>}
          {venue.phone && <a className="btn sm" href={`tel:${venue.phone}`}>{Icon.phone}{venue.phone}</a>}
        </div>
      </div>

      <div className="gdark" style={{ flex: 1, borderRadius: '26px 26px 0 0', padding: '20px 18px 110px', display: 'flex', flexDirection: 'column', gap: 18 }}>
        {data.promos?.length > 0 && (
          <section aria-label="Promo" className="promobox">
            {data.promos.map((p) => (
              <div key={p.id} className="promorow"><span className="ptag">{p.label}</span><span><b>{p.title}</b>{p.rules && <small>{p.rules}</small>}</span></div>
            ))}
            <small className="mute">Potongan otomatis saat memilih jam yang sesuai.</small>
          </section>
        )}
        {venue.description && <p style={{ margin: 0, color: '#DCE7FF', fontSize: 14 }}>{venue.description}</p>}

        {venue.facilities?.length > 0 && (
          <section aria-labelledby="fas"><h2 id="fas" style={{ fontSize: 15, marginBottom: 8 }}>Fasilitas</h2>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{venue.facilities.map((f) => <span key={f} className="chip c-mute" style={{ fontSize: 12, padding: '6px 10px' }}>{f}</span>)}</div>
          </section>
        )}

        <section aria-labelledby="lap"><h2 id="lap" style={{ fontSize: 15 }}>Pilih lapangan</h2>
          <div style={{ display: 'flex', gap: 8, overflowX: 'auto', marginTop: 8, paddingBottom: 4 }}>
            {courts.map((c) => (
              <button key={c.id} aria-pressed={court === c.id} onClick={() => { setCourt(c.id); setSel(null); }} className="courtcard">
                <span style={{ display: 'block', height: 72, borderRadius: 10, overflow: 'hidden' }}>
                  {c.photos?.length ? <img src={c.photos[0]} alt="" style={{ width: '100%', height: 72, objectFit: 'cover', display: 'block' }} /> : <CourtVisual court={c} height={72} label={false} />}
                </span>
                <b style={{ fontSize: 13 }}>{c.name}</b>
                <small style={{ color: 'var(--lime)', fontWeight: 700 }}>{rp(c.price_per_hour)}/jam</small>
                <small>{courtInfo(c)}</small>
              </button>
            ))}
          </div>
          {selectedCourt && (
            <div style={{ marginTop: 10 }}>
              <CourtGallery key={selectedCourt.id} court={selectedCourt} />
              <div className="mute small" style={{ marginTop: 6 }}>{selectedCourt.name} · {courtInfo(selectedCourt)}{selectedCourt.photos?.length ? ` · ${selectedCourt.photos.length} foto` : ''}</div>
            </div>
          )}
        </section>

        <section aria-labelledby="tgl"><h2 id="tgl" style={{ fontSize: 15 }}>Tanggal</h2>
          <div className="days" style={{ marginTop: 8 }}>
            {days.map((d, i) => { const p = dateParts(d); return <button key={d} aria-pressed={date === d} onClick={() => { setDate(d); setSel(null); }}><span>{i === 0 ? 'Hari ini' : p.dow}</span><b>{p.day}</b></button>; })}
          </div>
        </section>

        <section aria-labelledby="jam">
          <div className="row"><h2 id="jam" style={{ fontSize: 15 }}>Jam main · {varies ? `${rp(Math.min(...dayPrices))}–${rp(Math.max(...dayPrices))}` : rp(dayPrices[0] ?? selectedPrice)}/jam</h2><span className="mute" style={{ fontSize: 11 }}>Dicoret = tidak tersedia{promoHours.size ? ' · % = promo' : ''}</span></div>
          {!avail ? <div className="spin" /> : (
            <div className="slots" style={{ marginTop: 8 }}>
              {hours.map((h) => <button key={h} className={promoHours.has(h) && !blocked(h) ? 'promo' : undefined} disabled={blocked(h)} aria-pressed={!!sel && h >= sel.from && h <= sel.to} aria-label={`${h}.00 sampai ${h + 1}.00${promoHours.has(h) ? ', ada promo' : ''}`} onClick={() => tap(h)}>{h}.00{varies && <small>{Math.round(priceOf(h) / 1000)}rb</small>}</button>)}
            </div>
          )}
          <div className="glass" style={{ marginTop: 10, fontSize: 13, borderRadius: 12, padding: '10px 12px' }} aria-live="polite">
            {sel ? (
              <b style={{ color: 'var(--lime)' }}>{courtName} · {sel.from}.00–{sel.to + 1}.00 · {dur} jam · {discount > 0 && <s className="mute" style={{ fontWeight: 600 }}>{rp(sewa)}</s>} {rp(total)}{dur === 1 ? '. Ketuk jam lain sesudahnya untuk main lebih lama.' : ''}</b>
            ) : <span className="mute">Ketuk jam mulai.</span>}
            {sel && q?.promo && <div style={{ marginTop: 6, color: '#C8F9D9' }}>🏷️ {q.promo.title}: hemat <b>{rp(discount)}</b>{q.promo.code ? ` (kode ${q.promo.code})` : ''}</div>}
          </div>
          <div style={{ marginTop: 8 }}>
            {code ? (
              <div className="row small"><span>Kode <b>{code}</b> dipakai</span><button className="btn sm" onClick={() => { setCode(''); setCodeInput(''); }}>Hapus kode</button></div>
            ) : codeOpen ? (
              <form onSubmit={applyCode} style={{ display: 'flex', gap: 8 }}>
                <input className="codeinp" aria-label="Kode promo" value={codeInput} onChange={(e) => setCodeInput(e.target.value.toUpperCase())} placeholder="KODEPROMO" autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={20} />
                <button className="btn sm pri" disabled={!codeInput.trim()}>Pakai</button>
              </form>
            ) : (
              <button className="linkbtn" onClick={() => setCodeOpen(true)}>Punya kode promo?</button>
            )}
            {codeErr && <div className="err small" role="alert" style={{ marginTop: 6 }}>{codeErr}</div>}
          </div>
        </section>

        <section aria-labelledby="byr"><h2 id="byr" style={{ fontSize: 15 }}>Pembayaran</h2>
          <div className="seg" style={{ marginTop: 8 }}>
            <button aria-pressed={pay === 'dp'} onClick={() => setPay('dp')}>Uang muka 50%<small>Sisa bayar di lokasi</small></button>
            <button aria-pressed={pay === 'lunas'} onClick={() => setPay('lunas')}>Bayar lunas<small>Langsung beres</small></button>
          </div>
        </section>

        <Location venue={venue} />
        <Reviews venueId={venue.id} rating={rating} first={data.reviews} />
      </div>

      <div className="paybar gdark">
        <div style={{ flex: 1 }}>
          <div className="mute" style={{ fontSize: 11 }}>{sel ? `${dur} jam · ${pay === 'dp' ? 'DP sekarang' : 'bayar lunas'} + biaya layanan` : 'Pilih jam main dulu'}</div>
          <b style={{ fontSize: 19 }}>{sel ? rp(pay === 'dp' ? Math.round(total / 2) : total) : '—'}</b>{sel && discount > 0 && <span className="chip c-lime" style={{ marginLeft: 6, fontSize: 11 }}>hemat {rp(discount)}</span>}
        </div>
        <button className="btn pri" disabled={!sel || busy} onClick={book}>{busy ? 'Menahan slot…' : 'Lanjut bayar'}</button>
      </div>
    </>
  );
}

function Location({ venue }) {
  if (!venue.maps && !venue.address) return null;
  return (
    <section aria-labelledby="lok"><h2 id="lok" style={{ fontSize: 15, marginBottom: 8 }}>Lokasi</h2>
      {venue.maps?.embed && (
        <iframe title={`Peta lokasi ${venue.name}`} src={venue.maps.embed} loading="lazy"
          style={{ width: '100%', height: 200, border: 0, borderRadius: 14, background: 'rgba(255,255,255,.08)' }} />
      )}
      {venue.address && <p className="small" style={{ margin: '8px 0 0', display: 'flex', gap: 6, color: '#DCE7FF' }}>{Icon.pin}{venue.address}</p>}
      {venue.maps?.google && (
        <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
          {venue.maps.directions && <a className="btn sm pri" href={venue.maps.directions} target="_blank" rel="noreferrer">{Icon.nav}Rute ke sini</a>}
          <a className="btn sm" href={venue.maps.google} target="_blank" rel="noreferrer">Buka di Google Maps</a>
        </div>
      )}
    </section>
  );
}

function Reviews({ venueId, rating, first }) {
  const [list, setList] = useState(first);
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(rating.count > first.length);
  async function loadMore() {
    const next = page + 1;
    const r = await api(`/venues/${venueId}/reviews?page=${next}`);
    setList(next === 1 ? r.reviews : [...list, ...r.reviews]);
    setPage(next);
    setMore(r.reviews.length === 20);
  }
  const max = Math.max(1, ...Object.values(rating.breakdown));
  return (
    <section id="ulasan" aria-labelledby="ul"><h2 id="ul" style={{ fontSize: 15, marginBottom: 10 }}>Rating & ulasan</h2>
      {rating.count ? (
        <div style={{ display: 'flex', gap: 16, alignItems: 'center', marginBottom: 12 }}>
          <div style={{ textAlign: 'center', flex: 'none' }}>
            <b style={{ fontSize: 38, lineHeight: 1 }}>{String(rating.avg).replace('.', ',')}</b>
            <div><Stars value={rating.avg} /></div>
            <span className="mute small">{rating.count} ulasan</span>
          </div>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
            {[5, 4, 3, 2, 1].map((s) => (
              <div key={s} style={{ display: 'grid', gridTemplateColumns: '14px 1fr 24px', gap: 8, alignItems: 'center', fontSize: 12 }}>
                <span>{s}</span>
                <span style={{ height: 8, borderRadius: 4, background: 'rgba(255,255,255,.12)', overflow: 'hidden' }}><span style={{ display: 'block', height: '100%', width: `${(rating.breakdown[s] / max) * 100}%`, background: '#FACC15' }} /></span>
                <span className="mute">{rating.breakdown[s]}</span>
              </div>
            ))}
          </div>
        </div>
      ) : <p className="mute" style={{ margin: 0 }}>Belum ada ulasan. Main di sini dan jadi yang pertama mengulas.</p>}
      <div className="col" style={{ gap: 10 }}>
        {list.map((r) => (
          <div key={r.id} className="glass" style={{ borderRadius: 16, padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div className="row"><b style={{ fontSize: 14 }}>{r.author_name}</b><span className="mute small">{fmtDate(r.created_at)}</span></div>
            <Stars value={r.rating} size={12} />
            {r.comment && <span style={{ fontSize: 14, color: '#E6EEFF' }}>{r.comment}</span>}
            {r.reply && (
              <div style={{ marginTop: 4, padding: '8px 10px', borderRadius: 10, background: 'rgba(47,107,255,.18)', fontSize: 13 }}>
                <b>Balasan pengelola</b><div style={{ color: '#DCE7FF' }}>{r.reply}</div>
              </div>
            )}
          </div>
        ))}
      </div>
      {more && <button className="btn sm" style={{ marginTop: 10 }} onClick={loadMore}>Lihat semua ulasan</button>}
    </section>
  );
}
