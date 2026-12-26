import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { kitchenLines, lek, receiptLines, time, type CartLine, type CashHandover, type Order, type OrderReceipt } from '@ft/shared';
import { AcceptReject, Button, Dialog, ErrorNotice, Field, Icon, Input, LineOptions, ReceiveCash, Tag, useApp } from '@ft/ui';
import { CashDrawer, CloseShift } from './Cash';
import { Done } from './Done';
import { Lock, useNow } from './Lock';
import { OrderList } from './OrderList';
import { Pay, type PayResult } from './Pay';
import { Phone } from './Phone';
import { canPrintDirectly, printerSettings, printKitchen, printReceipt } from './printer';
import { Sell } from './Sell';
import { Settings } from './Settings';
import { useTill } from './session';
import { ding } from './voice';

export type View = { at: 'sell' | 'orders' | 'phone' | 'cash' | 'close' | 'settings' } | { at: 'pay'; order?: Order } | { at: 'done'; receipt: OrderReceipt };
const PRINTED = 'ft.kitchen.printed';

export function TillScreen() {
  const { t } = useApp();
  const { till, me, info, shift, orders, offlineSince } = useTill();
  const [view, setView] = useState<View>({ at: 'sell' });
  const [cart, setCart] = useState<CartLine[]>([]);
  const [parked, setParked] = useState<CartLine[][]>([]);
  const [fulfilment, setFulfilment] = useState<'PICKUP' | 'DINE_IN'>('PICKUP');
  const [incoming, setIncoming] = useState(false);
  const [printError, setPrintError] = useState<unknown>(null);
  const pending = orders.filter((o) => o.status === 'PENDING');

  const heard = useRef(new Set<string>());
  useEffect(() => {
    if (pending.some((o) => !heard.current.has(o.id))) ding();
    heard.current = new Set(pending.map((o) => o.id));
    if (!pending.length) setIncoming(false);
  }, [pending.map((o) => o.id).join()]);

  // Porositë që nuk lindin në këtë arkë printohen në kuzhinë vetëm nga arka ku kjo është ndezur.
  useEffect(() => {
    if (!printerSettings().kitchenAlways || !canPrintDirectly()) return;
    const printed: string[] = JSON.parse(localStorage.getItem(PRINTED) ?? '[]');
    const fresh = orders.filter((o) => o.status === 'PREPARING' && o.channel !== 'COUNTER' && !printed.includes(o.id));
    if (!fresh.length) return;
    localStorage.setItem(PRINTED, JSON.stringify([...fresh.map((o) => o.id), ...printed].slice(0, 300)));
    for (const o of fresh) printKitchen(kitchenLines(o, 'sq')).catch(setPrintError);
  }, [orders]);

  if (!info) return <div className="splash"><p>{t('pos.firstStart')}</p></div>;
  if (!me) return <Lock info={info} unlock={(id, pin) => till.unlock(id, pin)} note={shift && <p className="muted">{t('pos.shiftOpenBy', { name: shift.staff, time: time(shift.openedAt) })}</p>} />;
  if (!shift && view.at !== 'close') return <OpenShift />;

  const print = (receipt: OrderReceipt, drawer = false) => {
    const document = receipt.documents.at(-1);
    if (!document) return;
    setPrintError(null);
    printReceipt(receiptLines(receipt.order, document, info, 'sq'), drawer).catch(setPrintError);
  };
  const finish = async ({ parts, tendered }: PayResult, order?: Order) => {
    const receipt = order ? await till.take(order, parts, tendered) : await till.sell(cart, fulfilment, parts, tendered);
    if (!order) {
      setCart([]);
      setFulfilment('PICKUP');
      if (printerSettings().kitchenAlways || receipt.order.offline) printKitchen(kitchenLines(receipt.order, 'sq')).catch(setPrintError);
    }
    if (canPrintDirectly() && printerSettings().auto) print(receipt, parts.some((p) => p.method === 'CASH'));
    setView({ at: 'done', receipt });
  };
  const home = () => setView({ at: 'sell' });
  return (
    <div className="till">
      <TopBar view={view} setView={setView} pending={pending.length} onIncoming={() => setIncoming(true)} />
      {printError ? <div className="till-alert"><ErrorNotice error={printError} /><Button icon="x" aria-label={t('common.close')} onClick={() => setPrintError(null)} /></div> : null}
      {!offlineSince && <CourierCash branchId={info.branch.id} />}
      {view.at === 'sell' && <Sell cart={cart} setCart={setCart} fulfilment={fulfilment} setFulfilment={setFulfilment} parked={parked} setParked={setParked} onPay={() => setView({ at: 'pay' })} />}
      {view.at === 'pay' && <Pay order={view.order} cart={cart} onBack={() => setView({ at: view.order ? 'orders' : 'sell' })} onPay={(result) => finish(result, view.order)} />}
      {view.at === 'done' && <Done receipt={view.receipt} onPrint={print} onNext={home} />}
      {view.at === 'orders' && <OrderList onTake={(order) => setView({ at: 'pay', order })} onPrint={print} />}
      {view.at === 'phone' && <Phone onDone={() => setView({ at: 'orders' })} />}
      {view.at === 'cash' && <CashDrawer onDone={home} onClose={() => setView({ at: 'close' })} />}
      {view.at === 'close' && <CloseShift onBack={() => setView({ at: 'cash' })} onDone={() => { home(); till.lock(); }} />}
      {view.at === 'settings' && <Settings />}
      {incoming && (
        <Dialog side width={560} label={t('orders.waiting', { n: pending.length })} onClose={() => setIncoming(false)}>
          <div className="row between" style={{ marginBottom: 14 }}><h2>{t('orders.waiting', { n: pending.length })}</h2><Button kind="quiet" icon="x" aria-label={t('common.close')} onClick={() => setIncoming(false)} /></div>
          <div className="col g16">{pending.map((o) => (
            <article key={o.id} className="ticket">
              <div className="row between"><span className="num">{o.number}</span><Tag kind="pink">{o.channel === 'WHATSAPP' && <Icon name="wa" size={16} />}{t(`channel.${o.channel}`)}</Tag></div>
              <IncomingLines order={o} />
              <div className="row between"><span>{t(`fulfilment.${o.fulfilment}`)}{o.scheduledFor && `, ${t('kitchen.for', { time: time(o.scheduledFor) })}`}</span><b>{lek(o.total)}</b></div>
              {(o.customerName || o.address) && <div>{o.customerName} {o.address && <b>{o.address.landmark || o.address.street}</b>}</div>}
              <AcceptReject order={o} />
            </article>))}</div>
        </Dialog>
      )}
    </div>
  );
}

/** Motoristi është te banaku me zarfin e filialit. */
function CourierCash({ branchId }: { branchId: number }) {
  const { t } = useApp();
  const { till } = useTill();
  const [taking, setTaking] = useState<CashHandover | null>(null);
  const { data, refetch } = useQuery({ queryKey: ['handovers', branchId], queryFn: () => till.api.get<CashHandover[]>(`/api/deliveries/handovers?branchId=${branchId}`), refetchInterval: 6_000 });
  return (
    <>
      {data?.filter((h) => !h.receivedAt).map((h) => <div key={h.id} className="till-alert"><div className="notice pink row between grow" role="status"><b>{t('pos.courierCash', { name: h.courier, amount: lek(h.amount) })}</b><Button kind="strong" onClick={() => setTaking(h)}>{t('dispatch.receive')}</Button></div></div>)}
      {taking && <ReceiveCash cash={taking} onClose={() => { setTaking(null); void refetch(); }} />}
    </>
  );
}

function IncomingLines({ order }: { order: Order }) {
  const { text } = useApp();
  return <div>{order.lines.map((l, i) => <div key={i}><b>{l.quantity} × {text(l.name)}</b><LineOptions line={l} /></div>)}{order.note && <p className="bold">“{order.note}”</p>}<span className="muted small">{time(order.createdAt)}</span></div>;
}

function TopBar({ view, setView, pending, onIncoming }: { view: View; setView: (v: View) => void; pending: number; onIncoming: () => void }) {
  const { t } = useApp();
  const { till, me, info, offlineSince, waiting, stuck, fiscalWaiting } = useTill();
  const now = useNow(10_000);
  const tabs = [['sell', 'cash', 'pos.sell'], ['orders', 'doc', 'orders.title'], ['phone', 'tel', 'pos.phone'], ['cash', 'lock', 'pos.drawer'], ['settings', 'gear', 'pos.settings']] as const;
  return (
    <header className="till-bar on-bar" data-offline={!!offlineSince}>
      <nav>{tabs.map(([at, icon, label]) => <button key={at} type="button" aria-label={t(label)} aria-current={view.at === at || (at === 'sell' && (view.at === 'pay' || view.at === 'done')) || (at === 'cash' && view.at === 'close') ? 'page' : undefined} onClick={() => setView({ at })}><Icon name={icon} size={18} /><span>{t(label)}</span>{at === 'orders' && stuck.length > 0 && <i className="till-badge">{stuck.length}</i>}</button>)}</nav>
      <div className="till-state" role="status">
        <span><Icon name={offlineSince ? 'off' : 'net'} size={18} />{offlineSince ? t('pos.offlineSince', { time: time(offlineSince) }) : t('pos.online')}</span>
        <span className="till-docs"><Icon name="doc" size={18} />{waiting.length + fiscalWaiting ? t('pos.docsWaiting', { n: waiting.length + fiscalWaiting }) : t('pos.docsSent')}</span>
      </div>
      <div className="till-state">
        {pending > 0 && <button type="button" className="till-new" onClick={onIncoming}><Icon name="bell" size={18} />{t('orders.waiting', { n: pending })}</button>}
        <button type="button" onClick={() => till.lock()} title={t('pos.lock')}><Icon name="user" size={18} />{me!.staff.displayName}</button>
        <b title={info!.branch.name}>{time(now.toISOString())}</b>
      </div>
    </header>
  );
}

function OpenShift() {
  const { t } = useApp();
  const { till, me, info } = useTill();
  const [amount, setAmount] = useState('');
  const [error, setError] = useState<unknown>(null);
  return (
    <main className="splash">
      <form className="pair-box" onSubmit={(e) => { e.preventDefault(); till.beginShift(Number(amount)).catch(setError); }}>
        <h1>{t('pos.hello', { name: me!.staff.displayName })}</h1>
        <p>{t('pos.openHint')}</p>
        <Field label={t('pos.float')}><Input autoFocus required inputMode="numeric" className="amount" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 7))} /></Field>
        <div className="seg">{[3000, 5000, 10000].map((n) => <button key={n} type="button" className="option" onClick={() => setAmount(String(n))}>{lek(n)}</button>)}</div>
        <ErrorNotice error={error} />
        <Button type="submit" kind="accent" big disabled={amount === ''}>{t('pos.openShift')}</Button>
        <Button kind="quiet" icon="back" onClick={() => till.lock()}>{t('pos.notMe')}</Button>
        <span className="muted small">{info!.branch.name}, {info!.device.name}</span>
      </form>
    </main>
  );
}
