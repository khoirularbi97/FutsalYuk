import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth.jsx';
import { usePendingPay, useCountdown } from '../../lib/pendingPay.js';
import { api } from '../../lib/api.js';
import { rp } from '../../lib/format.js';
import { Icon, InstallButton, Loadable, Logo, Stars, useLoad, useToast, VerifiedBadge } from '../../components/ui.jsx';
import { ViewModeSwitch } from '../../components/ViewMode.jsx';
import { NotificationBell } from '../../components/Notifications.jsx';

const SORTS = [['', 'Terdekat'], ['rating', 'Rating tertinggi'], ['murah', 'Termurah']];
const LOC_KEY = 'fy_loc';

function savedLoc() {
  try { return JSON.parse(sessionStorage.getItem(LOC_KEY)); } catch { return null; }
}

export default function PlayerHome() {
  const { user } = useAuth();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [sort, setSort] = useState('');
  const [loc, setLoc] = useState(savedLoc);
  useEffect(() => { const t = setTimeout(() => setDebounced(q), 300); return () => clearTimeout(t); }, [q]);
  const params = new URLSearchParams({ q: debounced, sort, ...(loc ? { lat: loc.lat, lng: loc.lng } : {}) });
  const state = useLoad(() => api(`/venues?${params}`), [debounced, sort, loc?.lat, loc?.lng]);
  const initials = user.name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();

  function locate() {
    if (!navigator.geolocation) return toast('Perangkat ini tidak mendukung lokasi.');
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const l = { lat: p.coords.latitude.toFixed(5), lng: p.coords.longitude.toFixed(5) };
        try { sessionStorage.setItem(LOC_KEY, JSON.stringify(l)); } catch { /* abaikan */ }
        setLoc(l);
        setSort('');
        toast('Jarak dihitung dari lokasimu.');
      },
      () => toast('Izin lokasi ditolak. Jarak memakai perkiraan dari venue.'),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    );
  }

  return (
    <>
      <div className="ptop">
        <div className="row">
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <Logo />
            <div><div className="mute" style={{ fontSize: 13 }}>Halo, {user.name.split(' ')[0]}</div><h1 style={{ fontSize: 21, fontWeight: 800 }}>Mau main di mana?</h1></div>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <NotificationBell />
            <Link to="/app/profil" className="glass" style={{ width: 44, height: 44, borderRadius: 22, display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 14, color: '#fff', textDecoration: 'none' }} aria-label={`Profil ${user.name}`}>{initials}</Link>
          </div>
        </div>
        <PendingPayBanner />
        <label className="search glass"><span className="mute">{Icon.search}</span><input aria-label="Cari lapangan" placeholder="Cari lapangan atau daerah" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <div className="chips">
          <button aria-pressed={!!loc} onClick={locate}>{loc ? 'Lokasiku aktif' : 'Pakai lokasiku'}</button>
          {SORTS.map(([k, l]) => <button key={l} aria-pressed={sort === k} onClick={() => setSort(k)}>{l}</button>)}
          <InstallButton />
        </div>
        <ViewModeSwitch />
      </div>
      <div className="pbody">
        <div className="row"><h2 style={{ fontSize: 17 }}>Lapangan di sekitarmu</h2></div>
        <Loadable state={state}>
          {(d) => d.venues.length ? d.venues.map((v) => (
            <Link key={v.id} to={`/app/venue/${v.id}`} className="vcard glass">
              <div className="vthumb" style={v.photo_url ? { backgroundImage: `url(${v.photo_url})` } : undefined}>{!v.photo_url && Icon.pitch}</div>
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 3 }}>
                <span style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}><b style={{ fontSize: 15 }}>{v.name}</b>{v.verified && <VerifiedBadge small />}</span>
                {v.promo && <span className="ptag" style={{ alignSelf: 'flex-start' }}>🏷️ {v.promo}</span>}
                <span className="small" style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                  {v.rating_count ? <><Stars value={v.rating_avg} size={12} /><b>{String(v.rating_avg).replace('.', ',')}</b><span className="mute">({v.rating_count})</span></> : <span className="mute">Belum ada ulasan</span>}
                </span>
                <span className="mute small">{v.area}{v.distance_km != null && ` · ${String(v.distance_km).replace('.', ',')} km`} · {v.courts} lapangan</span>
                <div className="row" style={{ marginTop: 2 }}>
                  <b>{v.price_from && v.price_from !== v.price_to && <span className="mute" style={{ fontSize: 11, fontWeight: 500 }}>mulai </span>}{rp(v.price_from ?? v.price_per_hour)}<span className="mute" style={{ fontSize: 11, fontWeight: 500 }}>/jam</span></b>
                  <span className="chip c-lime">{v.free_today} jam kosong</span>
                </div>
              </div>
            </Link>
          )) : <div className="glass empty">Tidak ada lapangan yang cocok.</div>}
        </Loadable>
      </div>
    </>
  );
}

/** Pengingat booking yang belum dibayar (slot hanya ditahan 10 menit). */
function PendingPayBanner() {
  const { list } = usePendingPay();
  if (!list.length) return null;
  return <PendingPayItem b={list[0]} more={list.length - 1} />;
}
function PendingPayItem({ b, more }) {
  const left = useCountdown(b.hold_expires_at);
  if (!left) return null;
  return (
    <Link to={`/app/bayar/${b.id}`} className="paywarn">
      <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <b style={{ fontSize: 14 }}>Belum dibayar · sisa {left}</b>
        <span className="small" style={{ color: '#FDE68A' }}>{b.venue_name} · {rp((b.pay_type === 'dp' ? Math.round(b.total / 2) : b.total) + b.service_fee)}{more > 0 ? ` · +${more} lainnya` : ''}</span>
      </span>
      <span className="btn pri sm">Bayar</span>
    </Link>
  );
}
