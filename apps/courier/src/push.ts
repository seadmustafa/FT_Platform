import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { prefs } from '@ft/native';
import type { Api } from '@ft/shared';

/** Oferta duhet të dëgjohet edhe kur ekrani është i mbyllur. Pa projekt EAS ose në simulator nuk bën asgjë. */
export async function registerPush(api: Api): Promise<void> {
  const projectId: string | undefined = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (Platform.OS === 'web' || !Device.isDevice || !projectId) return;
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', { name: 'Porositë', importance: Notifications.AndroidImportance.MAX, vibrationPattern: [0, 500, 200, 500, 200, 500] });
    }
    if (!(await Notifications.requestPermissionsAsync()).granted) return;
    const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    await api.post('/api/courier/push', { token });
    await prefs.set('push', token);
  } catch (error) {
    console.warn('Push registration failed', error);
  }
}

export async function forgetPush(api: Api): Promise<void> {
  const token = await prefs.get('push');
  if (token) await api.delete(`/api/courier/push/${encodeURIComponent(token)}`).catch(() => {});
}
