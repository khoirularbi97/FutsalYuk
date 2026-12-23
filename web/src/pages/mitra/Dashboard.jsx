import { Link } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { dLabel, rp, todayWib } from '../../lib/format.js';
import { Loadable, Spinner, useLoad } from '../../components/ui.jsx';
import { ScheduleGrid } from './Schedule.jsx';
import { BookingTable } from './Bookings.jsx';
import { PlanBanner } from '../../components/ProGate.jsx';
import { VENUE_STATUS } from '../../lib/permit.js';

export default function MitraDashboard() {
  const venue = useLoad(() => api('/mitra/venue'), []);
  if (venue.loading && !venue.data) return <Spinner />;
  const v = venue.data?.venue;
  if (!v) return <NoVenue />;
  if (v.status !== 'aktif' && v.status !== 'dibekukan') return <Pending v={v} />;
  return <Active v={v} />;
}

function NoVenue() {
  return (
    <div className="panel glass" style={{ maxWidth: 560 }}>
      <h1 style={{ fontSize: 24 }}>Daftarkan venue kamu</h1>
      <span className="mute">Isi data lapangan dan harga. Tim FutsalYuk memeriksa dokumen sebelum venue tampil di aplikasi pemain.</span>
      <Link className="btn pri" to="/mitra/venue" style={{ alignSelf: 'flex-start' }}>Daftarkan venue</Link>
    </div>
  );
}

function Pending({ v }) {
  const [chip, label] = VENUE_STATUS[v.status];
  const text = {
    draf: 'Langkah berikutnya: unggah KTP dan foto buku tabungan, isi rekening pencairan, lalu ajukan verifikasi.',
    pending: 'Dokumen kamu sedang diperiksa admin (target 2×24 jam).',
    diminta: `Admin meminta perbaikan: ${v.docs_note || '-'}`,
    ditolak: `Pengajuan ditolak: ${v.docs_note || '-'}`,
  }[v.status];
  return (
    <div className="panel glass" style={{ maxWidth: 560 }}>
      <h1 style={{ fontSize: 24 }}>{v.name}</h1>
      <span className={`chip ${chip}`} style={{ alignSelf: 'flex-start' }}>{label}</span>
      <span className="mute">{text.replace(/\.?$/, '.')} Setelah disetujui, jadwal dan booking muncul di sini.</span>
      {v.status !== 'ditolak' && <Link className="btn pri" to="/mitra/verifikasi" style={{ alignSelf: 'flex-start' }}>{v.status === 'pending' ? 'Lihat status verifikasi' : 'Buka verifikasi & dokumen'}</Link>}
    </div>
  );
}

function Active({ v }) {
  const stats = useLoad(() => api('/mitra/stats'), []);
  const recent = useLoad(() => api('/mitra/bookings'), []);
  const refresh = () => { stats.reload(); recent.reload(); };
  return (
    <>
      {v.status === 'dibekukan' && (
        <div className="panel glass" style={{ borderColor: 'rgba(248,113,113,.6)' }}>
          <b style={{ color: '#FCA5A5' }}>Venue dibekukan — tidak tampil di aplikasi pemain</b>
          <span className="mute small">{v.docs_note} Booking yang sudah dibayar tetap berlaku dan bisa di-check-in. <Link to="/mitra/verifikasi">Detail</Link></span>
        </div>
      )}
      <PlanBanner />
      <div className="dhead">
        <div><h1>{v.name}</h1><span className="mute" style={{ fontSize: 13 }}>{dLabel(todayWib())} · {v.area}</span></div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><Link className="btn pri" to="/mitra/scan">Scan tiket</Link><Link className="btn" to="/mitra/jadwal">Kelola jadwal</Link></div>
      </div>
      <Loadable state={stats}>{(s) => (
        <div className="stats">
          <div className="stat glass"><span className="mute small">Booking hari ini</span><b>{s.today_bookings}</b><span className="small" style={{ color: '#A7F3C0' }}>{s.today_checked_in} sudah datang · {s.today_walkin} walk-in</span></div>
          <div className="stat glass"><span className="mute small">Uang masuk hari ini</span><b>{rp(s.today_paid)}</b><span className="mute small">Sisa {rp(s.today_due_onsite)} dibayar di lokasi</span></div>
          <div className="stat glass"><span className="mute small">Okupansi hari ini</span><b>{s.capacity_hours ? Math.round((s.today_hours / s.capacity_hours) * 100) : 0}%</b><span className="mute small">{s.today_hours} dari {s.capacity_hours} jam</span></div>
          <div className="stat glass hi"><span className="small" style={{ color: '#DCE7FF' }}>Saldo dari aplikasi</span><b>{rp(s.app_balance)}</b><span className="small" style={{ color: '#DCE7FF' }}>Dibagi otomatis lewat split payment</span></div>
        </div>
      )}</Loadable>
      <ScheduleGrid onChange={refresh} />
      <Loadable state={recent}>{(d) => <BookingTable title="Booking terbaru" rows={d.bookings.slice(0, 8)} />}</Loadable>
    </>
  );
}
