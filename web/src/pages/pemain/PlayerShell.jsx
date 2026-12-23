import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../auth.jsx';
import { Icon } from '../../components/ui.jsx';
import { usePendingPay } from '../../lib/pendingPay.js';

export function PlayerShell() {
  const { logout } = useAuth();
  const loc = useLocation();
  const showNav = loc.pathname === '/app' || loc.pathname === '/app/booking';
  const pending = usePendingPay();
  return (
    <div className="pwrap">
      <div className="phone">
        <Outlet />
        {showNav && (
          <nav className="pbar gdark" aria-label="Menu pemain">
            <NavLink to="/app" end>{Icon.home}Beranda</NavLink>
            <NavLink to="/app/booking" style={{ position: 'relative' }} aria-label={pending.list.length ? `Booking, ${pending.list.length} belum dibayar` : undefined}>
              {Icon.cal}Booking
              {pending.list.length > 0 && <span className="nbadge">{pending.list.length}</span>}
            </NavLink>
            <button onClick={logout}>{Icon.out}Keluar</button>
          </nav>
        )}
      </div>
    </div>
  );
}
