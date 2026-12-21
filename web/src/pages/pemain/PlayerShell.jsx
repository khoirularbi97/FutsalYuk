import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../auth.jsx';
import { Icon } from '../../components/ui.jsx';

export function PlayerShell() {
  const { logout } = useAuth();
  const loc = useLocation();
  const showNav = loc.pathname === '/app' || loc.pathname === '/app/booking';
  return (
    <div className="pwrap">
      <div className="phone">
        <Outlet />
        {showNav && (
          <nav className="pbar gdark" aria-label="Menu pemain">
            <NavLink to="/app" end>{Icon.home}Beranda</NavLink>
            <NavLink to="/app/booking">{Icon.cal}Booking</NavLink>
            <button onClick={logout}>{Icon.out}Keluar</button>
          </nav>
        )}
      </div>
    </div>
  );
}
