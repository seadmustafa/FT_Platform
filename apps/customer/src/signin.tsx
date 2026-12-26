import { View } from 'react-native';
import { router } from 'expo-router';
import { Button, Food, Txt, useApp } from '@ft/native';

export function SignInPrompt() {
  const { t } = useApp();
  return <View style={{ gap: 14, paddingTop: 30 }}><Food art="zidane" width={230} /><Txt display size={30}>{t('c.signInFirst')}</Txt><Txt size={17} muted>{t('c.signInWhy')}</Txt><Button kind="accent" height={58} title={t('c.signIn')} onPress={() => router.push('/login')} /></View>;
}
