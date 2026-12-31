# גרסה 3: קול Muse בעברית (אנושי), מוזיקה אנרגטית שנשמעת באמת, עריכה קצרה.
# קריינות נוצרה מראש עם /opt/hatch/bin/tts --language he --speed 104 לקבצים v3/v*.mp3
# הרצה: ~/workspace/tools/video-venv/bin/python audio3.py  (numpy בלבד)
import json, subprocess, os
import numpy as np
os.chdir(os.path.dirname(os.path.abspath(__file__)))
SR = 44100
SCENES = ["hook","same","p1","p2","diff","who","logo","city","search","add","cmp","receipt","deals","track","lists","trust","end"]
CAPS = [l.strip() for l in open("v3/lines.txt", encoding="utf8") if l.strip()]
assert len(CAPS) == len(SCENES)

def load(i):
    # חיתוך שתיקות + האצה קלה 1.1x בלי שינוי גובה צליל
    raw = subprocess.run(["ffmpeg","-v","error","-i",f"v3/v{i}.mp3","-af",
        "silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.03,"
        "areverse,silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.05,areverse,"
        "atempo=1.24,highpass=f=70,acompressor=threshold=-18dB:ratio=3:attack=5:release=100:makeup=2,treble=g=2:f=6500",
        "-ac","1","-ar",str(SR),"-f","f32le","-"], capture_output=True).stdout
    a = np.frombuffer(raw, np.float32).copy()
    # גבולות דיבור בפועל לכתוביות
    on = np.where(np.abs(a) > 0.015)[0]
    return a, on[0]/SR, on[-1]/SR

BPM = 124; BEAT = 60/BPM; INTRO = 4*BEAT  # תיבה מלאה של מוזיקה לפני הקריינות
GAP = {"hook":.10,"same":.06,"p1":.08,"p2":.16,"diff":.22,"who":.18,"logo":.30,"city":.16,
       "search":.16,"add":.18,"cmp":.30,"receipt":.18,"deals":.18,"track":.18,"lists":.22,"trust":.25}
t, tl, clips = INTRO, [], []
for i, scene in enumerate(SCENES):
    a, s0, s1 = load(i); d = len(a)/SR
    if scene == "logo":  # הלוגו נוחת על תחילת תיבה
        t = np.ceil((t+.2)/(4*BEAT))*4*BEAT
    words = CAPS[i].replace("!","").replace("?","").replace(",","").replace(":","").replace(".","").split()
    # תזמון מילים לפי אורך תווים בתוך גבולות הדיבור
    wts = np.array([len(w)+1.5 for w in words], float); pos = s0 + np.concatenate([[0], np.cumsum(wts)[:-1]/wts.sum()*(s1-s0)])
    clips.append((t, a))
    tl.append({"scene":scene, "start":round(t-.10,3), "voice":round(d,3),
               "words":[[w, round(t+p,3)] for w,p in zip(words,pos)]})
    t += d + GAP.get(scene,.15)
total = float(np.ceil((t+1.4)/(2*BEAT))*2*BEAT)
for i,s in enumerate(tl): s["end"] = tl[i+1]["start"] if i+1 < len(tl) else round(total,3)
tl[0]["start"] = 0
json.dump({"total":round(total,3),"beat":BEAT,"scenes":tl}, open("timeline3.json","w",encoding="utf8"), ensure_ascii=False, indent=1)
S = {s["scene"]:s for s in tl}
def W(sc,k): return S[sc]["words"][k][1]

# ---------- מוזיקה מקורית: פופ-פאנק 124 BPM ----------
N = int(total*SR); rng = np.random.default_rng(11)
drums, tonal, bass, fx = (np.zeros((N,2)) for _ in range(4))
def add(b, when, x, g=1., pan=0.):
    k = int(round(when*SR))
    if k < 0: x = x[-k:]; k = 0
    m = min(len(x), N-k)
    if m > 0: b[k:k+m,0] += x[:m]*g*np.sqrt((1-pan)/2); b[k:k+m,1] += x[:m]*g*np.sqrt((1+pan)/2)
def tt(d): return np.arange(int(d*SR))/SR
def filt(x, lo=0, hi=22050):
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x),1/SR)+1e-9
    X /= (1+(f/hi)**6)**.5
    if lo: X /= (1+(lo/f)**6)**.5
    return np.fft.irfft(X, len(x))
def midi(m): return 440*2**((m-69)/12)
def saw(f,n,ph=0): return 2*((f*n+ph)%1)-1
def noise(n): return rng.normal(size=len(n))

n=tt(.34); kick = np.sin(2*np.pi*(50*n+5*(1-np.exp(-n/.03))))*np.exp(-n*10); kick[:160]+=rng.normal(size=160)*np.linspace(.5,0,160)
n=tt(.22); snare = filt(noise(n),1200,9000)*np.exp(-n*26)+np.sin(2*np.pi*190*n)*np.exp(-n*40)*.6
n=tt(.06); hat = filt(noise(n),8000,16000)*np.exp(-n*90)
n=tt(.18); ohat = filt(noise(n),7000,15000)*np.exp(-n*20)
n=tt(.08); shaker = filt(noise(n),5000,12000)*np.sin(np.pi*n/.08)**2

def stab(notes,d,cut=4200):
    n=tt(d+.2); x=sum(saw(midi(m)*(1+e),n,rng.random()) for m in notes for e in (-.004,0,.005))
    return filt(x,180,cut)*np.minimum(1,n*300)*np.exp(-n*3.6)*np.clip((d+.2-n)/.15,0,1)/len(notes)/1.9
def sub(m,d):
    n=tt(d); f=midi(m); x=np.sin(2*np.pi*f*n)+.4*np.sin(4*np.pi*f*n)+.3*filt(saw(f,n),0,800)
    return np.tanh(1.4*x)*np.minimum(1,n*250)*np.clip((d-n)/.025,0,1)
def pluck(m,d=.5):
    n=tt(d); f=midi(m)
    return (np.sin(2*np.pi*f*n)+.5*np.sin(4*np.pi*f*n)*np.exp(-n*14)+.25*np.sin(6*np.pi*f*n)*np.exp(-n*22))*np.exp(-n*7)*np.minimum(1,n*600)
def bell(m,d=.8):
    n=tt(d); f=midi(m)
    return np.sin(2*np.pi*f*n+1.8*np.sin(4*np.pi*f*n)*np.exp(-n*9))*np.exp(-n*6)*np.minimum(1,n*500)

CH = [(57,60,64,67),(53,57,60,64),(48,55,60,64),(55,59,62,67)]  # Am7 F C G
ROOT = [33,29,36,31]
MEL = [[76,79,76,72],[77,76,72,69],[79,76,79,84],[74,71,74,79]]  # מלודיה קליטה
kicks=[]
logo_beat = int(round(W("logo",0)/BEAT))
for b in range(int(round(total/BEAT))-2):
    T=b*BEAT; bar=(b//4)%4; pos=b%4
    full = True  # גרוב מלא מהשנייה הראשונה
    add(drums,T,kick,.95); kicks.append(T)
    if pos in (1,3): add(drums,T,snare,.62)
    for h in range(4):
        add(drums,T+h*BEAT/4,hat,.13+.07*(h%2),-.25 if h%2 else .25)
    add(drums,T+BEAT/2,ohat,.22,.2)
    for h in range(2): add(drums,T+(h+.5)*BEAT/2,shaker,.07,-.35)
    # בס פאנקי: שמיניות עם קפיצת אוקטבה
    for off,octv in [(0,0),(.5,0),(.75,12),(1.0,0)]:
        if off<1: add(bass,T+off*BEAT,sub(ROOT[bar]+octv,BEAT*.26),.58)
    # אקורדים על הסינקופה
    for off,g in [(0,.75),(.5,.9),(.75,.65)]:
        add(tonal,T+off*BEAT,stab(CH[bar],BEAT*.4),g)
    # מלודיה: מהתיבה השנייה, חזקה וברורה
    if b>=4:
        add(tonal,T,pluck(MEL[bar][pos]),.34,-.3)
        add(tonal,T+.5*BEAT,pluck(MEL[bar][pos]+12,.35),.16,.35)
# עצירה דרמטית לפני הלוגו + פאנץ' סיום
end = total-2*BEAT
add(tonal,end,stab((57,60,64,69,72,76),1.1,4500),1.25); add(bass,end,sub(33,1.0),.6); add(drums,end,kick,1.0)
for j,m in enumerate((76,79,84,88)): add(tonal,end+j*.09,bell(m,1.0),.22)

# פאמפינג עם הקיק
pump=np.ones(N); n=tt(BEAT*.8); shape=1-.45*np.exp(-n*10)
for x in kicks:
    i=int(x*SR); m=min(len(shape),N-i); pump[i:i+m]=shape[:m]
tonal*=pump[:,None]; bass*=pump[:,None]
def reverb(x,d=1.1,lo=400):
    n=tt(d); out=np.zeros_like(x); L=1<<int(np.ceil(np.log2(len(x)+len(n))))
    for c in (0,1):
        ir=filt(noise(n),lo,7500)*np.exp(-n*5.5); ir/=np.sqrt((ir**2).sum())
        out[:,c]=np.fft.irfft(np.fft.rfft(x[:,c],L)*np.fft.rfft(ir,L),L)[:len(x)]
    return out
tonal+=.28*reverb(tonal); drums+=.08*reverb(drums,.55,800)

# ---------- אפקטים ----------
def whoosh(d=.34):
    n=tt(d); x=noise(n); p=n/d
    return (filt(x,300,1500)*(1-p)+filt(x,2000,9000)*p)*np.sin(np.pi*p)**2
def boom():
    n=tt(.9); return np.sin(2*np.pi*(38*n+3.8*(1-np.exp(-n/.05))))*np.exp(-n*4.8)+filt(noise(n),0,900)*np.exp(-n*14)*.5
def pop():
    n=tt(.12); return np.sin(2*np.pi*(700*n+900*n*n))*np.exp(-n*45)
def cash():
    out=np.zeros(int(.9*SR))
    for j,m in enumerate((88,93,95)):
        b=bell(m,.6); k=int(j*.07*SR); seg=min(len(b),len(out)-k); out[k:k+seg]+=b[:seg]*.8
    n=tt(.18); out[:len(n)]+=filt(noise(n),2500,9000)*np.exp(-n*30)*.5
    return out
def riser(d):
    n=tt(d); p=n/d; x=noise(n)
    return (filt(x,500,2500)*(1-p)+filt(x,3000,12000)*p)*p**2.2
for j,sc in enumerate(("same","diff","who","city","search","cmp","receipt","deals","track","lists","trust","end")):
    add(fx,S[sc]["start"]-.18,whoosh(),.30,.3 if j%2 else -.3)
add(fx,0,boom(),.7); add(fx,W("p2",1),boom(),.55); add(fx,W("diff",0),cash(),.5)
add(fx,W("logo",0)-4*BEAT,riser(4*BEAT),.34); add(fx,W("logo",0),boom(),.85)
for j in range(3): add(fx,W("search",13+j),pop(),.4)          # חלב ביצים לחם
add(fx,W("add",1),pop(),.45); add(fx,W("cmp",5),boom(),.6)   # ובום!
add(fx,W("receipt",2),pop(),.4); add(fx,W("deals",3),bell(88,.7),.25)
add(fx,W("track",13),bell(93,.8),.3); add(fx,W("track",13)+.12,bell(97,.8),.22)
add(fx,W("end",0),cash(),.45)

# ---------- מיקס: מוזיקה נוכחת, דאקינג עדין בלבד ----------
music = drums*.62 + tonal*.72 + bass*.62
env=np.zeros(N)
for s,a in clips: env[max(0,int((s-.06)*SR)):int((s+len(a)/SR+.08)*SR)]=1
k=int(.12*SR); c=np.cumsum(np.concatenate([np.zeros(k),env,np.zeros(k)])); env=(c[k:k+N]-c[:N])/k
duck = 1-.38*env            # בזמן דיבור המוזיקה ב-62% - נשמעת בבירור
music_ducked = music*duck[:,None]
music_ducked[-int(.6*SR):]*=np.linspace(1,0,int(.6*SR))[:,None]
voice=np.zeros(N)
for s,a in clips:
    kk=int(s*SR); x=a[:N-kk]
    voice[kk:kk+len(x)] += x/np.sqrt(np.mean(a[np.abs(a)>.02]**2))*.20
m = music_ducked/np.abs(music_ducked).max()*.78 + fx*.5
mix = np.tanh((m+voice[:,None])*1.02)
def db(x): return 20*np.log10(np.sqrt(np.mean(x**2))+1e-9)
intro_m = m[int(.1*SR):int((INTRO-.1)*SR)].mean(1)
on = env>.9
print(f"משך {total:.1f}s | מוזיקה בפתיחה RMS {db(intro_m):.1f} dBFS | מוזיקה בזמן דיבור RMS {db(m[on].mean(1)):.1f} dBFS | קול RMS {db(voice[on]):.1f} dBFS | קול מעל מוזיקה {db(voice[on])-db(m[on].mean(1)):.1f} dB")
raw=(np.clip(mix,-1,1)*32767).astype(np.int16).tobytes()
subprocess.run(["ffmpeg","-y","-v","error","-f","s16le","-ar",str(SR),"-ac","2","-i","-",
                "-af","loudnorm=I=-14:TP=-1.2:LRA=9","-ar","44100","audio3.wav"],input=raw,check=True)
for s in tl: print(round(s["start"],2),round(s["end"],2),s["scene"])
