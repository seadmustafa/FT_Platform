import { Pressable, View } from 'react-native';
import { Tabs } from 'expo-router/js-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { IconName, MessageKey } from '@ft/shared';
import { Icon, Row, Txt, useApp } from '@ft/native';
import { BasketBar } from '../../src/parts';

const TABS: Record<string, [IconName, MessageKey]> = { index: ['home', 'c.tab.home'], menu: ['menu', 'c.tab.menu'], points: ['star', 'c.tab.points'], me: ['user', 'c.tab.me'] };

export default function TabsLayout() {
  const { c, t } = useApp();
  const insets = useSafeAreaInsets();
  return (
    <Tabs
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: c.bg } }}
      tabBar={({ state, navigateToTab }) => (
        <View style={{ backgroundColor: c.bg }}>
          <BasketBar />
          <Row gap={0} style={{ borderTopWidth: 1, borderColor: c.line, paddingBottom: Math.max(6, insets.bottom), width: '100%', maxWidth: 560, alignSelf: 'center' }}>
            {state.routes.map((route, i) => {
              const [icon, label] = TABS[route.name]!;
              const on = state.index === i;
              return (
                <Pressable key={route.key} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={t(label)} onPress={() => navigateToTab(route.key)} style={{ flex: 1, alignItems: 'center', paddingTop: 8, gap: 2 }}>
                  <View style={{ backgroundColor: on ? c.accent : 'transparent', borderRadius: 7, paddingHorizontal: 14, paddingVertical: 4 }}><Icon name={icon} size={23} color={on ? c.onAccent : c.muted} /></View>
                  <Txt size={13} bold={on} muted={!on}>{t(label)}</Txt>
                </Pressable>
              );
            })}
          </Row>
        </View>
      )}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="menu" />
      <Tabs.Screen name="points" />
      <Tabs.Screen name="me" />
    </Tabs>
  );
}
