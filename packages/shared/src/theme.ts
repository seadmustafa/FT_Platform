/**
 * Ngjyrat janë salcat: djathi (e verdha), barbeque (e errëta), cocktail (rozë), sriracha (e kuqja), sallata (e gjelbra).
 * E kuqja përdoret vetëm për anulime, heqje dhe gabime. Të njëjtat vlera përdoren në web dhe në telefon.
 */
export const palette = { ink: '#24130D', cheese: '#FFC72E', cocktail: '#F7B79F', sriracha: '#C9271B', salad: '#1B7446' } as const;

export interface Theme {
  bg: string; surface: string; sunken: string; line: string; control: string; text: string; muted: string;
  accent: string; onAccent: string; accentSoft: string; strong: string; onStrong: string; pink: string; onPink: string;
  danger: string; onDanger: string; dangerSoft: string; dangerText: string; ok: string; onOk: string; okSoft: string; okText: string; bar: string; onBar: string;
}

export const light: Theme = {
  bg: '#FFFFFF', surface: '#FFFFFF', sunken: '#F3F1F2', line: '#E0DBDC', control: '#8D807B', text: palette.ink, muted: '#6B5D57',
  accent: palette.cheese, onAccent: palette.ink, accentSoft: '#FFF0C2', strong: palette.ink, onStrong: '#FFFFFF', pink: palette.cocktail, onPink: palette.ink,
  danger: palette.sriracha, onDanger: '#FFFFFF', dangerSoft: '#FBE3DF', dangerText: '#8F160C', ok: palette.salad, onOk: '#FFFFFF', okSoft: '#DDF0E4', okText: '#0E5530',
  bar: palette.ink, onBar: '#FFFFFF',
};

export const dark: Theme = {
  bg: '#170C08', surface: '#24130D', sunken: '#321D14', line: '#4A3126', control: '#9B8478', text: '#FFF6EC', muted: '#C4B0A5',
  accent: palette.cheese, onAccent: palette.ink, accentSoft: '#4A3609', strong: '#FFF6EC', onStrong: palette.ink, pink: '#F7B79F', onPink: palette.ink,
  danger: '#E8503F', onDanger: '#170C08', dangerSoft: '#4A1712', dangerText: '#FFB3A8', ok: '#4FC183', onOk: '#0B2A19', okSoft: '#123A25', okText: '#9FE3BD',
  bar: '#0E0704', onBar: '#FFF6EC',
};

export type ThemeMode = 'system' | 'light' | 'dark';

export function cssVariables(theme: Theme): string {
  return Object.entries(theme).map(([name, value]) => `--${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}:${value}`).join(';');
}
