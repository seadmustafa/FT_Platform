import type { Text } from '../types';
import { en } from './en';
import { it } from './it';
import { sq } from './sq';

/** Shqipja është burimi. Çdo gjuhë tjetër duhet t'i ketë të gjithë çelësat, përndryshe projekti nuk kompilohet. */
export type MessageKey = keyof typeof sq;
export type Messages = Record<MessageKey, string>;

/** Për një gjuhë të re: krijo skedarin e saj sipas sq.ts dhe shtoje këtu. Aplikacionet e shfaqin vetë. */
export const LANGUAGES: Record<string, { name: string; messages: Messages }> = {
  sq: { name: 'Shqip', messages: sq },
  en: { name: 'English', messages: en },
  it: { name: 'Italiano', messages: it },
};
export const DEFAULT_LOCALE = 'sq';

export type Vars = Record<string, string | number>;

/** "{n}" zëvendësohet me vlerën. "{n|një porosi|{n} porosi}" zgjedh formën sipas numrit. */
export function translate(locale: string, key: MessageKey, vars: Vars = {}): string {
  const message = (LANGUAGES[locale] ?? LANGUAGES[DEFAULT_LOCALE]!).messages[key] as string | undefined;
  return (message ?? key)
    .replace(/\{(\w+)\|([^|]*)\|((?:[^{}]|\{\w+\})*)\}/g, (_, name: string, one: string, other: string) => (Number(vars[name]) === 1 ? one : other))
    .replace(/\{(\w+)\}/g, (match, name: string) => String(vars[name] ?? match));
}

export function supportedLocale(locale: string | null | undefined): string {
  const code = locale?.slice(0, 2).toLowerCase() ?? '';
  return code in LANGUAGES ? code : DEFAULT_LOCALE;
}

export function localized(text: Partial<Text> | undefined, locale: string): string {
  return text?.[locale] || text?.sq || '';
}

export function errorKey(code: string): MessageKey {
  const key = `error.${code}`;
  return key in sq ? (key as MessageKey) : 'error.unknown';
}
