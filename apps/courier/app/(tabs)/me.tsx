import { View } from 'react-native';
import { LANGUAGES, type ThemeMode } from '@ft/shared';
import { Button, Choice, Row, Screen, Txt, useApp } from '@ft/native';
import { Banner } from '../../src/parts';
import { useSession } from '../../src/session';
import { useWork } from '../../src/work';

export default function Me() {
  const { t, locale, setLocale, mode, setMode } = useApp();
  const { me, signOut } = useSession();
  const { queue } = useWork();
  return (
    <Screen tab>
      <Banner />
      <Txt display size={34} style={{ paddingTop: 16 }}>{me?.displayName}</Txt>
      <Txt muted style={{ paddingBottom: 24 }}>{t('role.COURIER')}</Txt>
      <View style={{ gap: 8, paddingBottom: 22 }}><Txt bold size={17}>{t('common.language')}</Txt><Row gap={8} wrap>{Object.entries(LANGUAGES).map(([code, l]) => <Choice key={code} role="radio" title={l.name} on={locale === code} onPress={() => setLocale(code)} />)}</Row></View>
      <View style={{ gap: 8, paddingBottom: 22 }}><Txt bold size={17}>{t('common.theme')}</Txt><Row gap={8} wrap>{(['dark', 'light', 'system'] as ThemeMode[]).map((m) => <Choice key={m} role="radio" title={t(`theme.${m}`)} on={mode === m} onPress={() => setMode(m)} />)}</Row></View>
      <Txt muted style={{ paddingBottom: 22 }}>{t('courier.me.location')}</Txt>
      {queue.length > 0 && <Txt style={{ paddingBottom: 12 }}>{t('courier.me.unsent', { count: queue.length })}</Txt>}
      <Button icon="out" title={t('login.signOut')} disabled={queue.length > 0} onPress={() => void signOut()} />
    </Screen>
  );
}
