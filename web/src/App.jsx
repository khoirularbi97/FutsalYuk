import { Navigate, Route, Routes } from 'react-router-dom';
import { HOME, useAuth } from './auth.jsx';
import Login from './pages/Login.jsx';
import { PlayerShell } from './pages/pemain/PlayerShell.jsx';
import PlayerHome from './pages/pemain/Home.jsx';
import VenuePage from './pages/pemain/Venue.jsx';
import PayPage from './pages/pemain/Pay.jsx';
import MyBookings from './pages/pemain/MyBookings.jsx';
import { DashShell, NAV_ICON } from './components/DashShell.jsx';
import MitraDashboard from './pages/mitra/Dashboard.jsx';
import MitraSchedule from './pages/mitra/Schedule.jsx';
import MitraBookings from './pages/mitra/Bookings.jsx';
import MitraVenue from './pages/mitra/Venue.jsx';
import MitraReviews from './pages/mitra/Reviews.jsx';
import MitraScan from './pages/mitra/Scan.jsx';
import MitraCash from './pages/mitra/Cash.jsx';
import Promos from './pages/Promos.jsx';
import MitraPricing from './pages/mitra/Pricing.jsx';
import MitraPlan from './pages/mitra/Plan.jsx';
import AdminSubscriptions from './pages/admin/Subscriptions.jsx';
import { ProGate } from './components/ProGate.jsx';
import Profile from './pages/Profile.jsx';
import Landing from './pages/Landing.jsx';
import Help, { GuidePrint } from './pages/Help.jsx';

/** Aplikasi terpasang (APK/desktop/PWA dari layar utama) langsung ke login, bukan ke landing page. */
const appShell = () => Boolean(window.Capacitor?.isNativePlatform?.() || /Electron/.test(navigator.userAgent)
  || window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone);
import AdminReviews from './pages/admin/Reviews.jsx';
import AdminOverview from './pages/admin/Overview.jsx';
import AdminVerify from './pages/admin/Verify.jsx';
import AdminVerifyDetail from './pages/admin/VerifyDetail.jsx';
import MitraVerification from './pages/mitra/Verification.jsx';
import MitraBalance from './pages/mitra/Balance.jsx';
import AdminPayouts from './pages/admin/Payouts.jsx';
import AdminTransactions from './pages/admin/Transactions.jsx';
import AdminDisputes from './pages/admin/Disputes.jsx';
import AdminSettings from './pages/admin/Settings.jsx';

function Guard({ role, children }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== role) return <Navigate to={HOME[user.role]} replace />;
  return children;
}

const MITRA_NAV = [
  { to: '/mitra', label: 'Dasbor', icon: NAV_ICON.dash, main: true },
  { to: '/mitra/jadwal', label: 'Jadwal', icon: NAV_ICON.cal, main: true },
  { to: '/mitra/scan', label: 'Scan tiket', short: 'Scan', icon: NAV_ICON.scan, main: true, pro: true },
  { to: '/mitra/booking', label: 'Booking', icon: NAV_ICON.list, main: true },
  { to: '/mitra/kas', label: 'Rekap kas', short: 'Kas', icon: NAV_ICON.cash, pro: true },
  { to: '/mitra/saldo', label: 'Saldo & penarikan', short: 'Saldo', icon: NAV_ICON.money },
  { to: '/mitra/venue', label: 'Venue & lapangan', short: 'Venue', icon: NAV_ICON.venue },
  { to: '/mitra/verifikasi', label: 'Verifikasi & dokumen', short: 'Verifikasi', icon: NAV_ICON.check },
  { to: '/mitra/tarif', label: 'Tarif sewa', short: 'Tarif', icon: NAV_ICON.money },
  { to: '/mitra/promo', label: 'Promo', icon: NAV_ICON.tag, pro: true },
  { to: '/mitra/paket', label: 'Paket Pro', short: 'Paket', icon: NAV_ICON.star2 },
  { to: '/mitra/ulasan', label: 'Ulasan', icon: NAV_ICON.star },
  { to: '/mitra/profil', label: 'Profil akun', short: 'Profil', icon: NAV_ICON.user },
  { to: '/mitra/bantuan', label: 'Panduan', icon: NAV_ICON.book },
];
const ADMIN_NAV = [
  { to: '/admin', label: 'Ringkasan', icon: NAV_ICON.dash, main: true },
  { to: '/admin/verifikasi', label: 'Verifikasi mitra', short: 'Verifikasi', icon: NAV_ICON.check, main: true },
  { to: '/admin/transaksi', label: 'Transaksi', icon: NAV_ICON.money, main: true },
  { to: '/admin/sengketa', label: 'Sengketa & refund', short: 'Sengketa', icon: NAV_ICON.alert, main: true },
  { to: '/admin/ulasan', label: 'Moderasi ulasan', short: 'Ulasan', icon: NAV_ICON.star },
  { to: '/admin/pencairan', label: 'Pencairan dana', short: 'Pencairan', icon: NAV_ICON.cash },
  { to: '/admin/langganan', label: 'Langganan mitra', short: 'Langganan', icon: NAV_ICON.star2 },
  { to: '/admin/promo', label: 'Promo platform', short: 'Promo', icon: NAV_ICON.tag },
  { to: '/admin/pengaturan', label: 'Pengaturan', icon: NAV_ICON.gear },
  { to: '/admin/profil', label: 'Profil akun', short: 'Profil', icon: NAV_ICON.user },
  { to: '/admin/bantuan', label: 'Panduan', icon: NAV_ICON.book },
];

export default function App() {
  const { user } = useAuth();
  return (
    <Routes>
      <Route path="/" element={user ? <Navigate to={HOME[user.role]} replace /> : appShell() ? <Navigate to="/login" replace /> : <Landing />} />
      <Route path="/panduan/:key" element={<GuidePrint />} />
      <Route path="/login" element={user ? <Navigate to={HOME[user.role]} replace /> : <Login />} />

      <Route path="/app" element={<Guard role="pemain"><PlayerShell /></Guard>}>
        <Route index element={<PlayerHome />} />
        <Route path="venue/:id" element={<VenuePage />} />
        <Route path="bayar/:id" element={<PayPage />} />
        <Route path="booking" element={<MyBookings />} />
        <Route path="profil" element={<Profile player />} />
        <Route path="bantuan" element={<Help player />} />
      </Route>

      <Route path="/mitra" element={<Guard role="mitra"><DashShell nav={MITRA_NAV} subtitle="Mitra" /></Guard>}>
        <Route index element={<MitraDashboard />} />
        <Route path="scan" element={<ProGate feature="Scan tiket & check-in" title="Scan tiket"><MitraScan /></ProGate>} />
        <Route path="kas" element={<ProGate feature="Rekap kas" title="Rekap kas"><MitraCash /></ProGate>} />
        <Route path="jadwal" element={<MitraSchedule />} />
        <Route path="booking" element={<MitraBookings />} />
        <Route path="venue" element={<MitraVenue />} />
        <Route path="verifikasi" element={<MitraVerification />} />
        <Route path="saldo" element={<MitraBalance />} />
        <Route path="ulasan" element={<MitraReviews />} />
        <Route path="promo" element={<ProGate feature="Promo venue" title="Promo venue" note="Promo yang sudah kamu buat sedang dijeda dan aktif lagi begitu Pro diperpanjang."><Promos base="/mitra/promos" /></ProGate>} />
        <Route path="paket" element={<MitraPlan />} />
        <Route path="bantuan" element={<Help />} />
        <Route path="tarif" element={<MitraPricing />} />
        <Route path="profil" element={<Profile />} />
      </Route>

      <Route path="/admin" element={<Guard role="admin"><DashShell nav={ADMIN_NAV} subtitle="SuperAdmin" /></Guard>}>
        <Route index element={<AdminOverview />} />
        <Route path="verifikasi" element={<AdminVerify />} />
        <Route path="verifikasi/:id" element={<AdminVerifyDetail />} />
        <Route path="transaksi" element={<AdminTransactions />} />
        <Route path="sengketa" element={<AdminDisputes />} />
        <Route path="ulasan" element={<AdminReviews />} />
        <Route path="pengaturan" element={<AdminSettings />} />
        <Route path="promo" element={<Promos base="/admin/promos" platform />} />
        <Route path="langganan" element={<AdminSubscriptions />} />
        <Route path="pencairan" element={<AdminPayouts />} />
        <Route path="bantuan" element={<Help />} />
        <Route path="profil" element={<Profile />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
