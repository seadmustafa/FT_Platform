import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { cartTotal, lek, type Coupon, type Menu, type OrderLine, type OrderStatus, type Product } from '@ft/shared';
import { Button, Food, Row, Txt, useApp } from '@ft/native';
import { useBasket } from './basket';
import { useMenu } from './session';

export const isActive = (status: OrderStatus) => ['PENDING', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY'].includes(status);

export function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

export function BasketBar() {
  const { c, t } = useApp();
  const { lines, branch } = useBasket();
  const menu = useMenu(branch?.id).data;
  if (!lines.length || !menu) return null;
  const count = lines.reduce((n, l) => n + l.quantity, 0);
  return (
    <View style={{ padding: 10, width: '100%', maxWidth: 560, alignSelf: 'center', backgroundColor: c.bg }}>
      <Button kind="accent" height={56} title={`${t('c.viewCart')} (${count})`} detail={lek(cartTotal(menu, lines))} onPress={() => router.push('/cart')} />
    </View>
  );
}

export function ProductRow({ product }: { product: Product }) {
  const { c, t, text } = useApp();
  const description = text(product.description);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${text(product.name)}, ${product.available ? lek(product.price) : t('c.soldOut')}`} disabled={!product.available}
      onPress={() => router.push({ pathname: '/product/[id]', params: { id: product.id } })}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 98, paddingVertical: 10, borderBottomWidth: 1, borderColor: c.line, opacity: pressed ? 0.7 : 1 })}>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt bold size={18}>{text(product.name)}</Txt>
        {description ? <Txt muted size={15} numberOfLines={2}>{description}</Txt> : null}
        <Txt bold color={product.available ? c.text : c.muted}>{product.available ? lek(product.price) : t('c.soldOut')}</Txt>
      </View>
      <View style={{ opacity: product.available ? 1 : 0.35 }}><Food art={product.art} width={108} /></View>
    </Pressable>
  );
}

/** "Döner pule, garlic", me heqjet të kuqe. */
export function Options({ options, note }: Pick<OrderLine, 'options' | 'note'>) {
  const { c, text } = useApp();
  const chosen = options.filter((o) => o.kind !== 'REMOVE');
  return (
    <>
      {chosen.length > 0 && <Txt muted size={15}>{chosen.map((o) => text(o.name)).join(', ')}</Txt>}
      {options.filter((o) => o.kind === 'REMOVE').map((o) => <Txt key={o.id} bold size={15} color={c.dangerText}>{text(o.name)}</Txt>)}
      {note ? <Txt size={15}>“{note}”</Txt> : null}
    </>
  );
}

export function chosenOptions(menu: Menu, optionIds: number[]): OrderLine['options'] {
  return menu.optionGroups.flatMap((g) => g.options.filter((o) => optionIds.includes(o.id)).map((o) => ({ ...o, group: g.code, kind: g.kind })));
}

export function Stepper({ value, min = 1, onChange }: { value: number; min?: number; onChange: (value: number) => void }) {
  const { t } = useApp();
  return (
    <Row gap={4}>
      <Button icon="minus" height={44} label={t('c.less')} disabled={value <= min} onPress={() => onChange(value - 1)} />
      <Txt bold size={18} center style={{ minWidth: 30 }} accessibilityLabel={`${t('c.quantity')}: ${value}`}>{value}</Txt>
      <Button icon="plus" height={44} label={t('c.more')} disabled={value >= 20} onPress={() => onChange(value + 1)} />
    </Row>
  );
}

export function couponArt(coupon: Coupon, menu: Menu | undefined): string {
  return menu?.products.find((p) => p.id === coupon.productId)?.art ?? 'classic';
}

export function Total({ label, value, big }: { label: string; value: number; big?: boolean }) {
  return <Row between style={{ paddingVertical: 4 }}><Txt bold={big} size={big ? 22 : 16}>{label}</Txt><Txt bold={big} size={big ? 22 : 16}>{lek(value)}</Txt></Row>;
}
