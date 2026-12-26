import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { date, type Branch, type Hours, type LegalEntity, type MessageKey } from '@ft/shared';
import { Button, Dialog, ErrorNotice, Field, Input, Switch, Tag, useApp } from '@ft/ui';
import { useBranches, useSession } from '../session';

/** 4 janar 2027 është e hënë. */
const weekday = (n: number, locale: string) => date(`2027-01-0${n + 3}`, locale, 'weekday');
const short = (h: Hours) => `${h.opens.slice(0, 5)}–${h.closes.slice(0, 5)}`;

export function Branches() {
  const { t, locale } = useApp();
  const { api } = useSession();
  const branches = useBranches();
  const [editing, setEditing] = useState<Branch | null>(null);
  const [entity, setEntity] = useState<LegalEntity | 'new' | null>(null);
  const entities = useQuery({ queryKey: ['entities'], queryFn: () => api.get<LegalEntity[]>('/api/legal-entities') }).data ?? [];
  const today = ((new Date().getDay() + 6) % 7) + 1;
  return (
    <>
      <div className="page-head"><h1>{t('branches.title')}</h1></div>
      {branches.map((b) => (
        <button key={b.id} type="button" className="list-row" style={{ width: '100%' }} onClick={() => setEditing(b)}>
          <div><div className="bold">{b.name}</div><div className="muted">{b.address || '—'}</div></div>
          <div className="right"><div>{b.hours.filter((h) => h.weekday === today).map(short).join(', ') || t('branches.closed')}</div><div className="small muted">{entities.find((e) => e.id === b.legalEntityId)?.name}</div></div>
        </button>
      ))}
      <div className="split">
        <section><div className="row between" style={{ marginBottom: 8 }}><h2>{t('branches.entities')}</h2><Button icon="plus" onClick={() => setEntity('new')}>{t('branches.addEntity')}</Button></div>
          <p className="muted">{t('branches.entityNote')}</p>
          {entities.map((e) => <button key={e.id} type="button" className="list-row" style={{ width: '100%' }} onClick={() => setEntity(e)}><b>{e.name}</b>{e.nipt ? <span>{e.nipt}</span> : <Tag kind="danger">{t('branches.noNipt')}</Tag>}</button>)}
        </section>
        <Rules />
      </div>
      {editing && <BranchForm key={editing.id} branch={editing} entities={entities} locale={locale} onClose={() => setEditing(null)} />}
      {entity && <EntityForm entity={entity === 'new' ? null : entity} onClose={() => setEntity(null)} />}
    </>
  );
}

function Rules() {
  const { t } = useApp();
  const { api } = useSession();
  const client = useQueryClient();
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => api.get<Record<string, number | boolean>>('/api/settings') });
  const save = useMutation({ mutationFn: ({ key, value }: { key: string; value: number | boolean }) => api.put<Record<string, number | boolean>>(`/api/settings/${key}`, { value }), onSuccess: (data) => client.setQueryData(['settings'], data) });
  return (
    <section className="pane"><h2 style={{ marginBottom: 10 }}>{t('branches.rules')}</h2>
      {Object.entries(settings.data ?? {}).map(([key, value]) => {
        const label = t(`setting.${key}` as MessageKey);
        return (
          <div key={key} className="list-row"><span>{label}</span>
            {typeof value === 'boolean' ? <Switch label={label} on={value} onChange={(v) => save.mutate({ key, value: v })} />
              : <Input key={String(value)} style={{ width: 110, textAlign: 'right' }} aria-label={label} inputMode="numeric" defaultValue={value} onBlur={(e) => { const n = Number(e.target.value); if (e.target.value && Number.isInteger(n) && n >= 0 && n !== value) save.mutate({ key, value: n }); }} />}
          </div>
        );
      })}
      <ErrorNotice error={save.error} />
    </section>
  );
}

function EntityForm({ entity, onClose }: { entity: LegalEntity | null; onClose: () => void }) {
  const { t } = useApp();
  const { api } = useSession();
  const client = useQueryClient();
  const [name, setName] = useState(entity?.name ?? '');
  const [nipt, setNipt] = useState(entity?.nipt ?? '');
  const save = useMutation({
    mutationFn: () => { const body = { name, nipt: nipt || undefined }; return entity ? api.put(`/api/legal-entities/${entity.id}`, body) : api.post('/api/legal-entities', body); },
    onSuccess: () => { void client.invalidateQueries({ queryKey: ['entities'] }); onClose(); },
  });
  return (
    <Dialog label={t('branches.addEntity')} width={440} onClose={onClose}>
      <form className="col g16" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <h2>{entity?.name ?? t('branches.addEntity')}</h2>
        <Field label={t('common.name')}><Input required value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label={t('branches.nipt')}><Input pattern="[A-Z]\d{8}[A-Z]" placeholder="L12345678A" value={nipt} onChange={(e) => setNipt(e.target.value.toUpperCase())} /></Field>
        <ErrorNotice error={save.error} /><Button type="submit" kind="strong" big busy={save.isPending}>{t('common.save')}</Button>
      </form>
    </Dialog>
  );
}

function BranchForm({ branch, entities, locale, onClose }: { branch: Branch; entities: LegalEntity[]; locale: string; onClose: () => void }) {
  const { t } = useApp();
  const { api } = useSession();
  const client = useQueryClient();
  const [form, setForm] = useState(branch);
  const set = <K extends keyof Branch>(key: K, value: Branch[K]) => setForm({ ...form, [key]: value });
  const hour = (i: number, patch: Partial<Hours>) => set('hours', form.hours.map((h, j) => (i === j ? { ...h, ...patch } : h)));
  const save = useMutation({ mutationFn: () => api.put(`/api/branches/${branch.id}`, form), onSuccess: () => { void client.invalidateQueries({ queryKey: ['branches'] }); onClose(); } });
  return (
    <Dialog side width={540} label={branch.name} onClose={onClose}>
      <form className="col g16" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <h2>{branch.name}</h2>
        <Field label={t('common.name')}><Input required value={form.name} onChange={(e) => set('name', e.target.value)} /></Field>
        <Field label={t('common.address')}><Input value={form.address} onChange={(e) => set('address', e.target.value)} /></Field>
        <div className="form-grid"><Field label={t('common.phone')}><Input type="tel" value={form.phone} onChange={(e) => set('phone', e.target.value)} /></Field>
          <Field label={t('branches.entity')}><select className="input" value={form.legalEntityId} onChange={(e) => set('legalEntityId', Number(e.target.value))}>{entities.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></Field></div>
        <div className="row between"><span className="bold">{t('branches.online')}</span><Switch label={t('branches.online')} on={form.onlineOrdering} onChange={(v) => set('onlineOrdering', v)} /></div>
        <div className="field"><span>{t('branches.hours')}</span>
          {form.hours.map((h, i) => (
            <div key={i} className="hour-row"><select className="input" aria-label={t('branches.hours')} value={h.weekday} onChange={(e) => hour(i, { weekday: Number(e.target.value) })}>{[1, 2, 3, 4, 5, 6, 7].map((d) => <option key={d} value={d}>{weekday(d, locale)}</option>)}</select>
              <Input type="time" required value={h.opens.slice(0, 5)} onChange={(e) => hour(i, { opens: e.target.value })} /><Input type="time" required value={h.closes.slice(0, 5)} onChange={(e) => hour(i, { closes: e.target.value })} />
              <Button icon="x" kind="quiet" aria-label={t('common.close')} onClick={() => set('hours', form.hours.filter((_, j) => j !== i))} /></div>
          ))}
          <Button icon="plus" onClick={() => set('hours', [...form.hours, { weekday: 1, opens: '10:00', closes: '00:00' }])}>{t('branches.addHours')}</Button></div>
        <ErrorNotice error={save.error} />
        <div className="row g8"><Button type="submit" kind="strong" big className="grow" busy={save.isPending}>{t('common.save')}</Button><Button big onClick={onClose}>{t('common.cancel')}</Button></div>
      </form>
    </Dialog>
  );
}
