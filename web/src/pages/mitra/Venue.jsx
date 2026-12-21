import { useState } from 'react';
import { api } from '../../lib/api.js';
import { rp } from '../../lib/format.js';
import { Loadable, useLoad, useToast } from '../../components/ui.jsx';

export default function MitraVenue() {
  const state = useLoad(() => api('/mitra/venue'), []);
  return <Loadable state={state}>{(d) => (d.venue ? <Edit data={d} reload={state.reload} /> : <Register reload={state.reload} />)}</Loadable>;
}

function Register({ reload }) {
  const toast = useToast();
  const [f, setF] = useState({ name: '', area: '', address: '', price_per_hour: 120000, courts: 'A, B' });
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function save(e) {
    e.preventDefault();
    try {
      await api('/mitra/venue', { method: 'POST', body: { ...f, price_per_hour: Number(f.price_per_hour), courts: f.courts.split(',').map((s) => s.trim()).filter(Boolean) } });
      toast('Venue terdaftar. Menunggu verifikasi admin.');
      reload();
    } catch (x) { setErr(x.message); }
  }
  return (
    <>
      <div className="dhead"><h1>Daftarkan venue</h1></div>
      <form className="panel glass" onSubmit={save} style={{ maxWidth: 560 }}>
        <label className="fld">Nama venue<input required value={f.name} onChange={set('name')} /></label>
        <label className="fld">Daerah<input required value={f.area} onChange={set('area')} placeholder="Misal: Cikarang Utara" /></label>
        <label className="fld">Alamat<input value={f.address} onChange={set('address')} /></label>
        <label className="fld">Harga per jam (Rp)<input required type="number" min="10000" step="5000" inputMode="numeric" value={f.price_per_hour} onChange={set('price_per_hour')} /></label>
        <label className="fld">Nama lapangan (pisahkan dengan koma)<input value={f.courts} onChange={set('courts')} /></label>
        {err && <span className="err" role="alert">{err}</span>}
        <button className="btn pri" style={{ alignSelf: 'flex-start' }}>Kirim untuk verifikasi</button>
      </form>
    </>
  );
}

function Edit({ data, reload }) {
  const { venue: v, courts, photos, storage } = data;
  const toast = useToast();
  const [price, setPrice] = useState(v.price_per_hour);
  const [busy, setBusy] = useState(false);

  async function savePrice(e) {
    e.preventDefault();
    try {
      await api('/mitra/venue', { method: 'PATCH', body: { price_per_hour: Number(price) } });
      toast(`Harga disimpan: ${rp(price)}/jam`);
      reload();
    } catch (x) { toast(x.message); }
  }

  async function removePhoto(id) {
    try { await api(`/mitra/venue/photos/${id}`, { method: 'DELETE' }); toast('Foto dihapus.'); reload(); }
    catch (x) { toast(x.message); }
  }

  async function upload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) return toast('Maksimal 3 MB per foto.');
    setBusy(true);
    try {
      await api('/mitra/venue/photos/upload', { method: 'POST', raw: file });
      toast('Foto diunggah.');
      reload();
    } catch (x) { toast(x.message); }
    finally { setBusy(false); e.target.value = ''; }
  }

  return (
    <>
      <div className="dhead"><h1>Lapangan & harga</h1></div>
      <div className="cols">
        <form className="panel glass" onSubmit={savePrice}>
          <h2 style={{ fontSize: 17 }}>Harga sewa per jam</h2>
          <label className="fld">Harga (Rp)<input type="number" min="10000" step="5000" inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} /></label>
          <span className="mute" style={{ fontSize: 13 }}>Harga baru berlaku untuk booking berikutnya. Booking yang sudah ada tetap memakai harga lama.</span>
          <button className="btn pri" style={{ alignSelf: 'flex-start' }}>Simpan harga</button>
        </form>
        <div className="panel glass">
          <h2 style={{ fontSize: 17 }}>Lapangan</h2>
          {courts.map((c) => (
            <div key={c.id} className="row" style={{ border: '1px solid rgba(255,255,255,.16)', borderRadius: 12, padding: 12 }}>
              <div><b>Lapangan {c.name}</b><div className="mute small">{c.surface || 'Indoor'}</div></div>
              <span className={`chip ${c.active ? 'c-ok' : 'c-mute'}`}>{c.active ? 'Aktif' : 'Nonaktif'}</span>
            </div>
          ))}
          <span className="mute" style={{ fontSize: 13 }}>Jam buka {v.open_hour}.00–{v.close_hour}.00 · status venue: {v.status}</span>
        </div>
      </div>
      <div className="panel glass">
        <div className="phd"><h2>Foto venue</h2>
          {storage ? <label className="btn sm">{busy ? 'Mengunggah…' : 'Tambah foto'}<input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={upload} disabled={busy} /></label> : <span className="note">Object storage belum diatur (S3_* di server).</span>}
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {photos.length ? photos.map((p) => (
            <div key={p.id} style={{ position: 'relative' }}>
              <img src={p.url} alt="Foto venue" style={{ width: 160, height: 110, objectFit: 'cover', borderRadius: 12, display: 'block' }} />
              <button className="btn sm red" style={{ position: 'absolute', right: 6, bottom: 6, minHeight: 30, background: 'rgba(6,16,44,.8)' }} onClick={() => removePhoto(p.id)}>Hapus</button>
            </div>
          )) : <span className="mute">Belum ada foto.</span>}
        </div>
      </div>
    </>
  );
}
