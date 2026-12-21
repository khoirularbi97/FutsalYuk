import { Link } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { rp } from '../../lib/format.js';
import { Loadable, useLoad } from '../../components/ui.jsx';

export default function AdminOverview() {
  const state = useLoad(() => api('/admin/stats'), []);
  return (
    <>
      <div className="dhead"><div><h1>Ringkasan platform</h1><span className="mute" style={{ fontSize: 13 }}>Semua booking aktif</span></div></div>
      <Loadable state={state}>{(s) => {
        const max = Math.max(1, ...s.per_venue.map((v) => v.bookings));
        return (
          <>
            <div className="stats">
              <div className="stat glass"><span className="mute small">Mitra aktif</span><b>{s.venues_active}</b><span className="small" style={{ color: '#FDE68A' }}>{s.venues_pending} menunggu verifikasi</span></div>
              <div className="stat glass"><span className="mute small">Booking aktif</span><b>{s.bookings_active.toLocaleString('id-ID')}</b><span className="mute small">{s.bookings_app} lewat aplikasi · {s.players} pemain</span></div>
              <div className="stat glass"><span className="mute small">Nilai transaksi (GMV)</span><b>{rp(s.gmv)}</b><span className="mute small">Total harga sewa</span></div>
              <div className="stat glass hi"><span className="small" style={{ color: '#DCE7FF' }}>Pendapatan platform</span><b>{rp(s.platform_revenue)}</b><span className="small" style={{ color: '#DCE7FF' }}>Dari biaya layanan</span></div>
            </div>
            <div className="cols">
              <div className="panel glass">
                <h2 style={{ fontSize: 17 }}>Booking per venue</h2>
                <div className="bars">
                  {s.per_venue.map((v) => (
                    <div className="bar" key={v.id}><span>{v.name}</span><i style={{ width: `${(v.bookings / max) * 100}%` }} /><b>{v.bookings}</b></div>
                  ))}
                </div>
              </div>
              <div className="panel glass">
                <h2 style={{ fontSize: 17 }}>Perlu tindakan</h2>
                <Link className="btn" to="/admin/verifikasi">{s.venues_pending} mitra menunggu verifikasi</Link>
                <Link className="btn" to="/admin/sengketa">{s.disputes_open} sengketa terbuka</Link>
              </div>
            </div>
          </>
        );
      }}</Loadable>
    </>
  );
}
