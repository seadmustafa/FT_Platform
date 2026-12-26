import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { banknotes, cartTotal, date, lek, lineTotal, setQuantity, time, timeSlots, uuid, type Coupon, type Order, type Quote } from '@ft/shared';
import { Button, Choice, Divider, ErrorNotice, Food, Icon, Loading, Row, Screen, Txt, useApp } from '@ft/native';
import { useBasket } from '../src/basket';
import { chosenOptions, goBack, Options, Stepper, Total } from '../src/parts';
import { registerPush } from '../src/push';
import { useConfig, useMenu, useSession } from '../src/session';

export default function Cart() {
  const { c, t, text, locale } = useApp();
  const { api, signedIn } = useSession();
  const client = useQueryClient();
  const basket = useBasket();
  const { lines, fulfilment, branch, address, outOfZone, couponId, update } = basket;
  const config = useConfig();
  const menu = useMenu(branch?.id).data;
  const [scheduled, setScheduled] = useState<string | null>(null);
  const [tendered, setTendered] = useState<number | null>(null);
  const [orderId, setOrderId] = useState(uuid);
  const delivery = fulfilment === 'DELIVERY';
  // Produktet që ky filial nuk i ka sot nuk dërgohen, por mbeten në shportë me shënim.
  const usable = menu ? lines.filter((l) => menu.products.some((p) => p.id === l.productId && p.available)) : [];
  const body = {
    branchId: branch?.id, channel: 'APP', fulfilment, couponId,
    lines: usable.map(({ productId, quantity, optionIds, note }) => ({ productId, quantity, optionIds, note })),
  };
  const quote = useQuery({ queryKey: ['my', 'quote', body], queryFn: () => api.post<Quote>('/api/customer/quote', body), enabled: signedIn && usable.length > 0 && !!branch, placeholderData: keepPreviousData, retry: false });
  const coupons = useQuery({ queryKey: ['my', 'coupons'], queryFn: () => api.get<Coupon[]>('/api/customer/coupons'), enabled: signedIn }).data ?? [];

  const subtotal = menu ? cartTotal(menu, usable) : 0;
  const total = quote.data && !quote.error ? quote.data.total : subtotal + (delivery ? config.deliveryFee : 0);
  const open = branch?.opening.open ?? true;
  const slots = branch ? timeSlots(branch.hours, delivery ? 45 : 25) : [];
  const at = scheduled ?? (open ? null : slots[0] ?? null);
  const notes = banknotes(total);
  const paying = tendered !== null && notes.includes(tendered) ? tendered : null;

  const place = useMutation({
    mutationFn: () => api.post<Order>('/api/customer/orders', { ...body, id: orderId, address: delivery ? address?.address : undefined, cashTendered: delivery && paying ? paying : undefined, scheduledFor: at ?? undefined }),
    onSuccess: (order) => {
      update({ lines: [], couponId: undefined });
      setOrderId(uuid());
      void client.invalidateQueries({ queryKey: ['my'] });
      router.replace({ pathname: '/order/[id]', params: { id: order.id } });
      void registerPush(api, true);
    },
    // Një përgjigje e serverit do të thotë se porosia nuk u krijua; pa rrjet mbahet i njëjti numër që të mos dyfishohet.
    onError: () => { void client.invalidateQueries({ queryKey: ['menu'] }); void client.invalidateQueries({ queryKey: ['branches'] }); },
  });

  if (!lines.length) return (
    <Screen title={t('c.cart')} onBack={goBack}><View style={{ gap: 12, paddingTop: 40 }}><Food art="fries" width={150} /><Txt display size={30}>{t('c.cartEmpty')}</Txt><Txt muted size={17}>{t('c.cartEmptyHint')}</Txt><Button kind="strong" title={t('c.wholeMenu')} onPress={() => router.replace('/menu')} style={{ alignSelf: 'flex-start' }} /></View></Screen>
  );
  if (!menu || !branch) return <Screen title={t('c.cart')} onBack={goBack}><Loading /></Screen>;

  const garlic = menu.products.find((p) => p.code === 'sauce-garlic' && p.available);
  // Kur motoristët janë plot, porosia për tani mund të merret vetëm në filial.
  const busy = delivery && !at && !config.deliveryAvailable;
  const blocked = busy || !usable.length || (delivery && (!address || outOfZone)) || (!open && !at) || !!quote.error;
  const next = branch.opening.nextOpening;
  return (
    <Screen title={t('c.cart')} onBack={goBack} padded={false}
      footer={<>
        <ErrorNotice error={place.error ?? (signedIn ? quote.error : null)} />
        {signedIn ? <Button kind="accent" height={60} busy={place.isPending} disabled={blocked} title={t(at ? 'c.placeLater' : 'c.place')} detail={lek(total)} onPress={() => place.mutate()} />
          : <Button kind="accent" height={60} title={t('c.signInFirst')} onPress={() => router.push('/login')} />}
      </>}>
      {!open && next && (
        <View style={{ backgroundColor: c.pink, padding: 18, gap: 6 }}>
          <Txt display size={29} color={c.onPink}>{Date.parse(next) - Date.now() < 12 * 3_600_000 ? t('c.opensAt', { time: time(next) }) : t('c.opensOn', { day: date(next, locale, 'weekday'), time: time(next) })}</Txt>
          <Txt color={c.onPink}>{t('c.closedHint')}</Txt>
        </View>
      )}
      <View style={{ paddingHorizontal: 18, paddingTop: 14, gap: 14 }}>
        <Row gap={8}>
          <Button kind={delivery ? 'strong' : 'soft'} icon="moto" title={t('c.delivery')} style={{ flex: 1 }} onPress={() => { update({ fulfilment: 'DELIVERY' }); if (signedIn && !address) router.push('/address'); }} />
          <Button kind={delivery ? 'soft' : 'strong'} icon="bag" title={t('c.pickup')} style={{ flex: 1 }} onPress={() => update({ fulfilment: 'PICKUP' })} />
        </Row>
        <Row between style={{ backgroundColor: c.sunken, borderRadius: 10, padding: 14 }}>
          <View style={{ flex: 1 }}>
            {delivery ? address ? <><Txt bold>{t(`c.label.${address.label}`)}, {address.address.street}</Txt><Txt muted size={15}>{t('c.from', { branch: branch.name })}</Txt></> : <Txt bold>{t('c.chooseAddress')}</Txt>
              : <><Txt bold>{branch.name}</Txt><Txt muted size={15}>{branch.address}</Txt></>}
          </View>
          <Button kind="plain" height={44} title={t('c.change')} onPress={() => router.push(delivery ? (signedIn ? '/addresses' : '/login') : '/branch')} style={{ paddingHorizontal: 0 }} />
        </Row>
        {delivery && !at && <Txt bold={busy} muted={!busy} color={busy ? c.dangerText : undefined} accessibilityRole={busy ? 'alert' : undefined}>{busy ? t('c.busyPickup') : t('c.deliveryAbout', { minutes: config.deliveryMinutes })}</Txt>}
        {delivery && outOfZone && <Txt bold color={c.dangerText} accessibilityRole="alert">{t('c.outOfZone')}</Txt>}

        <View>
          {lines.map((line) => {
            const product = menu.products.find((p) => p.id === line.productId);
            const ok = product?.available;
            return (
              <View key={line.key} style={{ borderBottomWidth: 1, borderColor: c.line, paddingVertical: 12, gap: 8 }}>
                <Row style={{ alignItems: 'flex-start' }}>
                  <View style={{ opacity: ok ? 1 : 0.35 }}><Food art={product?.art ?? 'classic'} width={74} /></View>
                  <View style={{ flex: 1 }}><Txt bold size={17}>{text(product?.name)}</Txt><Options options={chosenOptions(menu, line.optionIds)} note={line.note} />{!ok && <Txt bold color={c.dangerText}>{t('c.soldOut')}</Txt>}</View>
                  <Txt bold size={17}>{ok ? lek(lineTotal(menu, line)) : ''}</Txt>
                </Row>
                <Row between style={{ paddingLeft: 86 }}><Stepper value={line.quantity} min={0} onChange={(n) => update({ lines: setQuantity(lines, line.key, n) })} /></Row>
              </View>
            );
          })}
          {garlic && !lines.some((l) => l.productId === garlic.id) && (
            <Row between style={{ paddingVertical: 12 }}><Txt style={{ flex: 1 }}>{text(garlic.name)}, {lek(garlic.price)}</Txt><Button icon="plus" height={44} title={t('common.add')} onPress={() => update({ lines: [...lines, { key: `${garlic.id}:`, productId: garlic.id, quantity: 1, optionIds: [] }] })} /></Row>
          )}
        </View>

        {coupons.length > 0 && (
          <View style={{ gap: 8 }}>
            <Txt bold size={17}>{t('c.useCoupon')}</Txt>
            {coupons.map((k) => <Choice key={k.id} role="radio" title={text(k.title)} on={couponId === k.id} onPress={() => update({ couponId: couponId === k.id ? undefined : k.id })} />)}
          </View>
        )}

        <View style={{ gap: 8 }}>
          <Txt bold size={17}>{t('c.when')}</Txt>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ marginRight: -18 }}>
            {open && <Choice role="radio" title={t('c.asap')} on={!at} onPress={() => setScheduled(null)} />}
            {slots.map((slot) => <Choice key={slot} role="radio" title={time(slot)} on={at === slot} onPress={() => setScheduled(slot)} />)}
          </ScrollView>
        </View>

        <Divider />
        <View>
          <Total label={t('c.food')} value={quote.data?.subtotal ?? subtotal} />
          {!!quote.data?.discount && !quote.error && <Row between style={{ paddingVertical: 4 }}><Txt bold color={c.okText}>{t('c.coupon')}</Txt><Txt bold color={c.okText}>−{lek(quote.data.discount)}</Txt></Row>}
          {delivery && <Total label={t('c.deliveryFee')} value={config.deliveryFee} />}
          <Total big label={t('common.total')} value={total} />
        </View>
        {delivery ? (
          <View style={{ gap: 8 }}>
            <Txt bold size={17}>{t('c.cashDoor')}</Txt>
            <Row gap={8} wrap>
              <Choice role="radio" title={t('c.exact')} on={!paying} onPress={() => setTendered(null)} style={{ flexGrow: 1 }} />
              {notes.map((v) => <Choice key={v} role="radio" title={lek(v)} on={paying === v} onPress={() => setTendered(v)} style={{ flexGrow: 1 }} />)}
            </Row>
            {paying && <Txt muted>{t('c.changeBack', { amount: lek(paying - total) })}</Txt>}
          </View>
        ) : <Row gap={8}><Icon name="cash" /><Txt style={{ flex: 1 }}>{t('c.payCounter')}</Txt></Row>}
      </View>
    </Screen>
  );
}
