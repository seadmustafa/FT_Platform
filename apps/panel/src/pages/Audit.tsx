import { Fragment, useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { lek, query, time, date, type AuditRow, type MessageKey } from '@ft/shared';
import { Button, ErrorNotice, Icon, Input, Tag, useApp } from '@ft/ui';
import { useBranches, useSession } from '../session';

export function Audit() {
  const { t, locale } = useApp();
  const { api } = useSession();
  const branches = useBranches();
  const [branch, setBranch] = useState('');
  const [day, setDay] = useState('');
  const rows = useInfiniteQuery({
    queryKey: ['audit', branch, day], initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam }) => api.get<AuditRow[]>(`/api/audit${query({ branchId: branch, day, before: pageParam })}`),
    getNextPageParam: (last) => (last.length === 100 ? last.at(-1)!.id : undefined),
  });
  const all = rows.data?.pages.flat() ?? [];
  const label = (row: AuditRow) => t(`action.${row.action}` as MessageKey, { subject: row.action === 'setting.updated' ? t(`setting.${row.subject}` as MessageKey) : row.subject });
  let lastDay = '';
  return (
    <>
      <div className="page-head"><h1>{t('audit.title')}</h1>
        <div className="filters"><Input type="date" aria-label={t('common.today')} value={day} onChange={(e) => setDay(e.target.value)} />
          {branches.length > 1 && <select className="input" aria-label={t('common.branch')} value={branch} onChange={(e) => setBranch(e.target.value)}><option value="">{t('common.allBranches')}</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>}</div></div>
      <div className="notice" style={{ marginBottom: 18 }}><Icon name="lock" />{t('audit.promise')}</div>
      <ErrorNotice error={rows.error} onRetry={rows.refetch} />
      <div className="scroll-x"><table className="table">
        <thead><tr><th>{t('orders.time')}</th><th>{t('common.branch')}</th><th>{t('audit.who')}</th><th>{t('audit.what')}</th><th>{t('audit.before')}</th><th>{t('audit.after')}</th><th>{t('cancel.approvedBy')}</th></tr></thead>
        <tbody>{all.map((r) => {
          const d = date(r.at, locale, 'full');
          const header = d !== lastDay && (lastDay = d);
          return (
            <Fragment key={r.id}>
              {header && <tr><td colSpan={7} className="bold" style={{ paddingTop: 20 }}>{d}</td></tr>}
              <tr className={r.selfApproved ? 'bad' : ''}><td>{time(r.at)}</td><td>{r.branch ?? t('common.allBranches')}</td><td className="bold">{r.person ?? t('common.system')}</td><td>{label(r)}</td>
                <td><Values values={r.before} /></td><td><Values values={r.after} /></td><td>{r.approvedBy}{r.selfApproved && <> <Tag kind="danger">{t('audit.selfApproved')}</Tag></>}</td></tr>
            </Fragment>
          );
        })}</tbody></table></div>
      {rows.isSuccess && all.length === 0 && <p className="muted" style={{ padding: '26px 12px' }}>{t('audit.none')}</p>}
      {rows.hasNextPage && <Button className="full" busy={rows.isFetchingNextPage} onClick={() => rows.fetchNextPage()}>{t('audit.older')}</Button>}
    </>
  );
}

/** Vlerat para dhe pas, në gjuhën e personit dhe jo si kod. */
function Values({ values }: { values?: Record<string, unknown> }) {
  const { t, locale } = useApp();
  const branches = useBranches();
  if (!values) return null;
  const show = (key: string, value: unknown): string => {
    if (typeof value === 'boolean') return t(value ? 'common.yes' : 'common.no');
    if (key === 'lines') return t('audit.lines', { n: String(value) });
    if (key === 'version') return t('audit.version', { n: String(value) });
    if (key === 'lost') return value === 0 ? '' : t('audit.lost', { amount: lek(Number(value)) });
    if (typeof value === 'number') return ['total', 'price', 'value', 'amount', 'cost'].includes(key) ? lek(value) : String(value);
    if (Array.isArray(value)) return value.map((id) => branches.find((b) => b.id === id)?.name ?? String(id)).join(', ');
    if (key === 'effectiveAt') return `${date(String(value), locale)} ${time(String(value))}`;
    const text = String(value);
    for (const prefix of ['status', 'role', 'cancel', 'reject', 'catalog', 'waste', 'cost', 'paidFrom'] as const) {
      const key = `${prefix}.${text}` as MessageKey;
      if (/^[A-Z_]+$/.test(text) && t(key) !== key) return t(key);
    }
    return text;
  };
  return <>{Object.entries(values).filter(([, v]) => v !== null && v !== '').map(([k, v]) => <div key={k}>{show(k, v)}</div>)}</>;
}
