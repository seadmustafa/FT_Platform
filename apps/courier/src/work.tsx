import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';
import * as Location from 'expo-location';
import { ApiError, applySteps, uuid, type CourierStep, type CourierView, type QueuedStep } from '@ft/shared';
import { prefs } from '@ft/native';
import { registerPush } from './push';
import { useSession } from './session';

interface Work {
  view: CourierView | null; offline: boolean; queue: QueuedStep[]; error: unknown; clearError: () => void;
  /** Ora e serverit, që numërimi mbrapsht të dalë i saktë edhe kur ora e telefonit nuk është. */
  now: () => number;
  /** Një hap i dërgesës: zbatohet menjëherë në telefon dhe dërgohet kur ka sinjal. */
  step: (orderId: string, step: CourierStep) => void;
  /** Veprim që kërkon lidhje, p.sh. pranimi i një oferte. */
  act: (run: () => Promise<CourierView>) => Promise<boolean>;
}
const Context = createContext<Work | null>(null);

export function useWork(): Work {
  const value = useContext(Context);
  if (!value) throw new Error('WorkProvider missing');
  return value;
}

const EVERY = 3_000;

export function WorkProvider({ children }: { children: ReactNode }) {
  const { api, me } = useSession();
  const [server, setServer] = useState<CourierView | null>(null);
  const [queue, setQueue] = useState<QueuedStep[]>([]);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const waiting = useRef<QueuedStep[]>([]);
  const offset = useRef(0);
  const line = useRef<Promise<unknown>>(Promise.resolve());
  const loaded = useRef(false);
  const owner = me?.id;

  const keep = useCallback((next: QueuedStep[]) => {
    waiting.current = next;
    setQueue(next);
    void prefs.set(`queue.${owner}`, JSON.stringify(next));
  }, [owner]);
  const show = useCallback((next: CourierView) => {
    offset.current = new Date(next.now).getTime() - Date.now();
    setServer(next);
    setOffline(false);
    void prefs.set(`view.${owner}`, JSON.stringify(next));
  }, [owner]);

  /** Kërkesat shkojnë një nga një, që një përgjigje e vjetër të mos mbulojë një më të re. */
  const inLine = useCallback(<T,>(run: () => Promise<T>): Promise<T> => {
    const next = line.current.then(run, run);
    line.current = next.catch(() => {});
    return next;
  }, []);

  const flush = useCallback(async () => {
    while (waiting.current.length) {
      const [first, ...rest] = waiting.current as [QueuedStep, ...QueuedStep[]];
      try {
        const next = await api.post<CourierView>('/api/courier/steps', first);
        keep(waiting.current.filter((s) => s.id !== first.id));
        show(next);
      } catch (e) {
        // Pa lidhje, ose serveri ka një problem: provohet prapë më vonë. Një hap i refuzuar nuk i mban peng të tjerët.
        if (!(e instanceof ApiError) || e.status === 0 || e.status >= 500 || e.status === 401) throw e;
        keep(rest);
        setError(e);
      }
    }
  }, [api, keep, show]);

  const sync = useCallback(() => inLine(async () => {
    try {
      await flush();
      show(await api.get<CourierView>('/api/courier'));
    } catch (e) {
      if (e instanceof ApiError && (e.status === 0 || e.status >= 500)) setOffline(true);
    }
  }), [api, flush, inLine, show]);

  useEffect(() => {
    loaded.current = false;
    setServer(null);
    setQueue([]);
    waiting.current = [];
    if (owner === undefined) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      if (stopped) return;
      if (AppState.currentState !== 'background') await sync();
      if (!stopped) timer = setTimeout(() => void tick(), EVERY);
    };
    void Promise.all([prefs.get(`view.${owner}`), prefs.get(`queue.${owner}`)]).then(([view, steps]) => {
      if (stopped) return;
      if (view) setServer(JSON.parse(view) as CourierView);
      waiting.current = steps ? (JSON.parse(steps) as QueuedStep[]) : [];
      setQueue(waiting.current);
      loaded.current = true;
      void tick();
    });
    void registerPush(api);
    const listener = AppState.addEventListener('change', (state) => { if (state === 'active' && loaded.current) void sync(); });
    return () => { stopped = true; clearTimeout(timer); listener.remove(); };
  }, [owner, api, sync]);

  const onDuty = server?.onDuty ?? false;
  useEffect(() => {
    if (!onDuty || Platform.OS === 'web') return;
    let watch: Location.LocationSubscription | undefined;
    let stopped = false;
    void (async () => {
      if (!(await Location.requestForegroundPermissionsAsync()).granted || stopped) return;
      watch = await Location.watchPositionAsync({ accuracy: Location.Accuracy.Balanced, timeInterval: 20_000, distanceInterval: 80 }, ({ coords }) => {
        void api.put('/api/courier/location', { lat: coords.latitude, lng: coords.longitude }).catch(() => {});
      });
      if (stopped) watch.remove();
    })().catch(() => {});
    return () => { stopped = true; watch?.remove(); };
  }, [onDuty, api]);

  const step = useCallback((orderId: string, name: CourierStep) => {
    setError(null);
    keep([...waiting.current, { id: uuid(), orderId, step: name, at: new Date(Date.now() + offset.current).toISOString() }]);
    void sync();
  }, [keep, sync]);
  const act = useCallback((run: () => Promise<CourierView>) => inLine(async () => {
    setError(null);
    try {
      await flush();
      show(await run());
      return true;
    } catch (e) {
      setError(e);
      return false;
    }
  }), [flush, inLine, show]);

  const view = useMemo(() => (server ? applySteps(server, queue) : null), [server, queue]);
  const value = useMemo<Work>(() => ({ view, offline, queue, error, clearError: () => setError(null), now: () => Date.now() + offset.current, step, act }), [view, offline, queue, error, step, act]);
  return <Context value={value}>{children}</Context>;
}

/** Rifreskon ekranin çdo sekondë, për numërimet mbrapsht. */
export function useTick(): void {
  const [, set] = useState(0);
  useEffect(() => { const timer = setInterval(() => set((n) => n + 1), 500); return () => clearInterval(timer); }, []);
}
