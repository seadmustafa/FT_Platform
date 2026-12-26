"""Krijon regjistrimet e thirrjes "Porosia 42 është gati" për numrat 1-99, një skedar për gjuhë.

Përdorim: python3 tools/voice/generate.py [kodi i gjuhës ...]
Kërkon espeak-ng dhe ffmpeg. Zëri është sintetik; për zë njeriu zëvendëso <gjuha>.mp3 dhe kohët te <gjuha>.json.
Gjuhë e re: një rresht te PHRASES dhe emri i saj te apps/pos/src/voice.ts.
"""
import array, json, os, subprocess, sys, tempfile, wave

PHRASES = {
    'sq': ('sq', 'Porosia {n}, është gati.'),
    'en': ('en-gb', 'Order {n}, is ready.'),
    'it': ('it', "L'ordine {n}, è pronto."),
    'tr': ('tr', '{n} numaralı sipariş hazır.'),
    'ar': ('ar', 'الطلب رقم {n} جاهز.'),
    'el': ('el', 'Η παραγγελία {n} είναι έτοιμη.'),
}
OUT = os.path.join(os.path.dirname(__file__), '../../apps/pos/public/voices')


def speak(voice, text, path):
    subprocess.run(['espeak-ng', '-v', voice, '-s', '138', '-p', '45', '-g', '2', '-a', '170', '-w', path, text], check=True)
    with wave.open(path) as w:
        return w.getframerate(), array.array('h', w.readframes(w.getnframes()))


def trim(samples, floor=250):
    start = next((i for i, s in enumerate(samples) if abs(s) > floor), 0)
    end = next((i for i in range(len(samples) - 1, 0, -1) if abs(samples[i]) > floor), len(samples))
    return samples[max(0, start - 400):end + 1200]


for code in sys.argv[1:] or PHRASES:
    voice, phrase = PHRASES[code]
    track, clips = array.array('h'), []
    with tempfile.TemporaryDirectory() as tmp:
        for n in range(1, 100):
            rate, samples = speak(voice, phrase.format(n=n), f'{tmp}/n.wav')
            clip = trim(samples)
            clips.append([round(len(track) / rate, 3), round(len(clip) / rate, 3)])
            track += clip + array.array('h', [0] * (rate // 4))
        with wave.open(f'{tmp}/all.wav', 'wb') as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(rate); w.writeframes(track.tobytes())
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', f'{tmp}/all.wav', '-af', 'highpass=f=120,treble=g=3,loudnorm=I=-14:TP=-1', '-ar', '24000', '-b:a', '32k', f'{OUT}/{code}.mp3'], check=True)
    json.dump(clips, open(f'{OUT}/{code}.json', 'w'), separators=(',', ':'))
    print(code, clips[41], round(clips[-1][0]), 's', os.path.getsize(f'{OUT}/{code}.mp3') // 1024, 'KB')
