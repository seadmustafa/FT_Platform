import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { prefs } from '@ft/native';
import type { Api } from '@ft/shared';

/** Leja kërkohet pas porosisë së parë, kur klienti e di pse i duhet. Pa projekt EAS ose në simulator nuk bën asgjë. */
export async function registerPush(api: Api, ask: boolean): Promise<void> {
  const projectId: string | undefined = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (Platform.OS === 'web' || !Device.isDevice || !projectId) return;
  try {
    if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('default', { name: 'French Tacos', importance: Notifications.AndroidImportance.HIGH });
    const { granted } = ask ? await Notifications.requestPermissionsAsync() : await Notifications.getPermissionsAsync();
    if (!granted) return;
    const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    await api.put('/api/customer/push-token', { token });
    await prefs.set('push', token);
  } catch (error) {
    console.warn('Push registration failed', error);
  }
}

export async function forgetPush(): Promise<string | null> {
  return prefs.get('push');
}

export function onOrderNotification(open: (orderId: string) => void): () => void {
  if (Platform.OS === 'web') return () => {};
  const listener = Notifications.addNotificationResponseReceivedListener((response) => {
    const orderId = response.notification.request.content.data?.orderId;
    if (typeof orderId === 'string') open(orderId);
  });
  return () => listener.remove();
}
