import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ART_KINDS, date, LANGUAGES, lek, type AdminProduct, type CatalogOverview, type GroupLink, type Text } from '@ft/shared';
import { Button, Dialog, ErrorNotice, Field, Food, Icon, Input, Switch, Tag, useApp, useNarrow } from '@ft/ui';
import { useBranches, useSession } from '../session';

export function Catalog() {
  const { t, text } = useApp();
  const { api, can } = useSession();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<number | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [editing, setEditing] = useState<AdminProduct | 'new' | null>(null);
  const { data, error, refetch } = useQuery({ queryKey: ['catalog'], queryFn: () => api.get<CatalogOverview>('/api/catalog') });
  const products = data?.products.filter((p) => (!category || p.categoryId === category) && text(p.name).toLowerCase().includes(search.toLowerCase())) ?? [];
  const current = data?.products.find((p) => p.id === selected);
  const narrow = useNarrow();
  const pane = current && <ProductPane key={current.id} product={current} onEdit={() => setEditing(current)} />;
  return (
    <>
      <div className="page-head"><h1>{t('catalog.title')}</h1><div className="filters"><Input type="search" placeholder={t('common.search')} aria-label={t('common.search')} value={search} onChange={(e) => setSearch(e.target.value)} />{can('EDIT_CATALOG') && <Button kind="strong" icon="plus" onClick={() => setEditing('new')}>{t('catalog.new')}</Button>}</div></div>
      <div className="cats"><button type="button" className="chip" aria-pressed={!category} onClick={() => setCategory(null)}>{t('common.all')}</button>{data?.categories.map((c) => <button key={c.id} type="button" className="chip" aria-pressed={category === c.id} onClick={() => setCategory(c.id)}>{text(c.name)}</button>)}</div>
      <ErrorNotice error={error} onRetry={refetch} />
      <div className="split" style={{ marginTop: 6 }}>
        <div className="scroll-x"><table className="table">
          <thead><tr><th>{t('catalog.product')}</th><th className="hide-phone">{t('catalog.category')}</th><th className="right">{t('catalog.price')}</th><th className="right">{t('catalog.onSale')}</th></tr></thead>
          <tbody>{products.map((p) => { const on = p.branches.filter((b) => b.available).length; return (
            <tr key={p.id} className={`click ${selected === p.id ? 'on' : ''}`} tabIndex={0} onClick={() => setSelected(p.id)} onKeyDown={(e) => { if (e.key === 'Enter') setSelected(p.id); }}>
              <td><span className="row g12"><Food art={p.art} width={50} height={32} /><b>{text(p.name)}</b></span></td><td className="hide-phone muted">{text(data?.categories.find((c) => c.id === p.categoryId)?.name)}</td><td className="right bold">{lek(p.price ?? 0)}</td><td className="right"><Tag kind={on < p.branches.length ? 'danger' : ''}>{t('catalog.onSaleIn', { n: on, total: p.branches.length })}</Tag></td></tr>); })}</tbody>
        </table></div>
        {!narrow && <aside className="pane" style={{ position: 'sticky', top: 0 }}>{pane ?? <p className="muted">{t('catalog.pick')}</p>}</aside>}
      </div>
      {narrow && pane && !editing && <Dialog label={t('catalog.prices')} onClose={() => setSelected(null)}>{pane}</Dialog>}
      {editing && data && <ProductForm product={editing === 'new' ? null : editing} catalog={data} onClose={() => setEditing(null)} />}
    </>
  );
}

function ProductPane({ product, onEdit }: { product: AdminProduct; onEdit: () => void }) {
  const { t, text, locale } = useApp();
  const { api, can } = useSession();
  const client = useQueryClient();
  const branches = useBranches();
  const edit = can('EDIT_CATALOG');
  const [price, setPrice] = useState('');
  const [when, setWhen] = useState<'NOW' | 'NEXT_OPENING'>('NEXT_OPENING');
  const [where, setWhere] = useState<number[]>([]);
  const refresh = () => client.invalidateQueries({ queryKey: ['catalog'] });
  const change = useMutation({ mutationFn: (value: number | null) => api.post(`/api/catalog/products/${product.id}/prices`, { price: value, branchIds: where, when }), onSuccess: () => { setPrice(''); setWhere([]); return refresh(); } });
  const availability = useMutation({ mutationFn: (body: { branchIds: number[]; state: string }) => api.put(`/api/catalog/products/${product.id}/availability`, body), onSuccess: refresh });
  const name = (id: number) => branches.find((b) => b.id === id)?.name ?? '';
  return (
    <div className="col g16">
      <div className="row between"><h2>{text(product.name)}</h2><Food art={product.art} width={92} height={58} /></div>
      <div className="row between"><div><div className="small muted">{t('catalog.priceNow')}</div><div className="display" style={{ fontSize: 34 }}>{lek(product.price ?? 0)}</div></div>{edit && <Button icon="edit" onClick={onEdit}>{t('common.edit')}</Button>}</div>
      {edit && (
        <>
          <Field label={t('catalog.newPrice')}><Input inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, ''))} /></Field>
          <div className="seg">{(['NOW', 'NEXT_OPENING'] as const).map((w) => <button key={w} type="button" className="option" aria-pressed={when === w} onClick={() => setWhen(w)}>{t(w === 'NOW' ? 'catalog.now' : 'catalog.nextOpening')}</button>)}</div>
        </>
      )}
      <div>
        {product.branches.map((b) => (
          <div key={b.branchId} className="list-row">
            {edit ? <button type="button" className="row g8 bold" aria-pressed={where.includes(b.branchId)} onClick={() => setWhere(where.includes(b.branchId) ? where.filter((x) => x !== b.branchId) : [...where, b.branchId])}>
              <span className={`tag ${where.includes(b.branchId) ? 'strong' : ''}`} style={{ width: 26, height: 26, padding: 4 }}>{where.includes(b.branchId) && <Icon name="ok" size={18} />}</span>{name(b.branchId)}</button> : <b>{name(b.branchId)}</b>}
            <select className="input" style={{ width: 'auto', maxWidth: 168 }} aria-label={`${name(b.branchId)}: ${t('catalog.onSale')}`} value={!b.enabled ? 'DISABLED' : b.soldOutUntil ? 'SOLD_OUT_TODAY' : 'ON_SALE'} disabled={availability.isPending}
              onChange={(e) => availability.mutate({ branchIds: [b.branchId], state: e.target.value })}>{(['ON_SALE', 'SOLD_OUT_TODAY', 'DISABLED'] as const).map((s) => <option key={s} value={s}>{t(`catalog.${s}`)}</option>)}</select>
          </div>
        ))}
        {product.branches.filter((b) => b.ownPrice).map((b) => <div key={b.branchId} className="small" style={{ paddingTop: 8 }}>{name(b.branchId)}: <b>{lek(b.price)}</b> ({t('catalog.ownPrice')})</div>)}
      </div>
      <ErrorNotice error={change.error ?? availability.error} />
      {edit && <Button kind="accent" big disabled={!price} busy={change.isPending} onClick={() => change.mutate(Number(price))}>{where.length ? t('catalog.changePrice', { n: where.length }) : t('catalog.changeAll')}</Button>}
      {edit && product.branches.some((b) => b.ownPrice && where.includes(b.branchId)) && <Button onClick={() => change.mutate(null)}>{t('catalog.resetPrice')}</Button>}
      <div><h3 style={{ marginBottom: 4 }}>{t('catalog.history')}</h3>{product.prices.slice(0, 6).map((p, i) => <div key={i} className="row between small" style={{ padding: '5px 0' }}><span>{date(p.effectiveAt, locale, 'short')}{p.branchId ? `, ${name(p.branchId)}` : ''}{p.by ? `, ${p.by}` : ''}</span><b>{p.price == null ? '—' : lek(p.price)}</b></div>)}</div>
    </div>
  );
}

function ProductForm({ product, catalog, onClose }: { product: AdminProduct | null; catalog: CatalogOverview; onClose: () => void }) {
  const { t, text } = useApp();
  const { api } = useSession();
  const client = useQueryClient();
  const [form, setForm] = useState({
    code: product?.code ?? '', categoryId: product?.categoryId ?? catalog.categories[0]!.id, name: product?.name ?? ({ sq: '' } as Text), description: product?.description ?? {},
    art: product?.art ?? 'classic', vatRate: product?.vatRate ?? 20, active: product?.active ?? true, groups: product?.groups ?? ([] as GroupLink[]), price: '',
  });
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm({ ...form, [key]: value });
  const group = (id: number, patch: Partial<GroupLink> | null) => set('groups', patch === null ? form.groups.filter((g) => g.groupId !== id) : form.groups.some((g) => g.groupId === id) ? form.groups.map((g) => (g.groupId === id ? { ...g, ...patch } : g)) : [...form.groups, { groupId: id, min: 1, max: 1 }]);
  const save = useMutation({
    mutationFn: () => { const body = { ...form, price: form.price ? Number(form.price) : undefined }; return product ? api.put(`/api/catalog/products/${product.id}`, body) : api.post('/api/catalog/products', body); },
    onSuccess: () => { void client.invalidateQueries({ queryKey: ['catalog'] }); onClose(); },
  });
  return (
    <Dialog side width={560} label={t('catalog.details')} onClose={onClose}>
      <form className="col g16" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <h2>{product ? text(product.name) : t('catalog.new')}</h2>
        {Object.entries(LANGUAGES).map(([code, l]) => (
          <div key={code} className="form-grid"><Field label={`${t('common.name')}, ${l.name}`}><Input required={code === 'sq'} value={form.name[code] ?? ''} onChange={(e) => set('name', { ...form.name, [code]: e.target.value })} /></Field>
            <Field label={`${t('catalog.description')}, ${l.name}`}><Input value={form.description[code] ?? ''} onChange={(e) => set('description', { ...form.description, [code]: e.target.value })} /></Field></div>
        ))}
        <div className="form-grid">
          <Field label={t('catalog.category')}><select className="input" value={form.categoryId} onChange={(e) => set('categoryId', Number(e.target.value))}>{catalog.categories.map((c) => <option key={c.id} value={c.id}>{text(c.name)}</option>)}</select></Field>
          <Field label={t('catalog.code')}><Input required pattern="[a-z0-9\-]{2,40}" value={form.code} onChange={(e) => set('code', e.target.value.toLowerCase())} /></Field>
          {!product && <Field label={`${t('catalog.price')} (L)`}><Input required inputMode="numeric" value={form.price} onChange={(e) => set('price', e.target.value.replace(/\D/g, ''))} /></Field>}
          <Field label={t('catalog.vat')}><Input type="number" min={0} max={30} step="0.01" value={form.vatRate} onChange={(e) => set('vatRate', Number(e.target.value))} /></Field>
        </div>
        <div className="field" role="group" aria-label={t('catalog.art')}><span>{t('catalog.art')}</span><div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(84px, 1fr))', gap: 8 }}>{ART_KINDS.map((a) => <button key={a} type="button" className="option" aria-label={a} aria-pressed={form.art === a} style={{ justifyContent: 'center' }} onClick={() => set('art', a)}><Food art={a} width={56} height={36} /></button>)}</div></div>
        <div className="field"><span>{t('catalog.optionGroups')}</span>
          {catalog.optionGroups.map((g) => { const link = form.groups.find((x) => x.groupId === g.id); return (
            <div key={g.id} className="list-row"><b>{text(g.name)}</b><div className="row g8">{link && <><Input type="number" aria-label={t('catalog.min')} title={t('catalog.min')} style={{ width: 62 }} min={0} max={link.max} value={link.min} onChange={(e) => group(g.id, { min: Number(e.target.value) })} /><Input type="number" aria-label={t('catalog.max')} title={t('catalog.max')} style={{ width: 62 }} min={1} max={10} value={link.max} onChange={(e) => group(g.id, { max: Number(e.target.value) })} /></>}
              <Switch label={text(g.name)} on={!!link} onChange={(on) => group(g.id, on ? {} : null)} /></div></div>); })}</div>
        <div className="row between"><span className="bold">{t('catalog.active')}</span><Switch label={t('catalog.active')} on={form.active} onChange={(v) => set('active', v)} /></div>
        <ErrorNotice error={save.error} />
        <div className="row g8"><Button type="submit" kind="strong" big className="grow" busy={save.isPending}>{t('common.save')}</Button><Button big onClick={onClose}>{t('common.cancel')}</Button></div>
      </form>
    </Dialog>
  );
}
