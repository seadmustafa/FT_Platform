import { useState } from 'react';
import { ApiError, kitchenLines, lek, phone, receiptLines, time, type Order, type OrderReceipt } from '@ft/shared';
import { Button, Dialog, ErrorNotice, Input, OrderDrawer, statusKind, Tag, useApp } from '@ft/ui';
import { Paper } from './Done';
import { printReceipt } from './printer';
import { useTill } from './session';

const unpaid = (o: Order) => !o.paidAt && (o.fulfilment !== 'DELIVERY' || (o.status === 'COMPLETED' && o.channel !== 'WOLT')) && ['PREPARING', 'READY', 'COMPLETED'].includes(o.status);

export function OrderList({ onTake, onPrint }: { onTake: (order: Order) => void; onPrint: (receipt: OrderReceipt) => void }) {
  const { t, text } = useApp();
  const { till, orders, recent, stuck, waiting, offlineSince, info, can } = useTill();
  const [search, setSearch] = useState('');
  const [view, setView] = useState<'ALL' | 'UNPAID' | 'CANCELLED'>('ALL');
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const local = recent.filter((r) => !orders.some((o) => o.id === r.order.id)).map((r) => r.order);
  const all = [...local.filter(() => offlineSince || waiting.length || stuck.length), ...orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const needle = search.replace(/\s/g, '');
  const rows = all.filter((o) => (view === 'ALL' || (view === 'UNPAID' ? unpaid(o) : o.status === 'CANCELLED')) && (!needle || String(o.number) === needle || o.customerPhone?.includes(needle.replace(/^0/, ''))));
  const reprint = async (id: string) => {
    setError(null);
    try { onPrint(offlineSince ? recent.find((r) => r.order.id === id) ?? await Promise.reject(new ApiError(0, 'offline')) : await till.api.get<OrderReceipt>(`/api/pos/orders/${id}/receipt`)); } catch (e) { setError(e); }
  };
  const own = recent.find((r) => r.order.id === selected);
  return (
    <main className="till-page">
      {stuck.length > 0 && <div className="notice danger" role="alert"><div className="grow"><b>{t('pos.stuck', { n: stuck.length })}</b><div>{stuck.map((j) => `${time(j.at)}: ${t(`error.${j.error}` as 'error.unknown')}`).join(' ')}</div></div><Button onClick={() => void till.retryStuck()}>{t('common.retry')}</Button></div>}
      <div className="row between wrap g12"><h1>{t('pos.todayOrders')}</h1>
        <div className="row g8 wrap"><Input type="search" className="till-search" placeholder={t('orders.searchHint')} aria-label={t('orders.searchHint')} value={search} onChange={(e) => setSearch(e.target.value)} />
          <div className="seg">{(['ALL', 'UNPAID', 'CANCELLED'] as const).map((v) => <button key={v} type="button" className="option" aria-pressed={view === v} onClick={() => setView(v)}>{t(v === 'ALL' ? 'common.all' : v === 'UNPAID' ? 'pos.unpaid' : 'orders.cancelled')}</button>)}</div></div></div>
      <ErrorNotice error={error} />
      <table className="table">
        <thead><tr><th>{t('orders.number')}</th><th>{t('orders.time')}</th><th>{t('orders.from')}</th><th>{t('orders.items')}</th><th className="right">{t('orders.value')}</th><th>{t('orders.state')}</th><th /></tr></thead>
        <tbody>{rows.map((o) => (
          <tr key={o.id} className={`click ${o.status === 'CANCELLED' || o.status === 'REJECTED' ? 'bad' : ''}`} tabIndex={0} onClick={() => setSelected(o.id)} onKeyDown={(e) => { if (e.key === 'Enter') setSelected(o.id); }}>
            <td className="num">{o.number}</td><td>{time(o.createdAt)}</td><td>{t(`channel.${o.channel}`)}{o.customerPhone && <div className="small muted">{o.customerName} {phone(o.customerPhone)}</div>}</td>
            <td className={o.status === 'CANCELLED' ? 'struck' : ''}>{o.lines.map((l) => `${l.quantity > 1 ? `${l.quantity} × ` : ''}${text(l.name)}`).join(', ')}</td>
            <td className="right bold">{lek(o.total)}</td><td><Tag kind={statusKind(o.status)}>{t(`status.${o.status}`)}</Tag></td>
            <td className="right">{unpaid(o) && can('SELL') && <Button kind="accent" onClick={(e) => { e.stopPropagation(); onTake(o); }}>{t('pos.take')}</Button>}</td>
          </tr>))}</tbody>
      </table>
      {rows.length === 0 && <p className="muted">{t('orders.none')}</p>}
      {selected && (offlineSince || (own && !orders.some((o) => o.id === selected)) ? (
        <Dialog side width={480} label={t('receipt.document')} onClose={() => setSelected(null)}>
          <div className="row between" style={{ marginBottom: 14 }}><h2>{t('receipt.document')}</h2><Button kind="quiet" icon="x" aria-label={t('common.close')} onClick={() => setSelected(null)} /></div>
          {own ? <div className="col g16"><Paper lines={receiptLines(own.order, own.documents.at(-1)!, info!, 'sq')} /><Button icon="print" onClick={() => onPrint(own)}>{t('pos.print')}</Button><p className="muted">{t('pos.cancelNeedsInternet')}</p></div> : <p>{t('error.offline')}</p>}
        </Dialog>
      ) : <OrderDrawer id={selected} onClose={() => setSelected(null)} actions={(o) => <>
        {unpaid(o) && <Button kind="accent" big onClick={() => onTake(o)}>{t('pos.take')}</Button>}
        <div className="row g8 wrap">{o.paidAt && <Button icon="print" className="grow" onClick={() => void reprint(o.id)}>{t('pos.print')}</Button>}<Button icon="menu" className="grow" onClick={() => void printReceipt(kitchenLines(o, 'sq'))}>{t('pos.printKitchen')}</Button></div>
      </>} />)}
    </main>
  );
}
