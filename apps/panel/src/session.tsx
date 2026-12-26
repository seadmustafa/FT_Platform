import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { ApiError, createApi, type Api, type Branch, type Me, type Permission } from '@ft/shared';
import { StaffAccessContext } from '@ft/ui';
import { stopPush } from './push';

const TOKEN = 'ft.panel.token';
interface Session { api: Api; me: Me | null; ready: boolean; can: (p: Permission) => boolean; signIn: (username: string, password: string) => Promise<Me>; signOut: () => void }
const Context = createContext<Session | null>(null);

export function useSession(): Session {
  const value = useContext(Context);
  if (!value) throw new Error('SessionProvider missing');
  return value;
}

const client = new QueryClient({
  defaultOptions: { queries: { staleTime: 5_000, retry: (count, error) => count < 2 && error instanceof ApiError && (error.status === 0 || error.status >= 500) } },
});

export function SessionProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN));
  const [me, setMe] = useState<Me | null>(null);
  const [ready, setReady] = useState(token === null);

  const session = useMemo(() => {
    const forget = () => { localStorage.removeItem(TOKEN); client.clear(); setToken(null); setMe(null); };
    const api = createApi({ baseUrl: import.meta.env.VITE_API_URL ?? '', token: () => localStorage.getItem(TOKEN), onSignedOut: forget });
    return {
      api,
      signIn: async (username: string, password: string) => {
        const result = await api.post<{ token: string; user: Me }>('/api/auth/login', { username, password });
        localStorage.setItem(TOKEN, result.token);
        setMe(result.user);
        setToken(result.token);
        return result.user;
      },
      // Njoftimet ndalen para daljes, që telefoni të mos marrë më shifrat e filialit.
      signOut: () => { void stopPush(api).catch(() => {}).then(() => api.post('/api/auth/logout')).catch(() => {}).finally(forget); },
    };
  }, []);

  useEffect(() => {
    if (!token || me) return;
    session.api.get<Me>('/api/auth/me').then(setMe).catch(() => {}).finally(() => setReady(true));
  }, [token, me, session]);

  const value = useMemo<Session>(() => ({ ...session, me, ready, can: (p) => me?.permissions.includes(p) ?? false }), [session, me, ready]);
  return <Context value={value}><StaffAccessContext value={value}><QueryClientProvider client={client}>{children}</QueryClientProvider></StaffAccessContext></Context>;
}

export function useBranches(): Branch[] {
  const { api } = useSession();
  return useQuery({ queryKey: ['branches'], queryFn: () => api.get<Branch[]>('/api/branches'), staleTime: 60_000 }).data ?? [];
}
