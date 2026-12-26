import { View } from 'react-native';
import { router } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { Profile } from '@ft/shared';
import { Button, Choice, ErrorNotice, Row, Screen, Txt, useApp } from '@ft/native';
import { useBasket } from '../src/basket';
import { goBack } from '../src/parts';
import { useSession } from '../src/session';

export default function Addresses() {
  const { c, t } = useApp();
  const { api, me } = useSession();
  const client = useQueryClient();
  const { address, fulfilment, update } = useBasket();
  const remove = useMutation({ mutationFn: (id: number) => api.delete<Profile>(`/api/customer/addresses/${id}`), onSuccess: (next) => client.setQueryData(['my', 'profile'], next) });
  return (
    <Screen title={t('c.addresses')} onBack={goBack} footer={<><Button kind="strong" icon="plus" title={t('c.newAddress')} onPress={() => router.push('/address')} />{fulfilment === 'DELIVERY' && <Button kind="plain" title={t('c.pickup')} onPress={() => { update({ fulfilment: 'PICKUP' }); goBack(); }} />}</>}>
      <ErrorNotice error={remove.error} />
      {me?.addresses.length === 0 && <Txt display size={26} style={{ paddingTop: 24 }}>{t('c.noAddresses')}</Txt>}
      {me?.addresses.map((a) => (
        <View key={a.id} style={{ borderBottomWidth: 1, borderColor: c.line, paddingVertical: 14, gap: 8 }}>
          <Choice role="radio" title={`${t(`c.label.${a.label}`)}, ${a.address.street}`} on={fulfilment === 'DELIVERY' && address?.id === a.id} onPress={() => { update({ fulfilment: 'DELIVERY', addressId: a.id }); goBack(); }} />
          <Row between><Txt muted size={15} style={{ flex: 1 }}>{[a.address.landmark, a.address.entrance && `${t('c.entrance')} ${a.address.entrance}`, a.address.floor && `${t('c.floor')} ${a.address.floor}`].filter(Boolean).join(', ')}</Txt><Button kind="plain" height={44} title={t('c.remove')} onPress={() => remove.mutate(a.id)} /></Row>
        </View>
      ))}
    </Screen>
  );
}
