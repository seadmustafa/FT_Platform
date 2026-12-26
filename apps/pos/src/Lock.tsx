import { useEffect, useState } from 'react';
import { date, time, type DeviceInfo } from '@ft/shared';
import { ErrorNotice, Logo, useApp } from '@ft/ui';

/** Kush po punon? Emri, pastaj PIN-i. */
export function Lock({ info, unlock, note }: { info: DeviceInfo; unlock: (staffId: number, pin: string) => Promise<void>; note?: React.ReactNode }) {
  const { t, locale } = useApp();
  const [person, setPerson] = useState<DeviceInfo['staff'][number] | null>(info.staff.length === 1 ? info.staff[0]! : null);
  const [pin, setPin] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const now = useNow(10_000);
  const submit = async (value: string) => {
    if (!person || value.length < 4) return;
    setBusy(true);
    try { await unlock(person.id, value); } catch (e) { setError(e); setPin(''); setBusy(false); }
  };
  const press = (key: string) => {
    if (busy) return;
    setError(null);
    if (key === '⌫') return setPin((old) => old.slice(0, -1));
    if (key === 'OK') return void submit(pin);
    // PIN-i ka 4 deri në 6 shifra, ndaj mbaron me OK: një provë e parakohshme do të numërohej si gabim.
    setPin((old) => (old + key).slice(0, 6));
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (/^\d$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('⌫'); else if (e.key === 'Enter') press('OK'); };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  });
  return (
    <main className="lock">
      <section className="lock-people">
        <Logo size={50} />
        <h1>{t('pos.who')}</h1>
        <div className="lock-grid">{info.staff.map((p) => <button key={p.id} type="button" className="person" aria-pressed={person?.id === p.id} onClick={() => { setPerson(p); setPin(''); setError(null); }}><b>{p.displayName}</b><span>{t(`role.${p.role}`)}</span></button>)}</div>
        {info.staff.length === 0 && <p>{t('pos.noStaff')}</p>}
        <p className="lock-foot">{info.branch.name}, {info.device.name.toLowerCase()}<br />{date(now.toISOString(), locale, 'full')}, {time(now.toISOString())}</p>
      </section>
      <section className="lock-pin">
        <h2>{person ? t('cancel.pin', { name: person.displayName }) : t('pos.pickName')}</h2>
        <div className="dots" aria-label={t('pos.digits', { n: pin.length })}>{[0, 1, 2, 3, ...(pin.length > 4 ? [4, 5] : [])].map((i) => <i key={i} data-on={i < pin.length} />)}</div>
        <Pad onKey={press} last="OK" disabled={!person || busy} />
        <ErrorNotice error={error} />
        {note}
      </section>
    </main>
  );
}

export function Pad({ onKey, last, disabled }: { onKey: (key: string) => void; last: 'OK' | '00'; disabled?: boolean }) {
  const { t } = useApp();
  return <div className="pad">{['1', '2', '3', '4', '5', '6', '7', '8', '9', last === 'OK' ? '⌫' : '00', '0', last === 'OK' ? 'OK' : '⌫'].map((k) => <button key={k} type="button" disabled={disabled} aria-label={k === '⌫' ? t('pos.erase') : undefined} onClick={() => onKey(k)}>{k}</button>)}</div>;
}

export function useNow(every: number): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const timer = setInterval(() => setNow(new Date()), every); return () => clearInterval(timer); }, [every]);
  return now;
}
