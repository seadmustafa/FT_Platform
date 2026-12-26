import type { ReactNode } from 'react';
import { Linking, View } from 'react-native';
import { decimal, errorKey, ApiError, type Address } from '@ft/shared';
import { Icon, Row, Txt, useApp } from '@ft/native';
import { useWork } from './work';

export const open = (url: string) => void Linking.openURL(url).catch(() => {});

export function distance(km: number): string {
  return km < 1 ? `${Math.max(50, Math.round(km * 20) * 50)} m` : `${decimal(km)} km`;
}

export function useAddressLine(): (address: Address) => string {
  const { t } = useApp();
  return (a) => [a.entrance && t('courier.address.details', { entrance: a.entrance }), a.floor && t('courier.address.floor', { floor: a.floor }), a.apartment && t('courier.address.apartment', { apartment: a.apartment })].filter(Boolean).join(', ');
}

/** Shiriti në krye: pa sinjal, ose një hap që serveri nuk e pranoi. */
export function Banner() {
  const { c, t } = useApp();
  const { offline, error, view } = useWork();
  if (error) {
    const reason = t(errorKey(error instanceof ApiError ? error.code : 'unknown'));
    return <Strip bg={c.dangerSoft} fg={c.dangerText} icon="warn">{reason}</Strip>;
  }
  if (!offline) return null;
  return <Strip bg={c.pink} fg={c.onPink} icon="off">{t(view?.jobs.length ? 'courier.offline' : 'courier.offlineIdle')}</Strip>;
}

function Strip({ bg, fg, icon, children }: { bg: string; fg: string; icon: 'off' | 'warn'; children: ReactNode }) {
  return <Row style={{ backgroundColor: bg, borderRadius: 10, padding: 14, marginTop: 10 }}><Icon name={icon} color={fg} /><Txt accessibilityRole="alert" bold color={fg} style={{ flex: 1 }}>{children}</Txt></Row>;
}

export function Card({ children, on }: { children: ReactNode; on?: boolean }) {
  const { c } = useApp();
  return <View style={{ backgroundColor: on ? c.okSoft : c.sunken, borderRadius: 12, padding: 16, gap: 12 }}>{children}</View>;
}
