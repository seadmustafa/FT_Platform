import type { Address, Menu, OptionGroup, Order, Product, PublicBranch } from './types';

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

/** Madhësitë e të njëjtit produkt, nga më e vogla. */
const SIZES = [['small', 'medium', 'large', 'eiffel'], ['bowl-small', 'bowl-medium', 'bowl-large']];
const base = (code: string) => code.replace(/-menu$/, '');

export function sizesOf(menu: Menu, product: Product): Product[] {
  const family = SIZES.find((codes) => codes.includes(base(product.code)));
  const suffix = product.code.endsWith('-menu') ? '-menu' : '';
  return family?.flatMap((code) => menu.products.filter((p) => p.code === code + suffix)) ?? [];
}

/** I njëjti produkt me patate dhe pije, ose anasjelltas. */
export function menuTwin(menu: Menu, product: Product): Product | undefined {
  const twin = product.code.endsWith('-menu') ? base(product.code) : `${product.code}-menu`;
  return menu.products.find((p) => p.code === twin);
}

/** Kur ndryshon produkti (madhësia ose menuja) mbahen zgjedhjet që ai i lejon, deri në kufirin e tij. */
export function keepOptions(menu: Menu, product: Product, selected: number[]): number[] {
  return groupsOf(menu, product).flatMap((g) => selected.filter((id) => g.options.some((o) => o.id === id)).slice(0, g.max));
}

/** Shporta e një porosie të vjetër, pa produktet dhe opsionet që nuk shiten më. */
export function reorder(menu: Menu, order: Pick<Order, 'lines'>): CartLine[] {
  return order.lines.reduce<CartLine[]>((lines, line) => {
    const product = menu.products.find((p) => p.id === line.productId && p.available);
    if (!product) return lines;
    const optionIds = keepOptions(menu, product, line.options.map((o) => o.id));
    return missingGroup(menu, product, optionIds) ? lines : addLine(lines, { productId: product.id, quantity: line.quantity, optionIds, note: line.note });
  }, []);
}

export function distanceKm(from: { lat?: number; lng?: number }, to: { lat?: number; lng?: number }): number | undefined {
  if (from.lat === undefined || from.lng === undefined || to.lat === undefined || to.lng === undefined) return undefined;
  const rad = Math.PI / 180;
  const h = Math.sin(((to.lat - from.lat) * rad) / 2) ** 2 + Math.cos(from.lat * rad) * Math.cos(to.lat * rad) * Math.sin(((to.lng - from.lng) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** Filiali më i afërt që e mbulon adresën; i hapuri ka përparësi. */
export function branchFor(branches: PublicBranch[], address: Address, radiusKm: number): PublicBranch | undefined {
  return branches
    .map((branch) => ({ branch, km: distanceKm(branch, address) }))
    .filter((b): b is { branch: PublicBranch; km: number } => b.km !== undefined && b.km <= radiusKm)
    .sort((a, b) => Number(b.branch.opening.open) - Number(a.branch.opening.open) || a.km - b.km)[0]?.branch;
}

/** Kartëmonedhat me të cilat mund të paguhet një shumë, pa llogaritur "saktë". */
export function banknotes(total: number): number[] {
  return [...new Set([500, 1000, 2000, 5000].map((note) => Math.ceil(total / note) * note))].filter((v) => v > total).slice(0, 3);
}
