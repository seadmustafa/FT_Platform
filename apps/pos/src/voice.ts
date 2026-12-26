/** Gjuhët e thirrjes. Regjistrimet krijohen nga tools/voice/generate.py dhe luhen nga pajisja, ndaj punojnë pa internet. */
export const VOICES = { sq: 'Shqip', en: 'English', it: 'Italiano', tr: 'Türkçe', el: 'Ελληνικά', ar: 'العربية' } as const;
export type Voice = keyof typeof VOICES;
export const PHRASE: Record<Voice, (n: number) => string> = {
  sq: (n) => `Porosia ${n} është gati`, en: (n) => `Order ${n} is ready`, it: (n) => `L'ordine ${n} è pronto`, tr: (n) => `${n} numaralı sipariş hazır`, el: (n) => `Η παραγγελία ${n} είναι έτοιμη`, ar: (n) => `الطلب رقم ${n} جاهز`,
};
export interface VoiceSettings { languages: Voice[]; volume: number; repeatMinutes: number }
const KEY = 'ft.voice';
export const voiceSettings = (): VoiceSettings => ({ languages: ['sq', 'en'], volume: 0.9, repeatMinutes: 3, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') });
export const saveVoiceSettings = (value: VoiceSettings) => localStorage.setItem(KEY, JSON.stringify(value));

export class Caller {
  private context: AudioContext | null = null;
  private clips = new Map<Voice, Promise<{ audio: AudioBuffer; at: [number, number][] }>>();
  private queue: Promise<void> = Promise.resolve();

  /** Shfletuesi lejon zë vetëm pas një prekjeje, prandaj ekrani niset me një buton. */
  async start(languages: Voice[]) {
    this.context ??= new AudioContext();
    await this.context.resume();
    await Promise.all(languages.map((l) => this.load(l)));
  }

  private load(voice: Voice) {
    let clip = this.clips.get(voice);
    if (!clip) {
      const url = (type: string) => `${import.meta.env.BASE_URL}voices/${voice}.${type}`;
      clip = Promise.all([fetch(url('mp3')).then((r) => r.arrayBuffer()).then((b) => this.context!.decodeAudioData(b)), fetch(url('json')).then((r) => r.json())]).then(([audio, at]) => ({ audio, at }));
      clip.catch(() => this.clips.delete(voice));
      this.clips.set(voice, clip);
    }
    return clip;
  }

  /** Thirrjet dalin njëra pas tjetrës, kurrë njëra mbi tjetrën. */
  call(number: number, { languages, volume }: VoiceSettings): Promise<void> {
    this.queue = this.queue.then(async () => {
      if (!this.context) return;
      const gain = this.context.createGain();
      gain.gain.value = volume;
      gain.connect(this.context.destination);
      let at = this.context.currentTime + 0.05;
      for (const [i, hz] of [660, 880].entries()) {
        const bell = this.context.createOscillator();
        const fade = this.context.createGain();
        bell.frequency.value = hz;
        fade.gain.setValueAtTime(0.5, at + i * 0.18);
        fade.gain.exponentialRampToValueAtTime(0.001, at + i * 0.18 + 0.7);
        bell.connect(fade).connect(gain);
        bell.start(at + i * 0.18);
        bell.stop(at + i * 0.18 + 0.7);
      }
      at += 0.9;
      for (const language of languages) {
        const clip = await this.load(language).catch(() => null);
        const [offset, length] = clip?.at[number - 1] ?? [0, 0];
        if (!clip || !length) continue;
        const source = this.context.createBufferSource();
        source.buffer = clip.audio;
        source.connect(gain);
        at = Math.max(at, this.context.currentTime);
        source.start(at, offset, length);
        at += length + 0.25;
      }
      await new Promise((ok) => setTimeout(ok, (at - this.context!.currentTime) * 1000));
    }).catch(() => {});
    return this.queue;
  }
}

let bells: AudioContext | undefined;
/** Dy goditje kur vjen një porosi e re. Pa prekje të parë shfletuesi e mban në heshtje, dhe kjo nuk e ndal punën. */
export function ding(): void {
  bells ??= new AudioContext();
  const context = bells;
  void context.resume().then(() => {
    for (const [i, hz] of [784, 1047].entries()) {
      const bell = context.createOscillator();
      const fade = context.createGain();
      const at = context.currentTime + i * 0.16;
      bell.frequency.value = hz;
      fade.gain.setValueAtTime(0.35, at);
      fade.gain.exponentialRampToValueAtTime(0.001, at + 0.6);
      bell.connect(fade).connect(context.destination);
      bell.start(at);
      bell.stop(at + 0.6);
    }
  }).catch(() => {});
}
