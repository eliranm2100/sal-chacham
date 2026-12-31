# קריינות + מוזיקה מקורית (מסונתזת כאן, בלי זכויות של אחרים) → audio.wav ו-timeline.json
# גרסה 2: קול עברי טבעי (he-IL-HilaNeural) במקום הקול הרב-לשוני עם המבטא הזר.
# רק "סוּפֶּר" ו"בַּסַּל" מנוקדות, להגייה בטוחה; השאר עברית רגילה שהקול מכיר.
# הרצה: ~/workspace/tools/video-venv/bin/python audio.py  (צריך edge-tts + numpy)
import asyncio, json, subprocess, os, ssl
import numpy as np, edge_tts
import edge_tts.communicate as _comm
if os.environ.get("SSL_CERT_FILE"):  # סביבה עם פרוקסי HTTPS: התעודה של הפרוקסי
    _comm.SSL_CTX = ssl.create_default_context(cafile=os.environ["SSL_CERT_FILE"])
os.chdir(os.path.dirname(os.path.abspath(__file__)))
SR, VOICE = 44100, "he-IL-HilaNeural"
# [סצנה, טקסט לקריינות, מה שמוצג בכתוביות: אותו מספר מילים]
LINES = [
 ["hook", "רגע! לפני שאתם משלמים בקופה.", "רגע לפני שאתם משלמים בקופה"],
 ["same", "אותו סל. אותם מוצרים בדיוק.", "אותו סל. אותם מוצרים בדיוק."],
 ["p1", "בסוּפֶּר אחד: מאתיים ותשעה שקלים.", "בסופר אחד מאתיים ותשעה שקלים"],
 ["p2", "ובסוּפֶּר אחר? מאתיים ושבעים!", "ובסופר אחר מאתיים ושבעים"],
 ["diff", "יותר משישים שקל הפרש, על קנייה אחת!", "יותר משישים שקל הפרש על קנייה אחת"],
 ["who", "אבל למי יש זמן להשוות מחירים בין שלושים ושתיים רשתות?", "אבל למי יש זמן להשוות מחירים בין שלושים ושתיים רשתות?"],
 ["logo", "בשביל זה יש את זול בַּסַּל.", "בשביל זה יש את זול בסל"],
 ["city", "בוחרים עיר ורדיוס, או לפי המיקום שלכם.", "בוחרים עיר ורדיוס או לפי המיקום שלכם"],
 ["search", "מחפשים מוצר, סורקים ברקוד, או אומרים בקול: חלב, ביצים, לחם.", "מחפשים מוצר סורקים ברקוד או אומרים בקול חלב ביצים לחם"],
 ["add", "מוסיפים לסל, עם הכמויות.", "מוסיפים לסל עם הכמויות"],
 ["cmp", "לוחצים איפה הכי זול לקנות את הסל, ותוך שניות כל הסניפים באזור מדורגים לפי המחיר הכולל.", "לוחצים איפה הכי זול לקנות את הסל ותוך שניות כל הסניפים באזור מדורגים לפי המחיר הכולל"],
 ["receipt", "יש קבלה? צלמו אותה, ותראו כמה הייתם חוסכים בסוּפֶּר אחר.", "יש קבלה צלמו אותה ותראו כמה הייתם חוסכים בסופר אחר"],
 ["deals", "ומבצעים? המציאות הכי גדולות ליד הבית, במקום אחד.", "ומבצעים המציאות הכי גדולות ליד הבית במקום אחד"],
 ["track", "סמנו מוצר למעקב, וכשהמחיר יורד או נכנס מבצע, נודיע לכם.", "סמנו מוצר למעקב וכשהמחיר יורד או נכנס מבצע נודיע לכם"],
 ["lists", "שמרו סל קבוע, סמנו פריטים תוך כדי קנייה, ותראו כמה חסכתם החודש.", "שמרו סל קבוע סמנו פריטים תוך כדי קנייה ותראו כמה חסכתם החודש"],
 ["trust", "המחירים רשמיים, מקבצי שקיפות המחירים לפי חוק, ומתעדכנים כמה פעמים ביום.", "המחירים רשמיים מקבצי שקיפות המחירים לפי חוק ומתעדכנים כמה פעמים ביום"],
 ["end", "זול בַּסַּל נקודה קום. חינם, בלי הרשמה. תבדקו לפני שאתם קונים.", "זול בסל נקודה קום חינם בלי הרשמה תבדקו לפני שאתם קונים"],
]
GAP = {"hook": .12, "same": .08, "p2": .18, "diff": .3, "who": .25, "logo": .55, "city": .3, "search": .25, "add": .3, "cmp": .55, "receipt": .3, "deals": .3, "track": .3, "lists": .35, "trust": .4}
WORDS = []


async def tts():
    for i, (_, say, show) in enumerate(LINES):
        for _ in range(5):
            w = []
            try:
                with open(f"v{i}.mp3", "wb") as f:
                    async for x in edge_tts.Communicate(say, VOICE, rate="+8%", boundary="WordBoundary", proxy=os.environ.get("https_proxy")).stream():
                        if x["type"] == "audio": f.write(x["data"])
                        else: w.append(x["offset"] / 1e7)
                break
            except edge_tts.exceptions.NoAudioReceived: print("ניסיון חוזר", i); await asyncio.sleep(12)
        else: raise SystemExit("אין קריינות לשורה " + str(i))
        assert len(w) == len(show.split()), (i, len(w))
        WORDS.append(w)
asyncio.run(tts())


def load(f):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-af", "highpass=f=75,acompressor=threshold=-20dB:ratio=2.5:attack=8:release=120:makeup=1.5,treble=g=1.5:f=6500", "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True).stdout
    a = np.frombuffer(raw, np.float32).copy()
    on = np.where(np.abs(a) > 0.01)[0]; s = max(0, on[0] - 1500)
    return a[s: on[-1] + 3500], s / SR

BPM = 116; BEAT = 60 / BPM
t, tl, clips = .3, [], []
for i, (scene, _, cap) in enumerate(LINES):
    a, cut = load(f"v{i}.mp3"); d = len(a) / SR
    if scene == "logo": t = np.ceil((t + .35) / (4 * BEAT)) * 4 * BEAT - .06  # הלוגו נוחת בדיוק על תחילת תיבה
    clips.append((t, a))
    tl.append({"scene": scene, "start": round(t - .12, 3), "voice": round(d, 3), "words": [[x, round(t - cut + w, 3)] for x, w in zip(cap.split(), WORDS[i])]})
    t += d + GAP.get(scene, .22)
total = float(np.ceil((t + 1.6) / (2 * BEAT)) * 2 * BEAT)
for i, s in enumerate(tl): s["end"] = tl[i + 1]["start"] if i + 1 < len(tl) else round(total, 3)
tl[0]["start"] = 0
json.dump({"total": round(total, 3), "beat": BEAT, "scenes": tl}, open("timeline.json", "w", encoding="utf8"), ensure_ascii=False, indent=1)
S = {s["scene"]: s for s in tl}
def W(sc, k): return S[sc]["words"][k][1]
def at(sc, p): return S[sc]["start"] + p * (S[sc]["end"] - S[sc]["start"])

N = int(total * SR); rng = np.random.default_rng(7)
drums, tonal, bass, fx = (np.zeros((N, 2)) for _ in range(4))
def add(b, when, x, g=1., pan=0.):
    k = int(round(when * SR))
    if k < 0: x = x[-k:]; k = 0
    m = min(len(x), N - k)
    if m > 0: b[k:k + m, 0] += x[:m] * g * np.sqrt((1 - pan) / 2); b[k:k + m, 1] += x[:m] * g * np.sqrt((1 + pan) / 2)
def tt(d): return np.arange(int(d * SR)) / SR
def filt(x, lo=0, hi=22050):  # מסנן בתחום התדר
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR) + 1e-9
    X /= (1 + (f / hi) ** 6) ** .5
    if lo: X /= (1 + (lo / f) ** 6) ** .5
    return np.fft.irfft(X, len(x))
def midi(m): return 440 * 2 ** ((m - 69) / 12)
def saw(f, n, ph=0): return 2 * ((f * n + ph) % 1) - 1
def noise(n): return rng.normal(size=len(n))

n = tt(.32); kick = np.sin(2 * np.pi * (48 * n + 4 * (1 - np.exp(-n / .035)))) * np.exp(-n * 11); kick[:200] += rng.normal(size=200) * np.linspace(.35, 0, 200)
n = tt(.28); clap = filt(noise(n), 900, 7500) * np.exp(-n * 24)
n = tt(.07); hat = filt(noise(n), 7500, 16000) * np.exp(-n * 75)
n = tt(.2); ohat = filt(noise(n), 6500, 15000) * np.exp(-n * 17)
n = tt(.09); shaker = filt(noise(n), 4500, 11000) * np.sin(np.pi * n / .09) ** 2
n = tt(.05); tick = np.sin(2 * np.pi * 2100 * n) * np.exp(-n * 130)

def stab(notes, d, cut):
    n = tt(d + .25); x = sum(saw(midi(m) * (1 + e), n, rng.random()) for m in notes for e in (-.004, 0, .005))
    return filt(x, 160, cut) * np.minimum(1, n * 250) * np.exp(-n * 3.2) * np.clip((d + .25 - n) / .2, 0, 1) / len(notes) / 2.2
def sub(m, d):
    n = tt(d); f = midi(m); x = np.sin(2 * np.pi * f * n) + .35 * np.sin(4 * np.pi * f * n) + .25 * filt(saw(f, n), 0, 700)
    return np.tanh(1.3 * x) * np.minimum(1, n * 200) * np.clip((d - n) / .03, 0, 1)
def bell(m, d=.7):
    n = tt(d); f = midi(m)
    return np.sin(2 * np.pi * f * n + 1.6 * np.sin(4 * np.pi * f * n) * np.exp(-n * 9)) * np.exp(-n * 6.5) * np.minimum(1, n * 500)

drop = round((W("logo", 0)) / BEAT) * BEAT
CH = [(57, 60, 64, 67), (53, 57, 60, 64), (48, 55, 60, 64), (55, 59, 62, 67)]  # Am7 F C G
ROOT = [33, 29, 36, 31]
STABS = {0: [(0, 1), (.75, .8)], 1: [(.5, .9)], 2: [(.25, .8), (.75, .7)], 3: [(.5, .9)]}
MEL = [[76, 72, 69, 72], [77, 72, 69, 65], [79, 76, 72, 67], [74, 71, 67, 71]]
kicks, d0 = [], int(round(drop / BEAT))
for b in range(int(round(total / BEAT)) - 2):
    T = b * BEAT; bar = ((b - d0) // 4) % 4; pos = (b - d0) % 4
    if b < d0:  # מתח: פעימת בס, תקתוק, ואז בנייה
        p = b / d0
        add(tonal, T, stab(CH[bar], BEAT * .5, 350 + 1500 * p * p), .5)
        add(bass, T, sub(ROOT[bar], BEAT * .42), .34); add(bass, T + BEAT / 2, sub(ROOT[bar], BEAT * .3), .2)
        add(drums, T, tick, .1, .4); add(drums, T + BEAT / 2, tick, .06, -.4)
        if T < S["who"]["start"]: add(drums, T, kick, .55); kicks.append(T)
        if pos in (1, 3): add(drums, T, clap, .22)
        for h in range(4): add(drums, T + h * BEAT / 4, shaker, .05 + .05 * (h % 2), .3)
    else:
        add(drums, T, kick, .85); kicks.append(T)
        if pos in (1, 3): add(drums, T, clap, .5)
        add(drums, T + BEAT / 2, ohat, .2, .2)
        for h in range(4): add(drums, T + (h + (.12 if h % 2 else 0)) * BEAT / 4, hat, .1 + .06 * (h % 2), -.3)
        for off, g in STABS[pos]: add(tonal, T + off * BEAT, stab(CH[bar], BEAT * .45, 3600), .8 * g)
        for off in ((.5, .75) if pos % 2 == 0 else (0, .5)): add(bass, T + off * BEAT, sub(ROOT[bar] + (12 if off == .75 else 0), BEAT * .24), .5)
        if b - d0 >= 8 or pos == 0:
            add(tonal, T, bell(MEL[bar][pos]), .16, -.45); add(tonal, T + .75 * BEAT, bell(MEL[bar][(pos + 1) % 4] + 12, .4), .08, .5)
end = total - 2 * BEAT
add(tonal, end, stab((57, 60, 64, 69, 72), 1.0, 3000), 1.1); add(bass, end, sub(33, .9), .5); add(drums, end, kick, .9)

# המוזיקה "נושמת" עם התוף
pump = np.ones(N); n = tt(BEAT * .8); shape = 1 - .6 * np.exp(-n * 9)
for x in kicks: i = int(x * SR); m = min(len(shape), N - i); pump[i:i + m] = shape[:m]
tonal *= pump[:, None]; bass *= pump[:, None]
def reverb(x, d=1.3, lo=350):
    n = tt(d); out = np.zeros_like(x); L = 1 << int(np.ceil(np.log2(len(x) + len(n))))
    for c in (0, 1):
        ir = filt(noise(n), lo, 7000) * np.exp(-n * 5.2); ir /= np.sqrt((ir ** 2).sum())
        out[:, c] = np.fft.irfft(np.fft.rfft(x[:, c], L) * np.fft.rfft(ir, L), L)[:len(x)]
    return out
tonal += .3 * reverb(tonal); drums += .07 * reverb(drums, .6, 700)

# אפקטים: מעבר בין סצנות, חבטות, קופה, לחיצות
def whoosh(d=.38):
    n = tt(d); x = noise(n); p = n / d
    return (filt(x, 300, 1400) * (1 - p) + filt(x, 1800, 8000) * p) * np.sin(np.pi * p) ** 2
def boom():
    n = tt(1.0)
    return np.sin(2 * np.pi * (36 * n + 3.6 * (1 - np.exp(-n / .06)))) * np.exp(-n * 4.5) + filt(noise(n), 0, 900) * np.exp(-n * 13) * .5
def riser(d):
    n = tt(d); p = n / d; x = noise(n)
    return (filt(x, 500, 2500) * (1 - p) + filt(x, 3000, 11000) * p) * p ** 2.4
for j, sc in enumerate(("same", "diff", "who", "city", "search", "cmp", "receipt", "deals", "track", "lists", "trust", "end")): add(fx, S[sc]["start"] - .2, whoosh(), .22, .3 if j % 2 else -.3)
add(fx, W("hook", 0), boom(), .55); add(fx, W("p2", 2), boom(), .5); add(fx, drop, boom(), .8)
add(fx, drop - 4 * BEAT, riser(4 * BEAT), .3)
for j in range(8): add(drums, drop - BEAT * 2 + j * BEAT / 4, clap, .08 + .035 * j)
for j, m in enumerate((88, 93)): add(fx, W("diff", 1) + j * .07, bell(m, .9), .2)
add(fx, W("city", 2), bell(81, .3), .18)
for j in range(3): add(fx, W("search", 7 + j), bell(81 + 3 * j, .3), .18)  # חלב, ביצים, לחם
add(fx, W("add", 2), bell(84, .35), .2)
for j, m in enumerate((76, 81, 84)): add(fx, W("cmp", 8) + j * .06, bell(m, .9), .17)
add(fx, W("receipt", 2), tick, .25); add(fx, W("receipt", 7), bell(88, .8), .16)
add(fx, W("deals", 1), bell(86, .7), .16)
add(fx, W("track", 8), bell(91, .8), .18); add(fx, W("track", 8) + .12, bell(95, .8), .14)
add(fx, W("lists", 9), bell(88, .9), .16)

music = drums * .55 + tonal * .62 + bass * .55
env = np.zeros(N)
for s, a in clips: env[max(0, int((s - .08) * SR)): int((s + len(a) / SR + .1) * SR)] = 1
k = int(.14 * SR); c = np.cumsum(np.concatenate([np.zeros(k), env, np.zeros(k)])); env = (c[k:k + N] - c[:N]) / k
music *= (1 - .6 * env)[:, None]
music[-int(.7 * SR):] *= np.linspace(1, 0, int(.7 * SR))[:, None]
voice = np.zeros(N)
for s, a in clips: k = int(s * SR); x = a[:N - k]; voice[k:k + len(x)] += x / np.sqrt(np.mean(a[np.abs(a) > .02] ** 2)) * .17
m = music / np.abs(music).max() * .62 + fx * .42 * (1 - .45 * env)[:, None]
mix = np.tanh((m + voice[:, None]) * 1.05)
def db(x): return 20 * np.log10(np.sqrt(np.mean(x ** 2)) + 1e-9)
on = env > .9; print("יחס קול למוזיקה בזמן דיבור (dB)", round(db(voice[on]) - db(m[on].mean(1)), 1))
raw = (np.clip(mix, -1, 1) * 32767).astype(np.int16).tobytes()
subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "s16le", "-ar", str(SR), "-ac", "2", "-i", "-", "-af", "loudnorm=I=-14:TP=-1.2:LRA=9", "-ar", "44100", "audio.wav"], input=raw, check=True)
print("אורך", round(total, 1), "כניסת הקצב", round(drop, 2))
for s in tl: print(s["start"], s["end"], s["scene"])
