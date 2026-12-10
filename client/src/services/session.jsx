import React, { createContext, useContext, useEffect, useState } from 'react';
import { api } from './api';

const Session = createContext(null);
export const useSession = () => useContext(Session);

export function SessionProvider({ children }) {
  const [user, setUser] = useState(undefined);
  const [error, setError] = useState('');
  const load = async () => {
    setError('');
    try { setUser(await api('/auth/me')); }
    catch (failure) {
      setUser(null);
      if (failure.status !== 401) setError(failure.message);
    }
  };
  useEffect(() => {
    const end = () => setUser(null);
    window.addEventListener('pageturn:expired', end);
    load();
    return () => window.removeEventListener('pageturn:expired', end);
  }, []);
  const login = async body => {
    const account = await api('/auth/login', { method: 'POST', body, session: false });
    setError('');
    setUser(account);
  };
  const logout = async () => {
    await api('/auth/logout', { method: 'POST', session: false });
    setUser(null);
  };
  return <Session.Provider value={{ user, error, load, login, logout }}>{children}</Session.Provider>;
}
