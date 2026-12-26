import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { addLine, cartTotal, groupsOf, lek, lineTotal, missingGroup, normalizePhone, setQuantity, unitPrice, uuid, type CartLine, type Menu, type Order, type Product } from '@ft/shared';
import { Button, Dialog, ErrorNotice, Field, Input, OptionPicker, useApp } from '@ft/ui';
import { useBranches, useSession } from '../session';

const TINT: Record<string, string> = { signature: 'pink', deals: 'soft', sides: 'soft', drinks: 'soft', sauces: 'soft' };

/** Porosi me telefon ose në banak, nga paneli. */
export function NewOrder({ initialBranch, onClose, onDone }: { initialBranch: number | undefined; onClose: () => void; onDone: (order: Order) => void }) {
  const { t, text } = useApp();
  const { api } = useSession();
  const client = useQueryClient();
  const branches = useBranches();
  const [branch, setBranch] = useState(initialBranch);
  const [category, setCategory] = useState<number | null>(null);
  const [building, setBuilding] = useState<Product | null>(null);
  const [options, setOptions] = useState<number[]>([]);
  const [lines, setLines] = useState<CartLine[]>([]);
  const [channel, setChannel] = useState<'PHONE' | 'COUNTER'>('PHONE');
  const [delivery, setDelivery] = useState(false);
  const [name, setName] = useState('');
  const [tel, setTel] = useState('');
  const [street, setStreet] = useState('');
  const [landmark, setLandmark] = useState('');
  const [id] = useState(uuid);
  const menu = useQuery({ queryKey: ['menu', branch], queryFn: () => api.get<Menu>(`/api/menu?branchId=${branch}`), enabled: !!branch });
  const fee = Number(useQuery({ queryKey: ['settings'], queryFn: () => api.get<Record<string, number>>('/api/settings') }).data?.['delivery.fee'] ?? 0);
  const place = useMutation({
    mutationFn: () => api.post<Order>('/api/orders', {
      id, branchId: branch, channel, fulfilment: delivery ? 'DELIVERY' : 'PICKUP', customerName: name.trim() || undefined, customerPhone: normalizePhone(tel) ?? undefined,
      address: delivery ? { street, landmark: landmark || undefined } : undefined, lines: lines.map(({ productId, quantity, optionIds, note }) => ({ productId, quantity, optionIds, note })),
    }),
    onSuccess: (order) => { void client.invalidateQueries({ queryKey: ['orders'] }); onDone(order); },
  });
  const m = menu.data;
  const active = category ?? m?.categories[0]?.id;
  const tap = (product: Product) => {
    if (m && groupsOf(m, product).length) { setBuilding(product); setOptions([]); } else setLines(addLine(lines, { productId: product.id, quantity: 1, optionIds: [] }));
  };
  const missing = m && building ? missingGroup(m, building, options) : undefined;
  const optionNames = (line: CartLine) => m?.optionGroups.flatMap((g) => g.options).filter((o) => line.optionIds.includes(o.id)).map((o) => text(o.name)).join(', ');
  return (
    <Dialog label={t('orders.new')} width={1180} onClose={onClose}>
      <div className="row between wrap g12" style={{ marginBottom: 16 }}><h2>{t('orders.new')}</h2>
        <div className="row g8">{branches.length > 1 && <select className="input" aria-label={t('common.branch')} value={branch} onChange={(e) => { setBranch(Number(e.target.value)); setLines([]); setBuilding(null); }}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>}
          <Button kind="quiet" icon="x" aria-label={t('common.close')} onClick={onClose} /></div></div>
      <ErrorNotice error={menu.error} onRetry={menu.refetch} />
      {m && (
        <div className="composer">
          {building ? (
            <div className="col g16">
              <div className="row between"><div className="row g12"><Button icon="back" aria-label={t('common.back')} onClick={() => setBuilding(null)} /><h2>{text(building.name)}</h2></div><span className="display" style={{ fontSize: 26 }}>{lek(unitPrice(m, building, options))}</span></div>
              <OptionPicker menu={m} product={building} selected={options} onChange={setOptions} />
              <Button kind="accent" big disabled={!!missing} onClick={() => { setLines(addLine(lines, { productId: building.id, quantity: 1, optionIds: options })); setBuilding(null); }}>{missing ? t('compose.missing', { group: text(missing.name).toLowerCase() }) : t('compose.add')}</Button>
            </div>
          ) : (
            <div>
              <div className="cats">{m.categories.filter((c) => m.products.some((p) => p.categoryId === c.id)).map((c) => <button key={c.id} type="button" className="chip" aria-pressed={active === c.id} onClick={() => setCategory(c.id)}>{text(c.name)}</button>)}</div>
              <div className="tiles">{m.products.filter((p) => p.categoryId === active).map((p) => <button key={p.id} type="button" className={`tile ${TINT[m.categories.find((c) => c.id === p.categoryId)?.code ?? ''] ?? ''}`} disabled={!p.available} onClick={() => tap(p)}>{text(p.name)}<span>{p.available ? lek(p.price) : t('compose.soldOut')}</span></button>)}</div>
            </div>
          )}
          <aside className="cart">
            <div className="seg">{(['PHONE', 'COUNTER'] as const).map((c) => <button key={c} type="button" className="option" aria-pressed={channel === c} onClick={() => setChannel(c)}>{t(`channel.${c}`)}</button>)}</div>
            <div className="seg">{[false, true].map((d) => <button key={String(d)} type="button" className="option" aria-pressed={delivery === d} onClick={() => setDelivery(d)}>{t(d ? 'fulfilment.DELIVERY' : 'fulfilment.PICKUP')}</button>)}</div>
            {(channel === 'PHONE' || delivery) && <><Field label={t('common.phone')}><Input type="tel" inputMode="tel" placeholder="069 555 0142" value={tel} onChange={(e) => setTel(e.target.value)} /></Field><Field label={t('common.name')}><Input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></Field></>}
            {delivery && <><Field label={t('compose.street')}><Input value={street} maxLength={160} onChange={(e) => setStreet(e.target.value)} /></Field><Field label={t('compose.landmark')}><Input value={landmark} maxLength={200} onChange={(e) => setLandmark(e.target.value)} /></Field></>}
            {lines.length === 0 && <p className="muted">{t('compose.empty')}</p>}
            {lines.map((l) => { const p = m.products.find((x) => x.id === l.productId)!; return (
              <div key={l.key} className="order-line" style={{ padding: '6px 0 10px' }}><div className="row between bold"><span>{text(p.name)}</span><span>{lek(lineTotal(m, l))}</span></div><div className="muted small">{optionNames(l)}</div>
                <div className="row g8" style={{ marginTop: 6 }}><Button icon="minus" aria-label="−" onClick={() => setLines(setQuantity(lines, l.key, l.quantity - 1))} /><b style={{ width: 24, textAlign: 'center' }}>{l.quantity}</b><Button icon="plus" aria-label="+" onClick={() => setLines(setQuantity(lines, l.key, l.quantity + 1))} /></div></div>); })}
            {delivery && <div className="row between"><span>{t('orders.deliveryFee')}</span><span>{lek(fee)}</span></div>}
            <div className="row between"><b>{t('common.total')}</b><span className="display" style={{ fontSize: 30 }}>{lek(cartTotal(m, lines) + (delivery ? fee : 0))}</span></div>
            <ErrorNotice error={place.error} />
            <Button kind="accent" big disabled={!lines.length || (delivery && (!street.trim() || !normalizePhone(tel)))} busy={place.isPending} onClick={() => place.mutate()}>{t('compose.send')}</Button>
          </aside>
        </div>
      )}
    </Dialog>
  );
}
