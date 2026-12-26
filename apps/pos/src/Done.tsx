import { useEffect } from 'react';
import { kitchenLines, lek, receiptLines, type OrderReceipt, type PrintLine } from '@ft/shared';
import { Button, Icon, useApp } from '@ft/ui';
import { paperClass, printReceipt } from './printer';
import { useTill } from './session';

/** Letra siç del nga printeri. */
export function Paper({ lines }: { lines: PrintLine[] }) {
  return <div className="paper">{lines.map((l, i) => <div key={i} className={paperClass(l)}><span>{l.left}</span>{l.right && <span>{l.right}</span>}</div>)}</div>;
}

export function Done({ receipt: sold, onPrint, onNext }: { receipt: OrderReceipt; onPrint: (receipt: OrderReceipt) => void; onNext: () => void }) {
  const { t } = useApp();
  const { info, recent } = useTill();
  // Pas dërgimit kuponi merr numrin e kthyer nga serveri.
  const receipt = recent.find((r) => r.order.id === sold.order.id) ?? sold;
  const { order } = receipt;
  const document = receipt.documents.at(-1)!;
  const change = (order.cashTendered ?? order.total) - order.total;
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) onNext(); };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [onNext]);
  return (
    <main className="done">
      <section className="done-number">
        <p className="bold">{t(order.channel === 'COUNTER' ? (order.offline ? 'pos.doneOffline' : 'pos.done') : 'pos.donePaid')}</p>
        <div className="display">{order.number}</div>
        <div className="row between wrap g12"><div>{change > 0 && <><span>{t('pos.giveBack')}</span><div className="display done-change">{lek(change)}</div></>}</div><Button kind="strong" big autoFocus onClick={onNext}>{t('pos.newOrder')}</Button></div>
      </section>
      <section className="done-paper">
        <div className="row g8 bold"><Icon name={document.nivf ? 'ok' : 'clock'} />{t(document.nivf ? 'pos.docRegistered' : 'pos.docWaiting')}</div>
        <Paper lines={receiptLines(order, document, info!, 'sq')} />
        <div className="row g8 wrap"><Button icon="print" className="grow" onClick={() => onPrint(receipt)}>{t('pos.print')}</Button><Button icon="menu" className="grow" onClick={() => void printReceipt(kitchenLines(order, 'sq'))}>{t('pos.printKitchen')}</Button></div>
      </section>
    </main>
  );
}
