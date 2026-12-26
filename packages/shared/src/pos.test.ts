import { describe, expect, it } from 'vitest';
import { cookingTotals, countDrawer, nextNumber, splitChange, testNslf, vatOf } from './pos';
import { escpos, kitchenLines, receiptLines } from './print';
import type { DeviceInfo, FiscalDocument, Order } from './types';

const name = (sq: string) => ({ sq, en: sq, it: sq });
const order = {
  id: '1', number: 43, channel: 'COUNTER', fulfilment: 'PICKUP', createdAt: '2027-01-15T18:44:00Z', total: 1890, discount: 0, deliveryFee: 0, paymentMethod: 'CASH', cashTendered: 2000,
  lines: [{ productId: 1, name: name('Medium Menu'), quantity: 2, unitPrice: 945, vatRate: 20, options: [{ id: 1, group: 'meat', kind: 'CHOICE', name: name('Döner pule'), price: 0 }, { id: 2, group: 'remove', kind: 'REMOVE', name: name('Pa salcë djathi'), price: 0 }] }],
} as unknown as Order;
const document = { kind: 'SALE', series: 'KAV-1', year: 2027, ordinal: 12, nipt: 'L00000000X', issuedAt: '2027-01-15T18:44:00Z', total: 1890, vat: [{ rate: 20, net: 1575, vat: 315 }], nslf: 'TEST-1', test: true } as FiscalDocument;
const info = { company: 'French Tacos', branch: { name: 'Rr. e Kavajës', address: 'Rruga e Kavajës' }, nipt: '' } as DeviceInfo;
const text = (bytes: Uint8Array) => String.fromCharCode(...bytes);

describe('arka', () => {
  it('e ndan kusurin në prerje shqiptare', () => {
    expect(splitChange(110)).toEqual([{ note: 100, count: 1 }, { note: 10, count: 1 }]);
    expect(splitChange(0)).toEqual([]);
    expect(countDrawer({ 5000: 8, 200: 5 })).toBe(41000);
  });
  it('jep numra brenda brezit të vet dhe kapërcen ata që presin', () => {
    expect(nextNumber(0, 1, 29)).toBe(1);
    expect(nextNumber(29, 1, 29)).toBe(1);
    expect(nextNumber(5, 1, 29, new Set([6, 7]))).toBe(8);
    expect(nextNumber(12, 30, 59)).toBe(30);
  });
  it('mbledh mishrat për kuzhinën', () => {
    expect(cookingTotals([order, order])).toEqual([{ name: name('Döner pule'), count: 4 }]);
  });
  it('llogarit të njëjtin kod prove si serveri', async () => {
    // E njëjta shifër kontrollohet te TestFiscalProviderTest.java.
    expect(await testNslf('L00000000X', new Date(1_800_000_000_000).toISOString(), 'KAV-1', 12, 1890)).toBe('TEST-136FC59332CF62B296B348850E2CBB4F');
    expect(vatOf(order.lines)).toEqual([{ rate: 20, net: 1575, vat: 315 }]);
  });
});

describe('letra', () => {
  it('kuponi i provës e thotë qartë që nuk vlen', () => {
    const lines = receiptLines(order, document, info, 'sq');
    expect(lines[0]!.left).toMatch(/PROVË/);
    expect(lines.at(-1)!.left).toMatch(/PROVË/);
    expect(lines.map((l) => `${l.left}|${l.right ?? ''}`)).toContain('2 x Medium Menu|1.890');
  });
  it('asnjë rresht nuk del jashtë letrës dhe ë-ja mbetet ë', () => {
    const printed = text(escpos(receiptLines(order, document, info, 'sq')));
    expect(printed).toContain('Kavaj\u00ebs');
    expect(printed).not.toContain('?');
    const plain = printed.replace(/\x1b[@]|\x1b[tEap].|\x1d[!B]./gs, '');
    for (const row of plain.split('\n').slice(0, -4)) expect(row.length).toBeLessThanOrEqual(48);
  });
  it('bona e kuzhinës nuk ka çmime', () => {
    const lines = kitchenLines(order, 'sq').map((l) => l.left).join(' ');
    expect(lines).toContain('PA SALCË DJATHI');
    expect(lines).not.toContain('945');
  });
});
