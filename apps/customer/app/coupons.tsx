import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { date, lek, type Coupon } from '@ft/shared';
import { Button, ErrorNotice, Field, Food, Loading, Screen, Txt, useApp } from '@ft/native';
import { useBasket } from '../src/basket';
import { couponArt, goBack } from '../src/parts';
import { useMenu, useSession } from '../src/session';

export default function Coupons() {
  const { c, t, text, locale } = useApp();
  const { api } = useSession();
  const client = useQueryClient();
  const { branch, update, lines } = useBasket();
  const menu = useMenu(branch?.id).data;
  const [code, setCode] = useState('');
  const coupons = useQuery({ queryKey: ['my', 'coupons'], queryFn: () => api.get<Coupon[]>('/api/customer/coupons') });
  const claim = useMutation({ mutationFn: () => api.post<Coupon[]>('/api/customer/coupons/code', { code: code.trim() }), onSuccess: (next) => { setCode(''); client.setQueryData(['my', 'coupons'], next); } });
  const colors = [[c.pink, c.onPink], [c.accent, c.onAccent], [c.sunken, c.text]] as const;
  return (
    <Screen title={t('c.coupons')} onBack={goBack} footer={<><ErrorNotice error={claim.error} /><Field label={t('c.enterCode')} value={code} onChangeText={(v) => setCode(v.toUpperCase())} autoCapitalize="characters" autoCorrect={false} maxLength={20} onSubmitEditing={() => code && claim.mutate()} /><Button kind="strong" title={t('common.add')} disabled={code.trim().length < 3} busy={claim.isPending} onPress={() => claim.mutate()} /></>}>
      <ErrorNotice error={coupons.error} onRetry={() => void coupons.refetch()} />
      {coupons.isPending && <Loading />}
      {coupons.data?.length === 0 && <View style={{ paddingTop: 24, gap: 6 }}><Txt display size={28}>{t('c.noCoupons')}</Txt><Txt muted size={17}>{t('c.noCouponsHint')}</Txt></View>}
      {coupons.data?.map((k, i) => {
        const [bg, fg] = colors[i % 3]!;
        return (
          <Pressable key={k.id} accessibilityRole="button" onPress={() => { update({ couponId: k.id }); router.push(lines.length ? '/cart' : '/menu'); }} style={{ backgroundColor: bg, borderRadius: 10, minHeight: 156, padding: 16, marginBottom: 12, overflow: 'hidden', justifyContent: 'space-between' }}>
            <View style={{ position: 'absolute', right: -8, bottom: 6 }}><Food art={couponArt(k, menu)} width={138} /></View>
            <View style={{ gap: 6, maxWidth: 225 }}><Txt display size={25} color={fg}>{text(k.title)}</Txt><Txt size={15} color={fg}>{text(k.body)}</Txt></View>
            <Txt bold size={15} color={fg} style={{ marginTop: 10 }}>{t('c.until', { date: date(k.validUntil, locale) })}{k.minSubtotal ? `. ${t('c.minOrder', { amount: lek(k.minSubtotal) })}` : ''}</Txt>
          </Pressable>
        );
      })}
    </Screen>
  );
}
