import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { addLine, cartTotal, lek, number, reorder, time, type Order } from '@ft/shared';
import { Button, ErrorNotice, Food, Icon, Loading, Row, Screen, Txt, useApp } from '@ft/native';
import { useBasket } from '../../src/basket';
import { isActive, ProductRow } from '../../src/parts';
import { useMenu, useSession } from '../../src/session';

export default function Home() {
  const { c, t, text } = useApp();
  const { api, signedIn, me } = useSession();
  const { fulfilment, branch, address, update, lines } = useBasket();
  const menu = useMenu(branch?.id);
  const orders = useQuery({ queryKey: ['my', 'orders'], queryFn: () => api.get<Order[]>('/api/customer/orders'), enabled: signedIn, refetchInterval: 15_000 }).data;
  const active = orders?.filter((o) => isActive(o.status)) ?? [];
  const last = orders?.find((o) => o.status === 'COMPLETED');
  const usual = last && menu.data ? reorder(menu.data, last) : [];
  const delivery = fulfilment === 'DELIVERY' && address;
  const first = menu.data?.products.find((p) => p.id === usual[0]?.productId);
  const medium = menu.data?.products.find((p) => p.code === 'medium');
  const featured = menu.data?.products.filter((p) => ['medium', 'large', 'zidane', 'magnifique', 'big-crunch-box'].includes(p.code)) ?? [];

  return (
    <Screen padded={false} tab>
      <Row between style={{ paddingHorizontal: 18, paddingVertical: 12 }}>
        <Pressable accessibilityRole="button" onPress={() => router.push(delivery ? '/addresses' : '/branch')} style={{ flex: 1 }}>
          <Txt muted size={15}>{t(delivery ? 'c.deliverTo' : 'c.pickupAt')}</Txt>
          <Row gap={6}><Txt bold size={19} numberOfLines={1} style={{ flexShrink: 1 }}>{delivery ? `${t(`c.label.${address.label}`)}, ${address.address.street}` : branch?.name ?? '…'}</Txt><Icon name="next" size={18} /></Row>
        </Pressable>
        {signedIn && <Pressable accessibilityRole="button" accessibilityLabel={t('c.inbox')} hitSlop={8} onPress={() => router.push('/inbox')}><Icon name="bell" size={25} /></Pressable>}
        {me ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t('c.nPoints', { n: me.points })} onPress={() => router.push('/points')}>
            <Row gap={5} style={{ backgroundColor: c.accent, borderRadius: 7, paddingHorizontal: 10, paddingVertical: 6 }}><Icon name="star" size={17} color={c.onAccent} /><Txt bold color={c.onAccent}>{number(me.points)}</Txt></Row>
          </Pressable>
        ) : <Button kind="strong" height={44} title={t('c.signIn')} onPress={() => router.push('/login')} />}
      </Row>

      {active.map((order) => (
        <Pressable key={order.id} accessibilityRole="button" onPress={() => router.push({ pathname: '/order/[id]', params: { id: order.id } })} style={{ backgroundColor: c.accent, paddingHorizontal: 18, paddingVertical: 14, marginBottom: 2 }}>
          <Row between>
            <View style={{ flex: 1 }}><Txt display size={21} color={c.onAccent}>{t('c.activeOrder', { n: order.number })}</Txt><Txt color={c.onAccent}>{order.status === 'PENDING' ? t('c.waiting') : t(`status.${order.status}`)}</Txt></View>
            {order.promisedAt && <Txt display size={34} color={c.onAccent}>{time(order.promisedAt)}</Txt>}
          </Row>
        </Pressable>
      ))}

      <View style={{ backgroundColor: c.pink, padding: 18, minHeight: 236, overflow: 'hidden', justifyContent: 'space-between' }}>
        <View style={{ position: 'absolute', right: -56, bottom: -2 }}><Food art={first?.art ?? 'zidane'} width={262} /></View>
        <View style={{ gap: 8, maxWidth: 300 }}>
          <Txt display size={35} color={c.onPink}>{t(first ? 'c.usual' : 'c.firstOrder')}</Txt>
          <Txt bold size={17} color={c.onPink} style={{ maxWidth: 230 }}>
            {first ? `${text(first.name)}${usual.length > 1 ? ` + ${usual.length - 1}` : ''}\n${lek(cartTotal(menu.data!, usual))}` : t('c.firstOrderHint')}
          </Txt>
        </View>
        <Button kind="strong" title={t(first ? 'c.orderIt' : 'c.build')} disabled={!first && !medium} style={{ alignSelf: 'flex-start' }}
          onPress={() => { if (first) { update({ lines: usual.reduce(addLine, lines) }); router.push('/cart'); } else router.push({ pathname: '/product/[id]', params: { id: medium!.id } }); }} />
      </View>

      <View style={{ paddingHorizontal: 18, paddingTop: 20 }}>
        <ErrorNotice error={menu.error} onRetry={() => void menu.refetch()} />
        {menu.isPending && <Loading />}
        <Row between><Txt display size={23}>{t('c.tab.menu')}</Txt><Button kind="plain" height={44} title={t('c.wholeMenu')} onPress={() => router.push('/menu')} style={{ paddingHorizontal: 0 }} /></Row>
        {featured.map((p) => <ProductRow key={p.id} product={p} />)}
      </View>
    </Screen>
  );
}
