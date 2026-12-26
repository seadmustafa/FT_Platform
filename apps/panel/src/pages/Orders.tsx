import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { lek, minutesSince, query, time, type Order } from '@ft/shared';
import { Button, ErrorNotice, Icon, Input, LineOptions, Tag, useApp } from '@ft/ui';
import { useBranches, useSession } from '../session';
import { NewOrder } from './NewOrder';
import { AcceptReject, OrderDrawer, statusKind } from './OrderDrawer';

type View = 'ALL' | 'OPEN' | 'CANCELLED';

export function Orders() {
  const { t, text } = useApp();
  const { api, can } = useSession();
  const branches = useBranches();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const branch = params.get('branch') ?? '';
  const view = (params.get('view') as View | null) ?? 'ALL';
  const set = (key: string, value: string) => setParams((p) => { if (value) p.set(key, value); else p.delete(key); return p; }, { replace: true });
  const path = `/api/orders${query({ branchId: branch, q: search, open: view === 'OPEN' || undefined, status: view === 'CANCELLED' ? 'CANCELLED' : undefined })}`;
  const { data, error, refetch } = useQuery({ queryKey: ['orders', path], queryFn: () => api.get<Order[]>(path), refetchInterval: 8_000, placeholderData: (old) => old });
  const waiting = useQuery({ queryKey: ['orders', 'pending', branch], queryFn: () => api.get<Order[]>(`/api/orders${query({ branchId: branch, open: true, status: 'PENDING' })}`), refetchInterval: 5_000, enabled: can('ACCEPT_ORDERS') }).data ?? [];
  const branchName = (id: number) => branches.find((b) => b.id === id)?.name ?? '';
  return (
    <>
      <div className="page-head">
        <h1>{t('orders.title')}</h1>
        <div className="filters">
          <Input type="search" placeholder={t('orders.searchHint')} aria-label={t('orders.searchHint')} value={search} onChange={(e) => setSearch(e.target.value)} />
          {branches.length > 1 && <select className="input" aria-label={t('common.branch')} value={branch} onChange={(e) => set('branch', e.target.value)}><option value="">{t('common.allBranches')}</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>}
          {(['ALL', 'OPEN', 'CANCELLED'] as const).map((v) => <button key={v} type="button" className="chip" aria-pressed={view === v} onClick={() => set('view', v === 'ALL' ? '' : v)}>{t(v === 'ALL' ? 'common.all' : v === 'OPEN' ? 'orders.open' : 'orders.cancelled')}</button>)}
          {can('SELL') && <Button kind="accent" icon="plus" onClick={() => setComposing(true)}>{t('orders.new')}</Button>}
        </div>
      </div>
      <ErrorNotice error={error} onRetry={refetch} />
      {waiting.length > 0 && (
        <>
          <h2 style={{ fontSize: 20, marginBottom: 12 }}>{t('orders.waiting', { n: waiting.length })}</h2>
          <div className="queue">
            {waiting.slice(0, 6).map((o) => (
              <article key={o.id} className="ticket">
                <div className="row between"><span className="num">{o.number}</span><div className="right"><Tag kind="pink">{o.channel === 'WHATSAPP' && <Icon name="wa" size={16} />}{t(`channel.${o.channel}`)}</Tag><div className="small" style={{ marginTop: 4 }}>{branchName(o.branchId)}</div></div></div>
                <div>{o.lines.map((l, i) => <div key={i}><b>{l.quantity} × {text(l.name)}</b><LineOptions line={l} /></div>)}</div>
                <div className="row between"><span>{t(`fulfilment.${o.fulfilment}`)}. {t('orders.waitingFor', { n: minutesSince(o.createdAt) })}</span><b>{lek(o.total)}</b></div>
                <AcceptReject order={o} />
              </article>
            ))}
          </div>
        </>
      )}
      <div className="scroll-x">
        <table className="table">
          <thead><tr><th>{t('orders.number')}</th><th className="hide-phone">{t('orders.time')}</th><th>{t('orders.from')}</th><th className="hide-phone">{t('orders.items')}</th><th className="right">{t('orders.value')}</th><th>{t('orders.state')}</th></tr></thead>
          <tbody>
            {data?.map((o) => (
              <tr key={o.id} className={`click ${o.status === 'CANCELLED' || o.status === 'REJECTED' ? 'bad' : ''}`} tabIndex={0} onClick={() => setSelected(o.id)} onKeyDown={(e) => { if (e.key === 'Enter') setSelected(o.id); }}>
                <td className="num">{o.number}</td><td className="hide-phone">{time(o.createdAt)}</td><td><span className="only-phone">{time(o.createdAt)} </span>{t(`channel.${o.channel}`)}{branches.length > 1 && !branch && <div className="small muted">{branchName(o.branchId)}</div>}</td>
                <td className={`hide-phone ${o.status === 'CANCELLED' ? 'struck' : ''}`}>{o.lines.map((l) => `${l.quantity > 1 ? `${l.quantity} × ` : ''}${text(l.name)}`).join(', ')}</td>
                <td className="right bold">{lek(o.total)}</td><td><Tag kind={statusKind(o.status)}>{t(`status.${o.status}`)}</Tag></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data?.length === 0 && <p className="muted" style={{ padding: '26px 12px' }}>{t('orders.none')}</p>}
      {selected && <OrderDrawer id={selected} onClose={() => setSelected(null)} />}
      {composing && <NewOrder initialBranch={Number(branch) || branches[0]?.id} onClose={() => setComposing(false)} onDone={(o) => { setComposing(false); setSelected(o.id); }} />}
    </>
  );
}
