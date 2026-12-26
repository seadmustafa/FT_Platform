import { useState } from 'react';
import { View } from 'react-native';
import { lek, time, uuid, type CourierView } from '@ft/shared';
import { Button, Icon, Loading, Row, Screen, Txt, useApp } from '@ft/native';
import { Banner } from '../../src/parts';
import { useSession } from '../../src/session';
import { useWork } from '../../src/work';

const SHORT = 5;

export default function Money() {
  const { t, c, isDark } = useApp();
  const { api } = useSession();
  const { view, act, offline, queue } = useWork();
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState<string>();
  if (!view) return <Screen tab><Banner /><Loading /></Screen>;
  const run = async (key: string, action: () => Promise<CourierView>) => { setBusy(key); await act(action); setBusy(undefined); };
  const settled = view.onDuty && view.cash === 0 && view.jobs.length === 0 && queue.length === 0;
  const branch = (id: number) => view.envelopes.find((e) => e.branchId === id)?.branch ?? '';
  const line = { paddingVertical: 14, borderBottomWidth: 1, borderColor: c.line } as const;
  return (
    <Screen tab footer={view.onDuty && <Button kind={settled ? 'accent' : 'soft'} height={68} size={19} disabled={!settled || offline} busy={busy === 'finish'} title={t('courier.money.finish')} onPress={() => void run('finish', () => api.post('/api/courier/finish'))} />}>
      <Banner />
      <Txt display size={28} style={{ paddingTop: 16, paddingBottom: 12 }}>{t('courier.money.title')}</Txt>
      <Txt display size={56} color={isDark ? c.accent : c.text}>{lek(view.cash)}</Txt>
      <View style={{ height: 16, borderRadius: 4, backgroundColor: c.sunken, marginTop: 14, marginBottom: 8, overflow: 'hidden' }}><View style={{ height: 16, backgroundColor: view.cash >= view.cashLimit ? c.danger : c.accent, width: `${Math.min(100, (view.cash / view.cashLimit) * 100)}%` }} /></View>
      <Txt muted size={17}>{t('courier.money.limit', { limit: lek(view.cashLimit) })}</Txt>

      {view.envelopes.length > 0 && <Txt bold size={19} style={{ paddingTop: 26 }}>{t('courier.money.envelopes')}</Txt>}
      {view.envelopes.map((e) => (
        <Row key={e.branchId} between style={line}>
          <View style={{ flex: 1 }}>
            <Txt bold size={18}>{e.branch}</Txt>
            {e.amount > 0 && <Txt display size={32}>{lek(e.amount)}</Txt>}
            {e.handedOver && e.amount > 0 && <Txt muted>{t('courier.money.waiting')}</Txt>}
          </View>
          {e.amount === 0 ? <Row gap={6}><Icon name="ok" color={c.ok} /><Txt bold color={c.okText}>{t('courier.money.received', { name: e.receivedBy ?? '' })}</Txt></Row>
            : e.handedOver ? <Icon name="clock" size={26} color={c.muted} />
            : <Button kind="accent" title={t('courier.money.handOver')} disabled={offline || queue.length > 0} busy={busy === String(e.branchId)} label={`${t('courier.money.handOver')}: ${e.branch}`} onPress={() => void run(String(e.branchId), () => api.post('/api/courier/handovers', { id: uuid(), branchId: e.branchId }))} />}
        </Row>
      ))}

      {view.onDuty && (
        <View style={{ paddingVertical: 18, gap: 8 }}>
          <Row between><Txt size={18}>{t('courier.money.fromCustomers')}</Txt><Txt bold size={18}>{lek(view.cash)}</Txt></Row>
          <Row between><Txt size={18}>{t('courier.money.float')}</Txt><Txt bold size={18}>{lek(view.openingFloat)}</Txt></Row>
          <Row between style={{ borderTopWidth: 2, borderColor: c.text, paddingTop: 8 }}><Txt bold size={21}>{t('courier.money.total')}</Txt><Txt bold size={21}>{lek(view.cash + view.openingFloat)}</Txt></Row>
          {!settled && <Txt muted style={{ paddingTop: 4 }}>{t('courier.money.finishHint')}</Txt>}
        </View>
      )}

      <Txt bold size={19} style={{ paddingTop: 12 }}>{t('courier.money.done')}</Txt>
      {view.done.length === 0 && <Txt muted style={{ paddingTop: 8 }}>{t('courier.money.none')}</Txt>}
      {(all ? view.done : view.done.slice(0, SHORT)).map((d) => (
        <Row key={d.orderId} style={line}>
          <Txt display size={30} style={{ width: 54 }}>{d.number}</Txt>
          <View style={{ flex: 1 }}><Txt bold>{d.street ?? branch(d.branchId)}</Txt><Txt muted>{time(d.at)}</Txt></View>
          <Txt bold size={18}>{d.amount ? lek(d.amount) : t('courier.offer.paid')}</Txt>
        </Row>
      ))}
      {!all && view.done.length > SHORT && <Button kind="plain" title={t('courier.money.showAll', { count: view.done.length - SHORT })} onPress={() => setAll(true)} />}
    </Screen>
  );
}
