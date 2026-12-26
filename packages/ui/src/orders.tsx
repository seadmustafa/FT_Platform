import { createContext, useContext, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { lek, phone, time, type Api, type Approver, type CancelReason, type CashHandover, type FoodFate, type Order, type OrderEvent, type OrderStatus, type Permission } from '@ft/shared';
import { useApp } from './app';
import { Button, Dialog, ErrorNotice, Field, Icon, Input, Tag } from './base';
import { LineOptions } from './menu';

export interface StaffAccess { api: Api; can: (p: Permission) => boolean; onAction?: () => void }
/** Paneli dhe arka hyjnë ndryshe, por porositë i trajtojnë me të njëjtat ekrane. */
export const StaffAccessContext = createContext<StaffAccess | null>(null);
function useSession(): StaffAccess {
  const value = useContext(StaffAccessContext);
  if (!value) throw new Error('StaffAccessContext missing');
  return value;
}

export const statusKind = (status: OrderStatus) => ({ PENDING: 'pink', PREPARING: 'accent', READY: 'ok', OUT_FOR_DELIVERY: 'accent', COMPLETED: '', REJECTED: 'danger', CANCELLED: 'danger' } as const)[status];
const REJECT = ['KITCHEN_FULL', 'OUT_OF_STOCK', 'CLOSING', 'TOO_FAR', 'UNREACHABLE'] as const;
const REASONS: CancelReason[] = ['CUSTOMER_LEFT', 'WRONG_ORDER', 'OUT_OF_STOCK', 'KITCHEN_DELAY', 'PAYMENT_FAILED', 'NOT_DELIVERED', 'OTHER'];
const FATES: FoodFate[] = ['DISCARDED', 'NOT_COOKED', 'GIVEN_AWAY'];

function useOrderAction() {
  const { api, onAction } = useSession();
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action, body }: { id: string; action: string; body?: unknown }) => api.post<Order>(`/api/orders/${id}/${action}`, body),
    onSettled: () => { void client.invalidateQueries({ queryKey: ['orders'] }); void client.invalidateQueries({ queryKey: ['order'] }); onAction?.(); },
  });
}

export function AcceptReject({ order }: { order: Order }) {
  const { t } = useApp();
  const action = useOrderAction();
  const [minutes, setMinutes] = useState(15);
  const [rejecting, setRejecting] = useState(false);
  if (rejecting) {
    return (
      <div className="col g8">
        <div className="check-grid">{REJECT.map((r) => <button key={r} type="button" className="option" disabled={action.isPending} onClick={() => action.mutate({ id: order.id, action: 'reject', body: { reason: r } })}>{t(`reject.${r}`)}</button>)}</div>
        <ErrorNotice error={action.error} /><Button onClick={() => setRejecting(false)}>{t('common.back')}</Button>
      </div>
    );
  }
  return (
    <div className="col g8">
      <div className="minutes" role="group" aria-label={t('orders.readyIn')}>{[10, 15, 20, 30].map((m) => <button key={m} type="button" className="option" aria-pressed={minutes === m} onClick={() => setMinutes(m)}>{t('orders.minutes', { n: m })}</button>)}</div>
      <ErrorNotice error={action.error} />
      <div className="row g8"><Button kind="ok" className="grow" busy={action.isPending} onClick={() => action.mutate({ id: order.id, action: 'accept', body: { minutes } })}>{t('orders.accept')}</Button><Button kind="outline-danger" onClick={() => setRejecting(true)}>{t('orders.reject')}</Button></div>
    </div>
  );
}

export function OrderDrawer({ id, onClose, actions }: { id: string; onClose: () => void; actions?: (order: Order) => ReactNode }) {
  const { t, text } = useApp();
  const { api, can } = useSession();
  const action = useOrderAction();
  const [cancelling, setCancelling] = useState(false);
  const { data, error, refetch } = useQuery({ queryKey: ['order', id], queryFn: () => api.get<{ order: Order; events: OrderEvent[] }>(`/api/orders/${id}`), refetchInterval: 8_000 });
  const o = data?.order;
  const a = o?.address;
  const closed = o?.status === 'CANCELLED' || o?.status === 'REJECTED';
  return (
    <Dialog side width={520} label={t('orders.title')} onClose={onClose}>
      <div className="row between" style={{ marginBottom: 14 }}>
        <div className="row g12"><span className="num" style={{ fontSize: 52 }}>{o?.number}</span>{o && <Tag kind={statusKind(o.status)}>{t(`status.${o.status}`)}</Tag>}</div>
        <Button kind="quiet" icon="x" aria-label={t('common.close')} onClick={onClose} />
      </div>
      <ErrorNotice error={error} onRetry={refetch} />
      {o && data && (cancelling ? <CancelForm order={o} onDone={() => setCancelling(false)} /> : (
        <div className="col g16">
          <div>
            <div>{t(`channel.${o.channel}`)}, {t(`fulfilment.${o.fulfilment}`).toLowerCase()}, {time(o.createdAt)}{o.createdBy && `. ${t('orders.takenBy')}: ${o.createdBy}`}</div>
            {o.promisedAt && !closed && <div className="bold">{t('orders.promised')} {time(o.promisedAt)}</div>}
          </div>
          {(o.customerName || o.customerPhone || a) && (
            <div className="notice" style={{ alignItems: 'flex-start' }}><Icon name={a ? 'pin' : 'user'} />
              <div><b>{o.customerName}</b> {o.customerPhone && <a href={`tel:${o.customerPhone}`}>{phone(o.customerPhone)}</a>}
                {a && <>{a.landmark && <div className="bold">{a.landmark}</div>}<div>{a.street}</div>{(a.entrance || a.floor || a.apartment) && <div>{t('orders.floor', { entrance: a.entrance ?? '-', floor: a.floor ?? '-', apartment: a.apartment ?? '-' })}</div>}</>}
              </div></div>
          )}
          {o.note && <div className="notice"><Icon name="doc" />{o.note}</div>}
          <div>
            {o.lines.map((l, i) => <div key={i} className="order-line"><div className={`row between bold ${o.status === 'CANCELLED' ? 'struck' : ''}`}><span>{l.quantity} × {text(l.name)}</span><span>{lek(l.quantity * l.unitPrice)}</span></div><LineOptions line={l} /></div>)}
            <div className="col g4" style={{ paddingTop: 12 }}>
              {(o.discount > 0 || o.deliveryFee > 0) && <div className="row between"><span>{t('orders.subtotal')}</span><span>{lek(o.subtotal)}</span></div>}
              {o.discount > 0 && <div className="row between"><span>{t('orders.discount')}</span><span>{lek(-o.discount)}</span></div>}
              {o.deliveryFee > 0 && <div className="row between"><span>{t('orders.deliveryFee')}</span><span>{lek(o.deliveryFee)}</span></div>}
              <div className="row between"><span className="bold">{t('common.total')}, {t(`payment.${o.paymentMethod}`)}{o.paidAt && <> <Tag kind="ok">{t('orders.paid')}</Tag></>}</span><span className="display" style={{ fontSize: 30 }}>{lek(o.total)}</span></div>
              {o.cashTendered && <div className="row between"><span>{t('orders.cashTendered')} {lek(o.cashTendered)}</span><b>{t('orders.change')} {lek(o.cashTendered - o.total)}</b></div>}
            </div>
          </div>
          {o.cancellation && (
            <div className="notice danger" style={{ display: 'block' }}>
              {([['cancel.document', o.cancellation.documentNo], ['cancel.reason', t(`cancel.${o.cancellation.reason}`)], ['cancel.food', t(`cancel.${o.cancellation.foodFate}`)], ['cancel.requestedBy', o.cancellation.requestedBy], ['cancel.approvedBy', o.cancellation.approvedBy]] as const).map(([k, v]) => <div key={k} className="row between g12"><span>{t(k)}</span><b className="right">{v}</b></div>)}
              {o.cancellation.note && <div>“{o.cancellation.note}”</div>}
            </div>
          )}
          <ErrorNotice error={action.error} />
          {actions?.(o)}
          {o.status === 'PENDING' && can('ACCEPT_ORDERS') && <AcceptReject order={o} />}
          {o.status === 'PREPARING' && can('RUN_KITCHEN') && <Button kind="ok" big busy={action.isPending} onClick={() => action.mutate({ id, action: 'ready' })}>{t('orders.markReady')}</Button>}
          {o.status === 'READY' && o.fulfilment !== 'DELIVERY' && <Button kind="accent" big busy={action.isPending} onClick={() => action.mutate({ id, action: 'complete' })}>{t('orders.markCompleted')}</Button>}
          {o.status === 'READY' && o.fulfilment === 'DELIVERY' && can('SELL') && <Button kind="accent" big busy={action.isPending} onClick={() => action.mutate({ id, action: 'complete' })}>{t('orders.markCompleted')}</Button>}
          {!closed && o.status !== 'PENDING' && can('REQUEST_CANCEL') && <Button kind="outline-danger" onClick={() => setCancelling(true)}>{t('orders.cancel')}</Button>}
          <div><h3 style={{ marginBottom: 6 }}>{t('orders.timeline')}</h3>
            <ol className="timeline">{data.events.map((e, i) => <li key={i}><span className="muted">{time(e.at)}</span><span><b>{t(`status.${e.to}`)}</b>{e.by && ` · ${e.by}`}</span></li>)}</ol></div>
        </div>
      ))}
    </Dialog>
  );
}

function CancelForm({ order, onDone }: { order: Order; onDone: () => void }) {
  const { t } = useApp();
  const { api } = useSession();
  const action = useOrderAction();
  const [reason, setReason] = useState<CancelReason | null>(null);
  const [fate, setFate] = useState<FoodFate | null>(null);
  const [note, setNote] = useState('');
  const [approver, setApprover] = useState<number | null>(null);
  const [pin, setPin] = useState('');
  const approvers = useQuery({ queryKey: ['approvers', order.branchId], queryFn: () => api.get<Approver[]>(`/api/staff/approvers?branchId=${order.branchId}`) });
  const chosen = approvers.data?.find((a) => a.id === approver);
  const complete = reason && fate && approver && pin.length >= 4 && (reason !== 'OTHER' || note.trim());
  const submit = () => action.mutate({ id: order.id, action: 'cancel', body: { reason, foodFate: fate, note: note.trim() || undefined, approverId: approver, approverPin: pin } }, { onSuccess: onDone, onError: () => setPin('') });
  return (
    <div className="col" style={{ gap: 20 }}>
      <h2>{t('orders.cancelOrder', { number: order.number })}</h2>
      <p>{t('cancel.keeps')}</p>
      <div className="field" role="group" aria-label={t('cancel.why')}><span>{t('cancel.why')}</span><div className="check-grid">{REASONS.map((r) => <button key={r} type="button" className="option" aria-pressed={reason === r} onClick={() => setReason(r)}>{t(`cancel.${r}`)}</button>)}</div></div>
      {reason === 'OTHER' && <Field label={t('common.note')}><textarea className="input" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></Field>}
      <div className="field" role="group" aria-label={t('cancel.food')}><span>{t('cancel.food')}</span><div className="check-grid">{FATES.map((f) => <button key={f} type="button" className="option" aria-pressed={fate === f} onClick={() => setFate(f)}>{t(`cancel.${f}`)}</button>)}</div></div>
      <div className="field" role="group" aria-label={t('cancel.approver')}><span className="row g8"><Icon name="lock" size={18} />{t('cancel.approver')}</span>
        {approvers.data?.length === 0 && <p className="danger">{t('cancel.noApprovers')}</p>}
        <div className="check-grid">{approvers.data?.map((a) => <button key={a.id} type="button" className="option" aria-pressed={approver === a.id} onClick={() => { setApprover(a.id); setPin(''); }}>{a.displayName}</button>)}</div></div>
      {chosen && <Field label={t('cancel.pin', { name: chosen.displayName })}><Input type="password" inputMode="numeric" autoComplete="off" maxLength={6} autoFocus value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} /></Field>}
      <ErrorNotice error={action.error} />
      <div className="row between"><span>{t('cancel.refund')}</span><span className="display" style={{ fontSize: 30 }}>{lek(order.total)}</span></div>
      <div className="row g8"><Button kind="danger" big className="grow" disabled={!complete} busy={action.isPending} onClick={submit}>{t('cancel.confirm')}</Button><Button big onClick={onDone}>{t('common.back')}</Button></div>
    </div>
  );
}

/** Paratë e motoristit: numërohen para se të hyjnë në sirtar, dhe çfarë mungon mbetet e tij. */
export function ReceiveCash({ cash, onClose }: { cash: CashHandover; onClose: () => void }) {
  const { t } = useApp();
  const { api } = useSession();
  const [counted, setCounted] = useState('');
  const title = t('dispatch.receiveTitle', { name: cash.courier });
  const save = useMutation({ mutationFn: () => api.post(`/api/deliveries/handovers/${cash.id}/receive`, { counted: Number(counted) }), onSuccess: onClose });
  return (
    <Dialog label={title} onClose={onClose}>
      <form className="col g16" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <div className="row between"><h2>{title}</h2><Button kind="quiet" icon="x" aria-label={t('common.close')} onClick={onClose} /></div>
        <div className="row between"><span>{cash.branch}, {time(cash.at)}</span><b>{lek(cash.amount)}</b></div>
        <Field label={t('dispatch.counted')}><Input autoFocus required inputMode="numeric" className="amount" value={counted} onChange={(e) => setCounted(e.target.value.replace(/\D/g, '').slice(0, 7))} /></Field>
        <p className="muted">{t('dispatch.countedHint')}</p>
        <ErrorNotice error={save.error} />
        <Button type="submit" kind="accent" big busy={save.isPending} disabled={!counted}>{t('dispatch.receive')}</Button>
      </form>
    </Dialog>
  );
}
