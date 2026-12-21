import { createContext, useContext, useEffect, useState } from 'react';
import { getSession, setSession } from './lib/api.js';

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
    logout: () => { setSession(null); setS(null); },
  };
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}
