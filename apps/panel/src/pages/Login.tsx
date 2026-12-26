import { useState, type FormEvent } from 'react';
import { LANGUAGES } from '@ft/shared';
import { Button, ErrorNotice, Field, Food, Input, Logo, useApp } from '@ft/ui';
import { useSession } from '../session';

export function Login() {
  const { t, locale, setLocale } = useApp();
  const { signIn } = useSession();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try { await signIn(username, password); } catch (e) { setError(e); setBusy(false); }
  };
  return (
    <div className="login">
      <div className="login-brand"><Logo size={64} /><Food art="zidane" width={520} height={312} /><div className="bold">{t('app.panel')}</div></div>
      <form onSubmit={submit}>
        <h1>{t('login.title')}</h1>
        <Field label={t('login.username')}><Input autoFocus autoComplete="username" autoCapitalize="none" required value={username} onChange={(e) => setUsername(e.target.value)} /></Field>
        <Field label={t('login.password')}><Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <ErrorNotice error={error} />
        <Button type="submit" kind="strong" big busy={busy}>{t('login.submit')}</Button>
        <p className="muted small">{t('login.help')}</p>
        <div className="seg">{Object.entries(LANGUAGES).map(([code, l]) => <button key={code} type="button" className="option" aria-pressed={locale === code} onClick={() => setLocale(code)}>{l.name}</button>)}</div>
      </form>
    </div>
  );
}
