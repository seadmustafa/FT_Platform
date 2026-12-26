import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { useFonts } from 'expo-font';
import * as SystemUI from 'expo-system-ui';
import { dark, light, localized, supportedLocale, translate, type MessageKey, type Text, type Theme, type ThemeMode, type Vars } from '@ft/shared';
import AnybodyDisplay from '../fonts/Anybody-Display.ttf';
import AnybodyLogo from '../fonts/Anybody-Logo.ttf';
import ArchivoBold from '../fonts/Archivo-Bold.ttf';
import ArchivoMedium from '../fonts/Archivo-Medium.ttf';
import { prefs } from './storage';

interface AppState {
  locale: string;
  setLocale: (locale: string) => void;
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
  isDark: boolean;
  c: Theme;
  t: (key: MessageKey, vars?: Vars) => string;
  text: (value: Partial<Text> | undefined) => string;
}

const Context = createContext<AppState | null>(null);

export function useApp(): AppState {
  const value = useContext(Context);
  if (!value) throw new Error('AppProvider missing');
  return value;
}

/** Gjuha, ngjyrat dhe shkronjat. Fëmijët shfaqen kur janë gati të tria, që ekrani të mos kërcejë. */
export function AppProvider({ children, defaultMode = 'system', onReady }: { children: ReactNode; defaultMode?: ThemeMode; onReady?: () => void }) {
  const [fonts, fontError] = useFonts({ Display: AnybodyDisplay, Logo: AnybodyLogo, Body: ArchivoMedium, BodyBold: ArchivoBold });
  const [saved, setSaved] = useState<{ locale: string; mode: ThemeMode } | null>(null);
  const device = useColorScheme();

  useEffect(() => {
    void Promise.all([prefs.get('locale'), prefs.get('theme')]).then(([locale, mode]) => setSaved({ locale: supportedLocale(locale), mode: (mode as ThemeMode | null) ?? defaultMode }));
  }, [defaultMode]);

  const locale = saved?.locale ?? 'sq';
  const mode = saved?.mode ?? defaultMode;
  const isDark = mode === 'dark' || (mode === 'system' && device === 'dark');
  const c = isDark ? dark : light;
  const ready = saved !== null && (fonts || fontError !== null);
  useEffect(() => { void SystemUI.setBackgroundColorAsync(c.bg); }, [c.bg]);
  useEffect(() => { if (ready) onReady?.(); }, [ready, onReady]);

  const setLocale = useCallback((next: string) => { void prefs.set('locale', next); setSaved((s) => ({ mode: s?.mode ?? defaultMode, locale: supportedLocale(next) })); }, [defaultMode]);
  const setMode = useCallback((next: ThemeMode) => { void prefs.set('theme', next); setSaved((s) => ({ locale: s?.locale ?? 'sq', mode: next })); }, []);
  const value = useMemo<AppState>(() => ({
    locale, setLocale, mode, setMode, isDark, c,
    t: (key, vars) => translate(locale, key, vars),
    text: (value) => localized(value, locale),
  }), [locale, setLocale, mode, setMode, isDark, c]);
  return ready ? <Context value={value}>{children}</Context> : null;
}

/** Ekran me ngjyra të fiksuara: i njëjtë në pamjen e çelët dhe të errët (p.sh. hyrja mbi të verdhë). */
export function FixedTheme({ theme, children }: { theme: 'light' | 'dark'; children: ReactNode }) {
  const app = useApp();
  return <Context value={{ ...app, isDark: theme === 'dark', c: theme === 'dark' ? dark : light }}>{children}</Context>;
}
