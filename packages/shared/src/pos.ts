import type { FiscalDocument, Order } from './types';

/** Kartëmonedhat dhe monedhat në qarkullim, nga më e madhja. */
export const NOTES = [10000, 5000, 2000, 1000, 500, 200, 100, 50, 20, 10, 5, 1] as const;

/** Kusuri i ndarë në prerje: 110 bëhet 1 × 100 dhe 1 × 10. */
export function splitChange(amount: number): { note: number; count: number }[] {
  const parts: { note: number; count: number }[] = [];
  for (const note of NOTES) {
    const count = Math.floor(amount / note);
    if (count > 0) parts.push({ note, count });
    amount -= count * note;
  }
  return parts;
}

export function countDrawer(counts: Record<string, number>): number {
  return Object.entries(counts).reduce((sum, [note, count]) => sum + Number(note) * count, 0);
}

/** Numri tjetër i arkës. Kapërcen numrat që presin ende, dhe pas të fundit rinis nga i pari. */
export function nextNumber(last: number, from: number, to: number, busy: ReadonlySet<number> = new Set()): number {
  const after = (n: number) => (n < from || n >= to ? from : n + 1);
  let next = after(last);
  for (let i = 0; i <= to - from && busy.has(next); i++) next = after(next);
  return next;
}

/** Sa copë nga çdo mish dhe produkt duhen për të gjitha porositë e hapura, që kuzhina t'i hedhë bashkë. */
export function cookingTotals(orders: Pick<Order, 'lines'>[]): { name: Order['lines'][number]['name']; count: number }[] {
  const totals = new Map<string, { name: Order['lines'][number]['name']; count: number }>();
  const add = (name: Order['lines'][number]['name'], count: number) => {
    const row = totals.get(name.sq) ?? { name, count: 0 };
    row.count += count;
    totals.set(name.sq, row);
  };
  for (const line of orders.flatMap((o) => o.lines)) {
    const meats = line.options.filter((o) => o.group === 'meat');
    if (meats.length) for (const meat of meats) add(meat.name, line.quantity); else add(line.name, line.quantity);
  }
  return [...totals.values()].sort((a, b) => b.count - a.count);
}

export const FISCAL_YEAR = new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: 'Europe/Tirane' });

export interface FiscalDraft { id: string; ordinal: number; issuedAt: string }

/**
 * Kodi NSLF i provës. I njëjti llogaritet nga serveri (TestFiscalProvider.java). Nuk është kod i vërtetë fiskal:
 * ai kërkon çelësin e certifikatës dhe një ofrues të certifikuar.
 */
export async function testNslf(nipt: string, issuedAt: string, series: string, ordinal: number, total: number): Promise<string> {
  const fields = [nipt, Math.floor(new Date(issuedAt).getTime() / 1000), series, ordinal, total].join('|');
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(fields)));
  return `TEST-${[...hash.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

/** TVSH-ja e një shitjeje në banak, pa zbritje dhe pa dërgesë. */
export function vatOf(lines: Pick<Order['lines'][number], 'quantity' | 'unitPrice' | 'vatRate'>[]): FiscalDocument['vat'] {
  const gross = new Map<number, number>();
  for (const l of lines) gross.set(l.vatRate, (gross.get(l.vatRate) ?? 0) + l.quantity * l.unitPrice);
  return [...gross].sort(([a], [b]) => a - b).map(([rate, total]) => {
    const net = Math.round(total / (1 + rate / 100));
    return { rate, net, vat: total - net };
  });
}
