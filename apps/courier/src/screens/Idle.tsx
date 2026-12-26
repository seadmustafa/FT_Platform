import { useState } from 'react';
import { View } from 'react-native';
import { lek, uuid, type CourierView } from '@ft/shared';
import { Button, Field, Row, Screen, Toggle, Txt, useApp } from '@ft/native';
import { Banner, Card } from '../parts';
import { useSession } from '../session';
import { useWork } from '../work';

export function StartShift() {
  const { t } = useApp();
  const { api, me } = useSession();
  const { act } = useWork();
  const [float, setFloat] = useState('2000');
  const [busy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true);
    await act(() => api.post('/api/courier/start', { id: uuid(), openingFloat: Number(float || 0) }));
    setBusy(false);
  };
  return (
    <Screen tab footer={<Button kind="accent" height={84} size={24} title={t('courier.start.button')} busy={busy} onPress={() => void start()} />}>
      <Banner />
      <Txt bold size={20} style={{ paddingTop: 14 }}>{me?.displayName}</Txt>
      <Txt display size={44} style={{ paddingTop: 48, paddingBottom: 26 }}>{t('courier.start.title')}</Txt>
      <Field label={t('courier.start.float')} hint={t('courier.start.hint')} value={float} onChangeText={(v) => setFloat(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" style={{ fontSize: 26, fontFamily: 'BodyBold', minHeight: 64 }} />
    </Screen>
  );
}

export function Idle({ view }: { view: CourierView }) {
  const { t } = useApp();
  const { api, me } = useSession();
  const { act } = useWork();
  const over = view.cash >= view.cashLimit;
  const near = view.waiting[0];
  const hint = !view.available ? t('courier.pausedHint') : over ? t('courier.overLimit', { limit: lek(view.cashLimit) }) : near ? t('courier.waitingAt', { count: near.count, branch: near.branch }) : t('courier.idleHint', { seconds: view.offerSeconds });
  return (
    <Screen tab>
      <Banner />
      <Row between style={{ paddingTop: 14 }}>
        <Txt bold size={20}>{me?.displayName}</Txt>
        <Row><Txt bold>{t(view.available ? 'courier.duty.on' : 'courier.duty.off')}</Txt><Toggle on={view.available} label={t('courier.duty.on')} onChange={(on) => void act(() => api.put('/api/courier/available', { available: on }))} /></Row>
      </Row>
      <Txt display size={44} style={{ paddingTop: 64 }}>{t(view.available ? 'courier.idle' : 'courier.paused')}</Txt>
      <Txt size={19} muted style={{ paddingTop: 16 }}>{hint}</Txt>
      <View style={{ flex: 1, minHeight: 40 }} />
      <Card>
        <Row between>
          <View><Txt muted>{t('courier.today')}</Txt><Txt display size={25}>{t('courier.deliveries', { count: view.done.length })}</Txt></View>
          <View style={{ alignItems: 'flex-end' }}><Txt muted>{t('courier.cashOnYou')}</Txt><Txt display size={25}>{lek(view.cash + view.openingFloat)}</Txt></View>
        </Row>
      </Card>
    </Screen>
  );
}
