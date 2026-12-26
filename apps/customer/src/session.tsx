import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { createApi, type Api, type Menu, type Profile, type PublicBranch, type PublicConfig } from '@ft/shared';
import { secrets, useApp } from '@ft/native';
import { forgetPush } from './push';

export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8080';

interface Session { api: Api; ready: boolean; signedIn: boolean; me: Profile | undefined; signIn: (token: string) => Promise<void>; signOut: () => Promise<void> }
const Context = createContext<Session | null>(null);

export function useSession(): Session {
  const value = useContext(Context);
  if (!value) throw new Error('SessionProvider missing');
  return value;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const current = useRef<string | null>(null);
  current.current = token ?? null;
  useEffect(() => { void secrets.get('token').then(setToken); }, []);

  const change = useCallback(async (next: string | null) => {
    current.current = next;
    await secrets.set('token', next);
    setToken(next);
    client.removeQueries({ queryKey: ['my'] });
  }, [client]);

  const api = useMemo(() => createApi({ baseUrl: API_URL, token: () => current.current, onSignedOut: () => void change(null) }), [change]);
  const me = useQuery({ queryKey: ['my', 'profile'], queryFn: () => api.get<Profile>('/api/customer/me'), enabled: !!token }).data;
  const signOut = useCallback(async () => {
    const push = await forgetPush();
    await api.post(`/api/customer/logout${push ? `?pushToken=${encodeURIComponent(push)}` : ''}`).catch(() => {});
    await change(null);
  }, [api, change]);
  const value = useMemo<Session>(() => ({ api, ready: token !== undefined, signedIn: !!token, me, signIn: change, signOut }), [api, token, me, change, signOut]);
  return <Context value={value}>{children}</Context>;
}

export function useBranches(): UseQueryResult<PublicBranch[]> {
  const { api } = useSession();
  return useQuery({ queryKey: ['branches'], queryFn: () => api.get<PublicBranch[]>('/api/public/branches'), refetchInterval: 60_000 });
}

export function useConfig(): PublicConfig {
  const { api } = useSession();
  return useQuery({ queryKey: ['config'], queryFn: () => api.get<PublicConfig>('/api/public/config'), refetchInterval: 60_000 }).data ?? { deliveryFee: 200, deliveryRadiusKm: 4, lekPerPoint: 10, deliveryMinutes: 30, deliveryAvailable: true };
}

export function useMenu(branchId: number | undefined): UseQueryResult<Menu> {
  const { api } = useSession();
  return useQuery({ queryKey: ['menu', branchId], queryFn: () => api.get<Menu>(`/api/public/menu?branchId=${branchId}`), enabled: branchId !== undefined, staleTime: 60_000 });
}

/** Gjuha e zgjedhur ruhet edhe te llogaria, që njoftimet të vijnë në të njëjtën gjuhë. */
export function useSaveLocale() {
  const { setLocale } = useApp();
  const { api, me } = useSession();
  return (locale: string) => { setLocale(locale); if (me) void api.put('/api/customer/me', { ...me, locale }).catch(() => {}); };
}
