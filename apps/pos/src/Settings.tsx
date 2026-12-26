import { useState } from 'react';
import { LANGUAGES, type PrintLine, type ThemeMode } from '@ft/shared';
import { Button, ErrorNotice, Field, Input, Switch, useApp } from '@ft/ui';
import { canPrintDirectly, printerSettings, printTo, savePrinterSettings } from './printer';
import { useTill } from './session';

const SAMPLE: PrintLine[] = [{ left: 'French Tacos', bold: true, center: true, size: 2 }, { left: '', rule: true }, { left: 'Provë printimi: ë ç Ë Ç', right: '1.290 L' }];

export function Settings() {
  const { t, locale, setLocale, mode, setMode } = useApp();
  const { info } = useTill();
  const [printers, setPrinters] = useState(printerSettings);
  const [error, setError] = useState<unknown>(null);
  const change = (next: Partial<typeof printers>) => { const value = { ...printers, ...next }; setPrinters(value); savePrinterSettings(value); };
  const test = (host: string) => { setError(null); printTo(host, SAMPLE).catch(setError); };
  return (
    <main className="till-page two">
      <section className="col g16">
        <h1>{t('pos.printers')}</h1>
        {!canPrintDirectly() && <p className="notice">{t('pos.browserPrint')}</p>}
        {(['receipt', 'kitchen'] as const).map((p) => <div key={p} className="row g8 end"><div className="grow"><Field label={t(`pos.printer.${p}`)}><Input placeholder="192.168.1.50" inputMode="decimal" disabled={!canPrintDirectly()} value={printers[p]} onChange={(e) => change({ [p]: e.target.value.trim() })} /></Field></div><Button disabled={!canPrintDirectly() || !printers[p]} onClick={() => test(printers[p])}>{t('pos.testPrint')}</Button></div>)}
        <ErrorNotice error={error} />
        {([['auto', 'pos.autoPrint'], ['kitchenAlways', 'pos.kitchenAlways']] as const).map(([k, label]) => <div key={k} className="row between g16"><span>{t(label)}</span><Switch label={t(label)} on={printers[k]} disabled={!canPrintDirectly()} onChange={(on) => change({ [k]: on })} /></div>)}
      </section>
      <aside className="pane">
        <h2>{info!.device.name}</h2>
        <div className="row between"><span>{t('common.branch')}</span><b>{info!.branch.name}</b></div>
        <div className="row between"><span>{t('pos.series')}</span><b>{info!.device.series}</b></div>
        <Field label={t('common.language')}><select className="input" value={locale} onChange={(e) => setLocale(e.target.value)}>{Object.entries(LANGUAGES).map(([code, l]) => <option key={code} value={code}>{l.name}</option>)}</select></Field>
        <Field label={t('common.theme')}><select className="input" value={mode} onChange={(e) => setMode(e.target.value as ThemeMode)}>{(['system', 'light', 'dark'] as const).map((m) => <option key={m} value={m}>{t(`theme.${m}`)}</option>)}</select></Field>
      </aside>
    </main>
  );
}
