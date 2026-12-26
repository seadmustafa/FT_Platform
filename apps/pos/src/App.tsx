import { useEffect, useState } from 'react';
import { ApiError, createApi, type DeviceInfo } from '@ft/shared';
import { Logo, useApp } from '@ft/ui';
import { Hall } from './Hall';
import { Kitchen } from './Kitchen';
import { Pair } from './Pair';
import { TillScreen } from './TillScreen';
import { API_URL, DEVICE_TOKEN, TillProvider } from './session';

const INFO = 'ft.device.info';

/** E njëjta pajisje hapet si arkë, kuzhinë ose sallë, sipas asaj që zgjodhi përgjegjësi kur e lidhi. */
export function App() {
  const { t } = useApp();
  const [token, setToken] = useState(() => localStorage.getItem(DEVICE_TOKEN));
  const [info, setInfo] = useState<DeviceInfo | null>(() => JSON.parse(localStorage.getItem(INFO) ?? 'null') as DeviceInfo | null);
  const forget = () => { localStorage.removeItem(DEVICE_TOKEN); localStorage.removeItem(INFO); setToken(null); setInfo(null); };
  useEffect(() => {
    if (!token) return;
    const load = () => createApi({ baseUrl: API_URL, token: () => null, headers: { 'X-Device': token } }).get<DeviceInfo>('/api/public/device')
      .then((next) => { localStorage.setItem(INFO, JSON.stringify(next)); setInfo(next); })
      .catch((e: unknown) => { if (e instanceof ApiError && e.code === 'device_unknown') forget(); });
    void load();
    const timer = setInterval(load, 60_000);
    return () => clearInterval(timer);
  }, [token]);

  if (!token) return <Pair onPaired={(next) => { localStorage.setItem(DEVICE_TOKEN, next); setToken(next); }} />;
  if (!info) return <div className="splash"><Logo size={64} /></div>;
  if (info.device.kind === 'KITCHEN') return <Kitchen token={token} info={info} />;
  if (info.device.kind === 'HALL') return <Hall token={token} info={info} />;
  return <TillProvider token={token} busy={<div className="splash"><p className="display">{t('pos.openElsewhere')}</p></div>}><TillScreen /></TillProvider>;
}
