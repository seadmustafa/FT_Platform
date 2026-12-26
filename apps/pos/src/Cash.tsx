import { useState } from 'react';
import { ApiError, countDrawer, lek, NOTES, shiftLines, time, type CashEntryKind, type ShiftReport } from '@ft/shared';
import { Button, ErrorNotice, Field, Input, useApp } from '@ft/ui';
import { Paper } from './Done';
import { printReceipt } from './printer';
import { useTill } from './session';

export function CashDrawer({ onDone, onClose }: { onDone: () => void; onClose: () => void }) {
  const { t } = useApp();
  const { till, shift } = useTill();
  const [kind, setKind] = useState<CashEntryKind>('EXPENSE');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<unknown>(null);
  return (
    <main className="till-page two">
      <form className="col g16" onSubmit={(e) => { e.preventDefault(); till.cashEntry(kind, Number(amount), note.trim()).then(onDone, setError); }}>
        <h1>{t('pos.drawer')}</h1>
        <div className="col g8">{(['EXPENSE', 'DROP', 'ADD'] as const).map((k) => <button key={k} type="button" className="option" aria-pressed={kind === k} onClick={() => setKind(k)}><span><b>{t(`shift.${k}`)}</b><br /><span className="muted">{t(`shift.${k}.hint`)}</span></span></button>)}</div>
        <Field label={t('pos.amount')}><Input required inputMode="numeric" className="amount" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 7))} /></Field>
        <Field label={t('pos.what')}><Input required maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <ErrorNotice error={error} />
        <Button type="submit" kind="accent" big disabled={!Number(amount) || !note.trim()}>{t('common.save')}</Button>
      </form>
      <aside className="pane">
        <h2>{t('shift.of', { name: shift!.staff })}</h2>
        <div className="row between"><span>{t('shift.openedAt')}</span><b>{time(shift!.openedAt)}</b></div>
        <div className="row between"><span>{t('shift.float')}</span><b>{lek(shift!.openingFloat)}</b></div>
        <p className="muted">{t('pos.closeHint')}</p>
        <Button kind="strong" big onClick={onClose}>{t('pos.closeShift')}</Button>
      </aside>
    </main>
  );
}

/** Numërimi vjen i pari; shuma që pritet del vetëm pasi arkëtari ka mbaruar. */
export function CloseShift({ onBack, onDone }: { onBack: () => void; onDone: () => void }) {
  const { t } = useApp();
  const { till, info, offlineSince, waiting } = useTill();
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [gap, setGap] = useState<{ expected: number; difference: number } | null>(null);
  const [explanation, setExplanation] = useState('');
  const [report, setReport] = useState<ShiftReport | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const counted = countDrawer(counts);
  const close = async () => {
    setBusy(true);
    setError(null);
    try { setReport(await till.endShift(counts, explanation.trim() || undefined)); } catch (e) {
      if (e instanceof ApiError && e.code === 'explanation_required') setGap(e.details as unknown as { expected: number; difference: number }); else setError(e);
    } finally { setBusy(false); }
  };
  if (report) {
    const lines = shiftLines(report, info!, 'sq');
    return <main className="till-page shift-done"><h1>{t('pos.shiftClosed')}</h1><Paper lines={lines} /><div className="row g8"><Button icon="print" big onClick={() => void printReceipt(lines)}>{t('pos.print')}</Button><Button kind="strong" big onClick={onDone}>{t('common.close')}</Button></div></main>;
  }
  return (
    <main className="till-page two">
      <section>
        <div className="row g12"><Button icon="back" aria-label={t('common.back')} onClick={onBack} /><h1>{t('pos.count')}</h1></div>
        <table className="table count"><thead><tr><th>{t('pos.note')}</th><th>{t('pos.pieces')}</th><th className="right">{t('pos.amount')}</th></tr></thead>
          <tbody>{NOTES.map((n) => { const count = counts[n] ?? 0; const set = (value: number) => { setCounts({ ...counts, [n]: Math.max(0, Math.min(9999, value)) }); setGap(null); }; return (
            <tr key={n}><td className="bold">{lek(n)}</td><td><div className="row g8"><Button icon="minus" aria-label={t('pos.less', { name: lek(n) })} onClick={() => set(count - 1)} /><Input inputMode="numeric" className="count-input" aria-label={lek(n)} value={count || ''} placeholder="0" onChange={(e) => set(Number(e.target.value.replace(/\D/g, '')))} /><Button icon="plus" aria-label={t('pos.more', { name: lek(n) })} onClick={() => set(count + 1)} /></div></td><td className="right">{lek(count * n)}</td></tr>); })}</tbody></table>
      </section>
      <aside className="pane">
        <h2>{t('shift.counted')}</h2>
        <div className="display count-total">{lek(counted)}</div>
        {gap && <><div className="row between"><span>{t('shift.expected')}</span><b>{lek(gap.expected)}</b></div>
          <div className="gap"><b>{t(gap.difference < 0 ? 'shift.missing' : 'shift.over')}</b><span className="display">{lek(Math.abs(gap.difference))}</span></div>
          <Field label={t('shift.explanation')}><textarea className="input" maxLength={300} value={explanation} onChange={(e) => setExplanation(e.target.value)} /></Field></>}
        {(offlineSince || waiting.length > 0) && <p className="bold">{t('error.shift_needs_internet')}</p>}
        <ErrorNotice error={error} />
        <Button kind="strong" big busy={busy} disabled={counted === 0 || (!!gap && !explanation.trim())} onClick={close}>{t(gap ? 'pos.closeWithGap' : 'pos.closeShift')}</Button>
      </aside>
    </main>
  );
}
