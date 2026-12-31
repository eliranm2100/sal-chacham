# סרטון "מי אנחנו" — איך מפיקים מחדש

גרסה 2 (74 שניות, 1080x1350): קריינות עברית טבעית `he-IL-HilaNeural`,
תסריט ב-`script-v2.md`, צילומי מסך עדכניים מהאתר החי, מוזיקה מקורית מסונתזת.

## שלבים

1. **צילומי מסך מהאתר החי** (נייד 390x800, הרצליה + 20 ק"מ, סל של 10 מוצרים):
   ```
   node screens.mjs
   ```
   צריך chrome-headless-shell (מחפש ב-`~/workspace/tools/browsers`, או `CHROME=/path`).
   בסביבה עם פרוקסי HTTPS שדורש הזדהות הסקריפט פותח מעביר מקומי בעצמו.

2. **קריינות + מוזיקה** → `audio.wav` + `timeline.json` (זמני מילים לכתוביות):
   ```
   python3 -m venv ~/workspace/tools/video-venv
   ~/workspace/tools/video-venv/bin/pip install edge-tts numpy
   ~/workspace/tools/video-venv/bin/python audio.py
   ```

3. **רנדר** (מצלם את `film.html` פריים-פריים ב-30fps ומחבר עם האודיו):
   ```
   node render.mjs            # → video.mp4
   SHOTS="1.5,28,53" node render.mjs   # רק פריימי בדיקה s00.jpg…
   ```

4. **פוסטר**: פריים מסצנת הלוגו/הסיום, למשל
   `ffmpeg -ss 72 -i video.mp4 -frames:v 1 -q:v 3 poster.jpg`

התוצר הסופי נכנס לריפו כטקסט base64 (כלי ההעלאה תומכים רק בטקסט
ומוגבלים בגודל בקשה, לכן הסרטון מחולק לשלושה חלקים):
`base64 -w 76 video.mp4 | split -n l/3 -d -a 1 - public/about.mp4.b64.`
והפוסטר `base64 -w 76 poster.jpg > public/about.jpg.b64`. הבנייה
(`build-static.mjs`) מחברת את החלקים, מפענחת בפלט ל-`about.mp4`
ו-`about.jpg` ומסירה את קבצי ה-b64 מהפרסום. רק אחרי אישור.

## גרסה 3 (80 שניות)
קול Muse בעברית + מוזיקה אנרגטית 124 BPM + הסבר מפורט צעד-אחר-צעד עם זום על המסכים.
1. קריינות: כל שורה מ-`v3/lines.txt` עם `/opt/hatch/bin/tts --language he --speed 104` ל-`v3/v<i>.mp3`
2. `~/workspace/tools/video-venv/bin/python audio3.py` → `audio3.wav` + `timeline3.json`
3. `node render3.mjs` → `video3.mp4` (1080x1350)

## גרסה 4 (v4)
- קריינות: `v4/lines.txt` → `/opt/hatch/bin/tts speak --language he --speed 100 --output v4/v{i}.mp3` (לשים לב: נתיב יחסי של tts נפתר מול ~/workspace).
- `audio4.py` (בלי atempo, BPM 116, הפסקות ארוכות) → `audio4.wav` + `timeline4.json`.
- `film4.html` (רצועת כתוביות תחתונה, טלפון מוקטן/מורם) + `render4.mjs` → `video4.mp4`, ואז דחיסה crf 27 ל-~/workspace/your_files/zolbasal-about-v4.mp4.
