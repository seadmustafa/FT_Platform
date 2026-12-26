import { View } from 'react-native';
import { router } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { date, number, type Points } from '@ft/shared';
import { Button, ErrorNotice, Food, Loading, Row, Screen, Txt, useApp } from '@ft/native';
import { useConfig, useSession } from '../../src/session';
import { SignInPrompt } from '../../src/signin';

export default function PointsTab() {
  const { c, t, text, locale } = useApp();
  const { api, signedIn } = useSession();
  const client = useQueryClient();
  const { lekPerPoint } = useConfig();
  const points = useQuery({ queryKey: ['my', 'points'], queryFn: () => api.get<Points>('/api/customer/points'), enabled: signedIn });
  const redeem = useMutation({ mutationFn: (id: number) => api.post(`/api/customer/rewards/${id}/redeem`), onSuccess: () => { void client.invalidateQueries({ queryKey: ['my'] }); router.push('/coupons'); } });
  const balance = points.data?.balance ?? 0;
  const next = points.data?.rewards.find((r) => r.points > balance);
  return (
    <Screen padded={false} tab>
      <Txt display size={32} style={{ paddingHorizontal: 18, paddingVertical: 14 }}>{t('c.tab.points')}</Txt>
      {!signedIn ? <View style={{ paddingHorizontal: 18 }}><SignInPrompt /></View> : points.isPending ? <Loading /> : (
        <>
          <View style={{ backgroundColor: c.bar, padding: 18, gap: 16 }}>
            <Row between style={{ alignItems: 'flex-end' }}>
              <Txt display size={82} color={c.accent}>{number(balance)}</Txt>
              <View style={{ flexShrink: 1, paddingBottom: 12 }}>{next ? <><Txt color={c.onBar} style={{ textAlign: 'right' }}>{t('c.pointsLeft', { n: next.points - balance })}</Txt><Txt bold color={c.onBar} style={{ textAlign: 'right' }}>{t('c.untilReward', { name: text(next.name) })}</Txt></> : <Txt bold color={c.onBar} style={{ textAlign: 'right' }}>{t('c.allRewards')}</Txt>}</View>
            </Row>
            <View style={{ height: 16, borderRadius: 4, backgroundColor: '#4A3126', overflow: 'hidden' }}><View style={{ height: 16, width: `${next ? Math.max(0, Math.min(100, (balance / next.points) * 100)) : 100}%`, backgroundColor: c.accent }} /></View>
          </View>
          <View style={{ paddingHorizontal: 18, paddingTop: 8 }}>
            <ErrorNotice error={points.error ?? redeem.error} />
            {points.data?.rewards.map((r) => (
              <Row key={r.id} gap={14} style={{ minHeight: 90, borderBottomWidth: 1, borderColor: c.line }}>
                <Food art={r.art} width={76} />
                <View style={{ flex: 1 }}><Txt bold size={17}>{text(r.name)}</Txt><Txt muted>{t('c.nPoints', { n: number(r.points) })}</Txt></View>
                <Button kind={balance >= r.points ? 'accent' : 'soft'} height={44} size={16} disabled={balance < r.points || redeem.isPending} title={balance >= r.points ? t('c.take') : t('c.missingPoints', { n: number(r.points - balance) })} label={`${t('c.take')}: ${text(r.name)}`} onPress={() => redeem.mutate(r.id)} />
              </Row>
            ))}
            <Txt muted size={15} style={{ paddingVertical: 14 }}>{t('c.pointsRule', { n: lekPerPoint })}</Txt>
            {points.data?.history.map((h, i) => <Row key={i} between style={{ paddingVertical: 9 }}><View style={{ flex: 1 }}><Txt>{t(`c.points.${h.reason}`, { n: h.orderNumber ?? '' })}</Txt><Txt muted size={14}>{date(h.at, locale)}</Txt></View><Txt bold color={h.delta > 0 ? c.okText : c.text}>{h.delta > 0 ? '+' : ''}{number(h.delta)}</Txt></Row>)}
          </View>
        </>
      )}
    </Screen>
  );
}
