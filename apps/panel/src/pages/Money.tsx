import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { date, EXPENSE_CATEGORIES, lek, number, percent, query, time, uuid, vatOf, type Buyer, type Expense, type ExpenseCategory, type Invoice, type Order, type PaidFrom, type Period, type Profit } from '@ft/shared';
import { Button, Dialog, ErrorNotice, Field, Icon, Input, Tag, useApp } from '@ft/ui';
import { useBranches, useSession } from '../session';
import { BranchSelect, Chips, DialogHead, useDownload, useParam } from '../shared';

export function Money() {
  const { t } = useApp();
  const branches = useBranches();
  const [branch, setBranch] = useParam('branch');
  const [tab, setTab] = useParam('tab', 'left');
  const [form, setForm] = useState<'expense' | 'invoice' | null>(null);
  return (
    <>
      <div className="page-head"><h1>{t('nav.money')}</h1>
        <div className="filters"><BranchSelect all value={branch} onChange={setBranch} /><Chips value={tab} onChange={setTab} options={[['left', t('money.left')], ['expenses', t('money.expenses')], ['invoices', t('money.invoices')]]} />
          <Button icon="plus" onClick={() => setForm('expense')}>{t('money.newExpense')}</Button><Button icon="doc" onClick={() => setForm('invoice')}>{t('money.newInvoice')}</Button></div></div>
      {tab === 'left' ? <Left branch={branch} /> : tab === 'expenses' ? <Expenses branch={branch} /> : <Invoices branch={branch} />}
      {form === 'expense' && <ExpenseForm branch={Number(branch) || branches[0]!.id} onClose={() => { setForm(null); }} />}
      {form === 'invoice' && <InvoiceForm branch={Number(branch) || branches[0]!.id} onClose={() => setForm(null)} />}
    </>
  );
}

export function PeriodPicker({ period, setPeriod, day, setDay, from }: { period: Period; setPeriod: (p: Period) => void; day: string; setDay: (day: string) => void; from?: string }) {
  const { t, locale } = useApp();
  const move = (direction: number) => {
    const d = new Date(`${from}T12:00:00Z`);
    if (period === 'MONTH') d.setUTCMonth(d.getUTCMonth() + direction); else d.setUTCDate(d.getUTCDate() + direction * (period === 'WEEK' ? 7 : 1));
    setDay(d.toISOString().slice(0, 10));
  };
  const now = !day || (from !== undefined && new Date(`${from}T12:00:00Z`).getTime() + { DAY: 1, WEEK: 7, MONTH: 28 }[period] * 86_400_000 > Date.now());
  return (
    <div className="filters">
      <Chips value={period} onChange={(p) => { setPeriod(p); setDay(''); }} options={(['DAY', 'WEEK', 'MONTH'] as const).map((p) => [p, t(`period.${p}`)])} />
      <div className="row g4"><Button kind="quiet" icon="back" aria-label={t('period.earlier')} disabled={!from} onClick={() => move(-1)} />
        <span className="bold period-label">{from && (period === 'DAY' ? date(from, locale, 'full') : period === 'WEEK' ? t('period.weekOf', { day: date(from, locale) }) : monthName(from, locale))}</span>
        <Button kind="quiet" icon="next" aria-label={t('period.later')} disabled={now} onClick={() => move(1)} /></div>
    </div>
  );
}

/** "15 dhjetor" pa numrin e ditës, me vitin. */
function monthName(day: string, locale: string): string {
  const name = date(day, locale).replace(/\d+/g, '').trim();
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${day.slice(0, 4)}`;
}

function Left({ branch }: { branch: string }) {
  const { t } = useApp();
  const { api } = useSession();
  const [period, setPeriod] = useParam('period', 'DAY');
  const [day, setDay] = useParam('day');
  const { data, error, refetch } = useQuery({ queryKey: ['profit', period, day, branch], queryFn: () => api.get<Profit>(`/api/reports/profit${query({ period, day, branchId: branch })}`), refetchInterval: 60_000, placeholderData: (old) => old });
  if (!data) return error ? <ErrorNotice error={error} onRetry={refetch} /> : <p className="muted">{t('common.loading')}</p>;
  const income = data.net + data.invoices;
  const rows: [string, number, string][] = [[t('money.net'), data.net, 'ink'], ...(data.invoices ? [[t('money.invoices'), data.invoices, 'ink'] as [string, number, string]] : []), ...data.costs.map((c) => [t(`cost.${c.key}`), -c.amount, 'pink'] as [string, number, string]), [t('money.leftRow'), data.left, 'main']];
  const rent = data.costs.some((c) => c.key === 'RENT');
  return (
    <div className="narrow">
      <PeriodPicker period={period as Period} setPeriod={setPeriod} day={day} setDay={setDay} from={data.from} />
      <div className={`left-total ${data.left < 0 ? 'negative' : ''}`}><div className="bold">{t('money.leftTitle')}</div><div className="display">{lek(data.left)}</div>
        <p>{income > 0 && t('money.leftShare', { percent: percent(data.left / income) })} {t(rent ? 'money.beforeTax' : 'money.beforeRent')} {data.running && t('money.until', { time: time(data.asOf) })}</p></div>
      {rows.map(([label, value, kind], i) => <div key={i} className="money-row"><div className="row between"><span className={kind === 'main' ? 'bold' : ''}>{label}</span><b>{lek(value)}</b></div><i className={kind} style={{ width: `${Math.min(100, (Math.abs(value) / Math.max(1, income)) * 100)}%` }} /></div>)}
      {data.unknownCosts > 0 && <div className="notice" style={{ marginTop: 16 }}><Icon name="warn" />{t('money.unknown', { n: number(data.unknownCosts) })}</div>}
      <p className="muted small" style={{ marginTop: 16 }}>{t('money.hint')}</p>
    </div>
  );
}

function Expenses({ branch }: { branch: string }) {
  const { t, locale } = useApp();
  const { api } = useSession();
  const client = useQueryClient();
  const { open } = useDownload();
  const [removing, setRemoving] = useState<Expense | null>(null);
  const { data, error, refetch } = useQuery({ queryKey: ['expenses', branch], queryFn: () => api.get<Expense[]>(`/api/expenses${query({ branchId: branch })}`) });
  const refresh = () => { void client.invalidateQueries({ queryKey: ['expenses'] }); void client.invalidateQueries({ queryKey: ['profit'] }); setRemoving(null); };
  const classify = useMutation({ mutationFn: ({ id, category }: { id: string; category: string }) => api.put(`/api/expenses/${id}/category`, { category }), onSuccess: refresh });
  const cancel = useMutation({ mutationFn: (id: string) => api.post(`/api/expenses/${id}/void`), onSuccess: refresh });
  const file = useMutation({ mutationFn: (id: string) => open(`/api/expenses/${id}/photo`) });
  if (!data) return error ? <ErrorNotice error={error} onRetry={refetch} /> : <p className="muted">{t('common.loading')}</p>;
  return (
    <>
      <ErrorNotice error={classify.error ?? file.error} />
      <div className="scroll-x"><table className="table"><thead><tr><th>{t('orders.time')}</th><th>{t('money.what')}</th><th className="right">{t('orders.value')}</th><th>{t('money.category')}</th><th className="hide-phone">{t('common.branch')}</th><th className="hide-phone">{t('money.paidFrom')}</th><th /></tr></thead>
        <tbody>{data.map((e) => (
          <tr key={e.id} className={e.voidedAt ? 'muted' : ''}><td>{date(e.fromDay, locale)}{e.toDay !== e.fromDay && ` – ${date(e.toDay, locale)}`}</td><td className={`bold wrap-cell ${e.voidedAt ? 'struck' : ''}`}>{e.description || t(`cost.${e.category}`)}<div className="small muted">{e.by}</div></td>
            <td className="right bold">{lek(e.amount)}</td><td>{e.voidedAt ? <Tag kind="danger">{t('money.voided')}</Tag> : <select className="input slim" aria-label={`${t('money.category')}: ${e.description}`} value={e.category} onChange={(x) => classify.mutate({ id: e.id, category: x.target.value })}>{EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{t(`cost.${c}`)}</option>)}</select>}</td>
            <td className="hide-phone">{e.branch}</td><td className="hide-phone">{t(`paidFrom.${e.paidFrom}`)}</td>
            <td className="right"><div className="row g4" style={{ justifyContent: 'flex-end' }}>{e.photo && <Button kind="quiet" icon="doc" aria-label={t('money.seePhoto')} onClick={() => file.mutate(e.id)} />}{!e.voidedAt && <Button kind="quiet" icon="x" aria-label={`${t('money.void')}: ${e.description}`} onClick={() => setRemoving(e)} />}</div></td></tr>
        ))}</tbody></table></div>
      {data.length === 0 && <p className="muted" style={{ padding: '14px 12px' }}>{t('money.noExpenses')}</p>}
      {removing && <Dialog label={t('money.void')} width={440} onClose={() => setRemoving(null)}><div className="col g16"><h2>{t('money.void')}</h2><p>{t(removing.paidFrom === 'DRAWER' ? 'money.voidDrawer' : 'money.voidSure', { amount: lek(removing.amount) })}</p><ErrorNotice error={cancel.error} /><div className="row g8"><Button kind="danger" className="grow" busy={cancel.isPending} onClick={() => cancel.mutate(removing.id)}>{t('money.void')}</Button><Button onClick={() => setRemoving(null)}>{t('common.back')}</Button></div></div></Dialog>}
    </>
  );
}

/** Fotografia e telefonit zvogëlohet para dërgimit; fatura mbetet e lexueshme dhe ngarkohet shpejt. */
async function shrink(file: File): Promise<Blob> {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, 1800 / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('image'))), 'image/jpeg', 0.82));
}

function ExpenseForm({ branch, onClose }: { branch: number; onClose: () => void }) {
  const { t } = useApp();
  const { api } = useSession();
  const client = useQueryClient();
  const [id] = useState(uuid);
  const [branchId, setBranchId] = useState(String(branch));
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('SUPPLIES');
  const [description, setDescription] = useState('');
  const [paidFrom, setPaidFrom] = useState<PaidFrom>('DRAWER');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const spread = category === 'WAGES' || category === 'RENT' || category === 'ENERGY';
  const save = useMutation({
    mutationFn: async () => {
      await api.post('/api/expenses', { id, branchId: Number(branchId), amount: Number(amount), category, description, paidFrom, fromDay: (spread && from) || undefined, toDay: (spread && to) || undefined });
      if (photo) { const body = new FormData(); body.append('file', await shrink(photo), 'fatura.jpg'); await api.post(`/api/expenses/${id}/photo`, body); }
    },
    onSuccess: () => { void client.invalidateQueries({ queryKey: ['expenses'] }); void client.invalidateQueries({ queryKey: ['profit'] }); onClose(); },
  });
  return (
    <Dialog side width={480} label={t('money.newExpense')} onClose={onClose}>
      <DialogHead title={t('money.newExpense')} onClose={onClose} />
      <form className="col g16" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label={t('money.amount')}><Input required autoFocus className="amount" inputMode="numeric" value={amount && number(Number(amount))} onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 8))} /></Field>
        <div className="field"><span>{t('money.forWhat')}</span><div className="check-grid">{EXPENSE_CATEGORIES.map((c) => <button key={c} type="button" className="option" aria-pressed={category === c} onClick={() => setCategory(c)}>{t(`cost.${c}`)}</button>)}</div></div>
        {category === 'GOODS' && <p className="muted small">{t('money.goodsHint')}</p>}
        <Field label={t('money.description')}><Input required={category === 'OTHER'} maxLength={200} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        {spread && <div><div className="form-grid"><Field label={t('money.from')}><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field><Field label={t('money.to')}><Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></Field></div><p className="muted small" style={{ marginTop: 6 }}>{t('money.spreadHint')}</p></div>}
        <BranchField value={branchId} onChange={setBranchId} />
        <div className="field"><span>{t('money.paidFrom')}</span><div className="seg">{(['DRAWER', 'BANK', 'OWNER'] as const).map((p) => <button key={p} type="button" className="option" aria-pressed={paidFrom === p} onClick={() => setPaidFrom(p)}>{t(`paidFrom.${p}`)}</button>)}</div>{paidFrom === 'DRAWER' && <span className="muted small" style={{ fontWeight: 400 }}>{t('money.drawerHint')}</span>}</div>
        <input ref={picker} type="file" accept="image/*" capture="environment" hidden onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} />
        <Button icon="doc" onClick={() => picker.current?.click()}>{photo ? t('money.photoReady') : t('money.addPhoto')}</Button>
        <ErrorNotice error={save.error} /><Button type="submit" kind="accent" big disabled={!Number(amount)} busy={save.isPending}>{t('money.saveExpense')}</Button>
      </form>
    </Dialog>
  );
}

function BranchField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useApp();
  const branches = useBranches();
  return branches.length > 1 ? <Field label={t('common.branch')}><select className="input" value={value} onChange={(e) => onChange(e.target.value)}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Field> : null;
}

function Invoices({ branch }: { branch: string }) {
  const { t, locale } = useApp();
  const { api } = useSession();
  const [open, setOpen] = useState<Invoice | null>(null);
  const { data, error, refetch } = useQuery({ queryKey: ['invoices', branch], queryFn: () => api.get<Invoice[]>(`/api/invoices${query({ branchId: branch })}`) });
  if (!data) return error ? <ErrorNotice error={error} onRetry={refetch} /> : <p className="muted">{t('common.loading')}</p>;
  return (
    <>
      <div className="notice" style={{ marginBottom: 18 }}><Icon name="warn" />{t('fiscal.testNotice')}</div>
      <div className="scroll-x"><table className="table"><thead><tr><th>{t('fiscal.number')}</th><th>{t('orders.time')}</th><th>{t('money.buyer')}</th><th className="hide-phone">{t('common.branch')}</th><th className="hide-phone">{t('money.payment')}</th><th className="right">{t('orders.value')}</th></tr></thead>
        <tbody>{data.map((n) => { const d = n.documents[0]!; return (
          <tr key={n.id} className={`click ${n.documents.length > 1 ? 'bad' : ''}`} tabIndex={0} onClick={() => setOpen(n)} onKeyDown={(e) => { if (e.key === 'Enter') setOpen(n); }}><td className="bold">{d.ordinal}/{d.year}/{d.series}</td><td>{date(n.at, locale)}, {time(n.at)}</td><td className="wrap-cell"><b>{n.buyer.name}</b><div className="small muted">{n.buyer.nipt}</div></td><td className="hide-phone">{n.branch}</td><td className="hide-phone">{t(n.payment === 'BANK' ? 'paidFrom.BANK' : 'payment.CASH')}</td><td className={`right bold ${n.documents.length > 1 ? 'struck' : ''}`}>{lek(n.total)}</td></tr>); })}</tbody></table></div>
      {data.length === 0 && <p className="muted" style={{ padding: '14px 12px' }}>{t('money.noInvoices')}</p>}
      {open && <InvoiceView invoice={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function InvoiceView({ invoice: n, onClose }: { invoice: Invoice; onClose: () => void }) {
  const { t, locale } = useApp();
  const { api } = useSession();
  const client = useQueryClient();
  const [reason, setReason] = useState('');
  const correct = useMutation({ mutationFn: () => api.post(`/api/invoices/${n.id}/correct`, { reason }), onSuccess: () => { void client.invalidateQueries({ queryKey: ['invoices'] }); void client.invalidateQueries({ queryKey: ['profit'] }); onClose(); } });
  return (
    <Dialog side width={480} label={n.buyer.name} onClose={onClose}>
      <DialogHead title={n.buyer.name} onClose={onClose} />
      <p className="muted">{n.buyer.nipt}{n.buyer.address && `, ${n.buyer.address}`}</p>
      <div className="section">{n.lines.map((l, i) => <div key={i} className="list-row"><span>{l.quantity} × {l.description}</span><b>{lek(l.quantity * l.unitPrice)}</b></div>)}</div>
      <VatLines vat={n.documents[0]!.vat} total={n.total} />
      <div className="section">{n.documents.map((d) => <div key={d.id} className="list-row" style={{ alignItems: 'flex-start' }}><div><b>{d.ordinal}/{d.year}/{d.series}</b><div className="small muted">{date(d.issuedAt, locale, 'short')}, {time(d.issuedAt)}<br />NSLF {d.nslf}{d.nivf && <><br />NIVF {d.nivf}</>}</div></div>{d.kind === 'CORRECTION' ? <Tag kind="danger">{t('receipt.correction')}</Tag> : <Tag kind={d.state === 'REGISTERED' ? 'ok' : 'pink'}>{t(d.state === 'REGISTERED' ? 'fiscal.registered' : 'fiscal.waiting')}</Tag>}</div>)}</div>
      {n.documents.length === 1 && (n.orderNumber !== undefined ? <p className="muted">{t('money.cancelOrder', { n: n.orderNumber })}</p> : (
        <form className="col g12 section" onSubmit={(e) => { e.preventDefault(); correct.mutate(); }}><h3>{t('money.correct')}</h3><p>{t('money.correctHint')}</p><Field label={t('stock.reason')}><Input required maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} /></Field><ErrorNotice error={correct.error} /><Button type="submit" kind="outline-danger" disabled={!reason.trim()} busy={correct.isPending}>{t('money.correct')}</Button></form>))}
    </Dialog>
  );
}

function VatLines({ vat, total }: { vat: { rate: number; net: number; vat: number }[]; total: number }) {
  const { t } = useApp();
  return <div>{vat.map((v) => <div key={v.rate}><div className="row between report-row"><span>{t('money.withoutVat', { rate: v.rate })}</span><span>{lek(v.net)}</span></div><div className="row between report-row"><span>{t('money.vat', { rate: v.rate })}</span><span>{lek(v.vat)}</span></div></div>)}<div className="row between report-row bold" style={{ fontSize: 20 }}><span>{t('common.total')}</span><span>{lek(total)}</span></div></div>;
}

interface DraftLine { description: string; quantity: string; price: string; vat: number }

function InvoiceForm({ branch, onClose }: { branch: number; onClose: () => void }) {
  const { t, text } = useApp();
  const { api } = useSession();
  const client = useQueryClient();
  const [id] = useState(uuid);
  const [branchId, setBranchId] = useState(String(branch));
  const [buyer, setBuyer] = useState<Buyer>({ nipt: '', name: '', address: '' });
  const [known, setKnown] = useState(false);
  const [order, setOrder] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([{ description: '', quantity: '1', price: '', vat: 20 }]);
  const [payment, setPayment] = useState<'BANK' | 'CASH'>('BANK');
  const open = (useQuery({ queryKey: ['orders', 'unpaid', branchId], queryFn: () => api.get<Order[]>(`/api/orders${query({ branchId, open: true })}`) }).data ?? []).filter((o) => !o.paidAt && o.status !== 'PENDING');
  const chosen = open.find((o) => o.id === order);
  const priced = chosen ? [] : lines.map((l) => ({ description: l.description.trim(), quantity: Number(l.quantity), unitPrice: Number(l.price), vatRate: l.vat }));
  const total = chosen ? chosen.total : priced.reduce((s, l) => s + l.quantity * l.unitPrice, 0);
  const lookup = async (nipt: string) => {
    setBuyer((b) => ({ ...b, nipt }));
    setKnown(false);
    if (!/^[A-Z]\d{8}[A-Z]$/.test(nipt)) return;
    const found = await api.get<Buyer>(`/api/buyers/${nipt}`).catch(() => null);
    // Përgjigjja mund të vijë vonë: ajo që është shkruar ndërkohë nuk mbishkruhet.
    if (found) { setBuyer((b) => (b.nipt === nipt && !b.name ? found : b)); setKnown(true); }
  };
  const change = (i: number, patch: Partial<DraftLine>) => setLines(lines.map((l, j) => (i === j ? { ...l, ...patch } : l)));
  const save = useMutation({
    mutationFn: () => api.post('/api/invoices', { id, branchId: Number(branchId), orderId: order || undefined, buyer, lines: priced, payment }),
    onSuccess: () => { for (const key of ['invoices', 'profit', 'orders', 'fiscal']) void client.invalidateQueries({ queryKey: [key] }); onClose(); },
  });
  const valid = /^[A-Z]\d{8}[A-Z]$/.test(buyer.nipt) && !!buyer.name.trim() && total > 0 && (!!chosen || priced.every((l) => l.description && l.quantity > 0 && l.unitPrice > 0));
  return (
    <Dialog side width={560} label={t('money.newInvoice')} onClose={onClose}>
      <DialogHead title={t('money.newInvoice')} onClose={onClose} />
      <form className="col g16" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label={t('money.buyerNipt')}><Input required autoFocus placeholder="L12345678A" maxLength={10} value={buyer.nipt} onChange={(e) => void lookup(e.target.value.toUpperCase().trim())} /></Field>
        <div className="form-grid"><Field label={t('money.buyerName')}><Input required maxLength={120} value={buyer.name} onChange={(e) => setBuyer({ ...buyer, name: e.target.value })} /></Field><Field label={t('common.address')}><Input maxLength={160} value={buyer.address ?? ''} onChange={(e) => setBuyer({ ...buyer, address: e.target.value })} /></Field></div>
        {known && <div className="row g8"><Tag kind="ok"><Icon name="ok" size={16} />{t('money.knownBuyer')}</Tag></div>}
        <BranchField value={branchId} onChange={(b) => { setBranchId(b); setOrder(''); }} />
        {open.length > 0 && <Field label={t('money.forOrder')}><select className="input" value={order} onChange={(e) => setOrder(e.target.value)}><option value="">{t('money.noOrder')}</option>{open.map((o) => <option key={o.id} value={o.id}>{o.number}, {lek(o.total)}{o.customerName ? `, ${o.customerName}` : ''}</option>)}</select></Field>}
        {chosen ? chosen.lines.map((l, i) => <div key={i} className="list-row"><span>{l.quantity} × {text(l.name)}</span><b>{lek(l.quantity * l.unitPrice)}</b></div>) : (
          <div className="col g8">{lines.map((l, i) => <div key={i} className="invoice-line"><Input required aria-label={t('money.description')} placeholder={t('money.description')} maxLength={120} value={l.description} onChange={(e) => change(i, { description: e.target.value })} />
            <Input required aria-label={t('recipes.quantity')} inputMode="numeric" value={l.quantity} onChange={(e) => change(i, { quantity: e.target.value.replace(/\D/g, '').slice(0, 4) })} /><Input required aria-label={t('money.unitPrice')} placeholder={t('money.unitPrice')} inputMode="numeric" value={l.price} onChange={(e) => change(i, { price: e.target.value.replace(/\D/g, '').slice(0, 6) })} />
            <select className="input" aria-label={t('money.vatRate')} value={l.vat} onChange={(e) => change(i, { vat: Number(e.target.value) })}>{[20, 10, 6, 0].map((v) => <option key={v} value={v}>{v}%</option>)}</select><Button kind="quiet" icon="x" aria-label={t('recipes.removeLine')} disabled={lines.length === 1} onClick={() => setLines(lines.filter((_, j) => j !== i))} /></div>)}
            <Button icon="plus" onClick={() => setLines([...lines, { description: '', quantity: '1', price: '', vat: 20 }])}>{t('recipes.addLine')}</Button></div>)}
        {total > 0 && <VatLines vat={vatOf(chosen ? chosen.lines : priced)} total={total} />}
        <div className="field"><span>{t('money.paidWith')}</span><div className="seg">{(['BANK', 'CASH'] as const).map((p) => <button key={p} type="button" className="option" aria-pressed={payment === p} onClick={() => setPayment(p)}>{t(p === 'BANK' ? 'paidFrom.BANK' : 'payment.CASH')}</button>)}</div></div>
        <div className="notice"><Icon name="warn" />{t('money.fiscalWarning')}</div>
        <ErrorNotice error={save.error} /><Button type="submit" kind="accent" big disabled={!valid} busy={save.isPending}>{t('money.issue')} {total > 0 && lek(total)}</Button>
      </form>
    </Dialog>
  );
}
