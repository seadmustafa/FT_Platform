import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useMutation } from '@tanstack/react-query';
import { normalizePhone, phone as showPhone } from '@ft/shared';
import { Button, ErrorNotice, Field, FixedTheme, Food, Logo, Screen, Txt, useApp } from '@ft/native';
import { goBack } from '../src/parts';
import { useSession } from '../src/session';

/** Sfondi është i verdhë në të dyja pamjet. */
export default function Login() {
  return <FixedTheme theme="light"><Form /></FixedTheme>;
}

function Form() {
  const { t, locale, c } = useApp();
  const { api, signIn } = useSession();
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const request = useMutation({ mutationFn: (to: string) => api.post('/api/public/login/code', { phone: to, locale }), onSuccess: (_, to) => setSentTo(to) });
  const verify = useMutation({
    mutationFn: async (value: string) => signIn((await api.post<{ token: string }>('/api/public/login', { phone: sentTo, code: value, locale })).token),
    onSuccess: goBack,
    onError: () => setCode(''),
  });
  const send = () => {
    const normalized = normalizePhone(phone);
    setInvalid(!normalized);
    if (normalized) request.mutate(normalized);
  };
  const input = { borderColor: c.text, fontSize: 21, height: 60 };
  return (
    <Screen bg={c.accent} onBack={goBack} title="">
      <View style={{ flex: 1, justifyContent: 'space-between', gap: 24, paddingBottom: 16 }}>
        <Logo size={56} />
        <View style={{ marginRight: -60, alignItems: 'center' }}><Food art="zidane" width={360} /></View>
        <View style={{ gap: 12 }}>
          <Txt display size={32}>{t(sentTo ? 'c.codeTitle' : 'c.tagline')}</Txt>
          {sentTo ? (
            <>
              <Txt>{t('c.codeSent', { phone: showPhone(sentTo) })}</Txt>
              <Field key="code" label={t('c.codeLabel')} style={[input, { letterSpacing: 8 }]} keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={6} autoFocus value={code}
                onChangeText={(v) => { const digits = v.replace(/\D/g, ''); setCode(digits); if (digits.length === 6) verify.mutate(digits); }} />
              <ErrorNotice error={verify.error} />
              <Button title={t('c.signIn')} height={60} busy={verify.isPending} disabled={code.length < 6} onPress={() => verify.mutate(code)} kind="strong" />
              <Button kind="plain" title={t('c.changeNumber')} onPress={() => { setSentTo(null); setCode(''); verify.reset(); }} />
            </>
          ) : (
            <>
              <Field key="phone" label={t('common.phone')} style={input} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" placeholder="069 555 0177" value={phone} onChangeText={setPhone} onSubmitEditing={send} />
              {invalid && <Txt bold color={c.dangerText} accessibilityRole="alert">{t('c.phoneInvalid')}</Txt>}
              <ErrorNotice error={request.error} />
              <Button title={t('c.getCode')} height={60} busy={request.isPending} onPress={send} kind="strong" />
              <Button kind="plain" title={t('c.browse')} onPress={() => router.replace('/menu')} />
            </>
          )}
        </View>
      </View>
    </Screen>
  );
}
