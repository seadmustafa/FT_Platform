import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { bigUnit, date, decimal, heaviest, lek, marginOf, parseAmount, percent, perUnit, type Category, type Ingredient, type Menu, type OptionRecipe, type ProductCost, type ProductRecipe, type Recipe, type RecipeLine, type Text, type Unit } from '@ft/shared';
import { Button, Dialog, ErrorNotice, Field, Food, Icon, Input, Switch, Tag, useApp } from '@ft/ui';
import { useBranches, useSession } from '../session';
import { Chips, DialogHead, useAmount, useParam } from '../shared';

type Tab = 'products' | 'options' | 'ingredients';

function useMinimum(): number {
  const { api } = useSession();
  return (useQuery({ queryKey: ['settings'], queryFn: () => api.get<Record<string, unknown>>('/api/settings'), staleTime: 60_000 }).data?.['margin.minimum'] as number | undefined ?? 55) / 100;
}

export function Recipes() {
  const { t } = useApp();
  const [tab, setTab] = useParam('tab', 'products');
  const [product, setProduct] = useParam('product');
  if (product) return <ProductPage id={Number(product)} onBack={() => setProduct('')} />;
  return (
    <>
      <div className="page-head"><h1>{t('nav.recipes')}</h1><div className="filters"><Chips value={tab as Tab} onChange={setTab} options={[['products', t('recipes.products')], ['options', t('recipes.options')], ['ingredients', t('recipes.ingredients')]]} /></div></div>
      {tab === 'products' ? <Products onOpen={(id) => setProduct(String(id))} /> : tab === 'options' ? <Options /> : <Ingredients />}
    </>
  );
}

function Products({ onOpen }: { onOpen: (id: number) => void }) {
  const { t, text } = useApp();
  const { api } = useSession();
  const branches = useBranches();
  const minimum = useMinimum();
  const [search, setSearch] = useState('');
  const { data, error, refetch } = useQuery({ queryKey: ['recipes'], queryFn: () => api.get<ProductCost[]>('/api/recipes') });
  const categories = useQuery({ queryKey: ['menu', branches[0]?.id], enabled: branches.length > 0, queryFn: () => api.get<Menu>(`/api/menu?branchId=${branches[0]!.id}`) }).data?.categories ?? [];
  if (!data) return error ? <ErrorNotice error={error} onRetry={refetch} /> : <p className="muted">{t('common.loading')}</p>;
  const margin = (p: ProductCost) => (p.cost === undefined || !p.price ? null : marginOf(p.price, p.vatRate, p.cost).margin);
  const low = data.filter((p) => { const m = margin(p); return m !== null && m < minimum; });
  const missing = data.filter((p) => p.cost === undefined);
  const shown = data.filter((p) => text(p.name).toLowerCase().includes(search.toLowerCase()));
  return (
    <div className="split" style={{ marginTop: 0 }}>
      <div>
        <Input type="search" placeholder={t('common.search')} aria-label={t('common.search')} value={search} onChange={(e) => setSearch(e.target.value)} />
        {categories.map((c: Category) => {
          const rows = shown.filter((p) => p.category === c.code);
          return rows.length > 0 && (
            <section key={c.id} className="section" style={{ marginTop: 22 }}><h2>{text(c.name)}</h2>
              <table className="table"><thead><tr><th>{t('recipes.product')}</th><th className="right">{t('recipes.price')}</th><th className="right">{t('recipes.cost')}</th><th className="right">{t('recipes.margin')}</th></tr></thead>
                <tbody>{rows.map((p) => {
                  const m = margin(p);
                  return <tr key={p.productId} className="click" tabIndex={0} onClick={() => onOpen(p.productId)} onKeyDown={(e) => { if (e.key === 'Enter') onOpen(p.productId); }}><td className="bold">{text(p.name)}</td><td className="right">{p.price ? lek(p.price) : ''}</td><td className="right">{p.cost === undefined ? <Tag>{t('recipes.missing')}</Tag> : lek(p.cost)}</td><td className={`right bold ${m !== null && m < minimum ? 'danger' : ''}`}>{m === null ? '' : percent(m)}</td></tr>;
                })}</tbody></table>
            </section>);
        })}
      </div>
      <div>
        <div className="note-dark"><b className="note-title">{low.length ? t('recipes.lowTitle', { n: low.length, limit: percent(minimum) }) : t('recipes.allFine', { limit: percent(minimum) })}</b>
          {low.sort((a, b) => margin(a)! - margin(b)!).slice(0, 5).map((p) => <button key={p.productId} type="button" className="note-row" onClick={() => onOpen(p.productId)}><span>{text(p.name)}</span><b>{percent(margin(p)!)}</b></button>)}</div>
        {missing.length > 0 && <p className="section">{t('recipes.missingHint', { n: missing.length })}</p>}
        <p className="muted small" style={{ marginTop: 16 }}>{t('recipes.averageHint')}</p>
      </div>
    </div>
  );
}

function ProductPage({ id, onBack }: { id: number; onBack: () => void }) {
  const { t, text, locale } = useApp();
  const { api, can } = useSession();
  const minimum = useMinimum();
  const amount = useAmount();
  const [tab, setTab] = useState<'cost' | 'steps' | 'versions'>('cost');
  const [editing, setEditing] = useState(false);
  const { data, error, refetch } = useQuery({ queryKey: ['recipes', id], queryFn: () => api.get<ProductRecipe>(`/api/recipes/products/${id}`) });
  if (!data) return error ? <ErrorNotice error={error} onRetry={refetch} /> : <p className="muted">{t('common.loading')}</p>;
  const { product, rows, recipe, versions } = data;
  const top = heaviest(rows);
  const split = product.price && product.cost !== undefined ? marginOf(product.price, product.vatRate, product.cost) : null;
  const dearer = split && top ? marginOf(product.price!, product.vatRate, product.cost! + top.cost! * 0.1) : null;
  const steps = text(recipe?.steps);
  return (
    <>
      <div className="page-head">
        <div className="row g8"><Button kind="quiet" icon="back" aria-label={t('common.back')} onClick={onBack} /><h1>{text(product.name)}</h1></div>
        <div className="filters"><Chips value={tab} onChange={setTab} options={[['cost', t('recipes.cost')], ['steps', t('recipes.steps')], ['versions', t('recipes.versions', { n: versions.length })]]} />
          {can('EDIT_CATALOG') && <Button kind="strong" icon="edit" onClick={() => setEditing(true)}>{t('recipes.edit')}</Button>}</div>
      </div>
      {tab === 'cost' && (rows.length === 0 ? <p>{t('recipes.none')}</p> : (
        <div className="split" style={{ marginTop: 0 }}>
          <div>
            <div className="recipe-art"><Food art={product.art} width={300} /></div>
            <table className="table">
              <thead><tr><th>{t('recipes.ingredient')}</th><th>{t('recipes.quantity')}</th><th className="hide-phone" style={{ width: '30%' }}>{t('recipes.share')}</th><th className="right">{t('recipes.cost')}</th></tr></thead>
              <tbody>{rows.map((r) => (
                <tr key={`${r.kind}${r.id}`}><td className="bold">{text(r.name)}{r.kind === 'CHOICE' && <div className="small muted">{t('recipes.averageOf', { n: r.choices })}</div>}</td><td>{r.unit ? amount(r.quantity, r.unit) : `${decimal(r.quantity, Number.isInteger(r.quantity) ? 0 : 1)} ×`}</td>
                  <td className="hide-phone"><div className="bar" style={{ width: `${((r.cost ?? 0) / (top?.cost ?? 1)) * 100}%` }} /></td><td className="right bold">{r.cost === undefined ? <Tag>{t('recipes.missing')}</Tag> : lek(r.cost)}</td></tr>
              ))}
              {product.cost !== undefined && <tr><td className="bold" colSpan={2}>{t('common.total')}</td><td className="hide-phone" /><td className="right bold" style={{ fontSize: 20 }}>{lek(product.cost)}</td></tr>}</tbody>
            </table>
          </div>
          {split && (
            <div>
              <h3>{t('recipes.fromPrice', { price: lek(product.price!) })}</h3>
              <div className="stack">{([['vat', split.vat, 'soft'], ['cost', split.cost, 'pink'], ['left', split.left, 'main']] as const).map(([key, value, kind]) => <div key={key} className={kind} style={{ height: Math.max(44, (value / product.price!) * 360) }}><b>{t(`recipes.part.${key}`)}</b><span className="display">{lek(value)}</span></div>)}</div>
              <div className="list-row"><span>{t('recipes.marginNet')}</span><b className={split.margin < minimum ? 'danger' : ''}>{percent(split.margin, 1)}</b></div>
              <div className="list-row"><span>{t('recipes.limit')}</span><b>{percent(minimum)}</b></div>
              {dearer && <div className="pane" style={{ marginTop: 18, padding: 16 }}><b>{t('recipes.whatIf', { name: text(top!.name) })}</b><div>{t('recipes.whatIfResult', { cost: lek(dearer.cost), margin: percent(dearer.margin, 1) })} {split.margin >= minimum && dearer.margin < minimum && t('recipes.underLimit')}</div></div>}
              {recipe?.note && <p className="muted" style={{ marginTop: 16 }}>{recipe.note}</p>}
            </div>
          )}
        </div>
      ))}
      {tab === 'steps' && <div className="steps">{steps || <span className="muted">{t('recipes.noSteps')}</span>}</div>}
      {tab === 'versions' && versions.map((v) => <div key={v.id} className="list-row"><div><b>{t('recipes.version', { n: v.version })}</b><div className="muted small">{date(v.at, locale, 'short')}{v.by && `, ${v.by}`}</div></div><span>{v.note}</span></div>)}
      {editing && <Editor title={text(product.name)} path={`products/${id}`} recipe={recipe} product={id} onClose={() => setEditing(false)} />}
    </>
  );
}

interface Draft { key: string; quantity: string }

/** Sasitë shkruhen në g, ml ose copë. Ruajtja krijon gjithmonë një version të ri. */
function Editor({ title, path, recipe, product, simple, onClose }: { title: string; path: string; recipe?: Recipe; product?: number; simple?: 'REMOVE' | true; onClose: () => void }) {
  const { t, text } = useApp();
  const { api } = useSession();
  const client = useQueryClient();
  const ingredients = useQuery({ queryKey: ['ingredients'], queryFn: () => api.get<Ingredient[]>('/api/ingredients') }).data ?? [];
  const products = useQuery({ queryKey: ['recipes'], queryFn: () => api.get<ProductCost[]>('/api/recipes'), enabled: !simple }).data ?? [];
  const [lines, setLines] = useState<Draft[]>(() => (recipe?.lines ?? []).map((l) => ({ key: l.ingredientId ? `i${l.ingredientId}` : `p${l.componentId}`, quantity: String(l.quantity).replace('.', ',') })));
  const [portion, setPortion] = useState(String(Math.round((recipe?.portion ?? 1) * 100)));
  const [steps, setSteps] = useState<Partial<Text>>(recipe?.steps ?? {});
  const [note, setNote] = useState('');
  const { locale } = useApp();
  const body = (): { portion: number; lines: RecipeLine[]; steps?: Partial<Text>; note?: string } => ({
    portion: Number(portion) / 100, note: note.trim() || undefined, steps: Object.values(steps).some(Boolean) ? steps : undefined,
    lines: lines.map((l) => ({ [l.key.startsWith('i') ? 'ingredientId' : 'componentId']: Number(l.key.slice(1)), quantity: simple === 'REMOVE' ? 1 : parseAmount(l.quantity)! })),
  });
  const save = useMutation({ mutationFn: () => api.put(`/api/recipes/${path}`, body()), onSuccess: () => { void client.invalidateQueries({ queryKey: ['recipes'] }); void client.invalidateQueries({ queryKey: ['recipe-options'] }); onClose(); } });
  const valid = lines.every((l) => l.key && (simple === 'REMOVE' || (parseAmount(l.quantity) ?? 0) > 0)) && new Set(lines.map((l) => l.key)).size === lines.length && Number(portion) >= 10;
  const change = (i: number, patch: Partial<Draft>) => setLines(lines.map((l, j) => (i === j ? { ...l, ...patch } : l)));
  const unit = (key: string) => { const i = ingredients.find((x) => `i${x.id}` === key); return i ? t(`unit.${i.unit === 'G' ? 'g' : i.unit === 'ML' ? 'ml' : 'pcs'}`) : '×'; };
  return (
    <Dialog side width={560} label={title} onClose={onClose}>
      <DialogHead title={title} onClose={onClose} />
      <form className="col g16" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        {simple === 'REMOVE' && <p>{t('recipes.removeHint')}</p>}
        <div className="col g8">{lines.map((l, i) => (
          <div key={i} className="line-edit">
            <select className="input" required aria-label={t('recipes.ingredient')} value={l.key} onChange={(e) => change(i, { key: e.target.value })}><option value="">{t('recipes.choose')}</option>
              <optgroup label={t('recipes.ingredients')}>{ingredients.filter((x) => x.active || `i${x.id}` === l.key).map((x) => <option key={x.id} value={`i${x.id}`}>{text(x.name)}</option>)}</optgroup>
              {!simple && <optgroup label={t('recipes.products')}>{products.filter((p) => p.productId !== product).map((p) => <option key={p.productId} value={`p${p.productId}`}>{text(p.name)}</option>)}</optgroup>}
            </select>
            {simple !== 'REMOVE' && <><Input required inputMode="decimal" aria-label={t('recipes.quantity')} value={l.quantity} onChange={(e) => change(i, { quantity: e.target.value })} /><span className="muted">{unit(l.key)}</span></>}
            <Button kind="quiet" icon="x" aria-label={t('recipes.removeLine')} onClick={() => setLines(lines.filter((_, j) => j !== i))} />
          </div>))}
          <Button icon="plus" onClick={() => setLines([...lines, { key: '', quantity: '' }])}>{t('recipes.addLine')}</Button></div>
        {!simple && <Field label={t('recipes.portion')}><Input required inputMode="numeric" value={portion} onChange={(e) => setPortion(e.target.value.replace(/\D/g, '').slice(0, 3))} /></Field>}
        {!simple && <Field label={t('recipes.steps')}><textarea className="input" rows={5} maxLength={4000} value={steps[locale] ?? ''} placeholder={text(steps)} onChange={(e) => setSteps({ ...steps, [locale]: e.target.value })} /></Field>}
        <Field label={t('recipes.why')}><Input maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <p className="muted small">{t('recipes.versionHint')}</p>
        <ErrorNotice error={save.error} />
        <Button type="submit" kind="strong" big disabled={!valid} busy={save.isPending}>{t('common.save')}</Button>
      </form>
    </Dialog>
  );
}

function Options() {
  const { t, text } = useApp();
  const { api, can } = useSession();
  const amount = useAmount();
  const [editing, setEditing] = useState<OptionRecipe | null>(null);
  const { data, error, refetch } = useQuery({ queryKey: ['recipe-options'], queryFn: () => api.get<OptionRecipe[]>('/api/recipes/options') });
  const ingredients = useQuery({ queryKey: ['ingredients'], queryFn: () => api.get<Ingredient[]>('/api/ingredients') }).data ?? [];
  const of = (id?: number) => ingredients.find((i) => i.id === id);
  if (!data) return error ? <ErrorNotice error={error} onRetry={refetch} /> : <p className="muted">{t('common.loading')}</p>;
  return (
    <>
      <p style={{ marginBottom: 14, maxWidth: 680 }}>{t('recipes.optionsHint')}</p>
      {[...new Set(data.map((o) => o.group))].map((group) => (
        <section key={group} className="section" style={{ marginTop: 20 }}><h2>{group}</h2>
          {data.filter((o) => o.group === group).map((o) => (
            <div key={o.optionId} className="list-row"><div><b>{text(o.name)}</b><div className="muted small">{o.recipe ? o.recipe.lines.map((l) => { const i = of(l.ingredientId); return i && (o.kind === 'REMOVE' ? t('recipes.takesOff', { name: text(i.name) }) : `${text(i.name)} ${amount(l.quantity, i.unit)}`); }).join(', ') : t('recipes.missing')}</div></div>
              <div className="row g12"><b>{o.cost !== undefined && lek(o.cost)}</b>{can('EDIT_CATALOG') && <Button icon="edit" aria-label={`${t('common.edit')}: ${text(o.name)}`} onClick={() => setEditing(o)} />}</div></div>
          ))}
        </section>))}
      {editing && <Editor title={text(editing.name)} path={`options/${editing.optionId}`} recipe={editing.recipe} simple={editing.kind === 'REMOVE' ? 'REMOVE' : true} onClose={() => setEditing(null)} />}
    </>
  );
}

function Ingredients() {
  const { t, text } = useApp();
  const { api, can } = useSession();
  const amount = useAmount();
  const [editing, setEditing] = useState<Ingredient | 'new' | null>(null);
  const { data, error, refetch } = useQuery({ queryKey: ['ingredients'], queryFn: () => api.get<Ingredient[]>('/api/ingredients') });
  const edit = can('EDIT_CATALOG');
  if (!data) return error ? <ErrorNotice error={error} onRetry={refetch} /> : <p className="muted">{t('common.loading')}</p>;
  return (
    <>
      <div className="row between g12 wrap" style={{ marginBottom: 14 }}><p>{t('recipes.costHint')}</p>{edit && <Button kind="accent" icon="plus" onClick={() => setEditing('new')}>{t('recipes.addIngredient')}</Button>}</div>
      <div className="scroll-x"><table className="table"><thead><tr><th>{t('recipes.ingredient')}</th><th className="right">{t('recipes.costPer')}</th><th className="right">{t('recipes.lastPrice')}</th><th className="right hide-phone">{t('recipes.pack')}</th><th className="hide-phone">{t('recipes.counted')}</th></tr></thead>
        <tbody>{data.map((i) => {
          const up = i.cost && i.lastPrice ? i.lastPrice / i.cost - 1 : 0;
          return <tr key={i.id} className={edit ? 'click' : ''} tabIndex={edit ? 0 : undefined} onClick={edit ? () => setEditing(i) : undefined} onKeyDown={edit ? (e) => { if (e.key === 'Enter') setEditing(i); } : undefined}>
            <td className={i.active ? 'bold' : 'muted struck'}>{text(i.name)}</td><td className="right">{i.cost === undefined ? <Tag>{t('recipes.missing')}</Tag> : <><b>{lek(i.cost)}</b> <span className="muted">/ {t(`unit.${bigUnit(i.unit)}`)}</span></>}</td>
            <td className={`right ${up > 0.1 ? 'danger bold' : 'muted'}`}>{i.lastPrice !== undefined && lek(i.lastPrice)}{Math.abs(up) >= 0.01 && ` (${up > 0 ? '+' : ''}${percent(up)})`}</td><td className="right hide-phone">{amount(i.pack, i.unit)}</td><td className="hide-phone">{t(i.daily ? 'recipes.daily' : 'recipes.weekly')}</td></tr>;
        })}</tbody></table></div>
      {editing && <IngredientForm ingredient={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function IngredientForm({ ingredient, onClose }: { ingredient: Ingredient | null; onClose: () => void }) {
  const { t } = useApp();
  const { api } = useSession();
  const client = useQueryClient();
  const [name, setName] = useState<Partial<Text>>(ingredient?.name ?? {});
  const [unit, setUnit] = useState<Unit>(ingredient?.unit ?? 'G');
  const [pack, setPack] = useState(ingredient ? String(ingredient.pack / perUnit(ingredient.unit)).replace('.', ',') : '1');
  const [cost, setCost] = useState(ingredient?.cost === undefined ? '' : String(ingredient.cost).replace('.', ','));
  const [daily, setDaily] = useState(ingredient?.daily ?? true);
  const [active, setActive] = useState(ingredient?.active ?? true);
  const body = () => ({ name: Object.fromEntries(Object.entries(name).filter(([, v]) => v?.trim())), unit, pack: parseAmount(pack)! * perUnit(unit), daily, active, cost: cost.trim() ? parseAmount(cost) : undefined });
  const save = useMutation({ mutationFn: () => (ingredient ? api.put(`/api/ingredients/${ingredient.id}`, body()) : api.post('/api/ingredients', body())), onSuccess: () => { void client.invalidateQueries({ queryKey: ['ingredients'] }); void client.invalidateQueries({ queryKey: ['recipes'] }); onClose(); } });
  const u = t(`unit.${bigUnit(unit)}`);
  const valid = !!name.sq?.trim() && (parseAmount(pack) ?? 0) > 0 && (!cost.trim() || parseAmount(cost) !== null);
  return (
    <Dialog side width={480} label={t('recipes.ingredient')} onClose={onClose}>
      <DialogHead title={ingredient?.name.sq ?? t('recipes.addIngredient')} onClose={onClose} />
      <form className="col g16" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        {(['sq', 'en', 'it'] as const).map((l) => <Field key={l} label={`${t('common.name')}, ${l}`}><Input required={l === 'sq'} maxLength={80} value={name[l] ?? ''} onChange={(e) => setName({ ...name, [l]: e.target.value })} /></Field>)}
        {!ingredient && <div className="seg">{(['G', 'ML', 'PCS'] as const).map((x) => <button key={x} type="button" className="option" aria-pressed={unit === x} onClick={() => setUnit(x)}>{t(`unit.${bigUnit(x)}`)}</button>)}</div>}
        <Field label={t('recipes.costField', { unit: u })}><Input inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} /></Field>
        {ingredient?.lastPrice !== undefined && ingredient.lastPrice !== ingredient.cost && <Button onClick={() => setCost(String(ingredient.lastPrice).replace('.', ','))}>{t('recipes.useLast', { price: lek(ingredient.lastPrice) })}</Button>}
        <Field label={t('recipes.packField', { unit: u })}><Input required inputMode="decimal" value={pack} onChange={(e) => setPack(e.target.value)} /></Field>
        <div className="row between"><span className="bold">{t('recipes.dailyField')}</span><Switch label={t('recipes.dailyField')} on={daily} onChange={setDaily} /></div>
        {ingredient && <div className="row between"><span className="bold">{t('recipes.inUse')}</span><Switch label={t('recipes.inUse')} on={active} onChange={setActive} /></div>}
        <p className="muted small"><Icon name="clock" size={16} /> {t('recipes.costKept')}</p>
        <ErrorNotice error={save.error} /><Button type="submit" kind="strong" big disabled={!valid} busy={save.isPending}>{t('common.save')}</Button>
      </form>
    </Dialog>
  );
}
