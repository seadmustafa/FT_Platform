import type { ReactNode } from 'react';
import { cartTotal, groupsOf, lek, lineTotal, setQuantity, type CartLine, type Menu, type Order, type OrderLine } from '@ft/shared';
import { Button, LineOptions, useApp } from '@ft/ui';

/** Rreshtat e shportës në të njëjtën trajtë si ata të porosisë, që heqjet të duken njësoj kudo. */
function shown(menu: Menu, line: CartLine): OrderLine {
  const product = menu.products.find((p) => p.id === line.productId)!;
  const options = groupsOf(menu, product).flatMap((g) => g.options.filter((o) => line.optionIds.includes(o.id)).map((o) => ({ ...o, group: g.code, kind: g.kind })));
  return { productId: product.id, name: product.name, quantity: line.quantity, unitPrice: lineTotal(menu, line) / line.quantity, vatRate: product.vatRate, options, note: line.note };
}

export function Ticket({ number, label, menu, cart = [], order, onChange, onEdit, extra, footer }: {
  number: ReactNode; label: string; menu?: Menu; cart?: CartLine[]; order?: Order; onChange?: (cart: CartLine[]) => void; onEdit?: (line: CartLine) => void; extra?: { label: string; amount: number }; footer?: ReactNode;
}) {
  const { t, text } = useApp();
  const lines = order ? order.lines.map((line, i) => ({ key: String(i), line, source: undefined })) : menu ? cart.map((c) => ({ key: c.key, line: shown(menu, c), source: c })) : [];
  const total = order ? order.total : (menu ? cartTotal(menu, cart) : 0) + (extra?.amount ?? 0);
  return (
    <aside className="bon" aria-label={t('orders.items')}>
      <header className="row between"><span className="num">{number}</span><b>{label}</b></header>
      <div className="bon-lines">
        {lines.length === 0 && <p className="muted">{t('compose.empty')}</p>}
        {lines.map(({ key, line, source }) => (
          <div key={key} className="bon-line">
            <button type="button" disabled={!source || !onEdit} onClick={() => source && onEdit?.(source)}><span className="row between bold"><span>{line.quantity} × {text(line.name)}</span><span>{lek(line.quantity * line.unitPrice)}</span></span><LineOptions line={line} /></button>
            {source && onChange && <div className="row g8"><Button icon="minus" aria-label={t('pos.less', { name: text(line.name) })} onClick={() => onChange(setQuantity(cart, key, source.quantity - 1))} /><b className="bon-count">{source.quantity}</b><Button icon="plus" aria-label={t('pos.more', { name: text(line.name) })} onClick={() => onChange(setQuantity(cart, key, source.quantity + 1))} /></div>}
          </div>
        ))}
        {extra && <div className="bon-line row between bold"><span>{extra.label}</span><span>{lek(extra.amount)}</span></div>}
        {order && order.discount > 0 && <div className="bon-line row between"><span>{t('orders.discount')}</span><span>{lek(-order.discount)}</span></div>}
        {order && order.deliveryFee > 0 && <div className="bon-line row between"><span>{t('orders.deliveryFee')}</span><span>{lek(order.deliveryFee)}</span></div>}
      </div>
      <footer><div className="row between"><b>{t('common.total')}</b><span className="display bon-total">{lek(total)}</span></div>{footer}</footer>
    </aside>
  );
}
