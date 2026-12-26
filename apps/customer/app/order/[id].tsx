import { Linking, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { date, lek, reorder, time, type MessageKey, type OrderDetail, type OrderStatus } from '@ft/shared';
import { Button, Divider, ErrorNotice, Icon, Loading, Row, Screen, Txt, useApp } from '@ft/native';
import { useBasket } from '../../src/basket';
import { goBack, isActive, Options, Total } from '../../src/parts';
import { useBranches, useMenu, useSession } from '../../src/session';

export default function OrderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { c, t, text, locale } = useApp();
  const { api } = useSession();
  const { update } = useBasket();
  const branches = useBranches().data;
  const detail = useQuery({ queryKey: ['my', 'order', id], queryFn: () => api.get<OrderDetail>(`/api/customer/orders/${id}`), refetchInterval: (q) => (!q.state.data || isActive(q.state.data.order.status) ? 5_000 : false) });
  const menu = useMenu(detail.data?.order.branchId).data;
  if (!detail.data) return <Screen title="" onBack={goBack}>{detail.error ? <ErrorNotice error={detail.error} onRetry={() => void detail.refetch()} /> : <Loading />}</Screen>;

  const { order, events, review, courier } = detail.data;
  // Kur motoristi është nisur, ora e tij është më e saktë se ajo që u tha në fillim.
  const expected = (order.status === 'OUT_FOR_DELIVERY' && courier?.dueAt) || order.promisedAt;
  const branch = branches?.find((b) => b.id === order.branchId);
  const delivery = order.fulfilment === 'DELIVERY';
  const active = isActive(order.status);
  const failed = order.status === 'REJECTED' || order.status === 'CANCELLED';
  const steps: [OrderStatus, MessageKey][] = [['PENDING', 'c.step.sent'], ['PREPARING', 'c.step.accepted'], ['READY', delivery ? 'c.step.readyDelivery' : 'c.step.readyPickup'], ...(delivery ? ([['OUT_FOR_DELIVERY', 'c.step.out']] as [OrderStatus, MessageKey][]) : []), ['COMPLETED', delivery ? 'c.step.doneDelivery' : 'c.step.donePickup']];
  const at = steps.findIndex(([s]) => s === order.status);
  const again = () => { if (menu) { update({ lines: reorder(menu, order), branchId: order.status === 'REJECTED' ? undefined : order.branchId, fulfilment: delivery ? 'DELIVERY' : 'PICKUP', couponId: undefined }); router.push(order.status === 'REJECTED' ? '/branch' : '/cart'); } };
  const hero = failed ? c.dangerSoft : c.accent;
  const onHero = failed ? c.dangerText : c.onAccent;

  return (
    <Screen title={t('c.activeOrder', { n: order.number })} onBack={goBack} padded={false}>
      <View style={{ backgroundColor: hero, paddingHorizontal: 18, paddingVertical: 20 }}>
        {failed ? (
          <View style={{ gap: 8 }}>
            <Txt display size={32} color={onHero}>{t(order.status === 'REJECTED' ? 'c.rejected' : 'c.cancelled')}</Txt>
            {order.rejectReason && <Txt bold size={18} color={onHero}>{t(`reject.${order.rejectReason}` as MessageKey)}</Txt>}
            {order.status === 'REJECTED' && <><Txt color={onHero}>{t('c.rejectedHint')}</Txt><Button kind="strong" title={t('c.tryOther')} onPress={() => { again(); }} style={{ alignSelf: 'flex-start', marginTop: 6 }} /></>}
          </View>
        ) : order.status === 'PENDING' ? (
          <View style={{ gap: 6 }}><Txt display size={34} color={onHero}>{t('c.waiting')}</Txt><Txt size={17} color={onHero}>{order.scheduledFor ? `${t('c.readyAround')} ${date(order.scheduledFor, locale, 'weekday')}, ${time(order.scheduledFor)}` : t('c.waitingHint')}</Txt></View>
        ) : order.status === 'COMPLETED' ? (
          <View><Txt display size={34} color={onHero}>{t(delivery ? 'c.step.doneDelivery' : 'c.step.donePickup')}</Txt><Txt size={17} color={onHero}>{date(order.completedAt ?? order.createdAt, locale)}, {time(order.completedAt ?? order.createdAt)}</Txt></View>
        ) : (
          <Row between style={{ alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}><Txt bold size={18} color={onHero}>{t(delivery ? 'c.arrives' : 'c.readyAround')}</Txt><Txt display size={78} adjustsFontSizeToFit numberOfLines={1} color={onHero}>{expected ? time(expected) : '…'}</Txt></View>
            {!delivery && <View style={{ alignItems: 'flex-end' }}><Txt bold size={18} color={onHero}>{t('c.yourNumber')}</Txt><Txt display size={78} color={onHero}>{order.number}</Txt></View>}
          </Row>
        )}
      </View>
      <View style={{ paddingHorizontal: 18, paddingTop: 22, gap: 18 }}>
        {active && (
          <View>
            {steps.map(([status, label], i) => {
              const event = events.find((e) => e.to === status);
              const done = i < at;
              const now = i === at;
              return (
                <Row key={status} gap={16} style={{ alignItems: 'flex-start', minHeight: i < steps.length - 1 ? 58 : 30 }}>
                  <View style={{ alignItems: 'center', alignSelf: 'stretch' }}>
                    <View style={{ width: 29, height: 29, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: done ? c.strong : now ? c.accent : 'transparent', borderWidth: done || now ? 0 : 2, borderColor: c.control }}>{done && <Icon name="ok" size={17} color={c.onStrong} />}</View>
                    {i < steps.length - 1 && <View style={{ width: 3, flex: 1, backgroundColor: done ? c.strong : c.line }} />}
                  </View>
                  <Txt bold={done || now} muted={!done && !now} size={18} style={{ flex: 1, paddingTop: 2 }}>{t(label)}</Txt>
                  {event && <Txt muted style={{ paddingTop: 3 }}>{time(event.at)}</Txt>}
                </Row>
              );
            })}
          </View>
        )}
        {order.status === 'OUT_FOR_DELIVERY' && courier && (
          <Row style={{ backgroundColor: courier.noAnswerAt ? c.pink : c.sunken, borderRadius: 10, padding: 14 }}><Icon name="moto" color={courier.noAnswerAt ? c.onPink : c.text} /><Txt bold size={17} color={courier.noAnswerAt ? c.onPink : c.text} style={{ flex: 1 }}>
            {t(courier.noAnswerAt ? 'c.courierAtDoor' : 'c.courierOnWay', { name: courier.courier })}</Txt></Row>
        )}
        {active && <Row between style={{ backgroundColor: c.sunken, borderRadius: 10, padding: 14 }}><Txt>{t('c.haveReady')}</Txt><Txt bold size={18}>{lek(order.total)} cash</Txt></Row>}
        {order.status === 'COMPLETED' && !review && <Button kind="accent" icon="star" title={t('c.rate')} height={58} onPress={() => router.push({ pathname: '/rate/[id]', params: { id: order.id } })} />}
        {review && (
          <View style={{ backgroundColor: c.sunken, borderRadius: 10, padding: 14, gap: 8 }}>
            <Row between><Txt bold>{t('c.rateFood')}</Txt><Txt bold>{t('c.starsOf', { n: review.food })}</Txt></Row>
            {review.delivery !== undefined && <Row between><Txt bold>{t('c.rateDelivery')}</Txt><Txt bold>{t('c.starsOf', { n: review.delivery })}</Txt></Row>}
            {review.comment && <Txt>“{review.comment}”</Txt>}
            {review.reply && <><Divider /><Txt bold>{t('c.reply')}</Txt><Txt>{review.reply}</Txt></>}
          </View>
        )}
        <View>
          {order.lines.map((line, i) => <Row key={i} style={{ alignItems: 'flex-start', paddingVertical: 10, borderBottomWidth: 1, borderColor: c.line }}><Txt bold size={17}>{line.quantity} ×</Txt><View style={{ flex: 1 }}><Txt bold size={17}>{text(line.name)}</Txt><Options options={line.options} note={line.note} /></View><Txt>{lek(line.unitPrice * line.quantity)}</Txt></Row>)}
          <View style={{ paddingTop: 10 }}>
            {order.discount > 0 && <Row between style={{ paddingVertical: 4 }}><Txt color={c.okText} bold>{t('c.coupon')}</Txt><Txt color={c.okText} bold>−{lek(order.discount)}</Txt></Row>}
            {order.deliveryFee > 0 && <Total label={t('c.deliveryFee')} value={order.deliveryFee} />}
            <Total big label={t('common.total')} value={order.total} />
          </View>
        </View>
        {branch && <Row between><View style={{ flex: 1 }}><Txt bold size={17}>{branch.name}</Txt><Txt muted size={15}>{branch.address}</Txt></View><Button icon="tel" title={t('c.callBranch')} onPress={() => void Linking.openURL(`tel:${branch.phone}`)} /></Row>}
        {!active && order.status !== 'REJECTED' && <Button kind="strong" title={t('c.orderAgain')} disabled={!menu} onPress={again} />}
      </View>
    </Screen>
  );
}
