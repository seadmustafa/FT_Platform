import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { date, decimal, query, type ReviewRow } from '@ft/shared';
import { Button, ErrorNotice, Icon, Tag, useApp } from '@ft/ui';
import { useBranches, useSession } from '../session';

const average = (values: number[]) => (values.length ? decimal(values.reduce((a, b) => a + b, 0) / values.length) : '–');

export function Reviews() {
  const { t } = useApp();
  const { api } = useSession();
  const branches = useBranches();
  const [branch, setBranch] = useState('');
  const [open, setOpen] = useState(false);
  const reviews = useQuery({ queryKey: ['reviews', branch], queryFn: () => api.get<ReviewRow[]>(`/api/crm/reviews${query({ branchId: branch })}`) });
  const all = reviews.data ?? [];
  const shown = open ? all.filter((r) => !r.reply) : all;
  return (
    <>
      <div className="page-head"><h1>{t('crm.reviews')}</h1><div className="filters">
        <button type="button" className="chip" aria-pressed={open} onClick={() => setOpen(!open)}>{t('crm.onlyOpen')}</button>
        {branches.length > 1 && <select className="input" aria-label={t('common.branch')} value={branch} onChange={(e) => setBranch(e.target.value)}><option value="">{t('common.allBranches')}</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>}
      </div></div>
      <ErrorNotice error={reviews.error} onRetry={reviews.refetch} />
      <div className="row g24 wrap" style={{ marginBottom: 12 }}>
        <div><div className="muted small">{t('crm.average')}</div><div className="display" style={{ fontSize: 40 }}>{average(all.map((r) => r.food))}</div></div>
        <div><div className="muted small">{t('crm.averageDelivery')}</div><div className="display" style={{ fontSize: 40 }}>{average(all.flatMap((r) => (r.delivery ? [r.delivery] : [])))}</div></div>
      </div>
      <div style={{ maxWidth: 860 }}>{shown.map((r) => <ReviewItem key={r.orderId} review={r} />)}</div>
      {reviews.isSuccess && shown.length === 0 && <p className="muted" style={{ padding: '26px 0' }}>{t('crm.noReviews')}</p>}
    </>
  );
}

function ReviewItem({ review: r }: { review: ReviewRow }) {
  const { t, locale } = useApp();
  const { api } = useSession();
  const client = useQueryClient();
  const [reply, setReply] = useState<string | null>(null);
  const send = useMutation({ mutationFn: () => api.post(`/api/crm/reviews/${r.orderId}/reply`, { reply }), onSuccess: () => { setReply(null); void client.invalidateQueries({ queryKey: ['reviews'] }); } });
  return (
    <article style={{ padding: '16px 0', borderBottom: '1px solid var(--line)' }} className="col g8">
      <div className="row between wrap g8"><div className="row g8 wrap"><Tag kind={r.food <= 2 ? 'danger' : r.food === 5 ? 'ok' : 'accent'}><Icon name="star" size={15} />{t('c.rateFood')} {r.food}</Tag>{r.delivery && <Tag><Icon name="moto" size={15} />{t('c.rateDelivery')} {r.delivery}</Tag>}{r.tags.map((tag) => <Tag key={tag} kind="danger">{t(`c.tag.${tag}`)}</Tag>)}</div>
        <span className="muted small">{r.branch}, {t('c.activeOrder', { n: r.number })}, {date(r.at, locale)}</span></div>
      <div><span className="bold">{r.customer}</span>{r.comment && <>: “{r.comment}”</>}</div>
      {r.reply && <div className="notice"><div><div className="small muted">{t('crm.repliedBy', { name: r.repliedBy ?? '' })}</div>{r.reply}</div></div>}
      {reply === null ? !r.reply && <div><Button onClick={() => setReply('')}>{t('crm.reply')}</Button></div> : (
        <form className="col g8" onSubmit={(e) => { e.preventDefault(); send.mutate(); }}>
          <textarea autoFocus className="input" required maxLength={500} aria-label={t('crm.reply')} value={reply} onChange={(e) => setReply(e.target.value)} />
          <span className="muted small">{t('crm.replyHint')}</span><ErrorNotice error={send.error} />
          <div className="row g8"><Button type="submit" kind="strong" busy={send.isPending}>{t('c.send')}</Button><Button onClick={() => setReply(null)}>{t('common.cancel')}</Button></div>
        </form>
      )}
    </article>
  );
}
