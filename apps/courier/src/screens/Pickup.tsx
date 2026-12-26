import { View } from 'react-native';
import { mapLink, time, type CourierJob } from '@ft/shared';
import { Button, Row, Screen, Tag, Txt, useApp } from '@ft/native';
import { Banner, Card, open } from '../parts';
import { useWork } from '../work';

/** Në filial: numri i madh krahasohet me qesen, dhe pijet lexohen veçmas sepse nuk janë në qese. */
export function Pickup({ jobs }: { jobs: CourierJob[] }) {
  const { t, text, c } = useApp();
  const { step } = useWork();
  const branch = jobs[0]!.branch;
  const taken = jobs.filter((j) => j.state === 'PICKED_UP');
  const all = taken.length === jobs.length;
  return (
    <Screen tab footer={<Button kind={all ? 'accent' : 'soft'} height={76} size={22} disabled={!taken.length} title={all || !taken.length ? t('courier.pickup.go') : t('courier.pickup.goWith', { count: taken.length })} onPress={() => taken.forEach((j) => step(j.orderId, 'LEFT'))} />}>
      <Banner />
      <Row between style={{ minHeight: 60 }}><Txt display size={24} style={{ flex: 1 }}>{t('courier.pickup.at', { branch: branch.name })}</Txt><Tag bg={c.accent} fg={c.onAccent} title={t('courier.pickup.count', { count: jobs.length })} /></Row>
      <Row gap={8} style={{ paddingBottom: 12 }}>
        <Button style={{ flex: 1 }} icon="pin" title={t('courier.map')} onPress={() => open(mapLink({ lat: branch.lat, lng: branch.lng, address: branch.address }))} />
        <Button style={{ flex: 1 }} icon="tel" title={t('courier.call')} disabled={!branch.phone} onPress={() => open(`tel:${branch.phone}`)} />
      </Row>
      <View style={{ gap: 10 }}>
        {jobs.map((j) => {
          const have = j.state === 'PICKED_UP';
          const drinks = j.items.flatMap((i) => (i.drink ? [i.quantity > 1 ? `${i.quantity} × ${text(i.name)}` : text(i.name)] : i.drinks.map(text)));
          return (
            <Card key={j.orderId} on={have}>
              <Row between>
                <Txt display size={72} color={have ? c.okText : c.text}>{j.number}</Txt>
                {have ? <Tag icon="ok" bg={c.ok} fg={c.onOk} title={t('courier.pickup.taken')} /> : j.ready ? <Tag bg={c.accent} fg={c.onAccent} title={t('courier.pickup.ready')} /> : <Tag bg={c.surface} title={t('courier.pickup.cooking', { time: time(j.readyAt) })} />}
              </Row>
              <View style={{ gap: 4 }}>
                {j.items.filter((i) => !i.drink).map((i, n) => <Txt key={n} bold size={18}>{i.quantity > 1 ? `${i.quantity} × ` : ''}{text(i.name)}</Txt>)}
                {drinks.length > 0 && <Txt size={18}>{t('courier.pickup.drinks', { names: drinks.join(', ') })}</Txt>}
              </View>
              {!have && <Button kind={j.ready ? 'accent' : 'outline'} height={60} size={19} disabled={!j.ready} title={t('courier.pickup.take', { number: j.number })} onPress={() => step(j.orderId, 'PICKED_UP')} />}
            </Card>
          );
        })}
      </View>
      <Txt muted size={17} style={{ paddingTop: 18 }}>{t('courier.pickup.compare')}</Txt>
    </Screen>
  );
}
