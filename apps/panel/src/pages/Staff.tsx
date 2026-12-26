import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Permission, Person, Role } from '@ft/shared';
import { Button, Dialog, ErrorNotice, Field, Icon, Input, Switch, Tag, useApp } from '@ft/ui';
import { useBranches, useSession } from '../session';

const ROLES: Role[] = ['CASHIER', 'KITCHEN', 'MANAGER', 'OWNER', 'HQ', 'COURIER'];

export function Staff() {
  const { t } = useApp();
  const { api } = useSession();
  const branches = useBranches();
  const [editing, setEditing] = useState<Person | 'new' | null>(null);
  const people = useQuery({ queryKey: ['staff'], queryFn: () => api.get<Person[]>('/api/staff') });
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => api.get<Record<Role, Permission[]>>('/api/staff/roles'), staleTime: Infinity }).data;
  const permissions = roles ? [...new Set(ROLES.flatMap((r) => roles[r]))] : [];
  return (
    <>
      <div className="page-head"><h1>{t('staff.title')}</h1><Button kind="strong" icon="plus" onClick={() => setEditing('new')}>{t('staff.add')}</Button></div>
      <ErrorNotice error={people.error} onRetry={people.refetch} />
      <div className="people">
        {people.data?.map((p) => (
          <button key={p.id} type="button" className="list-row" onClick={() => setEditing(p)}>
            <div style={{ opacity: p.active ? 1 : 0.55 }}><div className="bold">{p.displayName}</div><div className="muted small">{p.active ? p.role === 'HQ' || p.role === 'COURIER' ? t('common.allBranches') : p.branchIds.map((id) => branches.find((b) => b.id === id)?.name).join(', ') : t('staff.inactive')}</div></div>
            <span className="row g8">{!p.hasPin && p.active && <span className="muted small">{t('staff.noPin')}</span>}<Tag kind={p.role === 'HQ' ? 'strong' : ''}>{t(`role.${p.role}`)}</Tag></span>
          </button>
        ))}
      </div>
      <section className="section"><h2>{t('staff.roles')}</h2>
        <div className="scroll-x"><table className="table">
          <thead><tr><th>{t('staff.can')}</th>{ROLES.map((r) => <th key={r}>{t(`role.${r}`)}</th>)}</tr></thead>
          <tbody>
            {permissions.map((p) => <tr key={p}><td>{t(`permission.${p}`)}</td>{ROLES.map((r) => <td key={r}>{roles![r].includes(p) && <><Icon name="ok" /><span style={{ position: 'absolute', clip: 'rect(0 0 0 0)' }}>{t('common.yes')}</span></>}</td>)}</tr>)}
            <tr className="bad"><td className="bold">{t('permission.DELETE_HISTORY')}</td><td colSpan={5} className="bold">{t('permission.nobody')}</td></tr>
          </tbody></table></div>
        <p className="muted" style={{ marginTop: 12 }}>{t('staff.ownerNote')}</p>
      </section>
      {editing && <PersonForm person={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function PersonForm({ person, onClose }: { person: Person | null; onClose: () => void }) {
  const { t } = useApp();
  const { api } = useSession();
  const client = useQueryClient();
  const branches = useBranches();
  const [form, setForm] = useState({ displayName: person?.displayName ?? '', username: person?.username ?? '', role: person?.role ?? ('CASHIER' as Role), branchIds: person?.branchIds ?? [], active: person?.active ?? true, password: '', pin: '' });
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm({ ...form, [key]: value });
  const save = useMutation({
    mutationFn: () => { const body = { ...form, password: form.password || undefined, pin: form.pin || undefined }; return person ? api.put(`/api/staff/${person.id}`, body) : api.post('/api/staff', body); },
    onSuccess: () => { void client.invalidateQueries({ queryKey: ['staff'] }); onClose(); },
  });
  return (
    <Dialog side width={480} label={t('staff.add')} onClose={onClose}>
      <form className="col g16" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <h2>{person?.displayName ?? t('staff.add')}</h2>
        <Field label={t('common.name')}><Input required maxLength={80} value={form.displayName} onChange={(e) => set('displayName', e.target.value)} /></Field>
        <Field label={t('login.username')}><Input required pattern="[a-z0-9._\-]{3,40}" autoCapitalize="none" value={form.username} onChange={(e) => set('username', e.target.value.toLowerCase())} /></Field>
        <div className="field" role="group" aria-label={t('staff.role')}><span>{t('staff.role')}</span><div className="check-grid">{ROLES.map((r) => <button key={r} type="button" className="option" aria-pressed={form.role === r} onClick={() => set('role', r)}>{t(`role.${r}`)}</button>)}</div></div>
        {form.role === 'COURIER' && <p className="muted">{t('staff.courierHint')}</p>}
        {form.role !== 'HQ' && form.role !== 'COURIER' && <div className="field" role="group" aria-label={t('staff.branches')}><span>{t('staff.branches')}</span><div className="check-grid">{branches.map((b) => <button key={b.id} type="button" className="option" aria-pressed={form.branchIds.includes(b.id)} onClick={() => set('branchIds', form.branchIds.includes(b.id) ? form.branchIds.filter((x) => x !== b.id) : [...form.branchIds, b.id])}>{b.name}</button>)}</div></div>}
        <Field label={person ? t('staff.newPassword') : t('login.password')}><Input type="password" autoComplete="new-password" minLength={8} maxLength={72} value={form.password} onChange={(e) => set('password', e.target.value)} /></Field>
        <Field label={person ? t('staff.newPin') : 'PIN'}><Input type="password" inputMode="numeric" autoComplete="off" pattern="\d{4,6}" maxLength={6} value={form.pin} onChange={(e) => set('pin', e.target.value.replace(/\D/g, ''))} /></Field>
        {person && <div className="row between"><span className="bold">{t('staff.active')}</span><Switch label={t('staff.active')} on={form.active} onChange={(v) => set('active', v)} /></div>}
        <ErrorNotice error={save.error} />
        <div className="row g8"><Button type="submit" kind="strong" big className="grow" busy={save.isPending}>{t('common.save')}</Button><Button big onClick={onClose}>{t('common.cancel')}</Button></div>
      </form>
    </Dialog>
  );
}
