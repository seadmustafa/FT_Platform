import { useState } from 'react';
import { addLine, groupsOf, keepOptions, lek, missingGroup, setQuantity, sizesOf, unitPrice, type CartLine, type Menu, type Product } from '@ft/shared';
import { Button, Field, Input, OptionPicker, useApp } from '@ft/ui';
import { useTill } from './session';
import { Ticket } from './Ticket';

const TINT: Record<string, string> = { signature: 'pink', deals: 'soft', sides: 'soft', drinks: 'soft', sauces: 'soft' };

/** Kategoritë, pllakat dhe zgjedhjet. E përdorin njësoj banaku dhe porosia me telefon. */
export function Picker({ menu, cart, setCart, editing, onEdited }: { menu: Menu; cart: CartLine[]; setCart: (cart: CartLine[]) => void; editing: CartLine | null; onEdited: () => void }) {
  const { t, text } = useApp();
  const { orders } = useTill();
  const [category, setCategory] = useState(menu.categories[0]?.id);
  const [product, setProduct] = useState<Product | null>(null);
  const source = editing ? menu.products.find((p) => p.id === editing.productId) ?? null : product;
  const tap = (p: Product) => (groupsOf(menu, p).length ? setProduct(p) : setCart(addLine(cart, { productId: p.id, quantity: 1, optionIds: [] })));
  if (source) {
    return <Builder key={editing?.key ?? source.id} menu={menu} start={source} line={editing} onBack={() => { setProduct(null); onEdited(); }}
      onSave={(line) => { setCart(addLine(editing ? setQuantity(cart, editing.key, 0) : cart, line)); setProduct(null); onEdited(); }} />;
  }
  const sold = new Map<number, number>();
  for (const line of orders.filter((o) => o.status !== 'CANCELLED' && o.status !== 'REJECTED').flatMap((o) => o.lines)) sold.set(line.productId, (sold.get(line.productId) ?? 0) + line.quantity);
  const popular = menu.products.filter((p) => p.available && p.categoryId !== category && sold.has(p.id)).sort((a, b) => sold.get(b.id)! - sold.get(a.id)!).slice(0, 5);
  const tile = (p: Product) => <button key={p.id} type="button" className={`tile ${TINT[menu.categories.find((c) => c.id === p.categoryId)?.code ?? ''] ?? ''}`} disabled={!p.available} onClick={() => tap(p)}>{text(p.name)}<span>{p.available ? lek(p.price) : t('compose.soldOut')}</span></button>;
  return (
    <div className="picker">
      <nav className="picker-cats" aria-label={t('pos.categories')}>{menu.categories.filter((c) => menu.products.some((p) => p.categoryId === c.id)).map((c) => <button key={c.id} type="button" aria-pressed={category === c.id} onClick={() => setCategory(c.id)}>{text(c.name)}</button>)}</nav>
      <div className="picker-tiles">
        <div className="tiles">{menu.products.filter((p) => p.categoryId === category).map(tile)}</div>
        {popular.length > 0 && <><h2>{t('pos.popular')}</h2><div className="tiles">{popular.map(tile)}</div></>}
      </div>
    </div>
  );
}

function Builder({ menu, start, line, onBack, onSave }: { menu: Menu; start: Product; line: CartLine | null; onBack: () => void; onSave: (line: Omit<CartLine, 'key'>) => void }) {
  const { t, text } = useApp();
  const [product, setProduct] = useState(start);
  const [options, setOptions] = useState<number[]>(line?.optionIds ?? []);
  const [note, setNote] = useState(line?.note ?? '');
  const missing = missingGroup(menu, product, options);
  const sizes = sizesOf(menu, product);
  return (
    <section className="builder">
      <div className="row between"><div className="row g12"><Button icon="back" aria-label={t('common.back')} onClick={onBack} /><h1>{text(product.name)}</h1></div><span className="display builder-price">{lek(unitPrice(menu, product, options))}</span></div>
      <div className="builder-options">
        {sizes.length > 1 && <div className="seg" role="group" aria-label={t('pos.size')}>{sizes.map((s) => <button key={s.id} type="button" className="option" aria-pressed={s.id === product.id} disabled={!s.available} onClick={() => { setProduct(s); setOptions(keepOptions(menu, s, options)); }}>{text(s.name)}<span className="muted">{lek(s.price)}</span></button>)}</div>}
        <OptionPicker menu={menu} product={product} selected={options} onChange={setOptions} />
        <Field label={t('common.note')}><Input maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
      <Button kind="accent" big disabled={!!missing} onClick={() => onSave({ productId: product.id, quantity: line?.quantity ?? 1, optionIds: options, note: note.trim() || undefined })}>{missing ? t('compose.missing', { group: text(missing.name).toLowerCase() }) : t(line ? 'common.save' : 'compose.add')}</Button>
    </section>
  );
}

export function Sell({ cart, setCart, fulfilment, setFulfilment, parked, setParked, onPay }: {
  cart: CartLine[]; setCart: (cart: CartLine[]) => void; fulfilment: 'PICKUP' | 'DINE_IN'; setFulfilment: (f: 'PICKUP' | 'DINE_IN') => void; parked: CartLine[][]; setParked: (p: CartLine[][]) => void; onPay: () => void;
}) {
  const { t } = useApp();
  const { till, menu, offlineSince } = useTill();
  const [editing, setEditing] = useState<CartLine | null>(null);
  if (!menu) return <div className="splash"><p>{t('pos.firstStart')}</p></div>;
  // Një produkt mund të hiqet nga menuja ndërsa porosia pret.
  const known = cart.filter((l) => menu.products.some((p) => p.id === l.productId));
  return (
    <main className="till-body">
      <Picker menu={menu} cart={known} setCart={setCart} editing={editing} onEdited={() => setEditing(null)} />
      <Ticket number={till.upcomingNumber} label={t(`fulfilment.${fulfilment}`)} menu={menu} cart={known} onChange={setCart} onEdit={setEditing} footer={
        <>
          {offlineSince && <div className="offline-note"><b>{t('pos.offlineTitle')}</b><span>{t('pos.offlineBody')}</span></div>}
          <div className="seg">{(['PICKUP', 'DINE_IN'] as const).map((f) => <button key={f} type="button" className="option" aria-pressed={fulfilment === f} onClick={() => setFulfilment(f)}>{t(`fulfilment.${f}`)}</button>)}</div>
          <div className="row g8">
            <Button className="grow" disabled={!known.length} onClick={() => { setParked([...parked, known]); setCart([]); }}>{t('pos.park')}</Button>
            {parked.map((p, i) => <Button key={i} kind="strong" disabled={known.length > 0} onClick={() => { setCart(p); setParked(parked.filter((_, n) => n !== i)); }}>{t('pos.parked', { n: i + 1 })}</Button>)}
          </div>
          <Button kind="accent" big className="pay-button" disabled={!known.length} onClick={onPay}>{t('pos.pay')}</Button>
        </>
      } />
    </main>
  );
}
