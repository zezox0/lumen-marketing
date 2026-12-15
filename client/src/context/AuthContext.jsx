import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, setUnauthorizedHandler } from '../lib/api';
import { setCurrency } from '../lib/format';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [company, setCompany] = useState(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const { data } = await api.get('/auth/me');
      setUser(data.user);
      setCompany(data.company);
      setCurrency(data.company?.currency);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    setUnauthorizedHandler(() => setUser(null));
  }, [refresh]);

  const login = async (identifier, password) => {
    const { data } = await api.post('/auth/login', { identifier, password });
    // Two-step verification: no session yet, the caller asks for the emailed code.
    if (data.twoFactor) return data;
    setUser(data.user);
    await refresh();
    return data.user;
  };

  const verifyLogin = async (challengeId, code) => {
    const { data } = await api.post('/auth/login/verify', { challengeId, code });
    setUser(data.user);
    await refresh();
    return data.user;
  };

  /** Adopts a session the server just opened (new company confirmed, invitation accepted). */
  const adoptSession = async (data) => {
    setUser(data.user);
    await refresh();
    return data.user;
  };

  const logout = async () => {
    await api.post('/auth/logout').catch(() => {});
    setUser(null);
  };

  const value = useMemo(() => {
    const perms = new Set(user?.permissions ?? []);
    const can = (...keys) => !!user && (user.role === 'ADMIN' || keys.every((k) => perms.has(k)));
    const canAny = (...keys) => !!user && (user.role === 'ADMIN' || keys.some((k) => perms.has(k)));
    return { user, company, loading, login, verifyLogin, adoptSession, logout, refresh, setUser, can, canAny, isManager: user?.role === 'ADMIN' || user?.role === 'MANAGER', isClient: user?.role === 'CLIENT' };
  }, [user, company, loading, refresh]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
