import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { date, lek, type Order } from '@ft/shared';
import { ErrorNotice, Icon, Loading, Row, Screen, Txt, useApp } from '@ft/native';
import { goBack } from '../src/parts';
import { useBranches, useSession } from '../src/session';

export default function OrdersScreen() {
  const { c, t, text, locale } = useApp();
  const { api } = useSession();
  const branches = useBranches().data;
  const orders = useQuery({ queryKey: ['my', 'orders'], queryFn: () => api.get<Order[]>('/api/customer/orders') });
  return (
    <Screen title={t('c.myOrders')} onBack={goBack}>
      <ErrorNotice error={orders.error} onRetry={() => void orders.refetch()} />
      {orders.isPending && <Loading />}
      {orders.data?.length === 0 && <Txt display size={26} style={{ paddingTop: 24 }}>{t('c.noOrders')}</Txt>}
      {orders.data?.map((o) => (
        <Pressable key={o.id} accessibilityRole="button" onPress={() => router.push({ pathname: '/order/[id]', params: { id: o.id } })} style={({ pressed }) => ({ borderBottomWidth: 1, borderColor: c.line, paddingVertical: 14, opacity: pressed ? 0.7 : 1 })}>
          <Row between>
            <View style={{ flex: 1, gap: 2 }}>
              <Txt bold size={17}>{o.lines.map((l) => `${l.quantity > 1 ? `${l.quantity} × ` : ''}${text(l.name)}`).join(', ')}</Txt>
              <Txt muted size={15}>{date(o.createdAt, locale)}, {branches?.find((b) => b.id === o.branchId)?.name}</Txt>
              {o.status !== 'COMPLETED' && <Txt bold size={15} color={o.status === 'CANCELLED' || o.status === 'REJECTED' ? c.dangerText : c.okText}>{t(`status.${o.status}`)}</Txt>}
            </View>
            <Txt bold>{lek(o.total)}</Txt><Icon name="next" size={18} />
          </Row>
        </Pressable>
      ))}
    </Screen>
  );
}
