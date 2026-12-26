import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { date, lek, query, time, type FiscalDocument } from '@ft/shared';
import { ErrorNotice, Icon, Tag, useApp } from '@ft/ui';
import { useBranches, useSession } from '../session';

/** Çdo kupon dhe dokument korrigjues, me gjendjen e dërgimit. Asnjë nuk fshihet. */
export function Receipts() {
  const { t, locale } = useApp();
  const { api } = useSession();
  const branches = useBranches();
  const [params, setParams] = useSearchParams();
  const branch = params.get('branch') ?? '';
  const waiting = params.get('waiting') === '1';
  const set = (key: string, value: string) => setParams((p) => { if (value) p.set(key, value); else p.delete(key); return p; }, { replace: true });
  const path = `/api/fiscal/documents${query({ branchId: branch, waiting: waiting || undefined })}`;
  const { data, error, refetch } = useQuery({ queryKey: ['fiscal', path], queryFn: () => api.get<FiscalDocument[]>(path), refetchInterval: 10_000, placeholderData: (old) => old });
  return (
    <>
      <div className="page-head"><h1>{t('nav.fiscal')}</h1>
        <div className="filters">
          {branches.length > 1 && <select className="input" aria-label={t('common.branch')} value={branch} onChange={(e) => set('branch', e.target.value)}><option value="">{t('common.allBranches')}</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>}
          {[false, true].map((w) => <button key={String(w)} type="button" className="chip" aria-pressed={waiting === w} onClick={() => set('waiting', w ? '1' : '')}>{t(w ? 'fiscal.waiting' : 'common.all')}</button>)}
        </div></div>
      <div className="notice" style={{ marginBottom: 18 }}><Icon name="warn" />{t('fiscal.testNotice')}</div>
      <ErrorNotice error={error} onRetry={refetch} />
      <div className="scroll-x"><table className="table">
        <thead><tr><th>{t('fiscal.number')}</th><th>{t('orders.time')}</th><th className="hide-phone">{t('common.branch')}</th><th>{t('orders.number')}</th><th className="hide-phone">NIVF</th><th className="right">{t('orders.value')}</th><th>{t('orders.state')}</th></tr></thead>
        <tbody>{data?.map((d) => (
          <tr key={d.id} className={d.kind === 'CORRECTION' ? 'bad' : ''}><td className="bold">{d.ordinal}/{d.year}/{d.series}{d.kind === 'CORRECTION' && <div className="small">{t('receipt.correction')}</div>}</td><td>{date(d.issuedAt, locale)}, {time(d.issuedAt)}</td><td className="hide-phone">{d.branch}</td><td>{d.orderNumber !== undefined && <span className="num">{d.orderNumber}</span>}{d.buyer && <div className="small">{d.buyer}<br />{d.buyerNipt}</div>}</td>
            <td className="hide-phone small muted">{d.nivf ?? ''}</td><td className="right bold">{lek(d.total)}</td><td>{d.state === 'REGISTERED' ? <Tag kind="ok">{t('fiscal.registered')}</Tag> : <Tag kind="pink">{t('fiscal.queued', { time: `${date(d.deadline, locale)} ${time(d.deadline)}` })}</Tag>}</td></tr>))}</tbody>
      </table></div>
      {data?.length === 0 && <p className="muted" style={{ padding: '26px 12px' }}>{t('fiscal.none')}</p>}
    </>
  );
}
