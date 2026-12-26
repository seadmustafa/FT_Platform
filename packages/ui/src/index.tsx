import './styles.css';
import { useEffect, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';
import { ApiError, errorKey, foodSvg, iconSvg, type IconName } from '@ft/shared';
import { useApp } from './app';

export * from './app';
export * from './menu';

const icons = new Map<IconName, string>();
export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  if (!icons.has(name)) icons.set(name, iconSvg(name));
  return <span className="icon" aria-hidden style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: icons.get(name)! }} />;
}

const arts = new Map<string, string>();
export function Food({ art, width = 100, height }: { art: string; width?: number; height?: number }) {
  if (!arts.has(art)) arts.set(art, foodSvg(art));
  return <span className="food" aria-hidden style={{ width, height: height ?? width * 0.7 }} dangerouslySetInnerHTML={{ __html: arts.get(art)! }} />;
}

export function Logo({ size = 22 }: { size?: number }) {
  return <span className="logo" role="img" aria-label="French Tacos" style={{ fontSize: size }}>{'FRENCH\nTACOS'}</span>;
}

type Kind = 'accent' | 'strong' | 'ok' | 'danger' | 'quiet' | 'outline-danger';
export function Button({ kind, icon, big, full, busy, children, className = '', disabled, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: Kind; icon?: IconName; big?: boolean; full?: boolean; busy?: boolean }) {
  return (
    <button type="button" className={`btn ${kind ?? ''} ${big ? 'big' : ''} ${full ? 'full' : ''} ${children ? '' : 'square'} ${className}`} disabled={disabled || busy} aria-busy={busy || undefined} {...rest}>
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
}

export function Tag({ kind = '', children }: { kind?: 'accent' | 'danger' | 'ok' | 'pink' | 'strong' | ''; children: ReactNode }) {
  return <span className={`tag ${kind}`}>{children}</span>;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>;
}

export function Input({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={`input ${className}`} {...props} />;
}

export function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: (on: boolean) => void; label: string; disabled?: boolean }) {
  return <button type="button" role="switch" className="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}><i /></button>;
}

/** Dritare modale: fokusi hyn brenda, Esc e mbyll, dhe fokusi kthehet te butoni që e hapi. */
export function Dialog({ label, width = 560, side, onClose, children }: { label: string; width?: number; side?: boolean; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
      if (e.key !== 'Tab' || !box.current) return;
      const items = [...box.current.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select,textarea,a[href]')];
      const first = items[0];
      const last = items.at(-1);
      if (e.shiftKey && (document.activeElement === first || document.activeElement === box.current)) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); opener?.focus?.(); };
  }, []);
  return (
    <div className={`overlay ${side ? 'side' : ''}`} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={box} className="dialog" role="dialog" aria-modal aria-label={label} tabIndex={-1} style={{ maxWidth: width, outline: 'none' }}>{children}</div>
    </div>
  );
}

export function ErrorNotice({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useApp();
  if (!error) return null;
  return (
    <div className="notice danger" role="alert">
      <Icon name="warn" /><span className="grow">{t(errorKey(error instanceof ApiError ? error.code : 'unknown'))}</span>
      {onRetry && <Button onClick={onRetry}>{t('common.retry')}</Button>}
    </div>
  );
}
