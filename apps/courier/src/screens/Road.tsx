import { useState } from 'react';
import { Pressable, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { clock, lek, mapLink, time, type CourierJob, type CourierView } from '@ft/shared';
import { Button, Icon, Row, Screen, Tag, Txt, useApp, type ButtonKind } from '@ft/native';
import { Banner, Card, open, useAddressLine } from '../parts';
import { useSession } from '../session';
import { useTick, useWork } from '../work';

export function Road({ jobs, view }: { jobs: CourierJob[]; view: CourierView }) {
  const { queue } = useWork();
  const [chosen, setChosen] = useState<string>();
  const [found, setFound] = useState<string>();
  const [seen, setSeen] = useState<string>();
  const job = jobs.find((j) => j.orderId === chosen) ?? jobs[0]!;
  // Pas një dorëzimi pa sinjal, motoristi sheh që paratë janë shënuar para se të kalojë te tjetra.
  const saved = [...queue].reverse().find((s) => s.step === 'DELIVERED' && s.id !== seen);
  const last = saved && view.done.find((d) => d.orderId === saved.orderId);
  const { offline } = useWork();
  if (offline && saved && last) return <Saved number={last.number} amount={last.amount} at={saved.at} next={job} onNext={() => setSeen(saved.id)} />;
  if (job.state === 'RETURNING') return <Returning job={job} />;
  if (job.noAnswerAt && found !== job.orderId) return <NoAnswer job={job} minutes={view.waitMinutes} onFound={() => setFound(job.orderId)} />;
  return <Door job={job} jobs={jobs} done={view.done.filter((d) => job.leftAt && d.at > job.leftAt).length} onChoose={setChosen} onNoAnswer={() => setFound(undefined)} />;
}

function Address({ job }: { job: CourierJob }) {
  const { c } = useApp();
  const line = useAddressLine();
  const { address: a } = job;
  return (
    <View style={{ backgroundColor: c.pink, borderRadius: 12, padding: 16, gap: 8 }}>
      <Txt display size={28} color={c.onPink}>{a.landmark || a.street}</Txt>
      <View>
        {a.landmark && <Txt size={19} color={c.onPink}>{a.street}</Txt>}
        {line(a) !== '' && <Txt bold size={19} color={c.onPink}>{line(a)}</Txt>}
      </View>
    </View>
  );
}

function Door({ job, jobs, done, onChoose, onNoAnswer }: { job: CourierJob; jobs: CourierJob[]; done: number; onChoose: (id: string) => void; onNoAnswer: () => void }) {
  const { t, c } = useApp();
  const { step } = useWork();
  const total = done + jobs.length;
  const change = job.cashTendered !== undefined && job.collect > 0 ? job.cashTendered - job.collect : 0;
  return (
    <Screen tab footer={
      <>
        <Button kind="accent" height={88} size={24} title={t(job.collect > 0 ? 'courier.delivered' : 'courier.deliveredPaid')} onPress={() => step(job.orderId, 'DELIVERED')} />
        <Pressable accessibilityRole="button" onPress={() => { if (!job.noAnswerAt) step(job.orderId, 'NO_ANSWER'); onNoAnswer(); }} style={{ minHeight: 48, justifyContent: 'center' }}><Txt bold center size={18}>{t('courier.noAnswer')}</Txt></Pressable>
      </>
    }>
      <Banner />
      <Txt bold size={19} style={{ paddingVertical: 14 }}>{total > 1 ? t('courier.stop', { number: job.number, n: done + jobs.indexOf(job) + 1, total }) : t('courier.order', { number: job.number })}</Txt>
      <Address job={job} />
      <Row gap={8} style={{ paddingTop: 10 }}>
        <Button style={{ flex: 1 }} height={64} icon="pin" title={t('courier.map')} onPress={() => open(mapLink(job.address))} />
        <Button style={{ flex: 1 }} height={64} icon="tel" title={job.customer || t('courier.call')} disabled={!job.phone} onPress={() => open(`tel:${job.phone}`)} />
      </Row>
      {job.note && <Txt size={18} style={{ paddingTop: 14 }}>{job.note}</Txt>}
      <View style={{ paddingTop: 22, gap: 12 }}>
        {job.collect > 0 ? <Money label={t('courier.collect')} amount={job.collect} /> : <Txt display size={26} color={c.okText}>{t('courier.paid')}</Txt>}
        {change > 0 && <Money label={t('courier.change', { given: lek(job.cashTendered!) })} amount={change} accent />}
      </View>
      {jobs.length > 1 && (
        <View style={{ paddingTop: 22, gap: 8 }}>
          <Txt muted>{t('courier.next')}</Txt>
          {jobs.filter((j) => j !== job).map((j) => (
            <Pressable key={j.orderId} accessibilityRole="button" accessibilityLabel={t('courier.goNext', { number: j.number })} onPress={() => onChoose(j.orderId)} style={{ backgroundColor: c.sunken, borderRadius: 10, padding: 14 }}>
              <Row><Txt display size={28}>{j.number}</Txt><Txt style={{ flex: 1 }}>{j.address.landmark || j.address.street}</Txt><Icon name="next" /></Row>
            </Pressable>
          ))}
        </View>
      )}
    </Screen>
  );
}

function Money({ label, amount, accent }: { label: string; amount: number; accent?: boolean }) {
  const { c, isDark } = useApp();
  return <Row between><Txt size={19} style={{ flex: 1 }}>{label}</Txt><Txt display size={50} color={accent && isDark ? c.accent : c.text}>{lek(amount)}</Txt></Row>;
}

function NoAnswer({ job, minutes, onFound }: { job: CourierJob; minutes: number; onFound: () => void }) {
  const { t, c, isDark } = useApp();
  const { api } = useSession();
  const { step, act, now, queue, offline } = useWork();
  const [calls, setCalls] = useState(0);
  const [busy, setBusy] = useState(false);
  useTick();
  const left = (new Date(job.noAnswerAt!).getTime() + minutes * 60_000 - now()) / 1000;
  const unsent = queue.some((s) => s.orderId === job.orderId && s.step === 'NO_ANSWER');
  const photo = async () => {
    if (!(await ImagePicker.requestCameraPermissionsAsync()).granted) return;
    const shot = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.4 });
    const asset = shot.assets?.[0];
    if (!asset) return;
    setBusy(true);
    const form = new FormData();
    // Në telefon FormData merr adresën e skedarit; në shfletues vetë skedarin.
    form.append('file', asset.file ?? ({ uri: asset.uri, name: 'hyrja.jpg', type: 'image/jpeg' } as unknown as Blob));
    await act(() => api.post(`/api/courier/deliveries/${job.orderId}/photo`, form));
    setBusy(false);
  };
  const rows: [string, string, boolean, React.ReactNode][] = [
    [t('courier.call'), calls ? t('courier.noAnswer.calls', { count: calls }) : t('courier.noAnswer.callHint'), calls >= 2, <Button key="c" icon="tel" title={job.customer || t('courier.call')} disabled={!job.phone} onPress={() => { setCalls((n) => n + 1); open(`tel:${job.phone}`); }} />],
    [t('courier.noAnswer.message'), unsent ? t('courier.noAnswer.queued') : job.noAnswerVia ? t(`courier.noAnswer.via.${job.noAnswerVia}`) : t('courier.noAnswer.none'), !unsent && !!job.noAnswerVia, null],
    [t('courier.noAnswer.photo'), t(job.photo ? 'courier.noAnswer.photoDone' : 'courier.noAnswer.photoHint'), job.photo, job.photo ? null : <Button key="p" title={t('courier.noAnswer.takePhoto')} busy={busy} disabled={offline} onPress={() => void photo()} />],
  ];
  const kind: ButtonKind = left > 0 ? 'soft' : 'danger';
  return (
    <Screen tab footer={
      <>
        <Button kind={kind} height={76} size={20} disabled={left > 0} title={left > 0 ? t('courier.noAnswer.returnIn', { time: clock(left) }) : t('courier.noAnswer.return')} onPress={() => step(job.orderId, 'RETURNING')} />
        <Button kind="accent" height={60} title={t('courier.noAnswer.found')} onPress={onFound} />
      </>
    }>
      <Banner />
      <Row between style={{ paddingVertical: 14 }}><Txt bold size={19} style={{ flex: 1 }}>{t('courier.noAnswer')}</Txt><Tag title={t('courier.order', { number: job.number })} /></Row>
      <Txt accessibilityRole="timer" display size={84} color={isDark ? c.accent : c.text}>{clock(left)}</Txt>
      <Txt size={18} style={{ paddingTop: 4, paddingBottom: 16 }}>{left > 0 ? t('courier.noAnswer.wait', { minutes }) : t('courier.noAnswer.over')}</Txt>
      {rows.map(([title, detail, ok, action]) => (
        <Row key={title} between style={{ paddingVertical: 14, borderBottomWidth: 1, borderColor: c.line }}>
          <View style={{ flex: 1 }}><Txt bold size={19}>{title}</Txt><Txt muted>{detail}</Txt></View>
          {ok && <Icon name="ok" size={26} color={c.ok} />}
          {action}
        </Row>
      ))}
      {job.branch.phone !== '' && <Button kind="plain" icon="tel" title={t('courier.callBranch')} onPress={() => open(`tel:${job.branch.phone}`)} />}
    </Screen>
  );
}

function Returning({ job }: { job: CourierJob }) {
  const { t, c } = useApp();
  const { step } = useWork();
  return (
    <Screen tab footer={<Button kind="accent" height={84} size={23} title={t('courier.returned')} onPress={() => step(job.orderId, 'RETURNED')} />}>
      <Banner />
      <Txt display size={88} style={{ paddingTop: 20 }}>{job.number}</Txt>
      <Txt display size={34} style={{ paddingTop: 10 }}>{t('courier.returning', { branch: job.branch.name })}</Txt>
      {job.cancelled && <View style={{ backgroundColor: c.dangerSoft, borderRadius: 10, padding: 16, marginTop: 18 }}><Txt accessibilityRole="alert" bold size={19} color={c.dangerText}>{t('courier.returningCancelled')}</Txt></View>}
      <Row gap={8} style={{ paddingTop: 22 }}>
        <Button style={{ flex: 1 }} height={64} icon="pin" title={t('courier.map')} onPress={() => open(mapLink({ lat: job.branch.lat, lng: job.branch.lng, address: job.branch.address }))} />
        <Button style={{ flex: 1 }} height={64} icon="tel" title={t('courier.call')} disabled={!job.branch.phone} onPress={() => open(`tel:${job.branch.phone}`)} />
      </Row>
    </Screen>
  );
}

function Saved({ number, amount, at, next, onNext }: { number: number; amount: number; at: string; next: CourierJob; onNext: () => void }) {
  const { t, c, isDark } = useApp();
  const line = useAddressLine();
  const { address: a } = next;
  return (
    <Screen tab footer={<Button kind="accent" height={88} size={24} title={t('courier.goNext', { number: next.number })} onPress={onNext} />}>
      <Banner />
      <Txt size={19} style={{ paddingTop: 24 }}>{t('courier.saved', { number })}</Txt>
      <Txt display size={56} color={isDark ? c.accent : c.text}>{lek(amount)}</Txt>
      <Txt muted size={18} style={{ paddingTop: 8, paddingBottom: 28 }}>{t('courier.savedHint', { time: time(at) })}</Txt>
      <Card>
        <Txt size={17}>{t('courier.next')}</Txt>
        <Txt display size={60}>{next.number}</Txt>
        <View><Txt bold size={19}>{a.landmark || a.street}</Txt><Txt size={19}>{[a.landmark && a.street, line(a)].filter(Boolean).join(', ')}</Txt></View>
      </Card>
      <Txt muted size={17} style={{ paddingTop: 18 }}>{t('courier.savedAddress')}</Txt>
    </Screen>
  );
}
