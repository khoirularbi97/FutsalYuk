import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth.jsx';
import { api } from '../../lib/api.js';
import { rp } from '../../lib/format.js';
import { Icon, InstallButton, Loadable, Logo, useLoad } from '../../components/ui.jsx';

const FILTERS = [['', 'Terdekat'], ['murah', 'Termurah']];

export default function PlayerHome() {
  const { user } = useAuth();
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [sort, setSort] = useState('');
  useEffect(() => { const t = setTimeout(() => setDebounced(q), 300); return () => clearTimeout(t); }, [q]);
  const state = useLoad(() => api(`/venues?q=${encodeURIComponent(debounced)}&sort=${sort}`), [debounced, sort]);
  const initials = user.name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();

  return (
    <>
      <div className="ptop">
        <div className="row">
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <Logo />
            <div><div className="mute" style={{ fontSize: 13 }}>Halo, {user.name.split(' ')[0]}</div><h1 style={{ fontSize: 21, fontWeight: 800 }}>Mau main di mana?</h1></div>
          </div>
          <div className="glass" style={{ width: 44, height: 44, borderRadius: 22, display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 14 }} aria-label={`Profil ${user.name}`}>{initials}</div>
        </div>
        <label className="search glass"><span className="mute">{Icon.search}</span><input aria-label="Cari lapangan" placeholder="Cari lapangan atau daerah" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <div className="chips">
          {FILTERS.map(([k, l]) => <button key={l} aria-pressed={sort === k} onClick={() => setSort(k)}>{l}</button>)}
          <InstallButton />
        </div>
      </div>
      <div className="pbody">
        <div className="row"><h2 style={{ fontSize: 17 }}>Lapangan di sekitarmu</h2></div>
        <Loadable state={state}>
          {(d) => d.venues.length ? d.venues.map((v) => (
            <Link key={v.id} to={`/app/venue/${v.id}`} className="vcard glass">
              <div className="vthumb" style={v.photo_url ? { backgroundImage: `url(${v.photo_url})` } : undefined}>{!v.photo_url && Icon.pitch}</div>
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 3 }}>
                <b style={{ fontSize: 15 }}>{v.name}</b>
                <span className="mute small">{v.area}{v.distance_km != null && ` · ${String(v.distance_km).replace('.', ',')} km`}</span>
                <div className="row" style={{ marginTop: 4 }}>
                  <b>{rp(v.price_per_hour)}<span className="mute" style={{ fontSize: 11, fontWeight: 500 }}>/jam</span></b>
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
