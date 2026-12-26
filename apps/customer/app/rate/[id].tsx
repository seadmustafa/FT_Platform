import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Svg, { Path } from 'react-native-svg';
import { REVIEW_TAGS, type OrderDetail, type ReviewTag } from '@ft/shared';
import { Button, Choice, ErrorNotice, Field, Row, Screen, Txt, useApp } from '@ft/native';
import { goBack } from '../../src/parts';
import { useSession } from '../../src/session';

function Stars({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  const { c, t } = useApp();
  return (
    <View style={{ gap: 8 }} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Txt bold size={18}>{label}</Txt>
      <Row gap={6}>{[1, 2, 3, 4, 5].map((n) => (
        <Pressable key={n} accessibilityRole="radio" accessibilityState={{ checked: n === value }} accessibilityLabel={`${label}: ${t('c.starsOf', { n })}`} hitSlop={3} onPress={() => onChange(n)}>
          <Svg width={48} height={48} viewBox="0 0 24 24"><Path d="M12 3l2.8 5.8 6.3 .8-4.6 4.4 1.2 6.3L12 17.2l-5.7 3.1 1.2-6.3L2.9 9.6l6.3-.8z" fill={n <= value ? c.accent : 'none'} stroke={n <= value ? c.onAccent : c.control} strokeWidth={1.5} strokeLinejoin="round" /></Svg>
        </Pressable>
      ))}</Row>
    </View>
  );
}

export default function Rate() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, c } = useApp();
  const { api } = useSession();
  const client = useQueryClient();
  const order = useQuery({ queryKey: ['my', 'order', id], queryFn: () => api.get<OrderDetail>(`/api/customer/orders/${id}`) }).data?.order;
  const [food, setFood] = useState(0);
  const [delivery, setDelivery] = useState(0);
  const [tags, setTags] = useState<ReviewTag[]>([]);
  const [comment, setComment] = useState('');
  const delivered = order?.fulfilment === 'DELIVERY';
  const save = useMutation({
    mutationFn: () => api.post(`/api/customer/orders/${id}/review`, { food, delivery: delivered ? delivery : undefined, tags, comment }),
    onSuccess: () => { void client.invalidateQueries({ queryKey: ['my', 'order', id] }); goBack(); },
  });
  const unhappy = (food > 0 && food < 5) || (delivery > 0 && delivery < 5);
  return (
    <Screen title={order ? t('c.activeOrder', { n: order.number }) : ''} onBack={goBack} footer={<><ErrorNotice error={save.error} /><Button kind="accent" height={60} title={t('c.send')} busy={save.isPending} disabled={!food || (delivered && !delivery)} onPress={() => save.mutate()} /></>}>
      <View style={{ gap: 22, paddingTop: 6 }}>
        <Txt display size={34}>{t('c.rate')}</Txt>
        <Stars label={t('c.rateFood')} value={food} onChange={setFood} />
        {delivered && <Stars label={t('c.rateDelivery')} value={delivery} onChange={setDelivery} />}
        {unhappy && <View style={{ gap: 9 }}><Txt bold size={18}>{t('c.wrong')}</Txt><Row wrap gap={8}>{REVIEW_TAGS.map((tag) => <Choice key={tag} title={t(`c.tag.${tag}`)} on={tags.includes(tag)} onPress={() => setTags(tags.includes(tag) ? tags.filter((x) => x !== tag) : [...tags, tag])} />)}</Row></View>}
        <Field multiline label={t('c.tellMore')} value={comment} onChangeText={setComment} maxLength={500} />
        <Txt size={15} style={{ backgroundColor: c.sunken, borderRadius: 10, padding: 14 }}>{t('c.reviewReader')}</Txt>
      </View>
    </Screen>
  );
}
