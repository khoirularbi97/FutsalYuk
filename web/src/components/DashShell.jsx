import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { Logo, Word } from './ui.jsx';
import { ViewModeSwitch } from './ViewMode.jsx';
import { NotificationBell } from './Notifications.jsx';
import { usePlan } from '../lib/plan.js';

/* Ikon menu dasbor (garis 2px, 22px). */
const i = (d) => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
export const NAV_ICON = {
  dash: i(<><rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" /></>),
  scan: i(<><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" /><path d="M7 12h10" /></>),
  cal: i(<><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>),
  list: i(<><path d="M9 6h11M9 12h11M9 18h11" /><circle cx="4.5" cy="6" r="1" /><circle cx="4.5" cy="12" r="1" /><circle cx="4.5" cy="18" r="1" /></>),
  cash: i(<><rect x="2" y="6" width="20" height="12" rx="2" /><circle cx="12" cy="12" r="2.5" /><path d="M6 10v4M18 10v4" /></>),
  venue: i(<><rect x="3" y="5" width="18" height="14" rx="1.5" /><path d="M12 5v14" /><circle cx="12" cy="12" r="2.5" /><path d="M3 9.5h3v5H3M21 9.5h-3v5h3" /></>),
  star: i(<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />),
  check: i(<><path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z" /><path d="M9 12l2 2 4-4" /></>),
  money: i(<><path d="M3 7h18v10H3z" /><path d="M7 7V5h10v2M12 10v4M10 12h4" /></>),
  alert: i(<><path d="M12 3L2 20h20z" /><path d="M12 10v4M12 17.5v.01" /></>),
  gear: i(<><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>),
  more: i(<><circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" /></>),
  out: i(<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10" />),
  star2: i(<path d="M12 2l2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 14.4l-4.8 2.5.9-5.4-3.9-3.8 5.4-.8zM5 21h14" />),
  tag: i(<><path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z" /><circle cx="8" cy="8" r="1.6" /></>),
  book: i(<><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z" /><path d="M4 19V5M8 7h7M8 11h7" /></>),
  user: i(<><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></>),
};

/**
 * Kerangka dasbor mitra/admin.
 *  - Desktop: sidebar kiri (semua menu).
 *  - HP (≤820px): bar atas tipis (logo, judul halaman, lonceng) + navigasi bawah berisi menu utama
 *    dan tombol "Lainnya" yang membuka lembar berisi menu sisanya, mode tampilan, dan Keluar.
 * nav: [{ to, label, short?, icon, main? }]; main=true tampil di bar bawah HP (maks. 4).
 */
export function DashShell({ nav, subtitle }) {
  const { user, logout } = useAuth();
  const loc = useLocation();
  const [more, setMore] = useState(false);
  const plan = usePlan(nav.some((n) => n.pro)); // hanya dasbor mitra yang punya menu Pro
  const locked = (n) => n.pro && plan && !plan.pro;
  useEffect(() => setMore(false), [loc.pathname]);

  const current = [...nav].sort((a, b) => b.to.length - a.to.length).find((n) => loc.pathname === n.to || loc.pathname.startsWith(n.to + '/')) || nav[0];
  const mains = nav.filter((n) => n.main).slice(0, 4);
  const extras = nav.filter((n) => !mains.includes(n));
  const extraActive = extras.includes(current);

  return (
    <div className="dash">
      <aside className="side gdark">
        <div className="brand">
          <Logo />
          <span><b style={{ fontSize: 16 }}><Word /></b><br /><span className="mute small">{subtitle} · {user?.name}</span></span>
          <span className="bellslot"><NotificationBell dark /></span>
        </div>
        <nav aria-label="Menu">
          {nav.map((n) => <NavLink key={n.to} to={n.to} end><span className="ni">{n.icon}{n.label}{locked(n) && <span className="navpro">PRO</span>}</span></NavLink>)}
        </nav>
        <div className="out viewsw"><ViewModeSwitch compact /></div>
        <button className="btn sm" onClick={logout}>Keluar</button>
      </aside>

      {/* Bar atas HP */}
      <header className="mtop gdark">
        <Logo />
        <div className="mt-title"><b>{current.label}</b><span>{subtitle} · {user?.name}</span></div>
        <NotificationBell dark />
      </header>

      <main className="main"><Outlet /></main>

      {/* Navigasi bawah HP */}
      <nav className="dbar gdark" aria-label="Menu utama">
        {mains.map((n) => (
          <NavLink key={n.to} to={n.to} end className={n.to.endsWith('/scan') ? 'scanbtn' : undefined}>
            {n.icon}<span>{n.short || n.label}</span>
          </NavLink>
        ))}
        <button type="button" className={extraActive || more ? 'active' : ''} onClick={() => setMore((m) => !m)} aria-expanded={more} aria-haspopup="dialog">
          {NAV_ICON.more}<span>{extraActive ? current.short || current.label : 'Lainnya'}</span>
        </button>
      </nav>

      {more && createPortal(
        <div className="sheet-wrap" onClick={(e) => e.target === e.currentTarget && setMore(false)} onKeyDown={(e) => e.key === 'Escape' && setMore(false)}>
          <div className="sheet gdark" role="dialog" aria-label="Menu lainnya">
            <div className="grab" aria-hidden="true" />
            <div className="sheet-user"><b>{user?.name}</b><span className="mute small">{subtitle}</span></div>
            <div className="sheet-grid">
              {extras.map((n) => (
                <NavLink key={n.to} to={n.to} end className="sheet-item">{n.icon}<span>{n.label}</span>{locked(n) && <span className="navpro" style={{ margin: 0 }}>PRO</span>}</NavLink>
              ))}
            </div>
            <div className="sheet-row"><span className="mute small">Tampilan</span><ViewModeSwitch compact /></div>
            <button className="btn" style={{ width: '100%' }} onClick={logout}>{NAV_ICON.out} Keluar</button>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
