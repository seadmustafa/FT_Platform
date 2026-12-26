import { Pressable, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LANGUAGES, phone, type Profile, type ThemeMode } from '@ft/shared';
import { Button, Choice, ErrorNotice, Icon, Row, Screen, Toggle, Txt, useApp } from '@ft/native';
import { useSaveLocale, useSession } from '../../src/session';
import { SignInPrompt } from '../../src/signin';

function Link({ title, detail, href }: { title: string; detail?: string; href: Href }) {
  const { c } = useApp();
  return <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={() => router.push(href)} style={({ pressed }) => ({ minHeight: 60, justifyContent: 'center', borderBottomWidth: 1, borderColor: c.line, opacity: pressed ? 0.6 : 1 })}><Row between><Txt bold size={17}>{title}</Txt><Row gap={8} style={{ flexShrink: 1 }}>{detail ? <Txt muted numberOfLines={1} style={{ flexShrink: 1 }}>{detail}</Txt> : null}<Icon name="next" size={18} /></Row></Row></Pressable>;
}

export default function Me() {
  const { t, locale, mode, setMode } = useApp();
  const saveLocale = useSaveLocale();
  const { api, me, signedIn, signOut } = useSession();
  const client = useQueryClient();
  const save = useMutation({ mutationFn: (change: Partial<Profile>) => api.put<Profile>('/api/customer/me', { ...me, ...change }), onSuccess: (next) => client.setQueryData(['my', 'profile'], next) });
  return (
    <Screen tab>
      <Txt display size={32} style={{ paddingTop: 14 }}>{me?.name || t('c.tab.me')}</Txt>
      {signedIn ? (
        <>
          <Txt muted style={{ paddingBottom: 8 }}>{me ? phone(me.phone) : ' '}</Txt>
          <ErrorNotice error={save.error} />
          <Link title={t('c.profile')} href="/profile" />
          <Link title={t('c.myOrders')} href="/orders" />
          <Link title={t('c.addresses')} detail={me?.addresses.map((a) => t(`c.label.${a.label}`)).join(', ')} href="/addresses" />
          <Link title={t('c.coupons')} href="/coupons" />
          <Link title={t('c.inbox')} href="/inbox" />
          <View style={{ gap: 16, paddingVertical: 18 }}>
            <Row between><View style={{ flex: 1 }}><Txt bold size={17}>{t('c.offersPush')}</Txt><Txt muted size={15}>{t('c.offersPushHint')}</Txt></View><Toggle label={t('c.offersPush')} on={me?.offersEnabled ?? true} onChange={(v) => save.mutate({ offersEnabled: v })} /></Row>
            <Row between><View style={{ flex: 1 }}><Txt bold size={17}>{t('c.ordersPush')}</Txt><Txt muted size={15}>{t('c.ordersPushHint')}</Txt></View><Toggle label={t('c.ordersPush')} on={me?.orderUpdatesEnabled ?? true} onChange={(v) => save.mutate({ orderUpdatesEnabled: v })} /></Row>
          </View>
        </>
      ) : <View style={{ paddingBottom: 26 }}><SignInPrompt /></View>}
      <View style={{ gap: 8, paddingBottom: 18 }}><Txt bold size={17}>{t('common.language')}</Txt><Row gap={8} wrap>{Object.entries(LANGUAGES).map(([code, l]) => <Choice key={code} role="radio" title={l.name} on={locale === code} onPress={() => saveLocale(code)} style={{ flexGrow: 1 }} />)}</Row></View>
      <View style={{ gap: 8, paddingBottom: 18 }}><Txt bold size={17}>{t('common.theme')}</Txt><Row gap={8} wrap>{(['system', 'light', 'dark'] as ThemeMode[]).map((m) => <Choice key={m} role="radio" title={t(`theme.${m}`)} on={mode === m} onPress={() => setMode(m)} style={{ flexGrow: 1 }} />)}</Row></View>
      {signedIn && <Button icon="out" title={t('login.signOut')} onPress={() => void signOut()} />}
    </Screen>
  );
}
