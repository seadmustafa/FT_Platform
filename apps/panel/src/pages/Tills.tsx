import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { date, lek, shiftLines, time, type Device, type Shift, type ShiftReport } from '@ft/shared';
import { Button, Dialog, ErrorNotice, Field, Input, Tag, useApp } from '@ft/ui';
import { useBranches, useSession } from '../session';

export function Tills() {
  const { t, locale } = useApp();
  const { api, can } = useSession();
  const branches = useBranches();
  const client = useQueryClient();
  const [removing, setRemoving] = useState<Device | null>(null);
  const [open, setOpen] = useState<Shift | null>(null);
  const manages = can('EDIT_SETTINGS') || can('SET_AVAILABILITY');
  const devices = useQuery({ queryKey: ['devices'], queryFn: () => api.get<Device[]>('/api/devices'), refetchInterval: 30_000, enabled: manages });
  const shifts = useQuery({ queryKey: ['shifts'], queryFn: () => api.get<Shift[]>('/api/shifts'), refetchInterval: 30_000 });
  const remove = useMutation({ mutationFn: (id: number) => api.delete(`/api/devices/${id}`), onSuccess: () => { setRemoving(null); void client.invalidateQueries({ queryKey: ['devices'] }); } });
  const branch = (id: number) => branches.find((b) => b.id === id)?.name ?? '';
  return (
    <>
      <div className="page-head"><h1>{t('nav.tills')}</h1></div>
      <ErrorNotice error={devices.error ?? shifts.error} onRetry={() => { void devices.refetch(); void shifts.refetch(); }} />
      <section>
        <h2>{t('tills.shifts')}</h2>
        <div className="scroll-x"><table className="table">
          <thead><tr><th>{t('orders.time')}</th><th className="hide-phone">{t('common.branch')}</th><th>{t('audit.who')}</th><th className="right hide-phone">{t('shift.expected')}</th><th className="right hide-phone">{t('shift.counted')}</th><th className="right">{t('shift.difference')}</th></tr></thead>
          <tbody>{shifts.data?.map((s) => {
            const gap = (s.counted ?? 0) - (s.expected ?? 0);
            return (
              <tr key={s.id} className={`click ${s.closedAt && gap < 0 && s.explanation ? 'bad' : ''}`} tabIndex={0} onClick={() => setOpen(s)} onKeyDown={(e) => { if (e.key === 'Enter') setOpen(s); }}>
                <td>{date(s.openedAt, locale)}, {time(s.openedAt)}{s.closedAt && ` – ${time(s.closedAt)}`}</td><td className="hide-phone">{branch(s.branchId)}</td><td className="bold">{s.staff}<div className="only-phone small muted">{branch(s.branchId)}</div></td>
                {s.closedAt ? <><td className="right hide-phone">{lek(s.expected ?? 0)}</td><td className="right hide-phone">{lek(s.counted ?? 0)}</td><td className="right bold">{lek(gap)}</td></> : <><td className="hide-phone" /><td className="hide-phone" /><td className="right"><Tag kind="ok">{t('tills.open')}</Tag></td></>}
              </tr>);
          })}</tbody>
        </table></div>
        {shifts.data?.length === 0 && <p className="muted" style={{ padding: '14px 12px' }}>{t('tills.noShifts')}</p>}
      </section>
      {manages && <section className="section">
        <h2>{t('tills.devices')}</h2>
        <p className="muted" style={{ marginBottom: 8 }}>{t('tills.devicesHint')}</p>
        {devices.data?.map((d) => <div key={d.id} className="list-row"><div><b>{branch(d.branchId)}, {d.name.toLowerCase()}</b> {d.series && <Tag>{d.series}</Tag>}<div className="muted small">{t('tills.seen')}: {d.lastSeenAt ? `${date(d.lastSeenAt, locale)}, ${time(d.lastSeenAt)}` : t('tills.never').toLowerCase()}</div></div><Button onClick={() => setRemoving(d)}>{t('tills.remove')}</Button></div>)}
        {devices.data?.length === 0 && <p>{t('tills.noDevices')}</p>}
      </section>}
      {removing && <Dialog label={t('tills.remove')} width={440} onClose={() => setRemoving(null)}><div className="col g16"><p className="bold">{t('tills.removeSure', { name: `${branch(removing.branchId)}, ${removing.name.toLowerCase()}` })}</p><ErrorNotice error={remove.error} /><div className="row g8"><Button kind="danger" className="grow" busy={remove.isPending} onClick={() => remove.mutate(removing.id)}>{t('tills.remove')}</Button><Button onClick={() => setRemoving(null)}>{t('common.back')}</Button></div></div></Dialog>}
      {open && <Report shift={open} device={devices.data?.find((d) => d.id === open.deviceId)} branch={branch(open.branchId)} onClose={() => setOpen(null)} />}
    </>
  );
}

function Report({ shift, device, branch, onClose }: { shift: Shift; device?: Device; branch: string; onClose: () => void }) {
  const { t, locale } = useApp();
  const { api, can } = useSession();
  const client = useQueryClient();
  const [counted, setCounted] = useState('');
  const [explanation, setExplanation] = useState('');
  const close = useMutation({ mutationFn: () => api.post(`/api/shifts/${shift.id}/close`, { counted: Number(counted), explanation }), onSuccess: () => { void client.invalidateQueries({ queryKey: ['shifts'] }); onClose(); } });
  const { data, error } = useQuery({ queryKey: ['shift', shift.id], queryFn: () => api.get<ShiftReport>(`/api/shifts/${shift.id}`) });
  // Numrat që tregojnë sa pritet nuk dalin sa kohë turni është i hapur.
  const lines = data && shiftLines(data, { branch: { name: branch } as never, device: { name: device?.name ?? '' } as never }, locale);
  return (
    <Dialog side width={460} label={t('shift.of', { name: shift.staff })} onClose={onClose}>
      <div className="row between" style={{ marginBottom: 14 }}><h2>{t('shift.of', { name: shift.staff })}</h2><Button kind="quiet" icon="x" aria-label={t('common.close')} onClick={onClose} /></div>
      <ErrorNotice error={error} />
      {lines?.slice(1).filter((l) => shift.closedAt || ![t('shift.expected'), t('shift.counted'), t('shift.difference')].includes(l.left)).map((l, i) => (l.rule ? <hr key={i} className="report-rule" /> : <div key={i} className={`row between g12 report-row ${l.bold ? 'bold' : ''}`}><span>{l.left}</span><span className="right">{l.right}</span></div>))}
      {!shift.closedAt && can('SET_AVAILABILITY') && (
        <form className="col g12 section" onSubmit={(e) => { e.preventDefault(); close.mutate(); }}>
          <h3>{t('tills.closeTitle')}</h3><p>{t('tills.closeHint')}</p>
          <Field label={t('shift.counted')}><Input required inputMode="numeric" value={counted} onChange={(e) => setCounted(e.target.value.replace(/\D/g, '').slice(0, 7))} /></Field>
          <Field label={t('shift.explanation')}><textarea className="input" required maxLength={300} value={explanation} onChange={(e) => setExplanation(e.target.value)} /></Field>
          <ErrorNotice error={close.error} />
          <Button type="submit" kind="outline-danger" busy={close.isPending} disabled={!counted || !explanation.trim()}>{t('pos.closeShift')}</Button>
        </form>
      )}
    </Dialog>
  );
}
