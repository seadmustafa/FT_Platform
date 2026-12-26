import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams, Route, Routes } from 'react-router-dom';
import { date, lek, time, type ChatMessage, type Conversation, type ConversationDetail, type WhatsAppStatus } from '@ft/shared';
import { Button, ErrorNotice, Icon, Tag, useApp } from '@ft/ui';
import { useBranches, useSession } from '../session';
import { AcceptReject, statusKind } from './OrderDrawer';

const waits = (c: Conversation) => c.mode === 'HUMAN' && c.unread > 0;

function useConversations() {
  const { api } = useSession();
  return useQuery({ queryKey: ['wa', 'list'], queryFn: () => api.get<Conversation[]>('/api/whatsapp/conversations'), refetchInterval: 5_000 });
}

/** Sa biseda presin një person, te menuja. */
export function WaitingChats() {
  const n = (useConversations().data ?? []).filter(waits).length;
  return n > 0 ? <span className="badge">{n}</span> : null;
}

export function WhatsApp() {
  return <Routes><Route index element={<Inbox />} /><Route path=":id" element={<Inbox />} /></Routes>;
}

function Inbox() {
  const { t } = useApp();
  const { api } = useSession();
  const branches = useBranches();
  const navigate = useNavigate();
  const id = Number(useParams().id) || null;
  const list = useConversations();
  const status = useQuery({ queryKey: ['wa', 'status'], queryFn: () => api.get<WhatsAppStatus>('/api/whatsapp/status'), staleTime: Infinity }).data;
  const attempt = useMutation({
    mutationFn: () => api.post<{ conversationId: number }>('/api/whatsapp/simulator', { phone: `+3556800${String(Date.now()).slice(-5)}`, name: t('wa.testCustomer'), text: t('wa.tryExample') }),
    onSuccess: (r) => { void list.refetch(); navigate(`/whatsapp/${r.conversationId}`); },
  });
  return (
    <>
      <div className="page-head"><h1>WhatsApp</h1>{status?.simulator && <Button kind="accent" icon="plus" busy={attempt.isPending} onClick={() => attempt.mutate()}>{t('wa.tryIt')}</Button>}</div>
      {status && !status.connected && <div className="notice" style={{ marginBottom: 16 }}>{t('wa.notConnected')} {!status.ai && status.simulator && t('wa.rulesOnly')}</div>}
      <ErrorNotice error={list.error ?? attempt.error} onRetry={list.refetch} />
      <div className={`inbox ${id ? 'has-open' : ''}`}>
        <div className="inbox-list">
          {list.data?.map((c) => (
            <button key={c.id} type="button" className="inbox-row" aria-current={c.id === id} onClick={() => navigate(`/whatsapp/${c.id}`)}>
              <span className="row between g8"><b>{c.name || c.phone}</b><span className="small muted">{time(c.lastMessageAt)}</span></span>
              <span className="inbox-last">{c.lastMessage?.replaceAll('*', '')}</span>
              <span className="row g8 wrap">{c.mode === 'HUMAN' && <Tag kind={waits(c) ? 'danger' : undefined}>{c.handoffReason ? t(`wa.reason.${c.handoffReason}`) : c.assignedTo}</Tag>}{branches.length > 1 && c.branchId && <span className="small muted">{branches.find((b) => b.id === c.branchId)?.name}</span>}</span>
            </button>
          ))}
          {list.data?.length === 0 && <p className="muted" style={{ padding: 16 }}>{t('wa.empty')}</p>}
        </div>
        {id ? <Chat key={id} id={id} simulator={status?.simulator ?? false} /> : <p className="muted chat-none">{t('wa.pick')}</p>}
      </div>
    </>
  );
}

function Chat({ id, simulator }: { id: number; simulator: boolean }) {
  const { t, text, locale } = useApp();
  const { api } = useSession();
  const client = useQueryClient();
  const navigate = useNavigate();
  const [draft, setDraft] = useState('');
  const [asCustomer, setAsCustomer] = useState(true);
  const { data, error, refetch } = useQuery({ queryKey: ['wa', id], queryFn: () => api.get<ConversationDetail>(`/api/whatsapp/conversations/${id}`), refetchInterval: 1_500 });
  const refresh = () => client.invalidateQueries({ queryKey: ['wa'] });
  const isTest = simulator && (data?.conversation.phone.startsWith('+3556800') ?? false);
  const customer = isTest && asCustomer;
  const send = useMutation({
    mutationFn: (m: { text: string; buttonId?: string }) => customer
      ? api.post('/api/whatsapp/simulator', { phone: data!.conversation.phone, name: data!.conversation.name, ...m })
      : api.post(`/api/whatsapp/conversations/${id}/reply`, { text: m.text }),
    onSuccess: () => { setDraft(''); void refresh(); },
  });
  const mode = useMutation({ mutationFn: (next: Conversation['mode']) => api.put(`/api/whatsapp/conversations/${id}/mode`, { mode: next }), onSuccess: refresh });
  const unread = data?.conversation.unread ?? 0;
  useEffect(() => { if (unread > 0) void api.post(`/api/whatsapp/conversations/${id}/read`).then(() => client.invalidateQueries({ queryKey: ['wa', 'list'] })); }, [unread, id, api, client]);
  if (!data) return <div className="chat"><ErrorNotice error={error} onRetry={refetch} /></div>;
  const { conversation: c, messages, orders } = data;
  const canWrite = customer || data.windowOpen;
  const submit = () => { if (draft.trim() && canWrite) send.mutate({ text: draft.trim() }); };
  return (
    <section className="chat" aria-label={c.name || c.phone}>
      <header className="chat-head">
        <div><button type="button" className="only-phone link" onClick={() => navigate('/whatsapp')}>{t('wa.back')}</button><h2>{c.name || c.phone}</h2><a href={`tel:${c.phone}`} className="small muted">{c.phone}</a></div>
        {c.mode === 'BOT' ? <Button busy={mode.isPending} onClick={() => mode.mutate('HUMAN')}>{t('wa.takeOver')}</Button> : <Button busy={mode.isPending} onClick={() => mode.mutate('BOT')}>{t('wa.giveBack')}</Button>}
      </header>
      <div className={`chat-state ${c.mode === 'HUMAN' && !c.assignedTo ? 'alert' : ''}`}>
        {c.mode === 'BOT' ? t('wa.botActive') : <>{c.handoffReason && <b>{t(`wa.reason.${c.handoffReason}`)}. </b>}{c.assignedTo ? t('wa.humanActive', { name: c.assignedTo }) : t('wa.nobody')}</>}
      </div>
      <div className="chat-log"><div role="log">
        {messages.map((m, i) => <Bubble key={m.id} message={m} day={i === 0 || date(m.at, locale) !== date(messages[i - 1]!.at, locale) ? date(m.at, locale) : null} onButton={customer && i === messages.length - 1 && !send.isPending ? (b) => send.mutate({ text: b.title, buttonId: b.id }) : undefined} />)}
      </div></div>
      {orders.filter((o) => ['PENDING', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY'].includes(o.status)).map((o) => (
        <div key={o.id} className="chat-order"><div className="row between g8"><span><b className="num">{o.number}</b> {o.lines.map((l) => `${l.quantity} × ${text(l.name)}`).join(', ')}, <b>{lek(o.total)}</b></span><Tag kind={statusKind(o.status)}>{t(`status.${o.status}`)}</Tag></div>{o.status === 'PENDING' && <AcceptReject order={o} />}</div>
      ))}
      <form className="chat-write" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        {isTest && <div className="seg">{[true, false].map((v) => <button key={String(v)} type="button" className="option" aria-pressed={asCustomer === v} onClick={() => setAsCustomer(v)}>{t(v ? 'wa.asCustomer' : 'wa.asStaff')}</button>)}</div>}
        {!canWrite && <p className="small">{t('wa.windowClosed')}</p>}
        <ErrorNotice error={send.error ?? mode.error} />
        <div className="row g8"><textarea className="input grow" rows={1} maxLength={1000} disabled={!canWrite} placeholder={t(customer ? 'wa.asCustomer' : 'wa.write')} aria-label={t(customer ? 'wa.asCustomer' : 'wa.write')} value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } }} /><Button type="submit" kind="strong" busy={send.isPending} disabled={!draft.trim() || !canWrite}>{t('wa.send')}</Button></div>
      </form>
    </section>
  );
}

/** WhatsApp e shkruan tekstin e trashë mes yjeve. */
const rich = (body: string) => body.split(/\*([^*\n]+)\*/).map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part));

function Bubble({ message: m, day, onButton }: { message: ChatMessage; day: string | null; onButton?: (b: { id: string; title: string }) => void }) {
  const { t } = useApp();
  const mine = m.author !== 'CUSTOMER';
  return (
    <>
      {day && <div className="chat-day">{day}</div>}
      <div className={`bubble ${mine ? 'ours' : ''}`}>
        {mine && <div className="small bold">{m.author === 'BOT' ? t('wa.bot') : m.staff}</div>}
        <div className="bubble-text">{rich(m.body)}</div>
        <div className="small bubble-time">{m.state === 'FAILED' ? <><Icon name="warn" size={14} /> {t('wa.notSent')}</> : time(m.at)}</div>
        {m.buttons.length > 0 && <div className="bubble-buttons">{m.buttons.map((b) => (onButton ? <button key={b.id} type="button" onClick={() => onButton(b)}>{b.title}</button> : <span key={b.id}>{b.title}</span>))}</div>}
      </div>
    </>
  );
}
