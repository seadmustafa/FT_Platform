import { lek, number, phone, time } from './format';
import { localized, translate } from './i18n';
import type { DeviceInfo, FiscalDocument, Order, ShiftReport } from './types';

/** Një rresht i letrës. E njëjta listë printohet në letër termike dhe shfaqet në ekran. */
export interface PrintLine { left: string; right?: string; bold?: boolean; size?: 1 | 2 | 3; center?: boolean; inverse?: boolean; rule?: boolean }

const RULE: PrintLine = { left: '', rule: true };
const day = (iso: string) => new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Tirane' }).format(new Date(iso)).replaceAll('/', '.');

export function receiptLines(order: Order, document: FiscalDocument, info: Pick<DeviceInfo, 'branch' | 'nipt' | 'company'>, locale: string): PrintLine[] {
  const t = (key: Parameters<typeof translate>[1], vars?: Parameters<typeof translate>[2]) => translate(locale, key, vars);
  const correction = document.kind === 'CORRECTION';
  const test: PrintLine[] = document.test ? [{ left: t('receipt.test'), bold: true, center: true, inverse: true }] : [];
  const sign = correction ? -1 : 1;
  return [
    ...test,
    { left: info.company, bold: true, center: true, size: 2 },
    { left: info.branch.address || info.branch.name, center: true },
    { left: `NIPT ${document.nipt}`, center: true },
    RULE,
    ...(correction ? [{ left: t('receipt.correction'), bold: true }] : []),
    { left: `${t('orders.number')} ${order.number}`, right: `${day(document.issuedAt)} ${time(document.issuedAt)}`, bold: true },
    { left: t('receipt.document'), right: `${document.ordinal}/${document.year}/${document.series}` },
    ...(order.createdBy ? [{ left: t('receipt.operator'), right: order.createdBy }] : []),
    RULE,
    ...order.lines.flatMap((l): PrintLine[] => [
      { left: `${l.quantity} x ${localized(l.name, locale)}`, right: number(sign * l.quantity * l.unitPrice) },
      ...l.options.filter((o) => o.price > 0).map((o) => ({ left: `   ${localized(o.name, locale)}` })),
    ]),
    ...(order.discount ? [{ left: t('orders.discount'), right: number(-sign * order.discount) }] : []),
    ...(order.deliveryFee ? [{ left: t('orders.deliveryFee'), right: number(sign * order.deliveryFee) }] : []),
    RULE,
    ...document.vat.flatMap((v): PrintLine[] => [{ left: t('receipt.net'), right: number(v.net) }, { left: t('receipt.vat', { rate: v.rate }), right: number(v.vat) }]),
    { left: t('common.total'), right: lek(document.total), bold: true, size: 2 },
    { left: t(`payment.${order.paymentMethod}`), right: lek(document.total) },
    ...(!correction && order.cashTendered && order.cashTendered > order.total ? [{ left: t('pos.given'), right: lek(order.cashTendered) }, { left: t('orders.change'), right: lek(order.cashTendered - order.total) }] : []),
    RULE,
    { left: 'NSLF' }, { left: document.nslf },
    { left: 'NIVF' }, { left: document.nivf ?? t('receipt.nivfLater') },
    ...test,
  ];
}

/** Bona e kuzhinës: numri i madh, pa çmime, heqjet të zeza. */
export function kitchenLines(order: Order, locale: string): PrintLine[] {
  const t = (key: Parameters<typeof translate>[1], vars?: Parameters<typeof translate>[2]) => translate(locale, key, vars);
  return [
    { left: String(order.number), bold: true, size: 3, center: true },
    { left: `${t(`channel.${order.channel}`)}, ${t(`fulfilment.${order.fulfilment}`)}`, right: time(order.createdAt), bold: true },
    ...(order.promisedAt ? [{ left: `${t('orders.promised')} ${time(order.promisedAt)}`, bold: true }] : []),
    RULE,
    ...order.lines.flatMap((l): PrintLine[] => [
      { left: `${l.quantity} x ${localized(l.name, locale)}`, bold: true, size: 2 },
      ...(l.options.some((o) => o.kind !== 'REMOVE') ? [{ left: `  ${l.options.filter((o) => o.kind !== 'REMOVE').map((o) => localized(o.name, locale)).join(', ')}` }] : []),
      ...l.options.filter((o) => o.kind === 'REMOVE').map((o) => ({ left: ` ${localized(o.name, locale).toUpperCase()} `, bold: true, inverse: true })),
      ...(l.note ? [{ left: `  "${l.note}"`, bold: true }] : []),
    ]),
    ...(order.note ? [RULE, { left: order.note, bold: true }] : []),
    ...(order.fulfilment === 'DELIVERY' ? [RULE, { left: [order.address?.landmark, order.address?.street].filter(Boolean).join(', ') }, { left: `${order.customerName ?? ''} ${order.customerPhone ? phone(order.customerPhone) : ''}`.trim() }] : []),
  ];
}

/** Raporti i turnit, me hyrjet dhe daljet e sirtarit një nga një. */
export function shiftLines({ shift, orders, cash, card, entries }: ShiftReport, info: Pick<DeviceInfo, 'branch' | 'device'>, locale: string): PrintLine[] {
  const t = (key: Parameters<typeof translate>[1], vars?: Parameters<typeof translate>[2]) => translate(locale, key, vars);
  const difference = (shift.counted ?? 0) - (shift.expected ?? 0);
  return [
    { left: t('shift.of', { name: shift.staff }), bold: true, size: 2 },
    { left: `${info.branch.name}, ${info.device.name}` },
    { left: `${day(shift.openedAt)} ${time(shift.openedAt)}`, right: shift.closedAt ? time(shift.closedAt) : '' },
    RULE,
    { left: t('shift.float'), right: lek(shift.openingFloat) },
    { left: t('shift.cashSales'), right: lek(cash) },
    ...entries.map((e) => ({ left: `${t(`shift.${e.kind}`)}: ${e.note}`, right: lek(e.kind === 'ADD' ? e.amount : -e.amount) })),
    { left: t('shift.expected'), right: lek(shift.expected ?? 0), bold: true },
    { left: t('shift.counted'), right: lek(shift.counted ?? 0), bold: true },
    { left: t('shift.difference'), right: lek(difference), bold: true },
    ...(shift.explanation ? [{ left: shift.explanation }] : []),
    RULE,
    { left: t('shift.card'), right: lek(card) },
    { left: t('shift.orders'), right: number(orders) },
    ...Object.entries(shift.denominations ?? {}).filter(([, n]) => n > 0).sort(([a], [b]) => Number(b) - Number(a)).map(([note, n]) => ({ left: `${n} x ${number(Number(note))}`, right: lek(n * Number(note)) })),
  ];
}

const ESC = 0x1b;
const GS = 0x1d;

/** Windows-1252, faqja që printerët termikë e njohin si 16. I ka ë, ç dhe shkronjat italiane. */
function encode(text: string): number[] {
  const extra: Record<string, number> = { '€': 0x80, '“': 0x93, '”': 0x94, '’': 0x92, '–': 0x96, '−': 0x2d, '\u00a0': 0x20, '×': 0xd7 };
  return [...text.normalize('NFC')].map((c) => extra[c] ?? (c.charCodeAt(0) < 256 ? c.charCodeAt(0) : 0x3f));
}

function fold(text: string, width: number): string[] {
  const rows: string[] = [];
  let row = '';
  for (const word of text.split(' ')) {
    let rest = word;
    if (row && row.length + 1 + rest.length > width) { rows.push(row); row = ''; } else if (row) row += ' ';
    while (rest.length > width) { rows.push(rest.slice(0, width)); rest = rest.slice(width); }
    row += rest;
  }
  return [...rows, row];
}

/** Bajtet ESC/POS për një printer 80 mm (48 shkronja në rresht). */
export function escpos(lines: PrintLine[], { columns = 48, drawer = false } = {}): Uint8Array {
  const out: number[] = [ESC, 0x40, ESC, 0x74, 16];
  if (drawer) out.push(ESC, 0x70, 0, 25, 250);
  for (const line of lines) {
    if (line.rule) { out.push(...encode('-'.repeat(columns)), 0x0a); continue; }
    const size = line.size ?? 1;
    // Madhësia 2 rritet vetëm në lartësi, që rreshti të mbajë po aq shkronja.
    const width = size === 3 ? Math.floor(columns / 3) : columns;
    out.push(ESC, 0x61, line.center ? 1 : 0, ESC, 0x45, line.bold ? 1 : 0, GS, 0x21, size === 3 ? 0x22 : size === 2 ? 0x01 : 0, GS, 0x42, line.inverse ? 1 : 0);
    const right = line.right ?? '';
    const rows = fold(line.left, right ? width - right.length - 1 : width);
    rows.forEach((row, i) => out.push(...encode(right && i === rows.length - 1 ? row.padEnd(width - right.length) + right : row), 0x0a));
  }
  out.push(ESC, 0x61, 0, GS, 0x21, 0, GS, 0x42, 0, 0x0a, 0x0a, 0x0a, GS, 0x56, 66, 0);
  return Uint8Array.from(out);
}
