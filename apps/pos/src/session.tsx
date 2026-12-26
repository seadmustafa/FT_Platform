import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Permission } from '@ft/shared';
import { StaffAccessContext } from '@ft/ui';
import { openStore } from './local';
import { Till, type Snapshot } from './till';

export const API_URL: string = import.meta.env.VITE_API_URL ?? '';
export const DEVICE_TOKEN = 'ft.device';

const Context = createContext<Till | null>(null);
const queries = new QueryClient({ defaultOptions: { queries: { staleTime: 3_000, retry: 1, networkMode: 'always' }, mutations: { networkMode: 'always' } } });

export function useTill(): Snapshot & { till: Till; can: (p: Permission) => boolean } {
  const till = useContext(Context)!;
  const state = useSyncExternalStore(till.subscribe, till.snapshot);
  return { ...state, till, can: (p) => state.me?.permissions.includes(p) ?? false };
}

/** Një arkë hapet vetëm në një dritare, përndryshe dy dritare do të jepnin të njëjtin numër kuponi. */
export function TillProvider({ token, busy, children }: { token: string; busy: ReactNode; children: ReactNode }) {
  const [till, setTill] = useState<Till | null>(null);
  const [taken, setTaken] = useState(false);
  useEffect(() => {
    let stopped = false;
    let release = () => {};
    let current: Till | undefined;
    const open = async () => {
      current = new Till(await openStore(), token, API_URL);
      if (stopped) return;
      await current.start();
      if (stopped) current.stop(); else setTill(current);
    };
    // Në React Strict Mode efekti hapet dy herë; kyçi lirohet nga e para, prandaj pritet pak.
    const signal = AbortSignal.timeout(1_500);
    navigator.locks.request('ft-arka', { signal }, () => { if (stopped) return; void open(); return new Promise<void>((ok) => { release = ok; }); }).catch(() => { if (!stopped) setTaken(true); });
    return () => { stopped = true; current?.stop(); release(); };
  }, [token]);
  if (taken) return <>{busy}</>;
  if (!till) return null;
  return <Context value={till}><Access>{children}</Access></Context>;
}

function Access({ children }: { children: ReactNode }) {
  const { till, me } = useTill();
  const access = useMemo(() => ({ api: till.api, can: (p: Permission) => me?.permissions.includes(p) ?? false, onAction: () => void till.sync() }), [till, me]);
  return <StaffAccessContext value={access}><QueryClientProvider client={queries}>{children}</QueryClientProvider></StaffAccessContext>;
}
