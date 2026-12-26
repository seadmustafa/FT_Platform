import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppProvider, useApp } from '@ft/native';
import { SessionProvider, useSession } from '../src/session';
import { WorkProvider } from '../src/work';

void SplashScreen.preventAutoHideAsync();
const hideSplash = () => void SplashScreen.hideAsync();

/** Motoristi punon kryesisht natën dhe jashtë, ndaj pamja nis e errët. */
export default function Layout() {
  return (
    <SafeAreaProvider>
      <AppProvider defaultMode="dark" onReady={hideSplash}>
        <SessionProvider><WorkProvider><Screens /></WorkProvider></SessionProvider>
      </AppProvider>
    </SafeAreaProvider>
  );
}

function Screens() {
  const { c, isDark } = useApp();
  const { ready, me } = useSession();
  if (!ready) return null;
  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}>
        <Stack.Protected guard={me !== null}><Stack.Screen name="(tabs)" /></Stack.Protected>
        <Stack.Protected guard={me === null}><Stack.Screen name="login" /></Stack.Protected>
      </Stack>
    </>
  );
}
