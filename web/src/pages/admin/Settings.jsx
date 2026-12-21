import { useEffect, useState } from 'react';
import { API_URL, api } from '../../lib/api.js';
import { rp } from '../../lib/format.js';
import { Loadable, useLoad, useToast } from '../../components/ui.jsx';

export default function AdminSettings() {
  const state = useLoad(() => api('/admin/settings'), []);
  const toast = useToast();
  const [fee, setFee] = useState('');
  useEffect(() => { if (state.data) setFee(state.data.service_fee); }, [state.data]);
  async function save(e) {
    e.preventDefault();
    try {
      const r = await api('/admin/settings', { method: 'PUT', body: { service_fee: Number(fee) } });
      toast(`Biaya layanan diperbarui: ${rp(r.service_fee)}`);
    } catch (x) { toast(x.message); }
  }
  return (
    <>
      <div className="dhead"><h1>Pengaturan platform</h1></div>
      <Loadable state={state}>{() => (
        <form className="panel glass" onSubmit={save} style={{ maxWidth: 560 }}>
          <h2 style={{ fontSize: 17 }}>Biaya layanan</h2>
          <label className="fld">Biaya per booking lewat aplikasi (ditanggung pemain)<input type="number" min="0" step="500" inputMode="numeric" value={fee} onChange={(e) => setFee(e.target.value)} /></label>
          <label className="fld">Komisi dari mitra<input value="0% (gratis tahap awal)" disabled /></label>
          <span className="mute" style={{ fontSize: 13 }}>Biaya baru berlaku untuk booking berikutnya. Dana sewa dibagi ke rekening mitra lewat split payment penyedia pembayaran.</span>
          <button className="btn pri" style={{ alignSelf: 'flex-start' }}>Simpan</button>
        </form>
      )}</Loadable>
      <div className="panel glass" style={{ maxWidth: 560 }}>
        <h2 style={{ fontSize: 17 }}>Server</h2>
        <span className="mute" style={{ fontSize: 13, overflowWrap: 'anywhere' }}>API: {API_URL}</span>
      </div>
    </>
  );
}
