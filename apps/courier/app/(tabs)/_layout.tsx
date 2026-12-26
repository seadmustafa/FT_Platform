import { Pressable, View } from 'react-native';
import { Tabs } from 'expo-router/js-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { IconName, MessageKey } from '@ft/shared';
import { Icon, Row, Txt, useApp } from '@ft/native';
import { useWork } from '../../src/work';

const TABS: Record<string, [IconName, MessageKey]> = { index: ['moto', 'courier.tab.work'], money: ['cash', 'courier.tab.money'], me: ['user', 'courier.tab.me'] };

export default function TabsLayout() {
  const { c, t } = useApp();
  const { view } = useWork();
  const insets = useSafeAreaInsets();
  // Oferta zë gjithë ekranin: motoristi duhet vetëm të thotë po ose jo.
  const asking = !!view?.offer;
  return (
    <Tabs
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: c.bg } }}
      tabBar={({ state, navigateToTab }) => asking && state.index === 0 ? null : (
        <View style={{ backgroundColor: c.bg, borderTopWidth: 1, borderColor: c.line }}>
          <Row gap={0} style={{ paddingBottom: Math.max(6, insets.bottom), width: '100%', maxWidth: 560, alignSelf: 'center' }}>
            {state.routes.map((route, i) => {
              const [icon, label] = TABS[route.name]!;
              const on = state.index === i;
              const alert = asking && i === 0;
              return (
                <Pressable key={route.key} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={t(label)} onPress={() => navigateToTab(route.key)} style={{ flex: 1, alignItems: 'center', paddingTop: 8, gap: 3, minHeight: 60 }}>
                  <View style={{ backgroundColor: alert ? c.pink : on ? c.accent : 'transparent', borderRadius: 7, paddingHorizontal: 18, paddingVertical: 5 }}><Icon name={icon} size={25} color={alert ? c.onPink : on ? c.onAccent : c.muted} /></View>
                  <Txt size={14} bold={on || alert} muted={!on && !alert}>{t(alert ? 'courier.offer.new' : label)}</Txt>
                </Pressable>
              );
            })}
          </Row>
        </View>
      )}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="money" />
      <Tabs.Screen name="me" />
    </Tabs>
  );
}
