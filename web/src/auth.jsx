import { createContext, useContext, useEffect, useState } from 'react';
import { getSession, setSession } from './lib/api.js';
import { forgetDevice } from './lib/push.js';
import { clearPlan } from './lib/plan.js';

const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);

export const HOME = { pemain: '/app', mitra: '/mitra', admin: '/admin' };

export function AuthProvider({ children }) {
  const [session, setS] = useState(getSession);
  useEffect(() => {
    const out = () => setS(null);
    addEventListener('fy-logout', out);
    return () => removeEventListener('fy-logout', out);
  }, []);
  const value = {
    user: session?.user || null,
    login: (s) => { setSession(s); setS(s); },
    logout: async () => {
      // Lepas langganan push perangkat ini dulu (butuh token), baru hapus sesi.
      await Promise.race([forgetDevice(), new Promise((r) => setTimeout(r, 1500))]);
      try { navigator.clearAppBadge?.(); } catch { /* abaikan */ }
      clearPlan();
      setSession(null); setS(null);
    },
  };
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}
