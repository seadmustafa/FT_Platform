import { useQuery } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { lek, minutesSince, number, percent, query, time, type BranchCancellations, type BranchNow as Now, type Period } from '@ft/shared';
import { Button, ErrorNotice, Tag, useApp } from '@ft/ui';
import { useSession } from '../session';
import { useParam } from '../shared';
import { PeriodPicker } from './Money';

/** Një filial në këtë çast: paratë, kuzhina, stafi dhe anulimet, pa telefonuar askënd. */
export function BranchNow() {
  const { t } = useApp();
  const { api } = useSession();
  const navigate = useNavigate();
  const id = useParams().id;
  const { data: b, error, refetch } = useQuery({ queryKey: ['branch-now', id], queryFn: () => api.get<Now>(`/api/branches/${id}/now`), refetchInterval: 10_000 });
  if (!b) return error ? <ErrorNotice error={error} onRetry={refetch} /> : <p className="muted">{t('common.loading')}</p>;
  const online = b.tills.some((x) => x.online);
  const paid = Math.max(1, b.cash + b.card + b.bank + b.unpaid);
  return (
    <>
      <div className="page-head"><div className="row g8"><Button kind="quiet" icon="back" aria-label={t('common.back')} onClick={() => navigate('/today')} /><h1>{b.name}</h1>{b.tills.length > 0 && <Tag kind={online ? 'ok' : 'danger'}>{t(online ? 'now.online' : 'now.offline')}</Tag>}</div>
        <Button onClick={() => navigate(`/orders?branch=${b.branchId}`)}>{t('nav.orders')}</Button></div>
      <section className="hero"><div><div className="bold">{t('now.today')}</div><div className="display">{lek(b.revenue)}</div></div>
        <dl><div><dt>{t('today.orders')}</dt><dd>{number(b.orders)}</dd></div><div><dt>{t('today.average')}</dt><dd>{lek(b.orders ? b.revenue / b.orders : 0)}</dd></div>{b.minutesToReady !== undefined && <div><dt>{t('now.ready')}</dt><dd>{t('now.minutes', { n: b.minutesToReady })}</dd></div>}</dl></section>
      <div className="columns">
        <section><h2>{t('now.kitchen')}</h2><div className="kitchen-now">{([['waiting', b.waiting], ['preparing', b.preparing], ['readyNow', b.ready], ['outForDelivery', b.outForDelivery]] as const).map(([key, n]) => <div key={key}><span className="display">{n}</span>{t(`now.${key}`)}</div>)}</div></section>
        <section><h2>{t('now.paid')}</h2>{([['cash', b.cash], ['card', b.card], ['bank', b.bank], ['unpaid', b.unpaid]] as const).filter(([key, v]) => v !== 0 || key === 'cash' || key === 'card').map(([key, v]) => <div key={key} className="money-row"><div className="row between"><span>{t(`now.${key}`)}</span><b>{lek(v)}</b></div><i className={key === 'unpaid' ? 'pink' : 'main'} style={{ width: `${(Math.max(0, v) / paid) * 100}%` }} /></div>)}</section>
        <section><h2>{t('now.onShift')}</h2>{b.onShift.length === 0 && <p className="muted">{t('now.nobody')}</p>}{b.onShift.map((s) => <div key={s.person + s.device} className="list-row"><span><b>{s.person}</b>, {s.device.toLowerCase()}</span><span className="muted">{t('now.since', { time: time(s.since) })}</span></div>)}
          {b.tills.filter((x) => !x.online).map((x) => <div key={x.name} className="list-row"><span>{x.name}</span><span className="danger">{x.seenAt ? t('now.silent', { n: minutesSince(x.seenAt) }) : t('tills.never')}</span></div>)}</section>
      </div>
      <Cancellations id={id!} />
    </>
  );
}

function Cancellations({ id }: { id: string }) {
  const { t } = useApp();
  const { api } = useSession();
  const navigate = useNavigate();
  const [period, setPeriod] = useParam('period', 'DAY');
  const [day, setDay] = useParam('day');
  const { data: c, error } = useQuery({ queryKey: ['cancellations', id, period, day], queryFn: () => api.get<BranchCancellations>(`/api/branches/${id}/cancellations${query({ period, day })}`), placeholderData: (old) => old });
  if (!c) return <ErrorNotice error={error} />;
  const high = c.share > c.networkShare * 1.5 && c.count >= 3;
  const top = Math.max(c.share, c.networkShare, 0.0001);
  return (
    <section className="section"><div className="page-head" style={{ marginBottom: 12 }}><h2>{t('today.cancellations')}</h2><PeriodPicker period={period as Period} setPeriod={setPeriod} day={day} setDay={setDay} from={c.from} /></div>
      <div className="columns two">
        <div><p className={`conclusion ${high ? 'danger' : ''}`}>{c.count === 0 ? t('now.noCancellations') : t(c.count === 1 ? 'now.cancelledOne' : 'now.cancelled', { n: c.count, total: lek(c.total) })}</p>
          {([['now.thisBranch', c.share, high ? 'red' : 'main'], ['now.network', c.networkShare, 'ink']] as const).map(([key, v, kind]) => <div key={key} className="money-row"><div className="row between"><span>{t(key)}</span><b>{percent(v, 1)}</b></div><i className={kind} style={{ width: `${(v / top) * 100}%` }} /></div>)}</div>
        <div>{c.people.map((p) => <div key={p.person} className="list-row"><span><b>{p.person}</b>{p.selfApproved > 0 && <div className="small danger">{t('now.selfApproved', { n: p.selfApproved })}</div>}</span><span>{p.count}, {lek(p.total)}</span></div>)}
          {c.reasons.map((r) => <div key={r.reason} className="list-row"><span className="muted">{t(`cancel.${r.reason}`)}</span><span>{r.count}</span></div>)}
          {c.count > 0 && <Button full onClick={() => navigate(`/orders?branch=${id}&view=CANCELLED`)}>{t('today.review')}</Button>}</div>
      </div>
    </section>
  );
}
