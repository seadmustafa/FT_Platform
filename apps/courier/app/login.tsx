import { useState } from 'react';
import { View } from 'react-native';
import { ApiError } from '@ft/shared';
import { Button, ErrorNotice, Field, Logo, Screen, Txt, useApp } from '@ft/native';
import { useSession } from '../src/session';

export default function Login() {
  const { t, c } = useApp();
  const { signIn } = useSession();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const submit = async () => {
    setBusy(true);
    setError(null);
    await signIn(username.trim().toLowerCase(), password).catch(setError);
    setBusy(false);
  };
  return (
    <Screen footer={<Button kind="accent" height={72} size={21} title={t('login.submit')} busy={busy} disabled={!username.trim() || !password} onPress={() => void submit()} />}>
      <View style={{ paddingTop: 56, gap: 22 }}>
        <Logo size={52} color={c.text} />
        <Txt display size={34}>{t('courier.app')}</Txt>
        {error instanceof ApiError && error.code === 'not_a_courier' ? <Txt accessibilityRole="alert" bold color={c.dangerText}>{t('courier.onlyCouriers')}</Txt> : <ErrorNotice error={error} />}
        <Field label={t('login.username')} value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} autoComplete="username" />
        <Field label={t('login.password')} value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" onSubmitEditing={() => void submit()} />
      </View>
    </Screen>
  );
}
