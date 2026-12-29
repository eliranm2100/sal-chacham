# קריינות + מוזיקה מקורית (מסונתזת כאן, בלי זכויות של אחרים) → audio.wav ו-timeline.json
import asyncio, json, subprocess, os
import numpy as np, edge_tts
os.chdir(os.path.dirname(os.path.abspath(__file__)))
SR = 44100
# [סצנה, מה שנאמר, כתובית]
LINES = [
 ["dana", "זאת דנה. דנה נכנסה לסופר רק בשביל חלב ולחם.", "זאת דנה. דנה נכנסה לסופר רק בשביל חלב ולחם."],
 ["receipt", "ויצאה עם חשבונית באורך של מגילת אסתר.", "ויצאה עם חשבונית באורך של מגילת אסתר."],
 ["street", "ואז היא גילתה, שבסופר שממול, אותו סל בדיוק עולה פחות!", "ואז היא גילתה שבסופר שממול אותו סל בדיוק עולה פחות!"],
 ["tired", "המחירים עולים, המשכורת לא ממהרת לשום מקום, ולמי יש כוח לעבור בין סופרים ולהשוות?", "המחירים עולים, המשכורת לא ממהרת לשום מקום, ולמי יש כוח לעבור בין סופרים ולהשוות?"],
 ["logo", "בשביל זה הקמנו את סַל חָכָם.", "בשביל זה הקמנו את סל חכם."],
 ["data", "הרשתות הגדולות חייבות לפרסם את המחירים שלהן. אנחנו אוספים אותם כמה פעמים ביום, ושמים הכול במקום אחד.", "הרשתות הגדולות חייבות לפרסם את המחירים שלהן. אנחנו אוספים אותם כמה פעמים ביום, ושמים הכול במקום אחד."],
 ["city", "אז איך זה עובד? קודם כול, בוחרים עיר.", "אז איך זה עובד? קודם כול, בוחרים עיר."],
 ["search", "מחפשים מוצרים, או סורקים ברקוד, ומוסיפים לסל.", "מחפשים מוצרים, או סורקים ברקוד, ומוסיפים לסל."],
 ["compare", "לוחצים על הכפתור עם הגביע, ורואים איפה הכי זול לקנות את כל הסל.", "לוחצים על הכפתור עם הגביע, ורואים איפה הכי זול לקנות את כל הסל."],
 ["shop", "בסופר פותחים מצב קנייה, ומסמנים וי על כל מה שכבר בעגלה.", "בסופר פותחים \"מצב קנייה\", ומסמנים וי על כל מה שכבר בעגלה."],
 ["deals", "יש גם מבצעים באזור שלכם, ומעקב אחרי המוצרים שאתם אוהבים.", "יש גם מבצעים באזור שלכם, ומעקב אחרי המוצרים שאתם אוהבים."],
 ["free", "והכול בחינם, ובלי הרשמה.", "והכול בחינם, ובלי הרשמה."],
 ["happy", "ודנה? קנתה חלב, לחם, וגם גלידה. מהכסף שנשאר.", "ודנה? קנתה חלב, לחם, וגם גלידה. מהכסף שנשאר."],
 ["end", "סַל חָכָם. קונים חכם, משלמים פחות.", "סל חכם. קונים חכם, משלמים פחות."],
]

async def tts():
    for i, (_, say, _c) in enumerate(LINES):
        if os.path.exists(f"v{i}.mp3") and os.path.getsize(f"v{i}.mp3") > 2000: continue
        for tr in range(5):
            try: await edge_tts.Communicate(say, "he-IL-HilaNeural").save(f"v{i}.mp3"); break
            except edge_tts.exceptions.NoAudioReceived: print("ניסיון חוזר", i); await asyncio.sleep(12)
        else: raise SystemExit("אין קריינות לשורה " + str(i))
asyncio.run(tts())

def load(f):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True).stdout
    a = np.frombuffer(raw, np.float32).copy()
    on = np.where(np.abs(a) > 0.01)[0]
    return a[max(0, on[0] - 1500): on[-1] + 3000]

t, tl, clips = 0.5, [], []
for i, (scene, _, cap) in enumerate(LINES):
    a = load(f"v{i}.mp3"); d = len(a) / SR
    clips.append((t, a))
    tl.append({"scene": scene, "cap": cap, "start": round(t - 0.25, 3), "voice": round(d, 3)})
    t += d + (1.0 if scene in ("logo", "happy") else 0.55)
total = t + 2.0
for i, s in enumerate(tl): s["end"] = tl[i + 1]["start"] if i + 1 < len(tl) else round(total, 3)
tl[0]["start"] = 0
json.dump({"total": round(total, 3), "scenes": tl}, open("timeline.json", "w", encoding="utf8"), ensure_ascii=False, indent=1)

N = int(total * SR); voice = np.zeros(N); music = np.zeros(N); fx = np.zeros(N)
for s, a in clips: k = int(s * SR); voice[k:k + len(a)] += a[:N - k]

def pluck(f, d=1.1, bright=1.0):
    n = np.arange(int(d * SR)) / SR
    return sum(np.sin(2 * np.pi * f * h * n) * np.exp(-n * (3.2 + h * 1.6)) * (bright ** h) / h for h in (1, 2, 3, 4)) * np.minimum(1, n * 300)
def add(buf, at, x, g):
    k = int(at * SR)
    if 0 <= k < N: m = min(len(x), N - k); buf[k:k + m] += x[:m] * g
midi = lambda m: 440 * 2 ** ((m - 69) / 12)
beat = 60 / 104
MAJ = [(60, 64, 67, 72), (55, 59, 62, 67), (57, 60, 64, 69), (53, 57, 60, 65)]
SAD = [(57, 60, 64, 69), (53, 57, 60, 65), (57, 60, 64, 69), (52, 56, 59, 64)]
sadA, sadB = tl[1]["start"], tl[4]["start"]
bar = 0
while bar * 4 * beat < total - 2.5:
    b0 = bar * 4 * beat; sad = sadA <= b0 < sadB - 1
    ch = (SAD if sad else MAJ)[bar % 4]
    add(music, b0, pluck(midi(ch[0] - 12), 1.8, .7), .5)
    for j, n in enumerate((0, 2, 1, 3, 2, 1, 3, 2)):
        if sad and j % 2: continue
        add(music, b0 + j * beat / 2 + (0.02 if j % 2 else 0), pluck(midi(ch[n])), .26)
    if not sad:
        mel = [(76, 79, 77, 76), (74, 71, 74, 79), (76, 72, 76, 81), (77, 76, 74, 72)][bar % 4]
        if bar % 8 >= 2:
            for j, m in enumerate(mel): add(music, b0 + j * beat, pluck(midi(m), .8), .17)
        for j in (1, 3):
            n = np.random.default_rng(bar * 4 + j).normal(size=int(.06 * SR)) * np.exp(-np.arange(int(.06 * SR)) / 500); add(music, b0 + j * beat, n, .05)
    bar += 1
for j, m in enumerate((60, 64, 67, 72)): add(music, total - 2.4 + j * .07, pluck(midi(m), 2.2), .35)

def pop(at, f=880): add(fx, at, pluck(f, .25, .5), .35)
S = {s["scene"]: s for s in tl}
def at(sc, p): return S[sc]["start"] + p * (S[sc]["end"] - S[sc]["start"])
for j, m in enumerate((72, 76, 79, 84)): add(fx, S["logo"]["start"] + .15 + j * .08, pluck(midi(m), 1.2), .3)
for sc, ps in {"city": [.72], "search": [.5, .64, .78], "compare": [.22], "shop": [.4, .56, .72], "deals": [.2, .3, .4], "free": [.25, .55]}.items():
    for j, p in enumerate(ps): pop(at(sc, p), midi(79 + 2 * j))

# המוזיקה נחלשת כשמדברים
env = np.zeros(N)
for s, a in clips: env[int((s - .15) * SR): int((s + len(a) / SR + .15) * SR)] = 1
k = int(.25 * SR); c = np.cumsum(np.concatenate([np.zeros(k), env, np.zeros(k)])); env = (c[k:k + N] - c[:N]) / k
music *= .55 * (1 - .62 * env)
music[-int(.8 * SR):] *= np.linspace(1, 0, int(.8 * SR))
mix = voice / np.abs(voice).max() * .85 + music * .55 + fx * .5
mix = np.tanh(mix * 1.05); mix = mix / np.abs(mix).max() * .93
import wave
with wave.open("audio.wav", "wb") as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((mix * 32767).astype(np.int16).tobytes())
print("אורך", round(total, 1)); [print(s["start"], s["end"], s["scene"]) for s in tl]
