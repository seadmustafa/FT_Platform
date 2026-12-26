import { describe, expect, it } from 'vitest';
import { addLine, date, LANGUAGES, lek, minutesSince, missingGroup, normalizePhone, percent, setQuantity, toggleOption, translate, unitPrice, type Menu, type MessageKey } from './index';

const menu: Menu = {
  branchId: 1, categories: [{ id: 1, code: 'c', name: { sq: 'Klasik' } }],
  optionGroups: [
    { id: 1, code: 'meat', kind: 'CHOICE', name: { sq: 'Mishi' }, options: [1, 2, 3].map((id) => ({ id, code: `m${id}`, name: { sq: `M${id}` }, price: 0 })) },
    { id: 2, code: 'extra', kind: 'EXTRA', name: { sq: 'Shtesa' }, options: [{ id: 9, code: 'x', name: { sq: 'Garlic' }, price: 70 }] },
  ],
  products: [{ id: 5, categoryId: 1, code: 'large', name: { sq: 'Large' }, description: {}, art: 'classic', price: 590, available: true, vatRate: 20, groups: [{ groupId: 1, min: 1, max: 2 }, { groupId: 2, min: 0, max: 1 }] }],
};
const large = menu.products[0]!;

describe('shporta', () => {
  it('nuk lejon më shumë mishra se madhësia', () => {
    const group = { ...menu.optionGroups[0]!, min: 1, max: 2 };
    expect(toggleOption(group, [1, 2], 3)).toEqual([1, 2]);
    expect(toggleOption(group, [1, 2], 2)).toEqual([1]);
    expect(toggleOption({ ...group, max: 1 }, [1], 2)).toEqual([2]);
  });
  it('kërkon grupin që mungon dhe mbledh shtesat', () => {
    expect(missingGroup(menu, large, [])?.code).toBe('meat');
    expect(missingGroup(menu, large, [1])).toBeUndefined();
    expect(unitPrice(menu, large, [1, 9])).toBe(660);
  });
  it('bashkon rreshtat e njëjtë', () => {
    const one = addLine([], { productId: 5, quantity: 1, optionIds: [1, 9] });
    const two = addLine(one, { productId: 5, quantity: 1, optionIds: [9, 1] });
    expect(two).toHaveLength(1);
    expect(two[0]!.quantity).toBe(2);
    expect(setQuantity(two, two[0]!.key, 0)).toEqual([]);
  });
});

describe('formatimi', () => {
  it('shkruan lekët si në Shqipëri', () => {
    expect(lek(535670)).toBe('535.670\u00a0L');
    expect(lek(-1580)).toBe('−1.580\u00a0L');
    expect(percent(0.0834, 1)).toBe('8,3%');
  });
  it('njeh numrat shqiptarë', () => {
    for (const value of ['069 555 0142', '695550142', '+355 69 555 0142', '00355695550142']) expect(normalizePhone(value)).toBe('+355695550142');
    expect(normalizePhone('12345')).toBeNull();
  });
  it('shkruan datat në shqip me orën e Tiranës', () => {
    expect(date('2027-01-15', 'sq', 'full')).toBe('e premte, 15 janar');
    expect(date('2027-01-15T23:30:00Z', 'sq')).toBe('16 janar');
    expect(date('2027-01-15', 'it', 'full')).toBe('venerdì 15 gennaio');
  });
  it('numëron minutat', () => expect(minutesSince(new Date(0).toISOString(), 90_000)).toBe(1));
});

describe('gjuhët', () => {
  const keys = Object.keys(LANGUAGES.sq!.messages) as MessageKey[];
  const names = (text: string) => [...new Set([...text.matchAll(/\{(\w+)/g)].map((m) => m[1]))].sort();
  for (const [code, { messages }] of Object.entries(LANGUAGES)) {
    it(`${code}: asnjë tekst bosh dhe të njëjtat vlera si shqipja`, () => {
      for (const key of keys) {
        expect(messages[key], key).toBeTruthy();
        expect(names(messages[key]), key).toEqual(names(LANGUAGES.sq!.messages[key]));
      }
    });
  }
  it('zgjedh njëjësin dhe shumësin', () => {
    expect(translate('sq', 'orders.waiting', { n: 1 })).toBe('Një porosi pret përgjigje');
    expect(translate('en', 'orders.waiting', { n: 3 })).toBe('3 orders are waiting for an answer');
  });
  it('kthehet te shqipja për gjuhë të panjohura', () => expect(translate('de', 'common.save')).toBe('Ruaj'));
});
