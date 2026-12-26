import { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { date, time, type Notice } from '@ft/shared';
import { ErrorNotice, Loading, Row, Screen, Txt, useApp } from '@ft/native';
import { goBack } from '../src/parts';
import { useSession } from '../src/session';

export default function Inbox() {
  const { c, t, locale } = useApp();
  const { api } = useSession();
  const notices = useQuery({ queryKey: ['my', 'notifications'], queryFn: () => api.get<Notice[]>('/api/customer/notifications') });
  const unread = notices.data?.some((n) => !n.read);
  useEffect(() => { if (unread) void api.post('/api/customer/notifications/read').catch(() => {}); }, [api, unread]);
  return (
    <Screen title={t('c.inbox')} onBack={goBack}>
      <ErrorNotice error={notices.error} onRetry={() => void notices.refetch()} />
      {notices.isPending && <Loading />}
      {notices.data?.length === 0 && <Txt display size={26} style={{ paddingTop: 24 }}>{t('c.inboxEmpty')}</Txt>}
      {notices.data?.map((n) => (
        <Pressable key={n.id} accessibilityRole="button" onPress={() => (n.orderId ? router.push({ pathname: '/order/[id]', params: { id: n.orderId } }) : router.push('/coupons'))} style={{ borderBottomWidth: 1, borderColor: c.line, paddingVertical: 14 }}>
          <Row gap={12} style={{ alignItems: 'flex-start' }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, marginTop: 8, backgroundColor: n.read ? 'transparent' : c.accent }} />
            <View style={{ flex: 1 }}><Txt bold size={17}>{n.title}</Txt><Txt>{n.body}</Txt><Txt muted size={14}>{date(n.createdAt, locale)}, {time(n.createdAt)}</Txt></View>
          </Row>
        </Pressable>
      ))}
    </Screen>
  );
}
