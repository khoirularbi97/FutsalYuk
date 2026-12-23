import { Link } from 'react-router-dom';
import { useState } from 'react';
import { api } from '../../lib/api.js';
import { rp } from '../../lib/format.js';
import { Icon, Loadable, useLoad, useToast } from '../../components/ui.jsx';
import { CourtVisual } from '../../components/CourtVisual.jsx';

export default function MitraVenue() {
  const state = useLoad(() => api('/mitra/venue'), []);
  return <Loadable state={state}>{(d) => (d.venue ? <Edit data={d} reload={state.reload} /> : <Register reload={state.reload} />)}</Loadable>;
}

function Register({ reload }) {
  const toast = useToast();
  const [f, setF] = useState({ name: '', area: '', address: '', price_per_hour: 120000, courts: 'Lapangan 1, Lapangan 2' });
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function save(e) {
    e.preventDefault();
    try {
      await api('/mitra/venue', { method: 'POST', body: { ...f, price_per_hour: Number(f.price_per_hour), courts: f.courts.split(',').map((s) => s.trim()).filter(Boolean) } });
      toast('Venue tersimpan sebagai draf. Lengkapi lokasi & foto di sini, lalu unggah dokumen di menu Verifikasi.');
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


const SURFACES = ['Vinyl', 'Rumput sintetis', 'Interlock', 'Parket kayu', 'Semen'];
const inputStyle = { height: 40, borderRadius: 10, border: '1px solid rgba(255,255,255,.28)', background: 'rgba(255,255,255,.10)', padding: '0 10px', fontSize: 15, color: '#fff' };

/** Ambil koordinat dari link Google Maps (…/@-6.25,107.14,17z atau ?q=-6.25,107.14). */
function parseMapsLink(s) {
  const m = /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(s) || /[?&](?:q|query|destination|ll)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/.exec(s) || /^\s*(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)\s*$/.exec(s);
  return m ? { lat: m[1], lng: m[2] } : null;
}

function Edit({ data, reload }) {
  const { venue: v, courts, photos, storage, facility_options: FAC = [] } = data;
  const toast = useToast();
  const [p, setP] = useState({
    name: v.name, area: v.area, price_per_hour: v.price_per_hour, description: v.description || '', address: v.address || '', phone: v.phone || '',
    open_hour: v.open_hour, close_hour: v.close_hour,
  });
  const [fac, setFac] = useState(v.facilities || []);
  const [loc, setLoc] = useState({ lat: v.lat ?? '', lng: v.lng ?? '' });
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const setF = (k) => (e) => setP({ ...p, [k]: e.target.value });

  async function save(body, msg) {
    try { await api('/mitra/venue', { method: 'PATCH', body }); toast(msg); reload(); }
    catch (x) { toast(x.message); }
  }

  function useMyLocation() {
    if (!navigator.geolocation) return toast('Perangkat ini tidak mendukung lokasi.');
    navigator.geolocation.getCurrentPosition(
      (g) => setLoc({ lat: g.coords.latitude.toFixed(6), lng: g.coords.longitude.toFixed(6) }),
      () => toast('Izin lokasi ditolak. Tempel link Google Maps saja.'),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }
  function fromLink(val) {
    setLink(val);
    const c = parseMapsLink(val);
    if (c) { setLoc(c); toast('Titik lokasi terbaca dari link.'); }
  }
  const lat = Number(loc.lat), lng = Number(loc.lng);
  const hasLoc = loc.lat !== '' && loc.lng !== '' && Number.isFinite(lat) && Number.isFinite(lng);
  const embed = hasLoc ? `https://www.openstreetmap.org/export/embed.html?bbox=${lng - 0.006},${lat - 0.004},${lng + 0.006},${lat + 0.004}&layer=mapnik&marker=${lat},${lng}` : null;

  async function upload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) return toast('Maksimal 3 MB per foto.');
    setBusy(true);
    try { await api('/mitra/venue/photos/upload', { method: 'POST', raw: file }); toast('Foto diunggah.'); reload(); }
    catch (x) { toast(x.message); }
    finally { setBusy(false); e.target.value = ''; }
  }
  async function removePhoto(id) {
    try { await api(`/mitra/venue/photos/${id}`, { method: 'DELETE' }); toast('Foto dihapus.'); reload(); }
    catch (x) { toast(x.message); }
  }

  const hours = Array.from({ length: 25 }, (_, i) => i);
  return (
    <>
      <div className="dhead"><div><h1>{v.name}</h1><span className="mute" style={{ fontSize: 13 }}>Status: {v.status} · semua perubahan langsung tampil di aplikasi pemain</span></div></div>

      <div className="cols">
        <form className="panel glass" onSubmit={(e) => { e.preventDefault(); save({ ...p, price_per_hour: undefined, open_hour: Number(p.open_hour), close_hour: Number(p.close_hour) }, 'Profil venue disimpan.'); }}>
          <h2 style={{ fontSize: 17 }}>Profil & harga</h2>
          <label className="fld">Nama venue<input required minLength={3} maxLength={80} value={p.name} onChange={setF('name')} /></label>
          <label className="fld">Daerah / kecamatan<input required minLength={2} maxLength={60} value={p.area} onChange={setF('area')} placeholder="Misal: Cikarang Utara" /></label>
          <label className="fld">Deskripsi singkat<textarea value={p.description} onChange={setF('description')} maxLength={1000} rows={3} style={{ ...inputStyle, height: 'auto', padding: 10, font: 'inherit', fontSize: 15 }} placeholder="Ceritakan keunggulan venue-mu" /></label>
          <label className="fld">Alamat<input value={p.address} onChange={setF('address')} placeholder="Jl. …, Cikarang" /></label>
          <label className="fld">Nomor telepon/WhatsApp<input value={p.phone} onChange={setF('phone')} inputMode="tel" /></label>
          <div style={{ display: 'flex', gap: 10 }}>
            <label className="fld" style={{ flex: 1 }}>Jam buka<select value={p.open_hour} onChange={setF('open_hour')}>{hours.slice(0, 24).map((h) => <option key={h} value={h}>{h}.00</option>)}</select></label>
            <label className="fld" style={{ flex: 1 }}>Jam tutup<select value={p.close_hour} onChange={setF('close_hour')}>{hours.slice(1).map((h) => <option key={h} value={h}>{h}.00</option>)}</select></label>
          </div>
          <div className="kvs"><span>Harga sewa</span><Link to="/mitra/tarif" style={{ color: 'var(--lime)', fontWeight: 700 }}>Atur di Tarif sewa →</Link></div>
          <span className="note">Perubahan nama atau daerah diberitahukan ke admin FutsalYuk.</span>
          <button className="btn pri" style={{ alignSelf: 'flex-start' }}>Simpan profil</button>
        </form>

        <div className="panel glass">
          <div className="phd"><h2>Fasilitas</h2><span className="note">{fac.length} dipilih</span></div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {FAC.map((f) => {
              const on = fac.includes(f);
              return <button key={f} type="button" aria-pressed={on} className="btn sm" style={on ? { background: 'var(--blue)', borderColor: 'var(--blue2)' } : undefined}
                onClick={() => setFac(on ? fac.filter((x) => x !== f) : [...fac, f])}>{on ? '✓ ' : ''}{f}</button>;
            })}
          </div>
          <button className="btn pri" style={{ alignSelf: 'flex-start' }} onClick={() => save({ facilities: fac }, 'Fasilitas disimpan.')}>Simpan fasilitas</button>
        </div>
      </div>

      <div className="panel glass">
        <div className="phd"><h2>Lokasi di peta</h2>{v.maps?.google && <a className="btn sm" href={v.maps.google} target="_blank" rel="noreferrer">Lihat di Google Maps</a>}</div>
        <span className="mute" style={{ fontSize: 13 }}>Cara termudah: buka Google Maps, tekan lama titik venue, salin koordinat atau link-nya, lalu tempel di sini. Bisa juga pakai lokasi HP saat kamu sedang di venue.</span>
        <div className="cols">
          <div className="col">
            <label className="fld">Tempel link Google Maps atau koordinat<input value={link} onChange={(e) => fromLink(e.target.value)} placeholder="-6.2566, 107.1452 atau https://maps.google.com/…" /></label>
            <div style={{ display: 'flex', gap: 10 }}>
              <label className="fld" style={{ flex: 1 }}>Latitude<input value={loc.lat} onChange={(e) => setLoc({ ...loc, lat: e.target.value })} inputMode="decimal" /></label>
              <label className="fld" style={{ flex: 1 }}>Longitude<input value={loc.lng} onChange={(e) => setLoc({ ...loc, lng: e.target.value })} inputMode="decimal" /></label>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn sm" onClick={useMyLocation}>{Icon.locate}Pakai lokasi HP</button>
              <button type="button" className="btn sm pri" disabled={!hasLoc} onClick={() => save({ lat, lng }, 'Lokasi disimpan.')}>Simpan lokasi</button>
              {v.lat != null && <button type="button" className="btn sm red" onClick={() => { setLoc({ lat: '', lng: '' }); save({ lat: null, lng: null }, 'Lokasi dihapus.'); }}>Hapus titik</button>}
            </div>
          </div>
          <div>{embed ? <iframe title="Pratinjau lokasi" src={embed} loading="lazy" style={{ width: '100%', height: 220, border: 0, borderRadius: 14 }} /> : <div className="glass empty">Belum ada titik lokasi.</div>}</div>
        </div>
      </div>

      <Courts key={courts.map((c) => `${c.id}${c.name}${c.active}${c.photos?.length}`).join()} courts={courts} reload={reload} storage={storage} />

      <div className="panel glass">
        <div className="phd"><h2>Foto venue</h2>
          {storage ? <label className="btn sm">{busy ? 'Mengunggah…' : 'Tambah foto'}<input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={upload} disabled={busy} /></label> : <span className="note">Object storage belum diatur (S3_* di server).</span>}
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {photos.length ? photos.map((ph) => (
            <div key={ph.id} style={{ position: 'relative' }}>
              <img src={ph.url} alt="Foto venue" style={{ width: 160, height: 110, objectFit: 'cover', borderRadius: 12, display: 'block' }} />
              <button className="btn sm red" style={{ position: 'absolute', right: 6, bottom: 6, minHeight: 30, background: 'rgba(6,16,44,.8)' }} onClick={() => removePhoto(ph.id)}>Hapus</button>
            </div>
          )) : <span className="mute">Belum ada foto.</span>}
        </div>
      </div>
    </>
  );
}

function Courts({ courts, reload, storage }) {
  const toast = useToast();
  const [rows, setRows] = useState(courts);
  const [add, setAdd] = useState({ name: `Lapangan ${courts.length + 1}`, surface: 'Vinyl', size: '', indoor: true });
  const set = (id, k, val) => setRows(rows.map((c) => (c.id === id ? { ...c, [k]: val } : c)));
  async function saveCourt(c, extra) {
    try {
      await api(`/mitra/courts/${c.id}`, { method: 'PATCH', body: { name: c.name, surface: c.surface, size: c.size, indoor: c.indoor, ...extra } });
      toast(`${c.name} disimpan.`); reload();
    } catch (x) { toast(x.message); }
  }
  async function create(e) {
    e.preventDefault();
    try { await api('/mitra/courts', { method: 'POST', body: add }); toast(`${add.name} ditambahkan.`); reload(); }
    catch (x) { toast(x.message); }
  }
  return (
    <div className="panel glass">
      <div className="phd"><h2>Lapangan ({courts.filter((c) => c.active).length} aktif)</h2></div>
      <div className="col" style={{ gap: 10 }}>
        {rows.map((c) => (
          <div key={c.id} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', border: '1px solid rgba(255,255,255,.16)', borderRadius: 12, padding: 10, opacity: c.active ? 1 : 0.6 }}>
            <input aria-label="Nama lapangan" value={c.name} onChange={(e) => set(c.id, 'name', e.target.value)} style={{ ...inputStyle, width: 150 }} />
            <select aria-label="Permukaan" value={c.surface || ''} onChange={(e) => set(c.id, 'surface', e.target.value)} style={inputStyle}>
              <option value="">Permukaan…</option>{SURFACES.map((s) => <option key={s}>{s}</option>)}
            </select>
            <input aria-label="Ukuran" value={c.size || ''} onChange={(e) => set(c.id, 'size', e.target.value)} placeholder="Ukuran, mis. 25 x 15 m" style={{ ...inputStyle, width: 170 }} />
            <select aria-label="Indoor atau outdoor" value={c.indoor ? 'in' : 'out'} onChange={(e) => set(c.id, 'indoor', e.target.value === 'in')} style={inputStyle}>
              <option value="in">Indoor</option><option value="out">Outdoor</option>
            </select>
            <span className={`chip ${c.active ? 'c-ok' : 'c-mute'}`}>{c.active ? 'Aktif' : 'Nonaktif'}</span>
            <div style={{ display: 'flex', gap: 6, marginLeft: 'auto' }}>
              <button className="btn sm pri" onClick={() => saveCourt(c)}>Simpan</button>
              <button className="btn sm" onClick={() => saveCourt(c, { active: !c.active })}>{c.active ? 'Nonaktifkan' : 'Aktifkan'}</button>
            </div>
            <CourtPhotos court={c} reload={reload} storage={storage} />
          </div>
        ))}
      </div>
      <form onSubmit={create} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'flex-end', borderTop: '1px solid rgba(255,255,255,.12)', paddingTop: 12 }}>
        <label className="fld">Lapangan baru<input value={add.name} onChange={(e) => setAdd({ ...add, name: e.target.value })} style={{ width: 150 }} /></label>
        <label className="fld">Permukaan<select value={add.surface} onChange={(e) => setAdd({ ...add, surface: e.target.value })}>{SURFACES.map((s) => <option key={s}>{s}</option>)}</select></label>
        <label className="fld">Ukuran<input value={add.size} onChange={(e) => setAdd({ ...add, size: e.target.value })} placeholder="25 x 15 m" style={{ width: 130 }} /></label>
        <label className="fld">Jenis<select value={add.indoor ? 'in' : 'out'} onChange={(e) => setAdd({ ...add, indoor: e.target.value === 'in' })}><option value="in">Indoor</option><option value="out">Outdoor</option></select></label>
        <button className="btn pri">Tambah lapangan</button>
      </form>
    </div>
  );
}

/** Foto per lapangan: pemain melihatnya saat memilih lapangan. */
function CourtPhotos({ court, reload, storage }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const photos = court.photos || [];
  async function upload(e) {
    const files = [...(e.target.files || [])];
    e.target.value = '';
    if (!files.length) return;
    if (photos.length + files.length > 6) return toast('Maksimal 6 foto per lapangan.');
    setBusy(true);
    try {
      for (const f of files) {
        if (f.size > 3 * 1024 * 1024) { toast(`${f.name} lebih dari 3 MB, dilewati.`); continue; }
        await api(`/mitra/courts/${court.id}/photos/upload`, { method: 'POST', raw: f });
      }
      toast(`Foto ${court.name} diunggah.`);
      reload();
    } catch (x) { toast(x.message); setBusy(false); }
  }
  async function remove(pid) {
    try { await api(`/mitra/courts/${court.id}/photos/${pid}`, { method: 'DELETE' }); toast('Foto dihapus.'); reload(); }
    catch (x) { toast(x.message); }
  }
  return (
    <div style={{ flexBasis: '100%', display: 'flex', gap: 8, alignItems: 'center', overflowX: 'auto', paddingTop: 4 }}>
      {photos.length ? photos.map((p) => (
        <div key={p.id} style={{ position: 'relative', flex: 'none' }}>
          <img src={p.url} alt={`Foto ${court.name}`} style={{ width: 120, height: 80, objectFit: 'cover', borderRadius: 10, display: 'block' }} />
          <button className="btn sm red" aria-label="Hapus foto" style={{ position: 'absolute', right: 4, bottom: 4, minHeight: 26, padding: '0 8px', fontSize: 11, background: 'rgba(6,16,44,.85)' }} onClick={() => remove(p.id)}>Hapus</button>
        </div>
      )) : (
        <div style={{ width: 120, flex: 'none' }} title="Yang dilihat pemain bila belum ada foto"><CourtVisual court={court} height={80} label={false} /></div>
      )}
      {storage ? (
        <label className="btn sm" style={{ flex: 'none' }}>{busy ? 'Mengunggah…' : photos.length ? 'Tambah foto' : 'Unggah foto lapangan'}
          <input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={upload} disabled={busy} />
        </label>
      ) : <span className="note">Atur object storage (S3_*) untuk mengunggah foto.</span>}
      <span className="note" style={{ flex: 'none' }}>{photos.length}/6 · tampak lantai, gawang, dan suasana</span>
    </div>
  );
}
