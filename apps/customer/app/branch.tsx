import { Pressable, View } from 'react-native';
import { date, time } from '@ft/shared';
import { ErrorNotice, Icon, Loading, Row, Screen, Txt, useApp } from '@ft/native';
import { useBasket } from '../src/basket';
import { goBack } from '../src/parts';
import { useBranches } from '../src/session';

export default function ChooseBranch() {
  const { c, t, locale } = useApp();
  const branches = useBranches();
  const { branch, update } = useBasket();
  return (
    <Screen title={t('c.chooseBranch')} onBack={goBack}>
      <ErrorNotice error={branches.error} onRetry={() => void branches.refetch()} />
      {branches.isPending && <Loading />}
      {branches.data?.map((b) => {
        const { open, until, nextOpening } = b.opening;
        return (
          <Pressable key={b.id} accessibilityRole="radio" accessibilityState={{ checked: b.id === branch?.id }} onPress={() => { update({ branchId: b.id, fulfilment: 'PICKUP' }); goBack(); }} style={({ pressed }) => ({ borderBottomWidth: 1, borderColor: c.line, paddingVertical: 14, opacity: pressed ? 0.7 : 1 })}>
            <Row between><View style={{ flex: 1 }}><Txt bold size={18}>{b.name}</Txt><Txt muted size={15}>{b.address}</Txt>
              <Txt bold size={15} color={open ? c.okText : c.dangerText}>{open ? t('c.openUntil', { time: time(until!) }) : nextOpening ? t('c.opensOn', { day: date(nextOpening, locale, 'weekday'), time: time(nextOpening) }) : t('branches.closed')}</Txt></View>
              {b.id === branch?.id && <Icon name="ok" size={24} />}</Row>
          </Pressable>
        );
      })}
    </Screen>
  );
}
