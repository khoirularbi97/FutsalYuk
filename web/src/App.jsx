import { Navigate, Route, Routes } from 'react-router-dom';
import { HOME, useAuth } from './auth.jsx';
import Login from './pages/Login.jsx';
import { PlayerShell } from './pages/pemain/PlayerShell.jsx';
import PlayerHome from './pages/pemain/Home.jsx';
import VenuePage from './pages/pemain/Venue.jsx';
import PayPage from './pages/pemain/Pay.jsx';
import MyBookings from './pages/pemain/MyBookings.jsx';
import { DashShell } from './components/DashShell.jsx';
import MitraDashboard from './pages/mitra/Dashboard.jsx';
import MitraSchedule from './pages/mitra/Schedule.jsx';
import MitraBookings from './pages/mitra/Bookings.jsx';
import MitraVenue from './pages/mitra/Venue.jsx';
import MitraReviews from './pages/mitra/Reviews.jsx';
import MitraScan from './pages/mitra/Scan.jsx';
import MitraCash from './pages/mitra/Cash.jsx';
import AdminReviews from './pages/admin/Reviews.jsx';
import AdminOverview from './pages/admin/Overview.jsx';
import AdminVerify from './pages/admin/Verify.jsx';
import AdminTransactions from './pages/admin/Transactions.jsx';
import AdminDisputes from './pages/admin/Disputes.jsx';
import AdminSettings from './pages/admin/Settings.jsx';

function Guard({ role, children }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== role) return <Navigate to={HOME[user.role]} replace />;
  return children;
}

const MITRA_NAV = [['/mitra', 'Dasbor'], ['/mitra/scan', 'Scan tiket'], ['/mitra/jadwal', 'Jadwal'], ['/mitra/booking', 'Booking'], ['/mitra/kas', 'Rekap kas'], ['/mitra/venue', 'Venue & lapangan'], ['/mitra/ulasan', 'Ulasan']];
const ADMIN_NAV = [['/admin', 'Ringkasan'], ['/admin/verifikasi', 'Verifikasi mitra'], ['/admin/transaksi', 'Transaksi'], ['/admin/sengketa', 'Sengketa & refund'], ['/admin/ulasan', 'Moderasi ulasan'], ['/admin/pengaturan', 'Pengaturan']];

export default function App() {
  const { user } = useAuth();
  return (
    <Routes>
      <Route path="/" element={<Navigate to={user ? HOME[user.role] : '/login'} replace />} />
      <Route path="/login" element={user ? <Navigate to={HOME[user.role]} replace /> : <Login />} />

      <Route path="/app" element={<Guard role="pemain"><PlayerShell /></Guard>}>
        <Route index element={<PlayerHome />} />
        <Route path="venue/:id" element={<VenuePage />} />
        <Route path="bayar/:id" element={<PayPage />} />
        <Route path="booking" element={<MyBookings />} />
      </Route>

      <Route path="/mitra" element={<Guard role="mitra"><DashShell nav={MITRA_NAV} subtitle="Mitra" /></Guard>}>
        <Route index element={<MitraDashboard />} />
        <Route path="scan" element={<MitraScan />} />
        <Route path="kas" element={<MitraCash />} />
        <Route path="jadwal" element={<MitraSchedule />} />
        <Route path="booking" element={<MitraBookings />} />
        <Route path="venue" element={<MitraVenue />} />
        <Route path="ulasan" element={<MitraReviews />} />
      </Route>

      <Route path="/admin" element={<Guard role="admin"><DashShell nav={ADMIN_NAV} subtitle="SuperAdmin" /></Guard>}>
        <Route index element={<AdminOverview />} />
        <Route path="verifikasi" element={<AdminVerify />} />
        <Route path="transaksi" element={<AdminTransactions />} />
        <Route path="sengketa" element={<AdminDisputes />} />
        <Route path="ulasan" element={<AdminReviews />} />
        <Route path="pengaturan" element={<AdminSettings />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
