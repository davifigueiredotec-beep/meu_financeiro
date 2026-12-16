import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { get, post, type User, type Prefs } from './api';
import { brl } from './format';

type Ctx = { expired: boolean; user: User | null; ready: boolean; setUser: (u: User | null) => void; refresh: () => Promise<void>; logout: () => Promise<void>; setPrefs: (p: Prefs) => void };
const SessionCtx = createContext<Ctx>(null as unknown as Ctx);
export const useSession = () => useContext(SessionCtx);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false), [expired, setExpired] = useState(false);
  const refresh = useCallback(async () => {
    try { setUser((await get<{ user: User }>('/auth/me')).user); } catch { setUser(null); } finally { setReady(true); }
  }, []);
  useEffect(() => { refresh(); const f = () => { setUser(null); setExpired(true); }; window.addEventListener('session-expired', f); return () => window.removeEventListener('session-expired', f); }, [refresh]);
  useEffect(() => { document.documentElement.dataset.motion = user?.prefs.motion === 'reduce' ? 'reduce' : 'system'; }, [user?.prefs.motion]);
  const logout = async () => { setExpired(false); try { await post('/auth/logout'); } finally { setUser(null); location.hash = '#/entrar'; } };
  const setPrefs = (prefs: Prefs) => setUser((u) => (u ? { ...u, prefs } : u));
  return <SessionCtx.Provider value={{ expired, user, ready, setUser, refresh, logout, setPrefs }}>{children}</SessionCtx.Provider>;
}

/** Exibe valores em reais, respeitando o modo privacidade. */
export function Money({ cents, tone }: { cents: number; tone?: 'auto' | 'income' | 'expense' }) {
  const { user } = useSession();
  const hidden = user?.prefs.hide_values;
  const cls = tone === 'income' ? 'pos' : tone === 'expense' ? 'neg' : tone === 'auto' ? (cents > 0 ? 'pos' : cents < 0 ? 'neg' : '') : '';
  if (hidden) return <span className={`num ${cls}`} aria-label="Valor oculto">R$ ••••</span>;
  return <span className={`num ${cls}`}>{brl(cents)}</span>;
}
