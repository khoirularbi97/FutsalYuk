import { useState } from 'react';
import { api } from '../lib/api.js';
import { rp } from '../lib/format.js';
import { Loadable, Modal, useLoad, useToast } from '../components/ui.jsx';

const DAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const EMPTY = { title: '', kind: 'percent', value: 20, max_discount: '', min_hours: 1, days: [], start_hour: '', end_hour: '', valid_from: '', valid_until: '', quota: '', per_user: '', new_users_only: false, code: '', active: true };
const PRESETS = [
  { label: 'Jam sepi', v: { title: 'Jam sepi hemat', kind: 'percent', value: 20, max_discount: 50000, days: [1, 2, 3, 4, 5], start_hour: 8, end_hour: 15 } },
  { label: 'Main 2 jam', v: { title: 'Main 2 jam lebih hemat', kind: 'amount', value: 25000, min_hours: 2, code: 'MAIN2JAM', per_user: 3 } },
  { label: 'Pemain baru', v: { title: 'Booking pertama', kind: 'amount', value: 20000, new_users_only: true, code: 'BARU20', per_user: 1 } },
];

/**
 * Kelola promo. base = '/mitra/promos' (ditanggung venue) atau '/admin/promos' (ditanggung platform).
 */
export default function Promos({ base, platform = false }) {
  const toast = useToast();
  const state = useLoad(() => api(base), [base]);
  const [edit, setEdit] = useState(null);

  async function toggle(p) {
    try { await api(`${base}/${p.id}`, { method: 'PATCH', body: { active: !p.active } }); toast(p.active ? 'Promo dihentikan.' : 'Promo diaktifkan.'); state.reload(); }
    catch (e) { toast(e.message); }
  }
  async function remove(p) {
    try { const r = await api(`${base}/${p.id}`, { method: 'DELETE' }); toast(r.deactivated ? 'Promo sudah pernah dipakai, jadi dinonaktifkan (riwayat tetap ada).' : 'Promo dihapus.'); state.reload(); }
    catch (e) { toast(e.message); }
  }

  return (
    <>
      <div className="dhead">
        <div><h1>{platform ? 'Promo platform' : 'Promo venue'}</h1><span className="mute" style={{ fontSize: 13 }}>{platform ? 'Potongan ditanggung FutsalYuk dari biaya layanan. Mitra tetap menerima harga penuh.' : 'Potongan ditanggung venue. Pemain membayar harga setelah diskon.'}</span></div>
        <button className="btn pri" onClick={() => setEdit({ ...EMPTY })}>+ Promo baru</button>
      </div>
      <Loadable state={state}>{(d) => (
        d.promos.length ? (
          <div className="promogrid">
            {d.promos.map((p) => (
              <div key={p.id} className={`panel glass promocard ${p.active ? '' : 'off'}`}>
                <div className="row" style={{ alignItems: 'flex-start' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
                    <span className="ptag" style={{ alignSelf: 'flex-start' }}>{p.label}{p.max_discount && p.kind === 'percent' ? ` maks. ${rp(p.max_discount)}` : ''}</span>
                    <b style={{ fontSize: 16 }}>{p.title}</b>
                  </div>
                  <span className={`chip ${p.active ? 'c-ok' : 'c-mute'}`}>{p.active ? 'Aktif' : 'Berhenti'}</span>
                </div>
                <div className="small" style={{ color: '#DCE7FF' }}>{p.code ? <>Kode <b className="codechip">{p.code}</b></> : 'Otomatis, tanpa kode'}{platform && <> · {p.venue_name || 'semua venue'}</>}</div>
                {p.rules && <div className="mute small">{p.rules}</div>}
                <div className="pstats">
                  <div><b>{p.used}</b><span>dipakai{p.quota ? ` / ${p.quota}` : ''}</span></div>
                  <div><b>{rp(p.total_discount)}</b><span>total potongan</span></div>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button className="btn sm" onClick={() => setEdit({ ...EMPTY, ...p, days: p.days || [], max_discount: p.max_discount ?? '', start_hour: p.start_hour ?? '', end_hour: p.end_hour ?? '', valid_from: p.valid_from || '', valid_until: p.valid_until || '', quota: p.quota ?? '', per_user: p.per_user ?? '', code: p.code || '' })}>Ubah</button>
                  <button className="btn sm" onClick={() => toggle(p)}>{p.active ? 'Hentikan' : 'Aktifkan'}</button>
                  {!platform && <button className="btn sm red" onClick={() => remove(p)}>Hapus</button>}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="panel glass" style={{ alignItems: 'flex-start' }}>
            <b>Belum ada promo.</b>
            <span className="mute small">Contoh ide: diskon jam sepi supaya lapangan pagi–siang terisi, potongan untuk main 2 jam, atau kode khusus pemain baru.</span>
            <button className="btn pri" onClick={() => setEdit({ ...EMPTY, ...PRESETS[0].v })}>Buat promo jam sepi</button>
          </div>
        )
      )}</Loadable>
      {edit && <PromoForm base={base} platform={platform} init={edit} onClose={() => setEdit(null)} onDone={(m) => { setEdit(null); toast(m); state.reload(); }} />}
    </>
  );
}

function PromoForm({ base, platform, init, onClose, onDone }) {
  const [f, setF] = useState(init);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [useCode, setUseCode] = useState(Boolean(init.code));
  const [useHours, setUseHours] = useState(init.start_hour !== '' && init.start_hour != null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const n = (v) => (v === '' || v == null ? null : Number(v));
  const hours = Array.from({ length: 25 }, (_, i) => i);

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setErr('');
    const body = {
      title: f.title, kind: f.kind, value: Number(f.value), max_discount: f.kind === 'percent' ? n(f.max_discount) : null,
      min_hours: Number(f.min_hours) || 1, days: f.days, start_hour: useHours ? n(f.start_hour) : null, end_hour: useHours ? n(f.end_hour) : null,
      valid_from: f.valid_from || null, valid_until: f.valid_until || null, quota: n(f.quota), per_user: n(f.per_user),
      new_users_only: Boolean(f.new_users_only), code: useCode ? f.code : '', active: f.active !== false,
    };
    try {
      await api(f.id ? `${base}/${f.id}` : base, { method: f.id ? 'PATCH' : 'POST', body });
      onDone(f.id ? 'Promo disimpan.' : 'Promo dibuat dan langsung aktif.');
    } catch (x) { setErr(x.message); setBusy(false); }
  }

  const example = (() => {
    const v = Number(f.value) || 0;
    const price = 120000 * Math.max(1, Number(f.min_hours) || 1);
    let d = f.kind === 'percent' ? Math.floor(price * v / 100) : v;
    if (f.kind === 'percent' && f.max_discount) d = Math.min(d, Number(f.max_discount));
    d = Math.min(d, price);
    return `Contoh: main ${Math.max(1, Number(f.min_hours) || 1)} jam ${rp(price)} → bayar ${rp(price - d)} (hemat ${rp(d)})`;
  })();

  return (
    <Modal onClose={onClose} label={f.id ? 'Ubah promo' : 'Promo baru'}>
      <form onSubmit={submit} className="col" style={{ gap: 12 }}>
        <h2 style={{ fontSize: 20 }}>{f.id ? 'Ubah promo' : 'Promo baru'}</h2>
        {!f.id && (
          <div className="chips" style={{ flexWrap: 'wrap' }}>
            {PRESETS.map((p) => <button key={p.label} type="button" onClick={() => { setF({ ...EMPTY, ...p.v }); setUseCode(Boolean(p.v.code)); setUseHours(p.v.start_hour != null); }}>{p.label}</button>)}
          </div>
        )}
        <label className="fld">Judul promo<input required minLength={3} maxLength={60} value={f.title} onChange={set('title')} placeholder="Misal: Jam sepi hemat" /></label>
        <div className="seg" role="radiogroup" aria-label="Jenis potongan">
          <button type="button" role="radio" aria-checked={f.kind === 'percent'} aria-pressed={f.kind === 'percent'} onClick={() => setF({ ...f, kind: 'percent', value: Math.min(Number(f.value) || 20, 90) })} style={{ alignItems: 'center' }}>Persen (%)</button>
          <button type="button" role="radio" aria-checked={f.kind === 'amount'} aria-pressed={f.kind === 'amount'} onClick={() => setF({ ...f, kind: 'amount', value: Number(f.value) > 100 ? f.value : 20000 })} style={{ alignItems: 'center' }}>Nominal (Rp)</button>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <label className="fld" style={{ flex: 1 }}>{f.kind === 'percent' ? 'Diskon (%)' : 'Potongan (Rp)'}<input type="number" required min={f.kind === 'percent' ? 1 : 500} max={f.kind === 'percent' ? 90 : 5000000} step={f.kind === 'percent' ? 1 : 500} value={f.value} onChange={set('value')} /></label>
          {f.kind === 'percent' && <label className="fld" style={{ flex: 1 }}>Maks. potongan (Rp)<input type="number" min={500} step={500} value={f.max_discount} onChange={set('max_discount')} placeholder="Tanpa batas" /></label>}
        </div>
        <span className="note">{example}</span>

        <fieldset className="pfs"><legend>Kapan berlaku</legend>
          <div className="daypick" role="group" aria-label="Hari berlaku">
            {DAYS.map((d, i) => { const on = f.days.includes(i); return <button key={d} type="button" aria-pressed={on} onClick={() => setF({ ...f, days: on ? f.days.filter((x) => x !== i) : [...f.days, i].sort() })}>{d}</button>; })}
          </div>
          <span className="mute small">{f.days.length ? '' : 'Tidak ada hari dipilih = setiap hari'}</span>
          <label className="check"><input type="checkbox" checked={useHours} onChange={(e) => setUseHours(e.target.checked)} /> Hanya jam tertentu</label>
          {useHours && (
            <div style={{ display: 'flex', gap: 10 }}>
              <label className="fld" style={{ flex: 1 }}>Dari jam<select required value={f.start_hour} onChange={set('start_hour')}><option value="">—</option>{hours.slice(0, 24).map((h) => <option key={h} value={h}>{h}.00</option>)}</select></label>
              <label className="fld" style={{ flex: 1 }}>Sampai jam<select required value={f.end_hour} onChange={set('end_hour')}><option value="">—</option>{hours.slice(1).map((h) => <option key={h} value={h}>{h}.00</option>)}</select></label>
            </div>
          )}
          <div style={{ display: 'flex', gap: 10 }}>
            <label className="fld" style={{ flex: 1 }}>Mulai tanggal<input type="date" value={f.valid_from} onChange={set('valid_from')} /></label>
            <label className="fld" style={{ flex: 1 }}>Sampai tanggal<input type="date" value={f.valid_until} onChange={set('valid_until')} /></label>
          </div>
          <label className="fld">Minimal durasi main<select value={f.min_hours} onChange={set('min_hours')}>{[1, 2, 3, 4].map((h) => <option key={h} value={h}>{h} jam</option>)}</select></label>
        </fieldset>

        <fieldset className="pfs"><legend>Cara pakai & batas</legend>
          <label className="check"><input type="checkbox" checked={useCode} onChange={(e) => setUseCode(e.target.checked)} /> Pakai kode voucher (kalau tidak, potongan otomatis)</label>
          {useCode && <label className="fld">Kode<input required value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })} maxLength={20} placeholder="MISAL: GARUDAPAGI" style={{ letterSpacing: 1, fontWeight: 700 }} /></label>}
          <div style={{ display: 'flex', gap: 10 }}>
            <label className="fld" style={{ flex: 1 }}>Kuota total<input type="number" min={1} value={f.quota} onChange={set('quota')} placeholder="Tanpa batas" /></label>
            <label className="fld" style={{ flex: 1 }}>Per pemain<input type="number" min={1} max={100} value={f.per_user} onChange={set('per_user')} placeholder="Tanpa batas" /></label>
          </div>
          <label className="check"><input type="checkbox" checked={Boolean(f.new_users_only)} onChange={set('new_users_only')} /> Khusus booking pertama (pemain baru)</label>
        </fieldset>
        <span className="note">{platform ? 'Promo platform berlaku untuk booking lewat aplikasi di semua venue.' : 'Promo hanya berlaku untuk booking lewat aplikasi, tidak untuk walk-in. Satu booking hanya bisa memakai satu promo.'}</span>
        {err && <span className="err" role="alert">{err}</span>}
        <div style={{ display: 'flex', gap: 8 }}><button type="button" className="btn" style={{ flex: 1 }} onClick={onClose}>Batal</button><button className="btn pri" style={{ flex: 1 }} disabled={busy}>{f.id ? 'Simpan' : 'Buat promo'}</button></div>
      </form>
    </Modal>
  );
}
