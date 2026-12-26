import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { lek, number, percent, time, type Today as TodayData } from '@ft/shared';
import { Button, ErrorNotice, Icon, Tag, useApp } from '@ft/ui';
import { useSession } from '../session';

export function Today() {
  const { t } = useApp();
  const { api } = useSession();
  const navigate = useNavigate();
  const { data, error, refetch } = useQuery({ queryKey: ['today'], queryFn: () => api.get<TodayData>('/api/reports/today'), refetchInterval: 15_000 });
  if (error && !data) return <ErrorNotice error={error} onRetry={refetch} />;
  if (!data) return <p className="muted">{t('common.loading')}</p>;
  const best = Math.max(1, ...data.branches.map((b) => b.revenue));
  const bestHour = Math.max(1, ...data.hours.map((h) => h.revenue));
  const change = data.lastWeekRevenue ? data.revenue / data.lastWeekRevenue - 1 : null;
  const currentHour = Number(time(data.asOf).slice(0, 2));
  return (
    <>
      <section className="hero">
        <div><div className="bold">{t('today.revenueUntil', { time: time(data.asOf) })}</div><div className="display">{lek(data.revenue)}</div></div>
        <dl>
          <div><dt>{t('today.orders')}</dt><dd>{number(data.orders)}</dd></div>
          <div><dt>{t('today.average')}</dt><dd>{lek(data.orders ? data.revenue / data.orders : 0)}</dd></div>
          <div><dt>{t('today.lastWeek')}</dt><dd>{lek(data.lastWeekRevenue)}{change !== null && <span style={{ fontSize: 16 }}> ({change > 0 ? '+' : ''}{percent(change)})</span>}</dd></div>
        </dl>
      </section>
      <div className="split">
        <div>
          <div className="scroll-x">
            <table className="table">
              <thead><tr><th>{t('common.branch')}</th><th className="right">{t('today.revenue')}</th><th className="hide-phone" /><th className="right">{t('today.orders')}</th><th className="right hide-phone">{t('today.openNow')}</th><th className="right">{t('today.cancellations')}</th><th className="right hide-phone">{t('today.lastOrder')}</th></tr></thead>
              <tbody>
                {data.branches.map((b) => (
                  <tr key={b.branchId} className="click" tabIndex={0} onClick={() => navigate(`/branch/${b.branchId}`)} onKeyDown={(e) => { if (e.key === 'Enter') navigate(`/branch/${b.branchId}`); }}>
                    <td className="bold">{b.name}</td><td className="right bold">{lek(b.revenue)}</td>
                    <td className="bar-cell hide-phone"><div className="bar" style={{ width: `${(b.revenue / best) * 100}%` }} /></td>
                    <td className="right">{b.orders}</td><td className="right hide-phone">{b.open}</td>
                    <td className={`right ${b.cancellations / Math.max(1, b.orders) > 0.05 ? 'danger bold' : ''}`}>{b.cancellations}</td>
                    <td className="right muted hide-phone">{b.lastOrderAt ? time(b.lastOrderAt) : t('today.noOrders')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data.hours.length > 0 && (
            <section className="section"><h2>{t('today.byHour')}</h2>
              <div className="hours">{data.hours.map((h) => <div key={h.hour} className={h.hour === currentHour ? 'now' : ''} title={lek(h.revenue)}><i style={{ height: `${(h.revenue / bestHour) * 100}%` }} />{h.hour}</div>)}</div>
            </section>
          )}
        </div>
        <div>
          <h2 style={{ fontSize: 20, marginBottom: 6 }}>{t('today.attention')}</h2>
          {data.attention.length === 0 && <p className="muted">{t('today.allCalm')}</p>}
          {data.attention.map((a) => (
            <div key={`${a.branchId}${a.person}`} className="list-row" style={{ alignItems: 'flex-start' }}>
              <div className="row g12" style={{ alignItems: 'flex-start' }}><span className="danger"><Icon name="x" /></span>
                <div><div className="bold">{a.branch}</div><div>{t(a.kind === 'SELF_APPROVED' ? 'today.selfApproved' : 'today.manyCancellations', { person: a.person, n: a.count, total: lek(a.total) })}</div></div></div>
              <Button onClick={() => navigate(`/orders?branch=${a.branchId}&view=CANCELLED`)}>{t('today.review')}</Button>
            </div>
          ))}
          <section className="section"><h2>{t('today.channels')}</h2>
            {data.channels.map((c) => <div key={c.channel} className="list-row"><span>{t(`channel.${c.channel}`)}</span><span className="row g12"><span className="muted">{lek(c.revenue)}</span><Tag>{c.orders}</Tag></span></div>)}
          </section>
        </div>
      </div>
    </>
  );
}
