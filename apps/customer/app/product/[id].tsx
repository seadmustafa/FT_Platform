import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { addLine, groupsOf, keepOptions, lek, menuTwin, missingGroup, number, sizesOf, toggleOption, unitPrice, type Menu, type Product } from '@ft/shared';
import { Button, Choice, Field, Food, Loading, Row, Screen, Txt, Toggle, useApp } from '@ft/native';
import { useBasket } from '../../src/basket';
import { goBack, Stepper } from '../../src/parts';
import { useMenu } from '../../src/session';

export default function ProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { branch } = useBasket();
  const menu = useMenu(branch?.id).data;
  const product = menu?.products.find((p) => p.id === Number(id));
  if (!menu || !product) return <Screen title="" onBack={goBack}><Loading /></Screen>;
  return <Builder menu={menu} initial={product} />;
}

/** I gjithë tacos-i në një ekran: madhësia si vizatim, mishi, salca, menuja, shtesat dhe heqjet. */
function Builder({ menu, initial }: { menu: Menu; initial: Product }) {
  const { c, t, text } = useApp();
  const { lines, update } = useBasket();
  const [product, setProduct] = useState(initial);
  const [selected, setSelected] = useState<number[]>([]);
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState('');
  const sizes = sizesOf(menu, product);
  const twin = menuTwin(menu, product);
  const isMenu = product.code.endsWith('-menu');
  const missing = missingGroup(menu, product, selected);
  const total = unitPrice(menu, product, selected) * quantity;
  const change = (next: Product) => { setProduct(next); setSelected(keepOptions(menu, next, selected)); };

  return (
    <Screen title={text(product.name).replace(/ Menu$/, '')} onBack={goBack} padded={false} right={<Txt bold size={18}>{lek(unitPrice(menu, product, selected))}</Txt>}
      footer={<Row><Stepper value={quantity} onChange={setQuantity} />
        <Button kind="accent" height={58} style={{ flex: 1, paddingHorizontal: 14 }} disabled={!!missing || !product.available} title={!product.available ? t('c.soldOut') : missing ? t('c.pickFirst', { group: text(missing.name) }) : t('c.addToCart')} detail={missing ? undefined : lek(total)}
          onPress={() => { update({ lines: addLine(lines, { productId: product.id, quantity, optionIds: selected, note: note.trim() || undefined }) }); goBack(); }} /></Row>}>
      {sizes.length > 1 ? (
        <View accessibilityRole="radiogroup" accessibilityLabel={t('c.size')} style={{ flexDirection: 'row', backgroundColor: c.accentSoft, paddingHorizontal: 10, paddingTop: 14, paddingBottom: 12, alignItems: 'flex-end' }}>
          {sizes.map((size, i) => {
            const on = size.id === product.id;
            return (
              <Pressable key={size.id} accessibilityRole="radio" accessibilityState={{ checked: on, disabled: !size.available }} accessibilityLabel={`${text(size.name)}, ${lek(size.price)}`} disabled={!size.available} onPress={() => change(size)} style={{ flex: 1, alignItems: 'center', gap: 8, opacity: size.available ? 1 : 0.4 }}>
                <Food art={size.art} width={56 + i * (96 / sizes.length) * 0.66} />
                <View style={{ backgroundColor: on ? c.strong : 'transparent', borderRadius: 7, paddingHorizontal: 8, paddingVertical: 6, alignItems: 'center' }}>
                  <Txt bold size={15} color={on ? c.onStrong : c.text}>{text(size.name).replace(/^Bowl | Menu$/g, '')}</Txt>
                  <Txt size={14} color={on ? c.onStrong : c.text}>{number(size.price)}</Txt>
                </View>
              </Pressable>
            );
          })}
        </View>
      ) : <View style={{ backgroundColor: c.accentSoft, alignItems: 'center', paddingVertical: 18 }}><Food art={product.art} width={230} /></View>}
      <View style={{ paddingHorizontal: 18, paddingTop: 16, gap: 20 }}>
        {text(product.description) ? <Txt size={17}>{text(product.description)}</Txt> : null}
        {twin && (
          <Row between>
            <View style={{ flex: 1 }}><Txt bold size={18}>{t('c.makeMenu')}</Txt><Txt muted size={15}>{t('c.makeMenuHint')}</Txt></View>
            <Txt bold>{isMenu ? '' : '+'}{lek(Math.abs(twin.price - product.price))}</Txt>
            <Toggle label={t('c.makeMenu')} on={isMenu} onChange={() => change(twin)} />
          </Row>
        )}
        {groupsOf(menu, product).map((group) => {
          const count = group.options.filter((o) => selected.includes(o.id)).length;
          return (
            <View key={group.id} style={{ gap: 9 }} accessibilityLabel={text(group.name)}>
              <Row between><Txt bold size={18}>{text(group.name)}</Txt>{group.kind === 'CHOICE' && <Txt size={15} bold={count < group.min} color={count < group.min ? c.dangerText : c.muted}>{t('compose.chosen', { n: count, max: group.max })}</Txt>}</Row>
              <Row wrap gap={8}>
                {group.options.map((o) => {
                  const on = selected.includes(o.id);
                  return <Choice key={o.id} title={text(o.name)} detail={o.price ? `+${lek(o.price)}` : undefined} on={on} role={group.max === 1 && group.min === 1 ? 'radio' : 'checkbox'} danger={group.kind === 'REMOVE'} disabled={!on && group.max > 1 && count >= group.max}
                    onPress={() => setSelected(toggleOption(group, selected, o.id))} style={{ flexGrow: 1, flexBasis: '46%' }} />;
                })}
              </Row>
            </View>
          );
        })}
        <Field label={t('c.note')} value={note} onChangeText={setNote} maxLength={200} />
      </View>
    </Screen>
  );
}
