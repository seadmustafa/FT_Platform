import { useState } from 'react';
import { createApi, LANGUAGES, type Branch, type DeviceKind, type Me } from '@ft/shared';
import { Button, ErrorNotice, Field, Icon, Input, Logo, useApp } from '@ft/ui';
import { API_URL } from './session';

const KINDS: { kind: DeviceKind; icon: 'cash' | 'menu' | 'snd' }[] = [{ kind: 'TILL', icon: 'cash' }, { kind: 'KITCHEN', icon: 'menu' }, { kind: 'HALL', icon: 'snd' }];

/** Bëhet një herë për pajisje, nga përgjegjësi. Fjalëkalimi nuk ruhet. */
export function Pair({ onPaired }: { onPaired: (token: string) => void }) {
  const { t, locale, setLocale } = useApp();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [session, setSession] = useState<{ token: string; branches: Branch[] } | null>(null);
  const [branch, setBranch] = useState<number>();
  const [kind, setKind] = useState<DeviceKind>('TILL');
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<void>) => { setBusy(true); setError(null); try { await work(); } catch (e) { setError(e); } finally { setBusy(false); } };
  const signIn = () => run(async () => {
    const { token } = await createApi({ baseUrl: API_URL, token: () => null }).post<{ token: string; user: Me }>('/api/auth/login', { username, password });
    const branches = await createApi({ baseUrl: API_URL, token: () => token }).get<Branch[]>('/api/branches');
    setPassword('');
    setSession({ token, branches });
    setBranch(branches[0]?.id);
  });
  const pair = () => run(async () => {
    const api = createApi({ baseUrl: API_URL, token: () => session!.token });
    const paired = await api.post<{ token: string }>('/api/devices', { branchId: branch, kind, name: t(`device.${kind}`) });
    // Hyrja e përgjegjësit nuk mbetet në pajisje.
    await api.post('/api/auth/logout').catch(() => {});
    onPaired(paired.token);
  });
  return (
    <main className="pair">
      <Logo size={54} />
      <form className="pair-box" onSubmit={(e) => { e.preventDefault(); void (session ? pair() : signIn()); }}>
        <h1>{t('pos.pairTitle')}</h1>
        <p>{t(session ? 'pos.pairPick' : 'pos.pairHint')}</p>
        {session ? (
          <>
            {session.branches.length > 1 && <Field label={t('common.branch')}><select className="input" value={branch} onChange={(e) => setBranch(Number(e.target.value))}>{session.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Field>}
            <div className="col g8">{KINDS.map((k) => <button key={k.kind} type="button" className="option tall" aria-pressed={kind === k.kind} onClick={() => setKind(k.kind)}><span className="row g12"><Icon name={k.icon} size={26} /><span><b>{t(`device.${k.kind}`)}</b><br /><span className="muted">{t(`device.${k.kind}.hint`)}</span></span></span></button>)}</div>
          </>
        ) : (
          <><Field label={t('login.username')}><Input autoComplete="off" autoCapitalize="none" required value={username} onChange={(e) => setUsername(e.target.value)} /></Field>
            <Field label={t('login.password')}><Input type="password" autoComplete="off" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field></>
        )}
        <ErrorNotice error={error} />
        <Button type="submit" kind="accent" big busy={busy}>{t(session ? 'pos.pair' : 'common.next')}</Button>
        <select className="input" aria-label={t('common.language')} value={locale} onChange={(e) => setLocale(e.target.value)}>{Object.entries(LANGUAGES).map(([code, l]) => <option key={code} value={code}>{l.name}</option>)}</select>
      </form>
    </main>
  );
}
