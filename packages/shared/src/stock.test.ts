import { describe, expect, it } from 'vitest';
import { amount, heaviest, marginOf, parseAmount } from './stock';

describe('magazina', () => {
  it('flet me kg, litra dhe copë', () => {
    expect(amount(2500, 'G')).toEqual({ text: '2,5', unit: 'kg' });
    expect(amount(80, 'ML')).toEqual({ text: '80', unit: 'ml' });
    expect(amount(1180, 'PCS')).toEqual({ text: '1.180', unit: 'pcs' });
    expect(amount(-10_000, 'G')).toEqual({ text: '−10', unit: 'kg' });
  });
  it('ndan çmimin në TVSH, përbërës dhe pjesën e filialit', () => {
    const m = marginOf(540, 20, 198);
    expect([m.net, m.vat, m.left]).toEqual([450, 90, 252]);
    expect(m.margin).toBeCloseTo(0.56);
  });
  it('lexon numrat siç shkruhen në shqip', () => {
    expect(parseAmount('2,5')).toBe(2.5);
    expect(parseAmount('2.5')).toBe(2.5);
    expect(parseAmount('1.250')).toBe(1250);
    expect(parseAmount('1.250,75')).toBe(1250.75);
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('dy')).toBeNull();
  });
  it('gjen përbërësin më të shtrenjtë', () => {
    expect(heaviest([{ id: 1, cost: 20 }, { id: 2, cost: 96 }, { id: 3 }] as never)?.id).toBe(2);
  });
});
