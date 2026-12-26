import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { date, lek, number, phone, query, type CustomerRow } from '@ft/shared';
import { ErrorNotice, Input, useApp } from '@ft/ui';
import { useSession } from '../session';

export function Customers() {
  const { t, locale } = useApp();
  const { api } = useSession();
  const [search, setSearch] = useState('');
  const rows = useQuery({ queryKey: ['customers', search], queryFn: () => api.get<CustomerRow[]>(`/api/crm/customers${query({ q: search })}`), placeholderData: keepPreviousData });
  return (
    <>
      <div className="page-head"><h1>{t('crm.customers')}</h1><div className="filters"><Input type="search" aria-label={t('common.search')} placeholder={t('crm.searchHint')} value={search} onChange={(e) => setSearch(e.target.value)} /></div></div>
      <ErrorNotice error={rows.error} onRetry={rows.refetch} />
      <div className="scroll-x"><table className="table">
        <thead><tr><th>{t('common.name')}</th><th>{t('common.phone')}</th><th className="right">{t('crm.orders')}</th><th className="right">{t('crm.spent')}</th><th className="right">{t('crm.points')}</th><th>{t('crm.lastOrder')}</th></tr></thead>
        <tbody>{rows.data?.map((r) => <tr key={r.id}><td className="bold">{r.name || '–'}</td><td><a href={`tel:${r.phone}`}>{phone(r.phone)}</a></td><td className="right">{number(r.orders)}</td><td className="right">{lek(r.spent)}</td><td className="right">{number(r.points)}</td><td>{r.lastOrderAt ? date(r.lastOrderAt, locale) : '–'}</td></tr>)}</tbody>
      </table></div>
      {rows.data?.length === 0 && <p className="muted" style={{ padding: '26px 12px' }}>{t('crm.noCustomers')}</p>}
    </>
  );
}
