import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { bigUnit, date, lek, number, parseAmount, percent, perUnit, time, uuid, type Ingredient, type MessageKey, type Movement, type MovementKind, type StockItem, type StockOverview, type Transfer } from '@ft/shared';
import { Button, Dialog, ErrorNotice, Field, Icon, Input, useApp } from '@ft/ui';
import { useBranches, useSession } from '../session';
import { BranchSelect, Chips, DialogHead, useAmount, useParam } from '../shared';

type Form = 'delivery' | 'waste' | 'transfer' | null;

export function Stock() {
  const { t } = useApp();
  const { api } = useSession();
  const branches = useBranches();
  const [chosen, setBranch] = useParam('branch');
  const [tab, setTab] = useParam('tab', 'count');
  const [form, setForm] = useState<Form>(null);
  const branch = Number(chosen) || branches[0]?.id;
  const { data, error, refetch } = useQuery({ queryKey: ['stock', branch], enabled: !!branch, queryFn: () => api.get<StockOverview>(`/api/stock/${branch}`) });
  if (!data || !branch) return error ? <ErrorNotice error={error} onRetry={refetch} /> : <p className="muted">{t('common.loading')}</p>;
  return (
    <>
      <div className="page-head"><h1>{t('nav.stock')}</h1>
        <div className="filters"><BranchSelect value={String(branch)} onChange={setBranch} /><Chips value={tab} onChange={setTab} options={[['count', t('stock.count')], ['movements', t('stock.movements')]]} />
          <Button icon="plus" onClick={() => setForm('delivery')}>{t('stock.delivery')}</Button><Button icon="minus" onClick={() => setForm('waste')}>{t('stock.waste')}</Button><Button icon="next" onClick={() => setForm('transfer')}>{t('stock.transfer')}</Button></div></div>
      {data.incoming.map((transfer) => <Incoming key={transfer.id} transfer={transfer} items={data.items} />)}
      {data.items.length === 0 ? <p>{t('stock.empty')}</p> : tab === 'count' ? <Count key={branch} data={data} /> : <Movements branch={branch} items={data.items} />}
      {form && <Entry kind={form} branch={branch} items={data.items} onClose={() => setForm(null)} />}
    </>
  );
}

function Incoming({ transfer, items }: { transfer: Transfer; items: StockItem[] }) {
  const { t, text } = useApp();
  const { api } = useSession();
  const amount = useAmount();
  const client = useQueryClient();
  const receive = useMutation({ mutationFn: () => api.post(`/api/stock/transfers/${transfer.id}/receive`), onSuccess: () => client.invalidateQueries({ queryKey: ['stock'] }) });
  const names = transfer.lines.map((l) => { const i = items.find((x) => x.ingredient.id === l.ingredientId)?.ingredient; return i ? `${text(i.name)} ${amount(l.quantity, i.unit)}` : ''; }).join(', ');
  return <div className="notice accent" style={{ marginBottom: 16 }}><Icon name="bag" /><span className="grow"><b>{t('stock.incoming', { branch: transfer.from })}</b> {names}</span><Button kind="strong" busy={receive.isPending} onClick={() => receive.mutate()}>{t('stock.receive')}</Button></div>;
}

interface Row { value: string; explanation: string }

/** Numërimi: sa duhet të jetë sipas shitjeve, sa është, dhe shpjegimi kur diferenca kalon kufirin. */
function Count({ data }: { data: StockOverview }) {
  const { t, text, locale } = useApp();
  const { api } = useSession();
  const amount = useAmount();
  const client = useQueryClient();
  const [rows, setRows] = useState<Record<number, Row>>({});
  const [all, setAll] = useState(false);
  const [id, setId] = useState(uuid);
  const limit = data.explainOver / 100;
  const set = (key: number, patch: Partial<Row>) => setRows((r) => ({ ...r, [key]: { value: '', explanation: '', ...r[key], ...patch } }));
  const counted = (i: StockItem) => { const n = parseAmount(rows[i.ingredient.id]?.value ?? ''); return n === null ? null : n * perUnit(i.ingredient.unit); };
  const share = (i: StockItem) => { const n = counted(i); return n === null || !i.countedAt ? null : i.quantity === 0 ? (n === 0 ? 0 : 1) : (n - i.quantity) / Math.abs(i.quantity); };
  const large = (i: StockItem) => Math.abs(share(i) ?? 0) > limit;
  const filled = data.items.filter((i) => counted(i) !== null);
  const waiting = filled.filter((i) => large(i) && !rows[i.ingredient.id]?.explanation.trim());
  const save = useMutation({
    mutationFn: () => api.post('/api/stock/counts', { id, branchId: data.branchId, lines: filled.map((i) => ({ ingredientId: i.ingredient.id, counted: counted(i), explanation: rows[i.ingredient.id]?.explanation.trim() || undefined })) }),
    onSuccess: () => { setRows({}); setId(uuid()); void client.invalidateQueries({ queryKey: ['stock'] }); },
  });
  const shown = data.items.filter((i) => all || i.ingredient.daily);
  const worst = filled.filter((i) => large(i) && (share(i) ?? 0) < 0).sort((a, b) => share(a)! - share(b)!)[0];
  const order = data.items.filter((i) => i.toOrder > 0).sort((a, b) => (a.daysLeft ?? 0) - (b.daysLeft ?? 0));
  const last = data.items.map((i) => i.countedAt).filter(Boolean).sort().at(-1);
  return (
    <div className="split" style={{ marginTop: 0 }}>
      <form onSubmit={(e) => { e.preventDefault(); if (!waiting.length) save.mutate(); }}>
        <div className="scroll-x"><table className="table count">
          <thead><tr><th>{t('stock.item')}</th><th className="right">{t('stock.expected')}</th><th className="right">{t('stock.counted')}</th><th className="hide-phone" style={{ width: '22%' }}>{t('stock.difference')}</th><th className="right"><span className="only-phone">±</span></th><th className="right hide-phone">{t('stock.lasts')}</th></tr></thead>
          <tbody>{shown.map((i) => {
            const s = share(i); const bad = large(i); const name = text(i.ingredient.name);
            return [
              <tr key={i.ingredient.id} className={bad ? 'bad' : ''}><td className="bold">{name}</td><td className="right">{i.countedAt ? amount(i.quantity, i.ingredient.unit) : <span className="muted">{t('stock.never')}</span>}</td>
                <td className="right"><span className="count-input"><Input inputMode="decimal" aria-label={`${t('stock.counted')}: ${name}`} value={rows[i.ingredient.id]?.value ?? ''} onChange={(e) => set(i.ingredient.id, { value: e.target.value })} /><span className="muted">{t(`unit.${bigUnit(i.ingredient.unit)}`)}</span></span></td>
                <td className="hide-phone">{s !== null && <div className={`diff ${s > 0 ? 'over' : ''} ${bad ? 'bad' : ''}`}><i style={{ width: `${Math.min(50, Math.abs(s) * 500)}%` }} /></div>}</td>
                <td className={`right ${bad ? 'danger bold' : ''}`}>{s !== null && `${s > 0 ? '+' : ''}${percent(s, 1)}`}</td><td className={`right hide-phone ${i.daysLeft !== undefined && i.daysLeft < 1 ? 'danger bold' : ''}`}>{i.daysLeft === undefined ? '' : i.daysLeft < 1 ? t('stock.today') : t('stock.days', { n: Math.floor(i.daysLeft) })}</td></tr>,
              bad && <tr key={`${i.ingredient.id}x`} className="bad"><td colSpan={6}><Input required placeholder={t('stock.explain')} aria-label={`${t('stock.explain')}: ${name}`} maxLength={200} value={rows[i.ingredient.id]?.explanation ?? ''} onChange={(e) => set(i.ingredient.id, { explanation: e.target.value })} /></td></tr>,
            ];
          })}</tbody></table></div>
        <div className="row g12 wrap" style={{ marginTop: 14 }}>
          <Button type="submit" kind="strong" big disabled={!filled.length || waiting.length > 0} busy={save.isPending}>{filled.length ? t('stock.saveCount', { n: filled.length }) : t('stock.saveEmpty')}</Button>
          {!all && data.items.some((i) => !i.ingredient.daily) && <Button big onClick={() => setAll(true)}>{t('stock.showAll')}</Button>}</div>
        <ErrorNotice error={save.error} />
        <p className="muted" style={{ marginTop: 12 }}>{t('stock.limitHint', { limit: percent(limit) })} {last && t('stock.lastCount', { when: `${date(last, locale)}, ${time(last)}` })}</p>
      </form>
      <div>
        {worst && <div className="note-dark" style={{ marginBottom: 24 }}><b className="note-title">{t('stock.short', { name: text(worst.ingredient.name), amount: amount(worst.quantity - counted(worst)!, worst.ingredient.unit) })}</b>
          <p>{worst.portion && t('stock.shortHint', { n: number((worst.quantity - counted(worst)!) / worst.portion.each), product: text(worst.portion.product), each: amount(worst.portion.each, worst.ingredient.unit) })} {t('stock.shortWhy')}</p></div>}
        <h3>{t('stock.toOrder')}</h3>
        {order.length === 0 && <p className="muted">{t('stock.nothingToOrder')}</p>}
        {order.map((i) => <div key={i.ingredient.id} className="list-row"><span>{text(i.ingredient.name)}<span className="muted small"> {t('stock.left', { amount: amount(i.quantity, i.ingredient.unit) })}</span></span><b>{amount(i.toOrder, i.ingredient.unit)}</b></div>)}
        <p className="muted small" style={{ marginTop: 12 }}>{t('stock.orderHint')}</p>
      </div>
    </div>
  );
}

const KINDS: MovementKind[] = ['DELIVERY', 'WASTE', 'COUNT', 'TRANSFER_OUT', 'TRANSFER_IN', 'SALE', 'RETURN'];

function Movements({ branch, items }: { branch: number; items: StockItem[] }) {
  const { t, text, locale } = useApp();
  const { api } = useSession();
  const amount = useAmount();
  const [kind, setKind] = useParam('kind', 'DELIVERY');
  const { data, error } = useQuery({ queryKey: ['stock', branch, 'movements', kind], queryFn: () => api.get<Movement[]>(`/api/stock/${branch}/movements?kind=${kind}`) });
  return (
    <>
      <div className="filters" style={{ marginBottom: 12 }}><Chips value={kind as MovementKind} onChange={setKind} options={KINDS.map((k) => [k, t(`movement.${k}`)])} /></div>
      <ErrorNotice error={error} />
      <div className="scroll-x"><table className="table"><thead><tr><th>{t('orders.time')}</th><th>{t('stock.item')}</th><th className="right">{t('recipes.quantity')}</th><th className="right">{t('orders.value')}</th><th className="hide-phone">{t('stock.reason')}</th></tr></thead>
        <tbody>{data?.map((m, i) => { const item = items.find((x) => x.ingredient.id === m.ingredientId)?.ingredient; return (
          <tr key={i}><td>{date(m.at, locale)}, {time(m.at)}</td><td className="bold">{item && text(item.name)}</td><td className="right">{item && amount(m.quantity, item.unit)}</td><td className="right">{lek(m.value)}</td>
            <td className="hide-phone">{[m.orderNumber !== undefined && t('stock.order', { n: m.orderNumber }), m.reason && t(`waste.${m.reason}` as MessageKey), m.note, m.by].filter(Boolean).join(', ')}</td></tr>); })}</tbody></table></div>
      {data?.length === 0 && <p className="muted" style={{ padding: '14px 12px' }}>{t('stock.noMovements')}</p>}
    </>
  );
}

interface Line { id: string; quantity: string; price: string }
const REASONS = ['EXPIRED', 'DROPPED', 'BURNT', 'STAFF_MEAL', 'OTHER'] as const;

/** Hyrje malli, humbje ose dërgim te një filial tjetër: e njëjta listë artikujsh me sasi. */
function Entry({ kind, branch, items, onClose }: { kind: Exclude<Form, null>; branch: number; items: StockItem[]; onClose: () => void }) {
  const { t, text } = useApp();
  const { api } = useSession();
  const client = useQueryClient();
  const others = useQuery({ queryKey: ['all-branches'], queryFn: () => api.get<{ id: number; name: string }[]>('/api/public/branches') }).data?.filter((b) => b.id !== branch) ?? [];
  const [id] = useState(uuid);
  const [lines, setLines] = useState<Line[]>([{ id: '', quantity: '', price: '' }]);
  const [supplier, setSupplier] = useState('');
  const [invoice, setInvoice] = useState('');
  const [reason, setReason] = useState<(typeof REASONS)[number]>('EXPIRED');
  const [note, setNote] = useState('');
  const [to, setTo] = useState('');
  const of = (l: Line): Ingredient | undefined => items.find((i) => String(i.ingredient.id) === l.id)?.ingredient;
  const change = (i: number, patch: Partial<Line>) => setLines(lines.map((l, j) => (i === j ? { ...l, ...patch } : l)));
  const priced = kind === 'delivery';
  const body = () => {
    const quantities = lines.map((l) => ({ ingredientId: Number(l.id), quantity: parseAmount(l.quantity)! * perUnit(of(l)!.unit), ...(priced ? { price: parseAmount(l.price)! } : {}) }));
    if (kind === 'delivery') return { id, branchId: branch, supplier, invoiceNo: invoice, lines: quantities };
    if (kind === 'waste') return { id, branchId: branch, reason, note: note.trim() || undefined, lines: quantities };
    return { id, fromBranchId: branch, toBranchId: Number(to), lines: quantities };
  };
  const save = useMutation({ mutationFn: () => api.post(`/api/stock/${kind === 'delivery' ? 'deliveries' : kind === 'waste' ? 'waste' : 'transfers'}`, body()), onSuccess: () => { void client.invalidateQueries({ queryKey: ['stock'] }); void client.invalidateQueries({ queryKey: ['ingredients'] }); onClose(); } });
  const valid = lines.every((l) => of(l) && (parseAmount(l.quantity) ?? 0) > 0 && (!priced || parseAmount(l.price) !== null)) && new Set(lines.map((l) => l.id)).size === lines.length
    && (kind === 'delivery' ? !!supplier.trim() : kind === 'waste' ? reason !== 'OTHER' || !!note.trim() : !!to);
  const total = priced ? lines.reduce((sum, l) => sum + (parseAmount(l.quantity) ?? 0) * (parseAmount(l.price) ?? 0), 0) : 0;
  return (
    <Dialog side width={600} label={t(`stock.${kind}`)} onClose={onClose}>
      <DialogHead title={t(`stock.${kind}`)} onClose={onClose} />
      <form className="col g16" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        {kind === 'delivery' && <div className="form-grid"><Field label={t('stock.supplier')}><Input required maxLength={80} value={supplier} onChange={(e) => setSupplier(e.target.value)} /></Field><Field label={t('stock.invoice')}><Input maxLength={40} value={invoice} onChange={(e) => setInvoice(e.target.value)} /></Field></div>}
        {kind === 'waste' && <div className="check-grid">{REASONS.map((r) => <button key={r} type="button" className="option" aria-pressed={reason === r} onClick={() => setReason(r)}>{t(`waste.${r}`)}</button>)}</div>}
        {kind === 'transfer' && <Field label={t('stock.to')}><select className="input" required value={to} onChange={(e) => setTo(e.target.value)}><option value="">{t('recipes.choose')}</option>{others.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Field>}
        <div className="col g8">{lines.map((l, i) => { const item = of(l); const up = priced && item?.cost && parseAmount(l.price) ? parseAmount(l.price)! / item.cost - 1 : 0; return (
          <div key={i}><div className={`line-edit ${priced ? 'priced' : ''}`}>
            <select className="input" required aria-label={t('stock.item')} value={l.id} onChange={(e) => change(i, { id: e.target.value })}><option value="">{t('recipes.choose')}</option>{items.map((x) => <option key={x.ingredient.id} value={x.ingredient.id}>{text(x.ingredient.name)}</option>)}</select>
            <Input required inputMode="decimal" aria-label={t('recipes.quantity')} placeholder={t('recipes.quantity')} value={l.quantity} onChange={(e) => change(i, { quantity: e.target.value })} /><span className="muted">{item && t(`unit.${bigUnit(item.unit)}`)}</span>
            {priced && <Input required inputMode="decimal" aria-label={t('stock.price')} placeholder={t('stock.price')} value={l.price} onChange={(e) => change(i, { price: e.target.value })} />}
            <Button kind="quiet" icon="x" aria-label={t('recipes.removeLine')} disabled={lines.length === 1} onClick={() => setLines(lines.filter((_, j) => j !== i))} /></div>
            {up > 0.1 && <div className="danger small bold">{t('stock.dearer', { percent: percent(up), cost: lek(item!.cost!) })}</div>}</div>); })}
          <Button icon="plus" onClick={() => setLines([...lines, { id: '', quantity: '', price: '' }])}>{t('recipes.addLine')}</Button></div>
        {priced && <><p className="muted small">{t('stock.priceHint')}</p><div className="row between"><span>{t('stock.netTotal')}</span><b style={{ fontSize: 20 }}>{lek(total)}</b></div></>}
        {kind === 'waste' && <Field label={t('common.note')}><Input required={reason === 'OTHER'} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} /></Field>}
        {kind === 'transfer' && <p className="muted small">{t('stock.transferHint')}</p>}
        <ErrorNotice error={save.error} /><Button type="submit" kind="strong" big disabled={!valid} busy={save.isPending}>{t('common.save')}</Button>
      </form>
    </Dialog>
  );
}
