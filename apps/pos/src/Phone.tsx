import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { date, normalizePhone, reorder, uuid, type CartLine, type KnownCustomer, type Order } from '@ft/shared';
import { Button, ErrorNotice, Field, Input, Tag, useApp } from '@ft/ui';
import { Picker } from './Sell';
import { useTill } from './session';
import { Ticket } from './Ticket';

/** Numri hap klientin: porosia dhe adresa e fundit mbushen me një prekje. */
export function Phone({ onDone }: { onDone: () => void }) {
  const { t, text, locale } = useApp();
  const { till, menu, info, offlineSince } = useTill();
  const [tel, setTel] = useState('');
  const [name, setName] = useState<string | null>(null);
  const [delivery, setDelivery] = useState(false);
  const [street, setStreet] = useState<string | null>(null);
  const [landmark, setLandmark] = useState<string | null>(null);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [editing, setEditing] = useState<CartLine | null>(null);
  const [id] = useState(uuid);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const number = normalizePhone(tel);
  const known = useQuery({ queryKey: ['known', number], queryFn: () => till.api.get<KnownCustomer>(`/api/pos/customer?phone=${encodeURIComponent(number!)}`), enabled: !!number && !offlineSince }).data;
  const fee = Number(useQuery({ queryKey: ['settings'], queryFn: () => till.api.get<Record<string, number>>('/api/settings') }).data?.['delivery.fee'] ?? 0);
  if (offlineSince) return <main className="till-page"><h1>{t('pos.phoneOrder')}</h1><p>{t('pos.phoneNeedsInternet')}</p></main>;
  if (!menu) return null;
  const shownName = name ?? known?.name ?? '';
  const shownStreet = street ?? known?.lastAddress?.street ?? '';
  const shownLandmark = landmark ?? known?.lastAddress?.landmark ?? '';
  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      const saved = street === null && landmark === null ? known?.lastAddress : undefined;
      await till.api.post<Order>('/api/orders', {
        id, branchId: info!.device.branchId, channel: 'PHONE', fulfilment: delivery ? 'DELIVERY' : 'PICKUP', customerName: shownName.trim() || undefined, customerPhone: number,
        address: delivery ? saved ?? { street: shownStreet, landmark: shownLandmark || undefined } : undefined, lines: cart.map(({ productId, quantity, optionIds, note }) => ({ productId, quantity, optionIds, note })),
      });
      await till.sync();
      onDone();
    } catch (e) { setError(e); setBusy(false); }
  };
  return (
    <main className="till-body with-caller">
      <section className="caller">
        <h1>{t('pos.phoneOrder')}</h1>
        <Field label={t('common.phone')}><Input autoFocus type="tel" inputMode="tel" placeholder="069 555 0142" value={tel} onChange={(e) => { setTel(e.target.value); setName(null); setStreet(null); setLandmark(null); }} /></Field>
        {known && known.orders > 0 && <div className="caller-card"><div className="row between"><b>{known.name || t('pos.noName')}</b><Tag kind="ok">{t('pos.known')}</Tag></div>
          <div className="muted">{t('pos.knownOrders', { n: known.orders })}{known.lastOrder && `, ${date(known.lastOrder.createdAt, locale)}`}</div>
          {known.lastOrder && <><div>{known.lastOrder.lines.map((l) => `${l.quantity} × ${text(l.name)}`).join(', ')}</div><Button kind="accent" onClick={() => setCart(reorder(menu, known.lastOrder!))}>{t('pos.repeat')}</Button></>}</div>}
        <Field label={t('common.name')}><Input maxLength={80} value={shownName} onChange={(e) => setName(e.target.value)} /></Field>
        <div className="seg">{[false, true].map((d) => <button key={String(d)} type="button" className="option" aria-pressed={delivery === d} onClick={() => setDelivery(d)}>{t(d ? 'fulfilment.DELIVERY' : 'fulfilment.PICKUP')}</button>)}</div>
        {delivery && <><Field label={t('compose.landmark')}><Input maxLength={200} value={shownLandmark} onChange={(e) => setLandmark(e.target.value)} /></Field><Field label={t('compose.street')}><Input maxLength={160} value={shownStreet} onChange={(e) => setStreet(e.target.value)} /></Field>{known?.lastAddress && street === null && landmark === null && <p className="muted">{t('pos.readAddress')}</p>}</>}
      </section>
      <Picker menu={menu} cart={cart} setCart={setCart} editing={editing} onEdited={() => setEditing(null)} />
      <Ticket number="" label={shownName || t('channel.PHONE')} menu={menu} cart={cart} onChange={setCart} onEdit={setEditing} extra={delivery ? { label: t('orders.deliveryFee'), amount: fee } : undefined}
        footer={<><ErrorNotice error={error} /><Button kind="accent" big className="pay-button" busy={busy} disabled={!cart.length || !number || (delivery && !shownStreet.trim())} onClick={send}>{t('compose.send')}</Button></>} />
    </main>
  );
}
