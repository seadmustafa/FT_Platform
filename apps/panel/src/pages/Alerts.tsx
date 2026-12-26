import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { ALERT_KINDS, date, number, time, type AlertInbox, type AlertItem, type AlertKind, type IconName } from '@ft/shared';
import { ErrorNotice, Icon, Input, Switch, useApp } from '@ft/ui';
import { currentPush, pushSupported, startPush, stopPush } from '../push';
import { useSession } from '../session';

const ICONS: Record<AlertKind, IconName> = { CANCELLATION: 'x', TILL_OFFLINE: 'net', CASH_DIFFERENCE: 'cash', STOCK_LOW: 'box', STOCK_MISSING: 'box', PRICE_UP: 'chart', LOW_REVIEW: 'star', FISCAL_LATE: 'print', WEEKLY_REPORT: 'chart', NEW_ORDER: 'bag', DELIVERY_WAITING: 'moto', DELIVERY_RETURNED: 'moto', DELIVERY_PROBLEM: 'warn', COURIER_CASH: 'cash' };
const target = (a: AlertItem): string => {
  const branch = a.branchId ? `?branch=${a.branchId}` : '';
  switch (a.kind) {
    case 'CANCELLATION': return `/orders${branch}&view=CANCELLED`;
    case 'NEW_ORDER': return `/orders${branch}`;
    case 'DELIVERY_WAITING': case 'DELIVERY_RETURNED': case 'COURIER_CASH': return `/deliveries${branch}`;
    case 'DELIVERY_PROBLEM': return `/orders${branch}`;
    case 'TILL_OFFLINE': return `/branch/${a.branchId}`;
    case 'CASH_DIFFERENCE': return '/tills';
    case 'STOCK_LOW': case 'STOCK_MISSING': return `/stock${branch}`;
    case 'PRICE_UP': return '/recipes?tab=ingredients';
    case 'LOW_REVIEW': return '/reviews';
    case 'FISCAL_LATE': return `/receipts${branch}&waiting=1`;
    case 'WEEKLY_REPORT': return `/reports?day=${new Date(new Date(a.at).getTime() - 7 * 86_400_000).toISOString().slice(0, 10)}`;
  }
};

export function useAlerts() {
  const { locale } = useApp();
  const { api, can } = useSession();
  return useQuery({ queryKey: ['alerts', locale], enabled: can('VIEW_REVENUE'), queryFn: () => api.get<AlertInbox>(`/api/alerts?locale=${locale}`), refetchInterval: 20_000 });
}

export function UnreadAlerts() {
  const unread = useAlerts().data?.unread ?? 0;
  return unread > 0 ? <span className="badge">{unread}</span> : null;
}

export function Alerts() {
  const { t, locale } = useApp();
  const { api } = useSession();
  const client = useQueryClient();
  const navigate = useNavigate();
  const { data, error, refetch } = useAlerts();
  // Të palexuarat mbeten të theksuara sa kohë faqja është e hapur.
  const [fresh, setFresh] = useState<Set<number>>(new Set());
  const unread = data?.alerts.filter((a) => a.unread).map((a) => a.id).join(',') ?? '';
  useEffect(() => {
    if (!unread) return;
    setFresh((old) => new Set([...old, ...unread.split(',').map(Number)]));
    void api.post('/api/alerts/read').then(() => client.invalidateQueries({ queryKey: ['alerts'] }));
  }, [unread, api, client]);
  const [limit, setLimit] = useState<string | null>(null);
  const save = useMutation({ mutationFn: (preference: AlertInbox['preference']) => api.put('/api/alerts/preference', preference), onSuccess: () => { setLimit(null); void client.invalidateQueries({ queryKey: ['alerts'] }); } });
  if (!data) return error ? <ErrorNotice error={error} onRetry={refetch} /> : <p className="muted">{t('common.loading')}</p>;
  const { preference } = data;
  const mute = (kind: AlertKind, on: boolean) => save.mutate({ ...preference, muted: on ? preference.muted.filter((k) => k !== kind) : [...preference.muted, kind] });
  return (
    <>
      <div className="page-head"><h1>{t('nav.alerts')}</h1></div>
      <div className="split" style={{ marginTop: 0 }}>
        <div>
          {data.alerts.length === 0 && <p className="muted">{t('alerts.none')}</p>}
          {data.alerts.map((a) => (
            <button key={a.id} type="button" className={`alert-row ${fresh.has(a.id) ? 'fresh' : ''}`} onClick={() => navigate(target(a))}>
              <span className={['CANCELLATION', 'TILL_OFFLINE', 'CASH_DIFFERENCE', 'STOCK_MISSING', 'FISCAL_LATE'].includes(a.kind) ? 'danger' : ''}><Icon name={ICONS[a.kind]} size={24} /></span>
              <span className="grow"><b>{a.title}</b><br />{a.branch && `${a.branch}. `}{a.body}</span><span className="muted small right">{time(a.at)}<br />{date(a.at, locale)}</span></button>
          ))}
        </div>
        <div>
          <PushSwitch />
          <h3 className="section">{t('alerts.which')}</h3>
          {ALERT_KINDS.map((kind) => (
            <div key={kind} className="list-row"><span>{t(`alertKind.${kind}`)}
              {kind === 'CANCELLATION' && !preference.muted.includes(kind) && <span className="row g8" style={{ marginTop: 6 }}><span className="muted small">{t('alerts.over')}</span><Input className="slim" inputMode="numeric" aria-label={t('alerts.over')} value={limit ?? number(preference.cancelOver)} onChange={(e) => setLimit(e.target.value.replace(/\D/g, '').slice(0, 6))} onBlur={() => { if (limit !== null) save.mutate({ ...preference, cancelOver: Number(limit) }); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} /><span className="muted small">L</span></span>}</span>
              <Switch label={t(`alertKind.${kind}`)} on={!preference.muted.includes(kind)} onChange={(on) => mute(kind, on)} /></div>
          ))}
          <ErrorNotice error={save.error} />
        </div>
      </div>
    </>
  );
}

function PushSwitch() {
  const { t, locale } = useApp();
  const { api } = useSession();
  const [on, setOn] = useState(false);
  const [problem, setProblem] = useState<'denied' | 'failed' | null>(null);
  useEffect(() => { void currentPush().then((s) => setOn(!!s)); }, []);
  const toggle = async (next: boolean) => {
    setProblem(null);
    try {
      if (next) { const result = await startPush(api, locale); setOn(result === 'on'); if (result === 'denied') setProblem('denied'); }
      else { await stopPush(api); setOn(false); }
    } catch { setProblem('failed'); }
  };
  if (!pushSupported()) return <div className="pane"><b>{t('alerts.phoneTitle')}</b><p className="small" style={{ marginTop: 6 }}>{t('alerts.install')}</p></div>;
  return <div className="pane"><div className="row between g12"><b>{t('alerts.phoneTitle')}</b><Switch label={t('alerts.phoneTitle')} on={on} onChange={(v) => void toggle(v)} /></div><p className="small" style={{ marginTop: 6 }}>{t(problem === 'denied' ? 'alerts.denied' : problem === 'failed' ? 'alerts.failed' : 'alerts.phoneHint')}</p></div>;
}
