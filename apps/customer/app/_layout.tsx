import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ApiError } from '@ft/shared';
import { AppProvider, useApp } from '@ft/native';
import { BasketProvider } from '../src/basket';
import { onOrderNotification, registerPush } from '../src/push';
import { SessionProvider, useSession } from '../src/session';

void SplashScreen.preventAutoHideAsync();
const hideSplash = () => void SplashScreen.hideAsync();
const client = new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, retry: (n, error) => n < 2 && !(error instanceof ApiError && error.status >= 400 && error.status < 500) } } });

export default function Layout() {
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const listener = AppState.addEventListener('change', (state) => focusManager.setFocused(state === 'active'));
    return () => listener.remove();
  }, []);
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={client}>
        <AppProvider onReady={hideSplash}>
          <SessionProvider><BasketProvider><Screens /></BasketProvider></SessionProvider>
        </AppProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

function Screens() {
  const { c, isDark } = useApp();
  const { api, signedIn, ready } = useSession();
  useEffect(() => onOrderNotification((id) => router.push({ pathname: '/order/[id]', params: { id } })), []);
  useEffect(() => { if (signedIn) void registerPush(api, false); }, [api, signedIn]);
  if (!ready) return null;
  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="login" options={{ presentation: 'modal' }} />
      </Stack>
    </>
  );
}
