import { createContext, useContext, useEffect, useState } from 'react';
import { api, session, setUnauthorizedHandler } from './api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setUnauthorizedHandler(() => { session.clear(); setUser(null); });
    if (!session.token) { setReady(true); return; }
    api.get('/auth/me').then(setUser).catch(() => session.clear()).finally(() => setReady(true));
  }, []);

  const login = async (email, password) => {
    const out = await api.post('/auth/login', { email, password });
    session.set(out.token);
    setUser(out.user);
  };
  const updateProfile = async (changes) => setUser(await api.patch('/auth/me', changes));
  const logout = async () => {
    try { await api.post('/auth/logout'); } catch { /* already signed out */ }
    session.clear();
    setUser(null);
  };

  return <AuthContext.Provider value={{ user, ready, login, logout, updateProfile }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
