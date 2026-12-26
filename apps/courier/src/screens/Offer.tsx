import { useEffect, useState } from 'react';
import { Pressable, Vibration, View } from 'react-native';
import { lek, time, type CourierOffer, type CourierView } from '@ft/shared';
import { Button, FixedTheme, Row, Screen, Txt, useApp } from '@ft/native';
import { Banner, distance } from '../parts';
import { useSession } from '../session';
import { useTick, useWork } from '../work';

/** Vetëm tri gjëra: ku merret, ku shkon dhe sa para. Kush nuk përgjigjet, ia lë radhën tjetrit. */
export function Offer({ offer, seconds }: { offer: CourierOffer; seconds: number }) {
  const { t, c } = useApp();
  const { api } = useSession();
  const { act, now } = useWork();
  const [busy, setBusy] = useState(false);
  useTick();
  const left = Math.max(0, (new Date(offer.expiresAt).getTime() - now()) / 1000);
  useEffect(() => { Vibration.vibrate([0, 500, 250, 500, 250, 500]); return () => Vibration.cancel(); }, []);
  const answer = async (what: 'accept' | 'decline') => {
    setBusy(true);
    await act(() => api.post<CourierView>(`/api/courier/offers/${offer.id}/${what}`));
    setBusy(false);
  };
  const ink = '#24130D';
  return (
    <FixedTheme theme="light">
      <Screen bg={c.accent} footer={
        <>
          <Button kind="strong" height={92} size={27} title={t('courier.offer.accept')} busy={busy} disabled={left === 0} onPress={() => void answer('accept')} />
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => void answer('decline')} style={{ minHeight: 52, justifyContent: 'center' }}><Txt bold center size={18}>{t('courier.offer.decline')}</Txt></Pressable>
        </>
      }>
        <Banner />
        <Row between style={{ paddingTop: 14 }}><Txt bold size={19}>{t('courier.offer.new')}</Txt><Txt accessibilityRole="timer" display size={36}>{`${Math.ceil(left)} s`}</Txt></Row>
        <View style={{ height: 10, borderRadius: 3, backgroundColor: 'rgba(36,19,13,.18)', marginTop: 12, marginBottom: 24 }}><View style={{ height: 10, borderRadius: 3, backgroundColor: ink, width: `${Math.min(100, (left / seconds) * 100)}%` }} /></View>
        <Txt size={18}>{t('courier.offer.from')}</Txt>
        <Txt display size={36}>{offer.branch.name}</Txt>
        <Txt size={18} style={{ paddingTop: 5 }}>{t('courier.offer.ready', { distance: distance(offer.kmToBranch), time: time(offer.readyAt) })}</Txt>
        <View style={{ width: 3, height: 38, backgroundColor: ink, marginVertical: 14, marginLeft: 4 }} />
        <Txt size={18}>{t('courier.offer.to')}</Txt>
        <Txt display size={36}>{offer.street}</Txt>
        {offer.km !== undefined && <Txt size={18} style={{ paddingTop: 5 }}>{t('courier.offer.km', { distance: distance(offer.km) })}</Txt>}
        <Row between style={{ borderTopWidth: 2, borderColor: ink, marginTop: 24, paddingTop: 16 }}>
          {offer.collect > 0 ? <><Txt size={19}>{t('courier.offer.collect')}</Txt><Txt display size={36}>{lek(offer.collect)}</Txt></> : <Txt display size={28}>{t('courier.offer.paid')}</Txt>}
        </Row>
      </Screen>
    </FixedTheme>
  );
}
