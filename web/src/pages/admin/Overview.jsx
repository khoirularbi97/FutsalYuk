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
              <div className="stat glass"><span className="mute small">Booking aktif</span><b>{s.bookings_active.toLocaleString('id-ID')}</b><span className="mute small">{s.bookings_app} aplikasi · {s.bookings_walkin} walk-in · {s.players} pemain</span></div>
              <div className="stat glass"><span className="mute small">GMV aplikasi</span><b>{rp(s.gmv_app)}</b><span className="mute small">Harga sewa {s.bookings_app} booking lewat aplikasi</span></div>
              <div className="stat glass"><span className="mute small">Transaksi walk-in</span><b>{rp(s.gmv_walkin)}</b><span className="mute small">{s.bookings_walkin} booking dicatat kasir mitra, di luar aplikasi</span></div>
              <div className="stat glass"><span className="mute small">Langganan Pro mitra</span><b>{rp(s.subscription_revenue)}</b><span className="mute small">{s.venues_pro} mitra Pro aktif · pendapatan berulang</span></div>
              <div className="stat glass hi"><span className="small" style={{ color: '#DCE7FF' }}>Pendapatan dari transaksi</span><b>{rp(s.platform_revenue)}</b><span className="small" style={{ color: '#DCE7FF' }}>Take rate {(s.take_rate * 100).toLocaleString('id-ID', { maximumFractionDigits: 1 })}% dari GMV aplikasi{s.promo_subsidy ? ` · sudah dikurangi subsidi promo ${rp(s.promo_subsidy)}` : ''}</span></div>
            </div>
            <div className="cols">
              <div className="panel glass">
                <h2 style={{ fontSize: 17 }}>Booking per venue</h2>
                <div className="bars">
                  {s.per_venue.map((v) => (
                    <div className="bar" key={v.id} title={`${v.bookings_app} lewat aplikasi · GMV aplikasi ${rp(v.gmv_app)}`}><span>{v.name}<small className="mute" style={{ display: 'block', fontSize: 11 }}>GMV aplikasi {rp(v.gmv_app)}</small></span><i style={{ width: `${(v.bookings / max) * 100}%` }} /><b>{v.bookings}</b></div>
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
