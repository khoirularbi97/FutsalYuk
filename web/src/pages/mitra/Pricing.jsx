import { ProUpsell } from '../../components/ProGate.jsx';
import { useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { rp } from '../../lib/format.js';
import { Loadable, Modal, useLoad, useToast } from '../../components/ui.jsx';

const DAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const k = (n) => (n >= 1000 ? `${Math.round(n / 1000)}rb` : String(n));

/** Pengaturan tarif: harga dasar venue & per lapangan, aturan harga per hari/jam, pratinjau mingguan. */
export default function MitraPricing() {
  const toast = useToast();
  const state = useLoad(() => api('/mitra/pricing'), []);
  const [edit, setEdit] = useState(null);
  const [ver, setVer] = useState(0); // memicu muat ulang pratinjau
  const refresh = () => { state.reload(); setVer((x) => x + 1); };

  async function del(r) {
    try { await api(`/mitra/pricing/rules/${r.id}`, { method: 'DELETE' }); toast(`Aturan "${r.name}" dihapus.`); refresh(); }
    catch (e) { toast(e.message); }
  }

  return (
    <>
      <div className="dhead"><div><h1>Tarif sewa</h1><span className="mute" style={{ fontSize: 13 }}>Harga baru berlaku untuk booking berikutnya, termasuk walk-in. Booking yang sudah dibuat tidak berubah.</span></div></div>
      <Loadable state={state}>{(d) => (
        <>
          <div className="cols">
            <BasePrices d={d} onSaved={() => { toast('Harga dasar disimpan.'); refresh(); }} />
            <div className="panel glass">
              <div className="phd"><h2>Aturan harga {!d.pro && <span className="probadge" style={{ verticalAlign: 'middle' }}>PRO</span>}</h2><button className="btn sm pri" disabled={!d.pro} onClick={() => setEdit({ name: '', court_id: '', days: [], start_hour: 18, end_hour: Math.min(24, d.close_hour), price: d.price_per_hour + 20000 })}>+ Aturan</button></div>
              {!d.pro && <ProUpsell feature="Aturan tarif" compact note={d.rules.length ? 'Aturan di bawah sedang dijeda: semua jam memakai harga dasar sampai Pro aktif lagi.' : 'Atur harga malam, akhir pekan, atau jam ramai yang berbeda.'} />}
              <span className="mute small">Untuk jam ramai, malam, atau akhir pekan. Aturan khusus satu lapangan menimpa aturan "semua lapangan". Jam di luar aturan memakai harga dasar.</span>
              {d.rules.length ? (
                <div className="col" style={{ gap: 8 }}>
                  {d.rules.map((r) => (
                    <div key={r.id} className="rulerow">
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <b>{r.name}</b>
                        <div className="mute small">{r.label} · {r.court_name || 'Semua lapangan'}</div>
                      </div>
                      <b className="rprice">{rp(r.price)}<span className="mute small">/jam</span></b>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button className="btn sm" disabled={!d.pro} onClick={() => setEdit({ ...r, court_id: r.court_id ?? '', days: r.days || [] })}>Ubah</button>
                        <button className="btn sm red" aria-label={`Hapus aturan ${r.name}`} onClick={() => del(r)}>Hapus</button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : <div className="empty glass">Belum ada aturan. Semua jam memakai harga dasar.</div>}
            </div>
          </div>
          <WeekPreview courts={d.courts} ver={ver} />
          {edit && <RuleForm init={edit} d={d} onClose={() => setEdit(null)} onDone={(m) => { setEdit(null); toast(m); refresh(); }} />}
        </>
      )}</Loadable>
    </>
  );
}

function BasePrices({ d, onSaved }) {
  const [base, setBase] = useState(d.price_per_hour);
  const [own, setOwn] = useState(Object.fromEntries(d.courts.map((c) => [c.id, c.price_per_hour ?? ''])));
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function save(e) {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      await api('/mitra/pricing/base', { method: 'PUT', body: { price_per_hour: Number(base), courts: d.courts.map((c) => ({ id: c.id, price_per_hour: own[c.id] === '' ? null : Number(own[c.id]) })) } });
      onSaved();
    } catch (x) { setErr(x.message); }
    finally { setBusy(false); }
  }
  return (
    <form className="panel glass" onSubmit={save}>
      <h2 style={{ fontSize: 17 }}>Harga dasar</h2>
      <label className="fld">Harga per jam semua lapangan (Rp)<input type="number" required min={10000} step={1000} inputMode="numeric" value={base} onChange={(e) => setBase(e.target.value)} /></label>
      <span className="mute small">Harga khusus per lapangan (kosongkan kalau ikut harga dasar):</span>
      <div className="col" style={{ gap: 8 }}>
        {d.courts.map((c) => (
          <label key={c.id} className="courtprice">
            <span>{c.name}</span>
            <input type="number" min={10000} step={1000} inputMode="numeric" value={own[c.id]} placeholder={`${Number(base || 0).toLocaleString('id-ID')} (dasar)`} onChange={(e) => setOwn({ ...own, [c.id]: e.target.value })} aria-label={`Harga ${c.name}`} />
          </label>
        ))}
      </div>
      {err && <span className="err" role="alert">{err}</span>}
      <button className="btn pri" style={{ alignSelf: 'flex-start' }} disabled={busy}>Simpan harga dasar</button>
    </form>
  );
}

const PRESETS = (d) => [
  { label: 'Malam', v: { name: 'Malam', days: [], start_hour: 18, end_hour: d.close_hour, price: d.price_per_hour + 30000 } },
  { label: 'Akhir pekan', v: { name: 'Akhir pekan', days: [0, 6], start_hour: d.open_hour, end_hour: d.close_hour, price: d.price_per_hour + 20000 } },
  { label: 'Pagi hemat', v: { name: 'Pagi hemat', days: [1, 2, 3, 4, 5], start_hour: d.open_hour, end_hour: 12, price: Math.max(10000, d.price_per_hour - 20000) } },
];

function RuleForm({ init, d, onClose, onDone }) {
  const [f, setF] = useState(init);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const hours = Array.from({ length: 25 }, (_, i) => i);
  const set = (key) => (e) => setF({ ...f, [key]: e.target.value });
  async function submit(e) {
    e.preventDefault();
    setBusy(true); setErr('');
    const body = { name: f.name, court_id: f.court_id === '' ? null : Number(f.court_id), days: f.days, start_hour: Number(f.start_hour), end_hour: Number(f.end_hour), price: Number(f.price) };
    try {
      await api(f.id ? `/mitra/pricing/rules/${f.id}` : '/mitra/pricing/rules', { method: f.id ? 'PATCH' : 'POST', body });
      onDone(f.id ? 'Aturan disimpan.' : `Aturan "${f.name}" ditambahkan.`);
    } catch (x) { setErr(x.message); setBusy(false); }
  }
  return (
    <Modal onClose={onClose} label={f.id ? 'Ubah aturan harga' : 'Aturan harga baru'}>
      <form onSubmit={submit} className="col" style={{ gap: 12 }}>
        <h2 style={{ fontSize: 20 }}>{f.id ? 'Ubah aturan harga' : 'Aturan harga baru'}</h2>
        {!f.id && <div className="chips" style={{ flexWrap: 'wrap' }}>{PRESETS(d).map((p) => <button key={p.label} type="button" onClick={() => setF({ ...f, ...p.v })}>{p.label}</button>)}</div>}
        <label className="fld">Nama aturan<input required minLength={2} maxLength={40} value={f.name} onChange={set('name')} placeholder="Misal: Malam, Akhir pekan" /></label>
        <label className="fld">Berlaku untuk<select value={f.court_id} onChange={set('court_id')}><option value="">Semua lapangan</option>{d.courts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <div>
          <div className="daypick" role="group" aria-label="Hari berlaku">
            {DAYS.map((x, i) => { const on = f.days.includes(i); return <button key={x} type="button" aria-pressed={on} onClick={() => setF({ ...f, days: on ? f.days.filter((y) => y !== i) : [...f.days, i].sort() })}>{x}</button>; })}
          </div>
          <span className="mute small">{f.days.length ? '' : 'Tidak ada hari dipilih = setiap hari'}</span>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <label className="fld" style={{ flex: 1 }}>Dari jam<select value={f.start_hour} onChange={set('start_hour')}>{hours.slice(0, 24).map((h) => <option key={h} value={h}>{h}.00</option>)}</select></label>
          <label className="fld" style={{ flex: 1 }}>Sampai jam<select value={f.end_hour} onChange={set('end_hour')}>{hours.slice(1).map((h) => <option key={h} value={h}>{h}.00</option>)}</select></label>
        </div>
        <label className="fld">Harga per jam (Rp)<input type="number" required min={10000} step={1000} inputMode="numeric" value={f.price} onChange={set('price')} /></label>
        <span className="note">Contoh: main 2 jam di rentang ini = {rp(Number(f.price || 0) * 2)}.</span>
        {err && <span className="err" role="alert">{err}</span>}
        <div style={{ display: 'flex', gap: 8 }}><button type="button" className="btn" style={{ flex: 1 }} onClick={onClose}>Batal</button><button className="btn pri" style={{ flex: 1 }} disabled={busy}>{f.id ? 'Simpan' : 'Tambah aturan'}</button></div>
      </form>
    </Modal>
  );
}

/** Tabel jam × hari untuk satu lapangan, warna menunjukkan murah/mahal. */
function WeekPreview({ courts, ver }) {
  const [court, setCourt] = useState(courts[0]?.id);
  const [w, setW] = useState(null);
  useEffect(() => {
    if (!court) return undefined;
    let live = true;
    api(`/mitra/pricing/week?court_id=${court}`).then((x) => live && setW(x)).catch(() => {});
    return () => { live = false; };
  }, [court, ver]);
  if (!courts.length) return null;
  const hours = w ? Array.from({ length: w.close_hour - w.open_hour }, (_, i) => w.open_hour + i) : [];
  const all = w ? w.days.flatMap((d) => Object.values(d)) : [];
  const lo = Math.min(...all), hi = Math.max(...all);
  const tone = (p) => (hi === lo ? 0 : (p - lo) / (hi - lo));
  return (
    <div className="panel glass">
      <div className="phd"><h2>Pratinjau harga seminggu</h2>
        <select className="sel" value={court} onChange={(e) => setCourt(Number(e.target.value))} aria-label="Pilih lapangan">{courts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      </div>
      {!w ? <div className="spin" /> : (
        <>
          <div className="mute small">Warna lebih hangat = lebih mahal. {lo === hi ? `Semua jam ${rp(lo)}.` : `${rp(lo)} – ${rp(hi)} per jam.`}</div>
          <div className="tbox scroll">
            <table className="weekgrid">
              <thead><tr><th>Jam</th>{DAYS.map((x) => <th key={x}>{x}</th>)}</tr></thead>
              <tbody>
                {hours.map((h) => (
                  <tr key={h}><th>{h}.00</th>{w.days.map((d, i) => { const p = d[h]; const t = tone(p); return <td key={i} style={{ background: `rgba(${Math.round(47 + 208 * t)},${Math.round(107 + 0 * t)},${Math.round(255 - 194 * t)},${0.18 + 0.32 * t})` }} title={rp(p)}>{k(p)}</td>; })}</tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
