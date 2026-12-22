import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { Logo, Word } from './ui.jsx';
import { ViewModeSwitch } from './ViewMode.jsx';
import { NotificationBell } from './Notifications.jsx';

export function DashShell({ nav, subtitle }) {
  const { user, logout } = useAuth();
  return (
    <div className="dash">
      <aside className="side gdark">
        <div className="brand">
          <Logo />
          <span><b style={{ fontSize: 16 }}><Word /></b><br /><span className="mute small">{subtitle} · {user?.name}</span></span>
          <span className="bellslot"><NotificationBell dark /></span>
        </div>
        <nav aria-label="Menu">
          {nav.map(([to, label]) => <NavLink key={to} to={to} end>{label}</NavLink>)}
        </nav>
        <div className="out viewsw"><ViewModeSwitch compact /></div>
        <button className="btn sm" onClick={logout}>Keluar</button>
      </aside>
      <main className="main"><Outlet /></main>
    </div>
  );
}
