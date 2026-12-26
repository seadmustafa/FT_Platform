import type { Menu, OptionGroup, Product } from './types';

/** Një rresht në shportë ose në arkë, para se serveri ta konfirmojë çmimin. */
export interface CartLine { key: string; productId: number; quantity: number; optionIds: number[]; note?: string }

export interface ProductGroup extends OptionGroup { min: number; max: number }

export function groupsOf(menu: Menu, product: Product): ProductGroup[] {
  return product.groups.flatMap((link) => {
    const group = menu.optionGroups.find((g) => g.id === link.groupId);
    return group ? [{ ...group, min: link.min, max: link.max }] : [];
  });
}

/** Shtyp një zgjedhje. Kur grupi lejon vetëm një, e reja zëvendëson të vjetrën; kur është plot, nuk ndodh asgjë. */
export function toggleOption(group: ProductGroup, selected: number[], optionId: number): number[] {
  if (selected.includes(optionId)) return selected.filter((id) => id !== optionId);
  const inGroup = selected.filter((id) => group.options.some((o) => o.id === id));
  if (group.max === 1) return [...selected.filter((id) => !inGroup.includes(id)), optionId];
  return inGroup.length >= group.max ? selected : [...selected, optionId];
}

export function missingGroup(menu: Menu, product: Product, selected: number[]): ProductGroup | undefined {
  return groupsOf(menu, product).find((g) => g.options.filter((o) => selected.includes(o.id)).length < g.min);
}

export function unitPrice(menu: Menu, product: Product, optionIds: number[]): number {
  return product.price + groupsOf(menu, product).flatMap((g) => g.options).filter((o) => optionIds.includes(o.id)).reduce((sum, o) => sum + o.price, 0);
}

export function lineTotal(menu: Menu, line: CartLine): number {
  const product = menu.products.find((p) => p.id === line.productId);
  return product ? unitPrice(menu, product, line.optionIds) * line.quantity : 0;
}

export function cartTotal(menu: Menu, lines: CartLine[]): number {
  return lines.reduce((sum, line) => sum + lineTotal(menu, line), 0);
}

/** I njëjti produkt me të njëjtat zgjedhje rrit sasinë në vend që të hapë rresht të ri. */
export function addLine(lines: CartLine[], line: Omit<CartLine, 'key'>): CartLine[] {
  const key = [line.productId, ...[...line.optionIds].sort((a, b) => a - b), line.note ?? ''].join(':');
  const existing = lines.find((l) => l.key === key);
  return existing ? lines.map((l) => (l === existing ? { ...l, quantity: l.quantity + line.quantity } : l)) : [...lines, { ...line, key }];
}

export function setQuantity(lines: CartLine[], key: string, quantity: number): CartLine[] {
  return quantity <= 0 ? lines.filter((l) => l.key !== key) : lines.map((l) => (l.key === key ? { ...l, quantity } : l));
}
