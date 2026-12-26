import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { cssVariables, dark, light, localized, supportedLocale, translate, type MessageKey, type Text, type ThemeMode, type Vars } from '@ft/shared';

interface AppState {
  locale: string;
  setLocale: (locale: string) => void;
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
  t: (key: MessageKey, vars?: Vars) => string;
  /** Emri i një produkti ose kategorie në gjuhën e zgjedhur. */
  text: (value: Partial<Text> | undefined) => string;
}

const Context = createContext<AppState | null>(null);

export function useApp(): AppState {
  const value = useContext(Context);
  if (!value) throw new Error('AppProvider missing');
  return value;
}

/** Ekran telefoni ose tableti i ngushtë: paneli anësor hapet si dritare. */
export function useNarrow(width = 1100): boolean {
  const [narrow, setNarrow] = useState(() => innerWidth <= width);
  useEffect(() => {
    const listen = () => setNarrow(innerWidth <= width);
    addEventListener('resize', listen);
    return () => removeEventListener('resize', listen);
  }, [width]);
  return narrow;
}

const systemDark = () => matchMedia('(prefers-color-scheme: dark)').matches;

/** Gjuha dhe pamja. Shqipja është parazgjedhja, sido që të jetë gjuha e shfletuesit; zgjedhja mbahet mend në pajisje. */
export function AppProvider({ children, defaultMode = 'system' }: { children: ReactNode; defaultMode?: ThemeMode }) {
  const [locale, saveLocale] = useState(() => supportedLocale(localStorage.getItem('ft.locale')));
  const [mode, saveMode] = useState<ThemeMode>(() => (localStorage.getItem('ft.theme') as ThemeMode | null) ?? defaultMode);
  const [deviceDark, setDeviceDark] = useState(systemDark);

  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const listen = () => setDeviceDark(media.matches);
    media.addEventListener('change', listen);
    return () => media.removeEventListener('change', listen);
  }, []);

  const isDark = mode === 'dark' || (mode === 'system' && deviceDark);
  useEffect(() => {
    document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
    document.documentElement.style.cssText = cssVariables(isDark ? dark : light);
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', (isDark ? dark : light).bar);
  }, [isDark]);
  useEffect(() => { document.documentElement.lang = locale; }, [locale]);

  const setLocale = useCallback((next: string) => { localStorage.setItem('ft.locale', next); saveLocale(supportedLocale(next)); }, []);
  const setMode = useCallback((next: ThemeMode) => { localStorage.setItem('ft.theme', next); saveMode(next); }, []);
  const value = useMemo<AppState>(() => ({
    locale, setLocale, mode, setMode,
    t: (key, vars) => translate(locale, key, vars),
    text: (value) => localized(value, locale),
  }), [locale, mode, setLocale, setMode]);
  return <Context value={value}>{children}</Context>;
}
