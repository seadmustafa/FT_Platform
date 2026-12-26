import { useMutation, useQuery } from '@tanstack/react-query';
import { date, lek, number, percent, query, type MessageKey, type Period, type Report } from '@ft/shared';
import { Button, ErrorNotice, Tag, useApp } from '@ft/ui';
import { useSession } from '../session';
import { BranchSelect, useDownload, useParam } from '../shared';
import { PeriodPicker } from './Money';

const change = (now: number, before: number) => (before ? now / before - 1 : null);
const signed = (value: number, digits = 1) => { const v = Math.round(value * 100 * 10 ** digits) / 10 ** digits / 100 || 0; return `${v > 0 ? '+' : ''}${percent(v, digits)}`; };

/** Titulli është përfundimi, jo emri i grafikut. */
export function conclusion(r: Report): { key: MessageKey; vars: Record<string, string>; day?: string } {
  const best = [...r.days].sort((a, b) => b.revenue - a.revenue)[0];
  if (!r.revenue || !best) return { key: 'reports.noSales', vars: {} };
  if (r.period === 'WEEK' && !r.running) return { key: 'reports.bestDay', vars: { share: percent(best.revenue / r.revenue) }, day: best.day };
  const diff = change(r.revenue, r.previousRevenue);
  if (diff === null) return { key: 'reports.soFar', vars: { total: lek(r.revenue) } };
  return Math.abs(diff) < 0.005 ? { key: 'reports.same', vars: {} } : { key: diff > 0 ? 'reports.up' : 'reports.down', vars: { percent: percent(Math.abs(diff), 1) } };
}

export function Reports() {
  const { t, text, locale } = useApp();
  const { api } = useSession();
  const { save } = useDownload();
  const [branch, setBranch] = useParam('branch');
  const [period, setPeriod] = useParam('period', 'WEEK');
  const [day, setDay] = useParam('day');
  const path = query({ period, day, branchId: branch });
  const { data, error, refetch } = useQuery({ queryKey: ['report', path], queryFn: () => api.get<Report>(`/api/reports/period${path}`), placeholderData: (old) => old });
  const comment = useQuery({ queryKey: ['comment', path, locale], enabled: data?.period === 'WEEK' && !data.running, staleTime: Infinity, queryFn: () => api.get<{ text?: string }>(`/api/reports/comment${query({ day: data!.from, branchId: branch, locale })}`) });
  const minimum = (useQuery({ queryKey: ['settings'], queryFn: () => api.get<Record<string, unknown>>('/api/settings'), staleTime: 60_000 }).data?.['margin.minimum'] as number | undefined ?? 55) / 100;
  const excel = useMutation({ mutationFn: () => save('/api/reports/excel', { period, day, branchId: branch, locale }, `french-tacos-${data!.from}.xlsx`) });
  if (!data) return error ? <ErrorNotice error={error} onRetry={refetch} /> : <p className="muted">{t('common.loading')}</p>;
  const title = conclusion(data);
  const top = Math.max(1, ...data.days.flatMap((d) => [d.revenue, d.previous]));
  const diff = change(data.revenue, data.previousRevenue);
  const products = data.products.slice(0, 12);
  const margins = data.products.filter((p) => p.cost !== undefined && p.net > 0).map((p) => ({ ...p, margin: 1 - p.cost! / p.net }));
  const weakest = margins.slice(0, 10).sort((a, b) => a.margin - b.margin)[0];
  const done = data.days.filter((d) => d.revenue > 0);
  const slowest = [...done].sort((a, b) => a.revenue - b.revenue)[0];
  const mover = [...data.branches].filter((b) => b.previous > 0).sort((a, b) => a.revenue / a.previous - b.revenue / b.previous)[0];
  const month = data.days.length > 7;
  return (
    <>
      <div className="page-head"><h1>{t('nav.reports')}</h1><div className="filters"><BranchSelect all value={branch} onChange={setBranch} /><Button icon="doc" busy={excel.isPending} onClick={() => excel.mutate()}>Excel</Button></div></div>
      <PeriodPicker period={period as Period} setPeriod={setPeriod} day={day} setDay={setDay} from={data.from} />
      <ErrorNotice error={excel.error} />
      <div className="split" style={{ marginTop: 22 }}>
        <div>
          <h2 className="conclusion">{t(title.key, { ...title.vars, ...(title.day ? { day: subject(date(title.day, locale, 'weekday')) } : {}) })}</h2>
          {data.days.length > 1 && <>
            <div className="row g24 wrap" style={{ margin: '12px 0 8px' }}><span className="row g8"><i className="key main" />{t('reports.this')}</span><span className="row g8"><i className="key ink" />{t('reports.before')}</span>{!month && <span className="muted">{t('reports.thousands')}</span>}</div>
            <div className={`pairs ${month ? 'month' : ''}`} role="img" aria-label={data.days.map((d) => `${date(d.day, locale)}: ${lek(d.revenue)}`).join(', ')}>
              {data.days.map((d) => <div key={d.day} title={`${date(d.day, locale)}: ${lek(d.revenue)} (${lek(d.previous)})`}><div className="bars"><div>{!month && d.revenue > 0 && <b className="small">{number(d.revenue / 1000)}</b>}<i className="main" style={{ height: `${(d.revenue / top) * 100}%` }} /></div><div><i className="ink" style={{ height: `${(d.previous / top) * 100}%` }} /></div></div><span>{month ? Number(d.day.slice(8)) : capital(date(d.day, locale, 'weekday').replace(/^e /, '')).slice(0, 3)}</span></div>)}
            </div></>}
          <div className="scroll-x section"><table className="table"><thead><tr><th>{t('reports.best')}</th><th className="right">{t('reports.pieces')}</th><th className="right hide-phone">{t('reports.vsBefore')}</th><th className="right">{t('today.revenue')}</th><th className="right">{t('recipes.margin')}</th></tr></thead>
            <tbody>{products.map((p) => { const m = p.cost !== undefined && p.net > 0 ? 1 - p.cost / p.net : null; const c = change(p.pieces, p.previousPieces); return <tr key={p.productId}><td className="bold">{text(p.name)}</td><td className="right">{number(p.pieces)}</td><td className="right muted hide-phone">{c !== null && signed(c, 0)}</td><td className="right bold">{lek(p.revenue)}</td><td className={`right ${m !== null && m < minimum ? 'danger bold' : ''}`}>{m === null ? <Tag>{t('recipes.missing')}</Tag> : percent(m)}</td></tr>; })}</tbody></table></div>
        </div>
        <div>
          <div>{t('reports.total')}</div><div className="display" style={{ fontSize: 42, margin: '6px 0' }}>{lek(data.revenue)}</div>
          <div>{diff !== null && t(data.running ? 'reports.vsSamePart' : 'reports.vsWhole', { change: signed(diff) })}</div>
          <div className="section">
            <div className="list-row"><span>{t('today.orders')}</span><b>{number(data.orders)}</b></div>
            <div className="list-row"><span>{t('today.average')}</span><b>{lek(data.orders ? data.revenue / data.orders : 0)}</b></div>
            <div className="list-row"><span>{t('today.cancellations')}</span><b>{number(data.cancellations)}, {lek(data.cancelled)}</b></div>
            {data.discounts > 0 && <div className="list-row"><span>{t('reports.discounts')}</span><b>{lek(data.discounts)}</b></div>}
          </div>
          {data.branches.length > 1 && <section className="section"><h2>{t('nav.branches')}</h2>{data.branches.map((b) => { const c = change(b.revenue, b.previous); return <div key={b.branchId} className="list-row"><span>{b.name}</span><span className="right"><b>{lek(b.revenue)}</b>{c !== null && <div className="small muted">{signed(c)}</div>}</span></div>; })}</section>}
          {data.revenue > 0 && <section className="section"><h2>{t('reports.discuss')}</h2>
            {comment.data?.text ? <p style={{ whiteSpace: 'pre-line' }}>{comment.data.text}</p> : <div className="col g12">
              {weakest && weakest.margin < minimum && <p>{t('reports.weakMargin', { name: text(weakest.name), margin: percent(weakest.margin), limit: percent(minimum) })}</p>}
              {slowest && done.length > 5 && <p>{t('reports.slowDay', { day: subject(date(slowest.day, locale, month ? 'full' : 'weekday')) })}</p>}
              {mover && mover.revenue < mover.previous * 0.95 && <p>{t('reports.fallingBranch', { name: mover.name, percent: percent(1 - mover.revenue / mover.previous) })}</p>}
              {!(weakest && weakest.margin < minimum) && done.length <= 5 && <p className="muted">{t('reports.nothingYet')}</p>}
            </div>}
            <p className="muted small" style={{ marginTop: 14 }}>{t(comment.data?.text ? 'reports.byAi' : 'reports.byRules')}</p></section>}
        </div>
      </div>
    </>
  );
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Kur dita është kryefjala, shqipja e do të shquar: "E shtuna solli", jo "E shtunë solli". */
const DEFINITE: Record<string, string> = { 'e hënë': 'E hëna', 'e martë': 'E marta', 'e mërkurë': 'E mërkura', 'e enjte': 'E enjtja', 'e premte': 'E premtja', 'e shtunë': 'E shtuna', 'e diel': 'E diela' };
const subject = (day: string) => capital(day.replace(/^e \p{L}+/u, (d) => DEFINITE[d] ?? d));
