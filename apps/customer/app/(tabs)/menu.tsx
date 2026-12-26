import { useRef, useState } from 'react';
import { Pressable, ScrollView, SectionList, TextInput, View } from 'react-native';
import { menuTwin, type Product } from '@ft/shared';
import { ErrorNotice, Icon, Loading, Row, Screen, Txt, useApp } from '@ft/native';
import { useBasket } from '../../src/basket';
import { ProductRow } from '../../src/parts';
import { useMenu } from '../../src/session';

interface Section { key: string; title: string; data: Product[] }
const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const HEAD = 58;

export default function MenuTab() {
  const { c, t, text } = useApp();
  const { branch } = useBasket();
  const menu = useMenu(branch?.id);
  const [search, setSearch] = useState('');
  const [current, setCurrent] = useState(0);
  const list = useRef<SectionList<Product, Section>>(null);
  const keys = useRef<string[]>([]);
  // SectionList kërkon që ky funksion të mos ndryshojë mes vizatimeve.
  const onVisible = useRef(({ viewableItems }: { viewableItems: { section?: Section }[] }) => { const i = keys.current.indexOf(viewableItems[0]?.section?.key ?? ''); if (i >= 0) setCurrent(i); });

  // Variantet "Menu" zgjidhen brenda produktit me një çelës, ndaj lista mbetet e shkurtër.
  const products = menu.data?.products.filter((p) => !(p.code.endsWith('-menu') && menuTwin(menu.data, p))) ?? [];
  const found = products.filter((p) => plain(`${text(p.name)} ${text(p.description)}`).includes(plain(search.trim())));
  const sections = menu.data?.categories.map((category) => ({ key: category.code, title: text(category.name), data: found.filter((p) => p.categoryId === category.id) })).filter((s) => s.data.length) ?? [];

  keys.current = sections.map((s) => s.key);

  return (
    <Screen scroll={false} padded={false} tab>
      <View style={{ paddingHorizontal: 18, paddingTop: 10, gap: 12 }}>
        <Txt display size={32}>{t('c.tab.menu')}</Txt>
        <Row style={{ borderWidth: 2, borderColor: c.control, borderRadius: 9, paddingHorizontal: 13 }}>
          <Icon name="find" size={20} />
          <TextInput accessibilityLabel={t('common.search')} placeholder={t('c.searchMenu')} placeholderTextColor={c.muted} value={search} onChangeText={setSearch} style={{ flex: 1, minHeight: 48, fontFamily: 'Body', fontSize: 17, color: c.text }} />
        </Row>
      </View>
      {!search && (
        <View><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 18, paddingVertical: 12 }}>
          {sections.map((s, i) => (
            <Pressable key={s.key} accessibilityRole="button" accessibilityState={{ selected: i === current }} onPress={() => { setCurrent(i); list.current?.scrollToLocation({ sectionIndex: i, itemIndex: 0, animated: true }); }}
              style={{ backgroundColor: i === current ? c.strong : c.sunken, borderRadius: 7, paddingHorizontal: 14, minHeight: 44, justifyContent: 'center' }}>
              <Txt bold color={i === current ? c.onStrong : c.text}>{s.title}</Txt>
            </Pressable>
          ))}
        </ScrollView></View>
      )}
      <View style={{ paddingHorizontal: 18 }}><ErrorNotice error={menu.error} onRetry={() => void menu.refetch()} />{menu.isPending && <Loading />}</View>
      <SectionList ref={list} sections={sections} keyExtractor={(p) => String(p.id)} stickySectionHeadersEnabled={false} initialNumToRender={80} keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 24 }}
        onScrollToIndexFailed={() => {}}
        onViewableItemsChanged={onVisible.current}
        renderSectionHeader={({ section }) => <View style={{ minHeight: HEAD, justifyContent: 'flex-end', paddingBottom: 4 }}><Txt display size={22}>{section.title}</Txt></View>}
        renderItem={({ item }) => <ProductRow product={item} />}
        ListEmptyComponent={menu.data ? <Txt muted style={{ paddingVertical: 30 }}>{t('c.noResults')}</Txt> : undefined} />
    </Screen>
  );
}
