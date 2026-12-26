const TIRANA = 'Europe/Tirane';
export const NBSP = '\u00a0';

/** Lekët janë gjithmonë të plotë: 1.290 L. */
export function lek(amount: number): string {
  return `${number(amount)}${NBSP}L`;
}

export function number(value: number): string {
  const sign = value < 0 ? '−' : '';
  return sign + Math.abs(Math.round(value)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function decimal(value: number, digits = 1): string {
  const [whole = '0', part] = Math.abs(value).toFixed(digits).split('.');
  return `${value < 0 ? '−' : ''}${number(Number(whole))}${part ? `,${part}` : ''}`;
}

export function percent(value: number, digits = 0): string {
  return `${decimal(value * 100, digits)}%`;
}

export function time(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: TIRANA }).format(new Date(iso));
}

/** Chrome nuk i ka datat në shqip, ndaj emrat mbahen këtu. */
const SQ_DAYS = ['e diel', 'e hënë', 'e martë', 'e mërkurë', 'e enjte', 'e premte', 'e shtunë'];
const SQ_MONTHS = ['janar', 'shkurt', 'mars', 'prill', 'maj', 'qershor', 'korrik', 'gusht', 'shtator', 'tetor', 'nëntor', 'dhjetor'];

export type DateStyle = 'dayMonth' | 'full' | 'short' | 'weekday';

/** Pranon një çast ISO ose një ditë "2027-01-15"; data është gjithmonë ajo e Tiranës. */
export function date(iso: string, locale: string, style: DateStyle = 'dayMonth'): string {
  const value = iso.length === 10 ? new Date(`${iso}T12:00:00Z`) : new Date(iso);
  if (locale === 'sq') {
    const [year, month, day] = new Intl.DateTimeFormat('en-CA', { timeZone: TIRANA }).format(value).split('-').map(Number) as [number, number, number];
    const weekday = SQ_DAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()]!;
    const name = SQ_MONTHS[month - 1]!;
    if (style === 'weekday') return weekday;
    if (style === 'short') return `${day} ${name.slice(0, 3)} ${year}`;
    return style === 'full' ? `${weekday}, ${day} ${name}` : `${day} ${name}`;
  }
  const options: Record<DateStyle, Intl.DateTimeFormatOptions> = {
    dayMonth: { day: 'numeric', month: 'long' }, full: { weekday: 'long', day: 'numeric', month: 'long' }, short: { day: 'numeric', month: 'short', year: 'numeric' }, weekday: { weekday: 'long' },
  };
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : locale, { timeZone: TIRANA, ...options[style] }).format(value);
}

export function minutesSince(iso: string, now = Date.now()): number {
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
}

/** +355 69 555 0142 */
export function phone(value: string): string {
  return value.replace(/^(\+355)(\d{2})(\d{3})(\d{4})$/, '$1 $2 $3 $4');
}

/** Pranon 069…, 69…, 00355… dhe +355…; kthen +355… ose null. */
export function normalizePhone(value: string): string | null {
  const digits = value.replace(/[^\d+]/g, '').replace(/^00/, '+');
  if (/^\+\d{8,15}$/.test(digits)) return digits;
  const local = digits.replace(/^0/, '');
  return /^6\d{8}$/.test(local) ? `+355${local}` : null;
}

export function uuid(): string {
  const bytes = globalThis.crypto?.getRandomValues ? globalThis.crypto.getRandomValues(new Uint8Array(16)) : Uint8Array.from({ length: 16 }, () => Math.floor(Math.random() * 256));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
