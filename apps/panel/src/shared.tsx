import { useSearchParams } from 'react-router-dom';
import { amount, query, type Unit } from '@ft/shared';
import { Button, useApp } from '@ft/ui';
import { useBranches, useSession } from './session';

/** Filtrat rrinë te adresa, që një pamje të mund të ruhet ose të dërgohet si lidhje. */
export function useParam(key: string, fallback = ''): [string, (value: string) => void] {
  const [params, setParams] = useSearchParams();
  return [params.get(key) ?? fallback, (value) => setParams((p) => { if (value && value !== fallback) p.set(key, value); else p.delete(key); return p; }, { replace: true })];
}

export function BranchSelect({ value, onChange, all }: { value: string; onChange: (value: string) => void; all?: boolean }) {
  const { t } = useApp();
  const branches = useBranches();
  if (branches.length < 2) return null;
  return <select className="input" aria-label={t('common.branch')} value={value} onChange={(e) => onChange(e.target.value)}>{all && <option value="">{t('common.allBranches')}</option>}{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>;
}

export function Chips<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (value: T) => void }) {
  return <>{options.map(([key, label]) => <button key={key} type="button" className="chip" aria-pressed={value === key} onClick={() => onChange(key)}>{label}</button>)}</>;
}

/** "2,5 kg" në gjuhën e zgjedhur. */
export function useAmount(): (value: number, unit: Unit) => string {
  const { t } = useApp();
  return (value, unit) => { const a = amount(value, unit); return `${a.text}\u00a0${t(`unit.${a.unit}`)}`; };
}

export function DialogHead({ title, onClose }: { title: string; onClose: () => void }) {
  const { t } = useApp();
  return <div className="row between" style={{ marginBottom: 16 }}><h2>{title}</h2><Button kind="quiet" icon="x" aria-label={t('common.close')} onClick={onClose} /></div>;
}

/** Skedarët e mbrojtur merren me token, ndaj një lidhje e zakonshme nuk mjafton. */
export function useDownload() {
  const { api } = useSession();
  return {
    open: async (path: string) => { const url = URL.createObjectURL(await api.file(path)); window.open(url, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(url), 60_000); },
    save: async (path: string, params: Record<string, string>, name: string) => {
      const url = URL.createObjectURL(await api.file(path + query(params)));
      const link = Object.assign(document.createElement('a'), { href: url, download: name });
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    },
  };
}
