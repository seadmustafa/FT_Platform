import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { decimal, lek, number, phone, query, time, type BoardCourier, type CashHandover, type DeliveryBoard, type DeliveryLeg, type WaitingDelivery } from '@ft/shared';
import { Button, Dialog, ErrorNotice, Field, Input, ReceiveCash, useApp } from '@ft/ui';
import { useSession } from '../session';
import { BranchSelect, DialogHead, useDownload, useParam } from '../shared';

const BEFORE = 45 * 60_000;
const AFTER = 45 * 60_000;

type Open = { at: 'assign'; order: WaitingDelivery } | { at: 'receive'; cash: CashHandover } | { at: 'finish'; courier: BoardCourier } | null;

/** Koha, jo harta: përgjegjësi do të dijë kush lirohet kur, dhe cila porosi pret. */
export function Deliveries() {
  const { t } = useApp();
  const { api } = useSession();
  const navigate = useNavigate();
  const client = useQueryClient();
  const download = useDownload();
  const [branch, setBranch] = useParam('branch');
  const [open, setOpen] = useState<Open>(null);
  const { data: board, error, refetch } = useQuery({ queryKey: ['deliveries', branch], queryFn: () => api.get<DeliveryBoard>(`/api/deliveries${query({ branchId: branch })}`), refetchInterval: 4_000, placeholderData: (old) => old });
  const refresh = () => client.invalidateQueries({ queryKey: ['deliveries'] });
  const assign = useMutation({ mutationFn: ({ order, courier }: { order: string; courier: number }) => api.post(`/api/deliveries/${order}/assign`, { courierId: courier }), onSuccess: () => setOpen(null), onSettled: refresh });
  const again = useMutation({ mutationFn: (id: string) => api.post(`/api/deliveries/${id}/again`), onSettled: refresh });
  if (!board) return error ? <ErrorNotice error={error} onRetry={refetch} /> : <p className="muted">{t('common.loading')}</p>;
  const pending = board.handovers.filter((h) => !h.receivedAt);
  return (
    <>
      <div className="page-head"><h1>{t('dispatch.title')}</h1><div className="filters"><BranchSelect value={branch} onChange={setBranch} all /></div></div>
      {board.pickupOnly && <p className="notice pink" role="status">{t('dispatch.pickupOnly')}</p>}
      <ErrorNotice error={assign.error ?? again.error} />
      <div className="split dispatch">
        <div>
          {board.couriers.length === 0 ? <p className="muted">{t('dispatch.noCouriers')}</p> : <Timeline board={board} onFinish={(courier) => setOpen({ at: 'finish', courier })} />}
          <dl className="dispatch-stats">
            {([['minutes', board.averageMinutes], ['delivered', board.delivered], ['returned', board.returnedToday], ['now', board.minutesNow]] as const).map(([key, v]) => <div key={key}><dd className="display">{v === undefined ? '–' : number(v)}</dd><dt>{t(`dispatch.stat.${key}`)}</dt></div>)}
          </dl>
        </div>
        <aside className="col g24">
          {pending.length > 0 && <section><h2>{t('dispatch.handovers')}</h2>{pending.map((h) => <div key={h.id} className="list-row"><div><b>{t('dispatch.handoverFrom', { name: h.courier, amount: lek(h.amount) })}</b><div className="small muted">{h.branch}, {time(h.at)}</div></div><Button kind="accent" onClick={() => setOpen({ at: 'receive', cash: h })}>{t('dispatch.receive')}</Button></div>)}</section>}
          {board.returned.length > 0 && <section><h2>{t('dispatch.returned')}</h2>{board.returned.map((r) => (
            <div key={r.orderId} className="wait-row"><div className="row between"><span className="display">{r.number}</span><div className="right"><b>{r.branch}</b><div className="small muted">{t('dispatch.returnedBy', { name: r.courier, time: time(r.at) })}</div></div></div>
              <div>{r.street}{r.phone && <>, <a href={`tel:${r.phone}`}>{phone(r.phone)}</a></>}</div>
              <div className="row g8 wrap"><Button kind="accent" busy={again.isPending && again.variables === r.orderId} onClick={() => again.mutate(r.orderId)}>{t('dispatch.again')}</Button><Button onClick={() => navigate(`/orders?order=${r.orderId}`)}>{t('dispatch.cancel')}</Button>{r.photo && <Button kind="quiet" onClick={() => void download.open(`/api/deliveries/${r.orderId}/photo`)}>{t('dispatch.photo')}</Button>}</div></div>))}</section>}
          <section><h2>{t('dispatch.waiting')}</h2>
            {board.waiting.length === 0 && <p className="muted">{t('dispatch.waitingNone')}</p>}
            {board.waiting.map((w) => {
              const later = new Date(w.offerFrom) > new Date(board.now);
              return (
                <div key={w.orderId} className="wait-row">
                  <div className="row between"><span className="display">{w.number}</span><div className="right"><b>{w.branch}</b><div className="small muted">{w.ready ? t('courier.pickup.ready') : t('courier.pickup.cooking', { time: time(w.readyAt) })}</div></div></div>
                  <div>{w.street}{w.km !== undefined && <span className="muted">, {decimal(w.km)} km</span>}</div>
                  <div className="row between wrap g8"><span className={w.proposal || later ? '' : 'danger'}>{later ? t('dispatch.later', { time: time(w.offerFrom) }) : w.offeredTo ? t('dispatch.asking', { name: w.offeredTo }) : w.proposal ? (w.proposal.minutes ? t('dispatch.proposal', w.proposal) : t('dispatch.proposalHere', w.proposal)) : t('dispatch.noProposal')}</span>
                    <div className="row g8">{w.proposal && <Button kind="accent" busy={assign.isPending && assign.variables.order === w.orderId} onClick={() => assign.mutate({ order: w.orderId, courier: w.proposal!.courierId })}>{t('dispatch.assign', { name: w.proposal.name })}</Button>}<Button kind={w.proposal ? 'quiet' : undefined} disabled={!board.couriers.length} onClick={() => setOpen({ at: 'assign', order: w })}>{t('dispatch.assignOther')}</Button></div></div>
                </div>
              );
            })}
          </section>
        </aside>
      </div>
      {open?.at === 'assign' && <Dialog label={t('dispatch.assignTitle', { number: open.order.number })} onClose={() => setOpen(null)}>
        <DialogHead title={t('dispatch.assignTitle', { number: open.order.number })} onClose={() => setOpen(null)} />
        <div className="col g8">{board.couriers.map((c) => { const has = c.legs.filter((l) => !l.doneAt).length; return <button key={c.id} type="button" className="option" disabled={assign.isPending} onClick={() => assign.mutate({ order: open.order.orderId, courier: c.id })}><b>{c.name}</b><span className="muted">{has ? t('dispatch.jobs', { count: has }) : t(c.available ? 'dispatch.free' : 'dispatch.break')}</span></button>; })}</div>
      </Dialog>}
      {open?.at === 'receive' && <ReceiveCash cash={open.cash} onClose={() => { setOpen(null); void refresh(); }} />}
      {open?.at === 'finish' && <FinishFor courier={open.courier} onClose={() => { setOpen(null); void refresh(); }} />}
    </>
  );
}

function Timeline({ board, onFinish }: { board: DeliveryBoard; onFinish: (courier: BoardCourier) => void }) {
  const { t } = useApp();
  const now = new Date(board.now).getTime();
  const x = (at: string | number) => Math.min(100, Math.max(0, ((new Date(at).getTime() - now + BEFORE) / (BEFORE + AFTER)) * 100));
  const step = 15 * 60_000;
  const marks = Array.from({ length: 7 }, (_, i) => (Math.ceil((now - BEFORE) / step) + i) * step).filter((m) => x(m) < 96);
  return (
    <section className="timeline" aria-label={t('dispatch.couriers')}>
      <div className="timeline-head"><b>{t('dispatch.couriers')}</b><div className="timeline-track small muted">{marks.map((m) => <span key={m} style={{ left: `${x(m)}%` }}>{time(new Date(m).toISOString())}</span>)}</div></div>
      {board.couriers.map((c) => {
        const open = c.legs.filter((l) => !l.doneAt);
        return (
          <div key={c.id} className="timeline-row">
            <div><div className="bold who">{c.name}</div><Doing courier={c} legs={open} now={board.now} /><div className="small">{t('dispatch.cash', { amount: lek(c.cash) })}</div></div>
            <div className="timeline-track">
              <i className="now" style={{ left: `${x(now)}%` }} />
              {lanes(c.legs.filter((l) => !l.doneAt || new Date(l.doneAt).getTime() > now - BEFORE), now).map(({ leg, lane, of }, i) => <Leg key={leg.orderId ?? i} leg={leg} x={x} now={now} rows={{ top: `${(lane / of) * 100}%`, height: `calc(${100 / of}% - ${of > 1 ? 2 : 0}px)` }} />)}
            </div>
            <Button kind="quiet" icon="out" aria-label={t('dispatch.finishFor', { name: c.name })} title={t('dispatch.finishFor', { name: c.name })} onClick={() => onFinish(c)} />
          </div>
        );
      })}
      <div className="legend">{(['wait', 'road', 'planned', 'now'] as const).map((k) => <span key={k} className="row g8 small"><i className={k} />{t(`dispatch.legend.${k}`)}</span>)}</div>
    </section>
  );
}

const legEnd = (leg: DeliveryLeg, now: number) => Math.max(new Date(leg.doneAt ?? leg.dueAt ?? now).getTime(), leg.doneAt ? 0 : now);

/** Porositë që motoristi i mban njëkohësisht rrinë njëra mbi tjetrën, që asnjë numër të mos mbulohet. */
function lanes(legs: DeliveryLeg[], now: number) {
  const placed: { leg: DeliveryLeg; lane: number; of: number }[] = [];
  let group: typeof placed = [];
  let ends: number[] = [];
  for (const leg of [...legs].sort((a, b) => a.assignedAt.localeCompare(b.assignedAt))) {
    const start = new Date(leg.assignedAt).getTime();
    if (ends.every((end) => end <= start)) { group = []; ends = []; }
    const free = ends.findIndex((end) => end <= start);
    const lane = free < 0 ? ends.length : free;
    ends[lane] = legEnd(leg, now);
    group.push({ leg, lane, of: 1 });
    placed.push(group.at(-1)!);
    for (const p of group) p.of = ends.length;
  }
  return placed;
}

function Leg({ leg, x, now, rows }: { leg: DeliveryLeg; x: (at: string | number) => number; now: number; rows: { top: string; height: string } }) {
  const { t } = useApp();
  const name = leg.number === undefined ? t('dispatch.otherBranch') : String(leg.number);
  const title = [name, leg.branch, leg.street].filter(Boolean).join(', ');
  const end = legEnd(leg, now);
  const left = leg.leftAt ?? now;
  const span = (kind: string, from: string | number, to: string | number, text?: string) => {
    const width = x(to) - x(from);
    return width > 0.4 && <span className={`leg ${kind}`} style={{ left: `${x(from)}%`, width: `${width}%`, ...rows }} title={title}>{text && width > 4 ? text : ''}</span>;
  };
  return <>{span('wait', leg.assignedAt, left, leg.leftAt ? undefined : leg.number?.toString())}{span(leg.leftAt ? 'road' : 'planned', left, end, leg.number?.toString())}</>;
}

function Doing({ courier, legs, now }: { courier: BoardCourier; legs: DeliveryLeg[]; now: string }) {
  const { t } = useApp();
  const problem = legs.find((l) => l.noAnswerAt && l.state === 'ON_THE_WAY');
  const road = legs.filter((l) => l.leftAt);
  if (problem) return <div className="small bold danger">{problem.number === undefined ? t('dispatch.noAnswerOther') : t('dispatch.noAnswer', { number: problem.number })}</div>;
  if (road.some((l) => l.state === 'RETURNING')) return <div className="small">{t('dispatch.returning')}</div>;
  const due = road.map((l) => l.dueAt ?? '').sort().at(-1);
  if (due) return <div className={`small ${due < now ? 'danger' : 'muted'}`}>{t(due < now ? 'dispatch.roadLate' : 'dispatch.roadDue', { time: time(due) })}</div>;
  if (legs[0]) return <div className="small muted">{t('dispatch.at', { branch: legs[0].branch })}</div>;
  return courier.available ? <div className="small bold free">{t('dispatch.free')}</div> : <div className="small muted">{t('dispatch.break')}</div>;
}

function FinishFor({ courier, onClose }: { courier: BoardCourier; onClose: () => void }) {
  const { t } = useApp();
  const { api } = useSession();
  const [note, setNote] = useState('');
  const save = useMutation({ mutationFn: () => api.post(`/api/deliveries/shifts/${courier.shiftId}/finish`, { note }), onSuccess: onClose });
  return (
    <Dialog label={t('dispatch.finishFor', { name: courier.name })} onClose={onClose}>
      <DialogHead title={t('dispatch.finishFor', { name: courier.name })} onClose={onClose} />
      <form className="col g16" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <p>{t('dispatch.finishHint', { amount: lek(courier.cash) })}</p>
        <Field label={t('dispatch.finishNote')}><Input autoFocus required maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <ErrorNotice error={save.error} />
        <Button type="submit" kind="danger" big busy={save.isPending} disabled={!note.trim()}>{t('courier.money.finish')}</Button>
      </form>
    </Dialog>
  );
}
