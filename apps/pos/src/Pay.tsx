import { useState } from 'react';
import { banknotes, cartTotal, lek, number, splitChange, type CartLine, type Order } from '@ft/shared';
import { Button, ErrorNotice, Icon, useApp } from '@ft/ui';
import { Pad } from './Lock';
import { useTill } from './session';
import { Ticket } from './Ticket';
import type { PaymentPart } from './till';

export interface PayResult { parts: PaymentPart[]; tendered?: number }
type Mode = 'CASH' | 'CARD_TERMINAL' | 'MIXED';

export function Pay({ order, cart, onBack, onPay }: { order?: Order; cart: CartLine[]; onBack: () => void; onPay: (result: PayResult) => Promise<void> }) {
  const { t } = useApp();
  const { till, menu } = useTill();
  const total = order?.total ?? (menu ? cartTotal(menu, cart) : 0);
  const [mode, setMode] = useState<Mode>('CASH');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const given = Number(typed);
  const change = given - total;
  const ready = mode === 'CARD_TERMINAL' || (mode === 'CASH' ? typed !== '' && change >= 0 : given > 0 && given < total);
  const pick = (next: Mode) => { setMode(next); setTyped(''); };
  const press = (key: string) => setTyped((old) => (key === '⌫' ? old.slice(0, -1) : String(Number(old + key)).slice(0, 7)));
  const submit = async () => {
    setBusy(true);
    setError(null);
    const parts: PaymentPart[] = mode === 'MIXED' ? [{ method: 'CASH', amount: given }, { method: 'CARD_TERMINAL', amount: total - given }] : [{ method: mode, amount: total }];
    try { await onPay({ parts, tendered: mode === 'CASH' ? given : undefined }); } catch (e) { setError(e); setBusy(false); }
  };
  return (
    <main className="till-body">
      <section className="pay">
        <div className="row between wrap g12"><div className="row g12"><Button icon="back" aria-label={t('common.back')} onClick={onBack} /><h1>{t('pos.payment')}</h1></div>
          <div className="seg pay-modes" role="group" aria-label={t('pos.payment')}>{([['CASH', 'cash'], ['CARD_TERMINAL', 'card'], ['MIXED', 'cash']] as const).map(([m, icon]) => <button key={m} type="button" className="option" aria-pressed={mode === m} onClick={() => pick(m)}><Icon name={icon} />{t(`payment.${m}`)}</button>)}</div></div>
        <div className="pay-grid">
          <div className="col g16">
            <div className="pay-row"><span>{t('pos.toPay')}</span><span className="display">{lek(total)}</span></div>
            {mode === 'CASH' && <><div className="pay-row"><span>{t('pos.given')}</span><span className="display" aria-live="polite">{typed ? lek(given) : '…'}</span></div>
              <div className="pay-change" data-short={typed !== '' && change < 0}><b>{t(typed !== '' && change < 0 ? 'pos.short' : 'pos.giveBack')}</b><span className="display">{typed ? lek(Math.abs(change)) : '…'}</span>{typed && change > 0 ? <span>{splitChange(change).map((p) => `${p.count} × ${number(p.note)}`).join(', ')}</span> : null}</div></>}
            {mode === 'MIXED' && <><div className="pay-row"><span>{t('payment.CASH')}</span><span className="display">{typed ? lek(given) : '…'}</span></div><div className="pay-row"><span>{t('payment.CARD_TERMINAL')}</span><span className="display">{ready ? lek(total - given) : '…'}</span></div></>}
            {mode !== 'CASH' && <div className="pay-change"><b>{t('pos.onTerminal')}</b><span className="display">{mode === 'MIXED' ? (ready ? lek(total - given) : '…') : lek(total)}</span><span>{t('pos.terminalHint')}</span></div>}
          </div>
          {mode !== 'CARD_TERMINAL' && <div className="col g8">
            {mode === 'CASH' && <div className="quick"><Button onClick={() => setTyped(String(total))}>{t('pos.exact')}</Button>{banknotes(total).map((n) => <Button key={n} onClick={() => setTyped(String(n))}>{number(n)}</Button>)}</div>}
            <Pad onKey={press} last="00" />
          </div>}
        </div>
        <ErrorNotice error={error} />
        <Button kind="ok" big className="pay-button" disabled={!ready} busy={busy} onClick={submit}>{t('pos.finish')}</Button>
      </section>
      <Ticket number={order?.number ?? till.upcomingNumber} label={order ? t(`channel.${order.channel}`) : t('channel.COUNTER')} menu={menu} cart={cart} order={order} />
    </main>
  );
}
