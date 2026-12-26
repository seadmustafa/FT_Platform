import { decimal, number } from './format';
import type { CostRow, Unit } from './types';

/** Njësia me të cilën flet kuzhina: kg, litër ose copë. */
export const perUnit = (unit: Unit): number => (unit === 'PCS' ? 1 : 1000);
export const bigUnit = (unit: Unit): 'kg' | 'l' | 'pcs' => (unit === 'G' ? 'kg' : unit === 'ML' ? 'l' : 'pcs');

/** 2500 g bëhet "2,5" kg; 80 g mbetet "80" g. Teksti i njësisë vjen nga përkthimi. */
export function amount(value: number, unit: Unit): { text: string; unit: 'kg' | 'l' | 'pcs' | 'g' | 'ml' } {
  if (unit !== 'PCS' && Math.abs(value) < 1000) return { text: number(value), unit: unit === 'G' ? 'g' : 'ml' };
  const big = value / perUnit(unit);
  const rounded = Math.round(big * 10) / 10;
  return { text: Number.isInteger(rounded) || Math.abs(big) >= 100 ? number(big) : decimal(big), unit: bigUnit(unit) };
}

export interface Margin { net: number; vat: number; cost: number; left: number; margin: number }
/** Si ndahet çmimi që paguan klienti: TVSH, përbërësit dhe ajo që mbetet. */
export function marginOf(price: number, vatRate: number, cost: number): Margin {
  const net = price / (1 + vatRate / 100);
  return { net, vat: price - net, cost, left: net - cost, margin: net ? (net - cost) / net : 0 };
}

/** Rreshti që peshon më shumë te kostoja; prej tij nis pyetja "po sikur të shtrenjtohet?". */
export const heaviest = (rows: CostRow[]): CostRow | undefined => rows.filter((r) => r.cost).sort((a, b) => b.cost! - a.cost!)[0];

/** Numri që shkruan një person: "2,5", "2.5" ose "1.250"; null kur nuk është numër. */
export function parseAmount(value: string): number | null {
  const clean = value.trim().replace(/\s/g, '');
  const plain = /^\d{1,3}(\.\d{3})+(,\d+)?$/.test(clean) ? clean.replace(/\./g, '').replace(',', '.') : clean.replace(',', '.');
  return /^\d+(\.\d+)?$/.test(plain) ? Number(plain) : null;
}
