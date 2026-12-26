import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { Profile } from '@ft/shared';
import { Button, Choice, ErrorNotice, Field, Loading, Row, Screen, Txt, useApp } from '@ft/native';
import { goBack } from '../src/parts';
import { useBranches, useSession } from '../src/session';

export default function ProfileScreen() {
  const { me } = useSession();
  return me ? <Form me={me} /> : <Screen title="" onBack={goBack}><Loading /></Screen>;
}

/** "03.03.1998" -> "1998-03-03", ose null kur data nuk ekziston. */
function parseBirthday(value: string): string | null {
  const [, d, m, y] = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(value.trim()) ?? [];
  if (!d || !m || !y) return null;
  const iso = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  const parsed = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(iso) && parsed.getTime() < Date.now() ? iso : null;
}

function Form({ me }: { me: Profile }) {
  const { c, t } = useApp();
  const { api, signOut } = useSession();
  const client = useQueryClient();
  const branches = useBranches().data ?? [];
  const [name, setName] = useState(me.name);
  const [birthday, setBirthday] = useState('');
  const [favorite, setFavorite] = useState(me.favoriteBranchId);
  const [deleting, setDeleting] = useState(false);
  const badDate = birthday !== '' && !parseBirthday(birthday);
  const save = useMutation({
    mutationFn: () => api.put<Profile>('/api/customer/me', { ...me, name, birthday: me.birthday ?? parseBirthday(birthday) ?? undefined, favoriteBranchId: favorite }),
    onSuccess: (next) => { client.setQueryData(['my', 'profile'], next); goBack(); },
  });
  const remove = useMutation({ mutationFn: () => api.delete('/api/customer/me'), onSuccess: async () => { await signOut(); router.replace('/'); } });
  return (
    <Screen title={t('c.profile')} onBack={goBack} footer={<><ErrorNotice error={save.error} /><Button kind="accent" height={58} title={t('common.save')} busy={save.isPending} disabled={badDate} onPress={() => save.mutate()} /></>}>
      <View style={{ gap: 20, paddingTop: 8 }}>
        <Field label={t('c.name')} value={name} onChangeText={setName} maxLength={80} autoComplete="given-name" />
        {me.birthday ? <View style={{ gap: 4 }}><Txt bold size={15}>{t('c.birthday')}</Txt><Txt size={17}>{me.birthday.split('-').reverse().join('.')}</Txt></View>
          : <Field label={t('c.birthday')} hint={t('c.birthdayHint')} placeholder={t('c.birthdayFormat')} keyboardType="numbers-and-punctuation" value={birthday} onChangeText={setBirthday} maxLength={10} style={badDate ? { borderColor: c.danger } : undefined} />}
        <View style={{ gap: 8 }}><Txt bold size={15}>{t('c.favorite')}</Txt><Row wrap gap={8}>{branches.map((b) => <Choice key={b.id} role="radio" title={b.name} on={favorite === b.id} onPress={() => setFavorite(b.id)} />)}</Row></View>
        <View style={{ borderTopWidth: 1, borderColor: c.line, paddingTop: 18, gap: 12, marginTop: 10 }}>
          <Txt muted size={15}>{t('c.deleteExplain')}</Txt>
          <ErrorNotice error={remove.error} />
          {deleting ? <><Txt bold color={c.dangerText}>{t('c.deleteWarn')}</Txt><Row gap={8}><Button kind="danger" title={t('c.deleteConfirm')} busy={remove.isPending} onPress={() => remove.mutate()} style={{ flex: 1 }} /><Button title={t('common.cancel')} onPress={() => setDeleting(false)} /></Row></>
            : <Button kind="outline" title={t('c.deleteAccount')} onPress={() => setDeleting(true)} />}
        </View>
      </View>
    </Screen>
  );
}
