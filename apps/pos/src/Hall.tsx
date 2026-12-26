import { useEffect, useRef, useState } from 'react';
import { createApi, type DeviceInfo, type HallScreen } from '@ft/shared';
import { Button, Dialog, Food, Icon, Logo, useApp } from '@ft/ui';
import { API_URL } from './session';
import { Caller, PHRASE, saveVoiceSettings, VOICES, voiceSettings, type Voice } from './voice';

/** Ekrani i sallës. Shfaq vetëm numra, dhe i thërret kur bëhen gati. */
export function Hall({ token, info }: { token: string; info: DeviceInfo }) {
  const { t } = useApp();
  const [screen, setScreen] = useState<HallScreen | null>(null);
  const [offline, setOffline] = useState(false);
  const [started, setStarted] = useState(false);
  const [editing, setEditing] = useState(false);
  const [voice, setVoice] = useState(voiceSettings);
  const [calling, setCalling] = useState<number | null>(null);
  const caller = useRef(new Caller());
  const called = useRef<Map<number, { at: string; last: number }> | null>(null);
  const settings = useRef(voice);
  settings.current = voice;

  useEffect(() => {
    const api = createApi({ baseUrl: API_URL, token: () => null, headers: { 'X-Device': token } });
    const load = () => api.get<HallScreen>('/api/public/device/hall').then((s) => { setScreen(s); setOffline(false); }).catch(() => setOffline(true));
    void load();
    const timer = setInterval(load, 2_000);
    return () => clearInterval(timer);
  }, [token]);

  useEffect(() => {
    if (!screen || !started) return;
    const now = Date.now();
    const first = called.current === null;
    const known = called.current ?? new Map<number, { at: string; last: number }>();
    for (const { number, calledAt } of [...screen.ready].reverse()) {
      const before = known.get(number);
      const repeat = settings.current.repeatMinutes > 0 && before && now - before.last > settings.current.repeatMinutes * 60_000;
      // Kur ekrani sapo hapet, numrat që presin prej kohësh nuk thirren të gjithë bashkë.
      const fresh = before ? before.at !== calledAt : !first || now - new Date(calledAt).getTime() < 60_000;
      if (fresh || repeat) {
        void caller.current.call(number, settings.current);
        setCalling(number);
      }
      known.set(number, { at: calledAt, last: fresh || repeat || !before ? now : before.last });
    }
    for (const number of known.keys()) if (!screen.ready.some((r) => r.number === number)) known.delete(number);
    called.current = known;
  }, [screen, started]);

  const newest = screen?.ready.find((r) => r.number === calling) ?? screen?.ready[0];
  const others = screen?.ready.filter((r) => r.number !== newest?.number) ?? [];
  const change = (next: typeof voice) => { saveVoiceSettings(next); setVoice(next); void caller.current.start(next.languages); };
  if (!started) {
    return <main className="hall-start"><Logo size={80} /><p>{info.branch.name}</p><Button kind="strong" big icon="snd" onClick={() => { void caller.current.start(voice.languages); setStarted(true); }}>{t('hall.start')}</Button><Button kind="quiet" icon="gear" onClick={() => setEditing(true)}>{t('hall.voice')}</Button>{editing && <VoiceDialog value={voice} onChange={change} onTest={() => void caller.current.start(voice.languages).then(() => caller.current.call(42, voice))} onClose={() => setEditing(false)} />}</main>;
  }
  return (
    <main className="hall">
      <section className="hall-ready">
        <h1>{t('hall.ready')}</h1>
        {newest ? <div key={`${newest.number}-${newest.calledAt}`} className="hall-big">{newest.number}</div> : <div className="hall-none"><Food art="classic" width={420} /></div>}
        <div className="hall-row">{others.map((r) => <span key={r.number}>{r.number}</span>)}</div>
        <p>{voice.languages.filter((l) => l === 'sq' || l === 'en' || l === 'it').map((l) => ({ sq: 'Trego numrin te banaku', en: 'Show your number at the counter', it: 'Mostra il numero al banco' })[l as 'sq' | 'en' | 'it']).join('  ·  ')}</p>
      </section>
      <section className="hall-cooking">
        <h2>{t('hall.preparing')}</h2>
        <div>{screen?.preparing.map((n) => <span key={n}>{n}</span>)}</div>
        {screen?.averageMinutes ? <p>{t('hall.average')}<b>{t('orders.minutes', { n: screen.averageMinutes })}</b></p> : null}
        {offline && <p className="row g8"><Icon name="off" />{t('kitchen.offline')}</p>}
        <button type="button" className="hall-gear" aria-label={t('hall.voice')} onClick={() => setEditing(true)}><Icon name="gear" size={26} /></button>
      </section>
      {editing && <VoiceDialog value={voice} onChange={change} onTest={() => void caller.current.call(42, voice)} onClose={() => setEditing(false)} />}
    </main>
  );
}

function VoiceDialog({ value, onChange, onTest, onClose }: { value: ReturnType<typeof voiceSettings>; onChange: (v: ReturnType<typeof voiceSettings>) => void; onTest: () => void; onClose: () => void }) {
  const { t } = useApp();
  const toggle = (l: Voice) => onChange({ ...value, languages: value.languages.includes(l) ? value.languages.filter((x) => x !== l) : [...value.languages, l] });
  return (
    <Dialog label={t('hall.voice')} onClose={onClose}>
      <div className="col g16">
        <div className="row between"><h2>{t('hall.voice')}</h2><Button kind="quiet" icon="x" aria-label={t('common.close')} onClick={onClose} /></div>
        <p>{t('hall.voiceHint')}</p>
        <div className="col g8">{(Object.keys(VOICES) as Voice[]).map((l) => { const place = value.languages.indexOf(l); return <button key={l} type="button" className="option" aria-pressed={place >= 0} onClick={() => toggle(l)}><span><b lang={l}>{VOICES[l]}</b> <span className="muted" lang={l}>{PHRASE[l](42)}</span></span>{place >= 0 && <b>{place + 1}</b>}</button>; })}</div>
        <label className="field"><span>{t('hall.volume')}</span><input type="range" min={0.1} max={1} step={0.1} value={value.volume} onChange={(e) => onChange({ ...value, volume: Number(e.target.value) })} /></label>
        <label className="field"><span>{t('hall.repeat')}</span><select className="input" value={value.repeatMinutes} onChange={(e) => onChange({ ...value, repeatMinutes: Number(e.target.value) })}><option value={0}>{t('hall.never')}</option>{[2, 3, 5].map((m) => <option key={m} value={m}>{t('orders.minutes', { n: m })}</option>)}</select></label>
        <Button kind="accent" big icon="snd" onClick={onTest}>{t('hall.test')}</Button>
      </div>
    </Dialog>
  );
}
