import { describe, expect, it } from 'vitest';
import { addLine, banknotes, date, isOpenAt, keepOptions, LANGUAGES, lek, menuTwin, minutesSince, missingGroup, normalizePhone, percent, reorder, setQuantity, sizesOf, timeSlots, toggleOption, translate, unitPrice, type Menu, type MessageKey } from './index';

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

describe('aplikacioni i klientit', () => {
  const group = { id: 1, code: 'meat', name: { sq: 'Mishi' }, kind: 'CHOICE' as const, options: [1, 2, 3].map((id) => ({ id, code: `m${id}`, name: { sq: `${id}` }, price: 0 })) };
  const item = (id: number, code: string, max: number, available = true) => ({ id, categoryId: 1, code, name: { sq: code }, description: {}, art: 'classic', price: id * 100, available, vatRate: 20, groups: [{ groupId: 1, min: 1, max }] });
  const menu = { branchId: 1, categories: [], optionGroups: [group], products: [item(1, 'small', 1), item(2, 'medium', 1), item(3, 'large', 2), item(4, 'medium-menu', 1), item(5, 'zidane', 1, false)] };

  it('kalon mes madhësive dhe menusë', () => {
    expect(sizesOf(menu, menu.products[1]!).map((p) => p.code)).toEqual(['small', 'medium', 'large']);
    expect(menuTwin(menu, menu.products[1]!)?.code).toBe('medium-menu');
    expect(menuTwin(menu, menu.products[3]!)?.code).toBe('medium');
    expect(menuTwin(menu, menu.products[0]!)).toBeUndefined();
    expect(keepOptions(menu, menu.products[0]!, [1, 2])).toEqual([1]);
  });

  it('riporosit vetëm çfarë shitet ende', () => {
    const option = (id: number) => ({ id, group: 'meat', kind: 'CHOICE' as const, name: { sq: '' }, price: 0 });
    const line = (productId: number, options: number[]) => ({ productId, name: { sq: '' }, quantity: 2, unitPrice: 1, vatRate: 20, options: options.map(option) });
    expect(reorder(menu, { lines: [line(3, [1, 2]), line(5, [1]), line(99, []), line(2, [77])] })).toEqual([{ key: '3:1:2:', productId: 3, quantity: 2, optionIds: [1, 2], note: undefined }]);
  });

  it('njeh orarin me pushim të premten dhe mbyllje pas mesnate', () => {
    const hours = [{ weekday: 5, opens: '10:00:00', closes: '12:00:00' }, { weekday: 5, opens: '12:35:00', closes: '00:45:00' }];
    const open = (iso: string) => isOpenAt(hours, new Date(iso));
    expect([open('2027-01-15T10:59:00Z'), open('2027-01-15T11:14:00Z'), open('2027-01-15T11:35:00Z'), open('2027-01-15T23:44:00Z'), open('2027-01-15T23:46:00Z')]).toEqual([true, false, true, true, false]);
    expect(timeSlots(hours, 25, Date.parse('2027-01-15T11:14:00Z'), 2)).toEqual(['2027-01-15T12:00:00.000Z', '2027-01-15T12:15:00.000Z']);
  });

  it('propozon kartëmonedhat për kusurin', () => {
    expect(banknotes(1560)).toEqual([2000, 5000]);
    expect(banknotes(390)).toEqual([500, 1000, 2000]);
    expect(banknotes(2000)).toEqual([5000]);
  });
});
