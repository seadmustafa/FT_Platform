import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ApiError, createApi, type Api, type Me, type StaffUser } from '@ft/shared';
import { prefs, secrets, useApp } from '@ft/native';
import { forgetPush } from './push';

export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8080';

interface Session { api: Api; ready: boolean; me: StaffUser | null; signIn: (username: string, password: string) => Promise<void>; signOut: () => Promise<void> }
const Context = createContext<Session | null>(null);

export function useSession(): Session {
  const value = useContext(Context);
  if (!value) throw new Error('SessionProvider missing');
  return value;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const { locale } = useApp();
  const [ready, setReady] = useState(false);
  const [me, setMe] = useState<StaffUser | null>(null);
  const token = useRef<string | null>(null);

  const change = useCallback(async (next: string | null, staff: StaffUser | null) => {
    token.current = next;
    await secrets.set('token', next);
    await prefs.set('me', JSON.stringify(staff));
    setMe(staff);
  }, []);
  // Personi ruhet në telefon, që aplikacioni të hapet edhe pa sinjal.
  useEffect(() => {
    void Promise.all([secrets.get('token'), prefs.get('me')]).then(([saved, staff]) => {
      token.current = saved;
      setMe(saved && staff ? (JSON.parse(staff) as StaffUser) : null);
      setReady(true);
    });
  }, []);

  const api = useMemo(() => createApi({ baseUrl: API_URL, token: () => token.current, onSignedOut: () => void change(null, null) }), [change]);
  const signIn = useCallback(async (username: string, password: string) => {
    const { token: next, user } = await api.post<{ token: string; user: Me }>('/api/auth/login', { username, password });
    if (!user.permissions.includes('DELIVER')) throw new ApiError(403, 'not_a_courier');
    await change(next, user.staff);
  }, [api, change]);
  const signOut = useCallback(async () => {
    await forgetPush(api);
    await api.post('/api/auth/logout').catch(() => {});
    await change(null, null);
  }, [api, change]);
  // Njoftimet vijnë në gjuhën që motoristi ka zgjedhur këtu.
  useEffect(() => { if (me) void api.put('/api/auth/locale', { locale }).catch(() => {}); }, [api, me, locale]);
  const value = useMemo<Session>(() => ({ api, ready, me, signIn, signOut }), [api, ready, me, signIn, signOut]);
  return <Context value={value}>{children}</Context>;
}
