import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { date, lek, LANGUAGES, number, time, type Audience, type AudienceSize, type Campaign, type CatalogOverview, type CouponKind, type RewardRow } from '@ft/shared';
import { Button, Dialog, ErrorNotice, Field, Food, Icon, Input, Switch, Tag, useApp } from '@ft/ui';
import { useSession } from '../session';

const AUDIENCES: Audience[] = ['INACTIVE_30_DAYS', 'WEEKLY', 'BIRTHDAY_MONTH', 'EVERYONE', 'CODE'];
const KINDS: CouponKind[] = ['FREE_PRODUCT', 'PERCENT', 'AMOUNT'];
/** Vlera për input datetime-local, në orën e pajisjes. */
const local = (at: Date) => new Date(at.getTime() - at.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

export function Offers() {
  const { t, text, locale } = useApp();
  const { api } = useSession();
  const [creating, setCreating] = useState(false);
  const campaigns = useQuery({ queryKey: ['campaigns'], queryFn: () => api.get<Campaign[]>('/api/crm/campaigns'), refetchInterval: 30_000 });
  return (
    <>
      <div className="page-head"><h1>{t('crm.offers')}</h1><Button kind="strong" icon="plus" onClick={() => setCreating(true)}>{t('crm.newOffer')}</Button></div>
      <ErrorNotice error={campaigns.error} onRetry={campaigns.refetch} />
      <div className="scroll-x"><table className="table">
        <thead><tr><th>{t('crm.titleField')}</th><th>{t('crm.audience')}</th><th>{t('orders.state')}</th><th className="right">{t('crm.used')}</th><th className="right">{t('crm.discountGiven')}</th></tr></thead>
        <tbody>{campaigns.data?.map((k) => (
          <tr key={k.id}><td><div className="bold" style={{ whiteSpace: 'normal' }}>{text(k.title)}</div><div className="muted small">{text(k.body)}</div></td>
            <td>{k.code ? <Tag kind="accent">{k.code}</Tag> : t(`crm.audience.${k.audience}`)}</td>
            <td>{k.sentAt ? k.code ? t('c.until', { date: date(k.validUntil, locale) }) : t('crm.sent', { n: number(k.recipients) }) : t('crm.scheduled', { date: `${date(k.sendAt, locale)}, ${time(k.sendAt)}` })}</td>
            <td className="right">{number(k.used)}</td><td className="right">{lek(k.discountGiven)}</td></tr>
        ))}</tbody></table></div>
      {campaigns.data?.length === 0 && <p className="muted" style={{ padding: '26px 12px' }}>{t('crm.noOffers')}</p>}
      <Rewards />
      {creating && <OfferForm onClose={() => setCreating(false)} />}
    </>
  );
}

function useProducts() {
  const { api } = useSession();
  return useQuery({ queryKey: ['catalog'], queryFn: () => api.get<CatalogOverview>('/api/catalog') }).data;
}

function OfferForm({ onClose }: { onClose: () => void }) {
  const { t, text } = useApp();
  const { api } = useSession();
  const client = useQueryClient();
  const catalog = useProducts();
  const sizes = useQuery({ queryKey: ['audiences'], queryFn: () => api.get<AudienceSize[]>('/api/crm/audiences') }).data;
  const [form, setForm] = useState({
    audience: 'INACTIVE_30_DAYS' as Audience, kind: 'FREE_PRODUCT' as CouponKind, value: '', productId: '', requiredCategoryId: '', minSubtotal: '', code: '',
    title: {} as Record<string, string>, body: {} as Record<string, string>, sendAt: local(new Date(Date.now() + 10 * 60_000)), validUntil: local(new Date(Date.now() + 14 * 86_400_000)),
  });
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((f) => ({ ...f, [key]: value }));
  const reach = sizes?.find((s) => s.audience === form.audience);
  const gift = form.kind === 'FREE_PRODUCT';
  const product = catalog?.products.find((p) => p.id === Number(form.productId));
  const save = useMutation({
    mutationFn: () => api.post('/api/crm/campaigns', {
      title: form.title, body: form.body, audience: form.audience, kind: form.kind, value: gift ? 0 : Number(form.value), productId: gift ? Number(form.productId) : undefined,
      requiredCategoryId: form.requiredCategoryId ? Number(form.requiredCategoryId) : undefined, minSubtotal: Number(form.minSubtotal || 0), code: form.audience === 'CODE' ? form.code : undefined,
      sendAt: new Date(form.sendAt).toISOString(), validUntil: new Date(form.validUntil).toISOString(),
    }),
    onSuccess: () => { void client.invalidateQueries({ queryKey: ['campaigns'] }); onClose(); },
  });
  return (
    <Dialog side width={620} label={t('crm.newOffer')} onClose={onClose}>
      <form className="col g16" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <h2>{t('crm.newOffer')}</h2>
        <div className="field" role="group" aria-label={t('crm.audience')}><span>{t('crm.audience')}</span><div className="col g8">{AUDIENCES.map((a) => {
          const size = sizes?.find((s) => s.audience === a);
          return <button key={a} type="button" className="option" aria-pressed={form.audience === a} onClick={() => set('audience', a)}>{t(`crm.audience.${a}`)}{size && <span className="muted">{number(size.total)}</span>}</button>;
        })}</div></div>
        {reach && <div className="notice"><div><div>{t('crm.reach', { n: number(reach.total), r: number(reach.reachable) })}</div><div className="small muted">{t('crm.reachNote')}</div></div></div>}
        {form.audience === 'CODE' && <Field label={t('c.code')}><Input required pattern="[A-Z0-9]{3,20}" value={form.code} onChange={(e) => set('code', e.target.value.toUpperCase())} /></Field>}
        <div className="field" role="group" aria-label={t('crm.kind')}><span>{t('crm.kind')}</span><div className="seg">{KINDS.map((k) => <button key={k} type="button" className="option" aria-pressed={form.kind === k} onClick={() => set('kind', k)}>{t(`crm.kind.${k}`)}</button>)}</div></div>
        <div className="form-grid">
          {gift ? <Field label={t('catalog.product')}><select className="input" required value={form.productId} onChange={(e) => set('productId', e.target.value)}><option value="" />{catalog?.products.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{text(p.name)}</option>)}</select></Field>
            : <Field label={t('crm.value')}><Input required type="number" min={1} max={form.kind === 'PERCENT' ? 100 : 10_000} value={form.value} onChange={(e) => set('value', e.target.value)} /></Field>}
          <Field label={t('crm.withCategory')}><select className="input" value={form.requiredCategoryId} onChange={(e) => set('requiredCategoryId', e.target.value)}><option value="">{t('crm.any')}</option>{catalog?.categories.map((k) => <option key={k.id} value={k.id}>{text(k.name)}</option>)}</select></Field>
          <Field label={t('crm.min')}><Input type="number" min={0} value={form.minSubtotal} onChange={(e) => set('minSubtotal', e.target.value)} /></Field>
          <Field label={t('crm.sendAt')}><Input required type="datetime-local" value={form.sendAt} onChange={(e) => set('sendAt', e.target.value)} /></Field>
          <Field label={t('crm.validUntil')}><Input required type="datetime-local" min={form.sendAt} value={form.validUntil} onChange={(e) => set('validUntil', e.target.value)} /></Field>
        </div>
        <div className="field"><span>{t('crm.message')}</span><span className="muted small">{t('crm.translations')}</span>
          {Object.entries(LANGUAGES).map(([code, l]) => (
            <div key={code} className="col g8" style={{ paddingTop: 8 }}>
              <Input required={code === 'sq'} maxLength={60} aria-label={`${t('crm.titleField')}, ${l.name}`} placeholder={`${t('crm.titleField')}, ${l.name}`} value={form.title[code] ?? ''} onChange={(e) => set('title', { ...form.title, [code]: e.target.value })} />
              <Input required={code === 'sq'} maxLength={160} aria-label={`${t('crm.bodyField')}, ${l.name}`} placeholder={`${t('crm.bodyField')}, ${l.name}`} value={form.body[code] ?? ''} onChange={(e) => set('body', { ...form.body, [code]: e.target.value })} />
            </div>
          ))}</div>
        <div className="field"><span>{t('crm.preview')}</span>
          <div style={{ background: 'var(--pink)', color: 'var(--on-pink)', borderRadius: 10, padding: 16, minHeight: 120 }} className="row between"><div style={{ maxWidth: 260 }}><div className="display" style={{ fontSize: 24 }}>{form.title.sq || t('crm.titleField')}</div><div className="small">{form.body.sq}</div></div><Food art={product?.art ?? 'classic'} width={120} /></div></div>
        <ErrorNotice error={save.error} />
        <div className="row g8"><Button type="submit" kind="strong" big className="grow" busy={save.isPending}>{t('crm.schedule')}</Button><Button big onClick={onClose}>{t('common.cancel')}</Button></div>
      </form>
    </Dialog>
  );
}

function Rewards() {
  const { t, text } = useApp();
  const { api } = useSession();
  const client = useQueryClient();
  const catalog = useProducts();
  const [product, setProduct] = useState('');
  const [points, setPoints] = useState('');
  const rewards = useQuery({ queryKey: ['rewards'], queryFn: () => api.get<RewardRow[]>('/api/crm/rewards') });
  const perPoint = useQuery({ queryKey: ['settings'], queryFn: () => api.get<Record<string, number>>('/api/settings') }).data?.['points.lekPerPoint'];
  const saved = (rows: RewardRow[]) => client.setQueryData(['rewards'], rows);
  const update = useMutation({ mutationFn: (r: RewardRow) => api.put<RewardRow[]>(`/api/crm/rewards/${r.id}`, r), onSuccess: saved });
  const add = useMutation({ mutationFn: () => api.post<RewardRow[]>('/api/crm/rewards', { productId: Number(product), points: Number(points), active: true }), onSuccess: (rows) => { saved(rows); setProduct(''); setPoints(''); } });
  return (
    <section className="section" style={{ maxWidth: 760 }}><h2>{t('crm.rewards')}</h2>
      <ErrorNotice error={rewards.error ?? update.error ?? add.error} />
      {rewards.data?.map((r) => (
        <div key={r.id} className="list-row"><div className="grow"><div className="bold">{text(r.name)}, {lek(r.price)}</div>{perPoint && <div className="muted small">{t('crm.rewardCost', { amount: lek(r.points * perPoint) })}</div>}</div>
          <Input key={r.points} type="number" min={1} aria-label={`${t('crm.points')}: ${text(r.name)}`} style={{ width: 110 }} defaultValue={r.points} onBlur={(e) => { const next = Number(e.target.value); if (next > 0 && next !== r.points) update.mutate({ ...r, points: next }); }} />
          <Switch label={text(r.name)} on={r.active} onChange={(active) => update.mutate({ ...r, active })} /></div>
      ))}
      <form className="row g8 wrap" style={{ paddingTop: 14 }} onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
        <select className="input" required aria-label={t('catalog.product')} style={{ width: 240 }} value={product} onChange={(e) => setProduct(e.target.value)}><option value="">{t('catalog.product')}</option>{catalog?.products.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{text(p.name)}</option>)}</select>
        <Input required type="number" min={1} aria-label={t('crm.points')} placeholder={t('crm.points')} style={{ width: 110 }} value={points} onChange={(e) => setPoints(e.target.value)} />
        <Button type="submit" busy={add.isPending}><Icon name="plus" />{t('crm.addReward')}</Button>
      </form>
    </section>
  );
}
