import type { Api } from '@ft/shared';

/** Njoftimet kur paneli është i mbyllur. Në iPhone punojnë vetëm pasi faqja shtohet te ekrani bazë. */
export const pushSupported = (): boolean => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const worker = () => navigator.serviceWorker.getRegistration();

export async function currentPush(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  return (await (await worker())?.pushManager.getSubscription()) ?? null;
}

const bytes = (base64url: string) => Uint8Array.from(atob(base64url.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export async function startPush(api: Api, locale: string): Promise<'on' | 'denied'> {
  if ((await Notification.requestPermission()) !== 'granted') return 'denied';
  await navigator.serviceWorker.register('/sw.js');
  const registration = await navigator.serviceWorker.ready;
  const { key } = await api.get<{ key: string }>('/api/alerts/push');
  const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) });
  const { endpoint, keys } = subscription.toJSON();
  await api.post('/api/alerts/push', { endpoint, p256dh: keys!.p256dh, auth: keys!.auth, locale });
  return 'on';
}

export async function stopPush(api: Api): Promise<void> {
  const subscription = await currentPush();
  if (!subscription) return;
  await api.post('/api/alerts/push/off', { endpoint: subscription.endpoint }).catch(() => {});
  await subscription.unsubscribe();
}
