import { useMemo, useState } from 'react';
import { QueryClient, QueryClientProvider, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { cookingTotals, createApi, minutesSince, time, type DeviceInfo, type Me, type Order } from '@ft/shared';
import { Button, ErrorNotice, Icon, LineOptions, useApp } from '@ft/ui';
import { Lock, useNow } from './Lock';
import { API_URL } from './session';

const TOKEN = 'ft.kitchen.token';
const queries = new QueryClient({ defaultOptions: { queries: { retry: 0, networkMode: 'always' }, mutations: { networkMode: 'always' } } });

export function Kitchen({ token, info }: { token: string; info: DeviceInfo }) {
  const [session, setSession] = useState(() => localStorage.getItem(TOKEN));
  const sign = (next: string | null) => { if (next) localStorage.setItem(TOKEN, next); else localStorage.removeItem(TOKEN); setSession(next); };
  const device = useMemo(() => createApi({ baseUrl: API_URL, token: () => null, headers: { 'X-Device': token } }), [token]);
  if (!session) return <Lock info={info} unlock={async (staffId, pin) => { sign((await device.post<{ token: string; user: Me }>('/api/public/device/pin', { staffId, pin })).token); }} />;
  return <QueryClientProvider client={queries}><Board info={info} session={session} onSignOut={() => sign(null)} /></QueryClientProvider>;
}

const LATE = 12;
const SOON = 6;

function Board({ info, session, onSignOut }: { info: DeviceInfo; session: string; onSignOut: () => void }) {
  const { t, text } = useApp();
  const client = useQueryClient();
  const now = useNow(5_000);
  const api = useMemo(() => createApi({ baseUrl: API_URL, token: () => session, onSignedOut: onSignOut }), [session]);
  const { data, error } = useQuery({ queryKey: ['kitchen'], queryFn: () => api.get<Order[]>(`/api/orders?open=true&branchId=${info.branch.id}`), refetchInterval: 2_500, refetchIntervalInBackground: true });
  const act = useMutation({ mutationFn: ({ id, action }: { id: string; action: 'ready' | 'call' | 'complete' }) => api.post(`/api/orders/${id}/${action}`), onSettled: () => client.invalidateQueries({ queryKey: ['kitchen'] }) });
  const due = (o: Order) => new Date(o.scheduledFor ?? o.acceptedAt ?? o.createdAt).getTime();
  const cooking = (data ?? []).filter((o) => o.status === 'PREPARING').sort((a, b) => due(a) - due(b));
  const ready = (data ?? []).filter((o) => o.status === 'READY');
  return (
    <div className="kds">
      <header>
        <h1>{t('kitchen.title')}, {info.branch.name}</h1>
        <span>{t('kitchen.count', { n: cooking.length })}</span>
        {error ? <span className="kds-off"><Icon name="off" />{t('kitchen.offline')}</span> : null}
        <span className="grow" /><b className="kds-clock">{time(now.toISOString())}</b><Button kind="quiet" icon="out" aria-label={t('login.signOut')} onClick={onSignOut} />
      </header>
      <main>
        {cooking.map((o) => {
          const minutes = minutesSince(o.acceptedAt ?? o.createdAt, now.getTime());
          return (
            <article key={o.id} className="kds-ticket" data-age={o.scheduledFor && due(o) - now.getTime() > 20 * 60_000 ? 'later' : minutes >= LATE ? 'late' : minutes >= SOON ? 'soon' : 'new'}>
              <div className="row between"><span className="num">{o.number}</span><b>{t('orders.minutes', { n: minutes })}</b></div>
              <div className="kds-from">{t(o.fulfilment === 'DELIVERY' ? 'fulfilment.DELIVERY' : `channel.${o.channel}`)}{o.scheduledFor && `, ${t('kitchen.for', { time: time(o.scheduledFor) })}`}</div>
              <div className="kds-lines">{o.lines.map((l, i) => <div key={i}><b>{l.quantity} {text(l.name)}</b><LineOptions line={l} /></div>)}</div>
              {o.note && <p className="kds-note">{o.note}</p>}
              <Button kind="ok" big disabled={act.isPending} onClick={() => act.mutate({ id: o.id, action: 'ready' })}>{t('kitchen.ready')}</Button>
            </article>
          );
        })}
        {data && cooking.length === 0 && <p className="kds-empty">{t('kitchen.empty')}</p>}
      </main>
      <ErrorNotice error={act.error} />
      <footer>
        <div className="kds-totals"><span>{t('kitchen.toCook')}</span>{cookingTotals(cooking).slice(0, 9).map((c) => <span key={c.name.sq}><b>{c.count}</b> {text(c.name)}</span>)}</div>
        {ready.length > 0 && <div className="kds-ready"><span>{t('kitchen.waiting')}</span>{ready.map((o) => (
          <div key={o.id}><span className="num">{o.number}</span>{o.fulfilment !== 'DELIVERY' && <><Button icon="snd" aria-label={t('kitchen.callAgain', { n: o.number })} title={t('kitchen.callAgain', { n: o.number })} disabled={act.isPending} onClick={() => act.mutate({ id: o.id, action: 'call' })} /><Button disabled={act.isPending} onClick={() => act.mutate({ id: o.id, action: 'complete' })}>{t('orders.markCompleted')}</Button></>}</div>))}</div>}
      </footer>
    </div>
  );
}
