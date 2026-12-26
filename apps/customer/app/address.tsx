import { useState } from 'react';
import { View } from 'react-native';
import * as Location from 'expo-location';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { branchFor, type AddressLabel, type Profile } from '@ft/shared';
import { Button, Choice, ErrorNotice, Field, Icon, Row, Screen, Txt, useApp } from '@ft/native';
import { useBasket } from '../src/basket';
import { goBack } from '../src/parts';
import { useBranches, useConfig, useSession } from '../src/session';

const LABELS: AddressLabel[] = ['HOME', 'WORK', 'OTHER'];

export default function NewAddress() {
  const { c, t } = useApp();
  const { api } = useSession();
  const client = useQueryClient();
  const { update } = useBasket();
  const branches = useBranches().data ?? [];
  const { deliveryRadiusKm } = useConfig();
  const [form, setForm] = useState({ street: '', entrance: '', floor: '', apartment: '', landmark: '' });
  const [label, setLabel] = useState<AddressLabel>('HOME');
  const [spot, setSpot] = useState<{ lat: number; lng: number } | null>(null);
  const set = (key: keyof typeof form) => (value: string) => setForm((f) => ({ ...f, [key]: value }));

  const locate = useMutation({
    mutationFn: async () => {
      if (!(await Location.requestForegroundPermissionsAsync()).granted) throw new Error('denied');
      const { coords } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const [place] = await Location.reverseGeocodeAsync(coords).catch(() => []);
      return { lat: coords.latitude, lng: coords.longitude, street: place?.street };
    },
    onSuccess: ({ lat, lng, street }) => { setSpot({ lat, lng }); if (street) setForm((f) => ({ ...f, street: f.street || street })); },
  });
  const save = useMutation({
    mutationFn: () => api.post<Profile>('/api/customer/addresses', { label, address: { ...Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v.trim() || undefined])), ...spot } }),
    onSuccess: (me) => { client.setQueryData(['my', 'profile'], me); update({ fulfilment: 'DELIVERY', addressId: me.addresses.at(-1)?.id }); goBack(); },
  });
  const branch = spot && branchFor(branches, { street: '', ...spot }, deliveryRadiusKm);

  return (
    <Screen title={t('c.newAddress')} onBack={goBack} footer={<><ErrorNotice error={save.error} /><Button kind="accent" height={60} title={t('c.saveAddress')} disabled={!form.street.trim()} busy={save.isPending} onPress={() => save.mutate()} /></>}>
      <View style={{ gap: 18, paddingTop: 8 }}>
        <Field label={t('c.street')} value={form.street} onChangeText={set('street')} maxLength={160} autoComplete="street-address" />
        <Row gap={8} style={{ alignItems: 'flex-start' }}>
          <Field box={{ flex: 1 }} label={t('c.entrance')} value={form.entrance} onChangeText={set('entrance')} maxLength={20} style={{ width: '100%' }} />
          <Field box={{ flex: 1 }} label={t('c.floor')} value={form.floor} onChangeText={set('floor')} maxLength={20} style={{ width: '100%' }} />
          <Field box={{ flex: 1 }} label={t('c.apartment')} value={form.apartment} onChangeText={set('apartment')} maxLength={20} style={{ width: '100%' }} />
        </Row>
        <Field multiline label={t('c.landmark')} hint={t('c.landmarkHint')} placeholder={t('c.landmarkExample')} value={form.landmark} onChangeText={set('landmark')} maxLength={200} />
        <Button kind="outline" icon={spot ? 'ok' : 'pin'} title={t(spot ? 'c.locationSaved' : 'c.useLocation')} busy={locate.isPending} onPress={() => locate.mutate()} />
        {locate.error && <Txt muted>{t('c.locationDenied')}</Txt>}
        {spot && <Row style={{ backgroundColor: branch ? c.okSoft : c.dangerSoft, borderRadius: 10, padding: 14 }}><Icon name={branch ? 'ok' : 'warn'} color={branch ? c.okText : c.dangerText} /><Txt bold color={branch ? c.okText : c.dangerText} style={{ flex: 1 }}>{branch ? t('c.inZone', { branch: branch.name }) : t('c.outOfZone')}</Txt></Row>}
        <View style={{ gap: 8 }}><Txt bold size={15}>{t('c.saveAs')}</Txt><Row gap={8}>{LABELS.map((l) => <Choice key={l} role="radio" title={t(`c.label.${l}`)} on={label === l} onPress={() => setLabel(l)} style={{ flex: 1 }} />)}</Row></View>
      </View>
    </Screen>
  );
}
