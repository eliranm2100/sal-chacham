// תמונות מוצרים מהחנות המקוונת של רמי לוי, לפי ברקוד (תמונות אריזה מקצועיות).
// בודקים פעם אחת לכל ברקוד אם יש תמונה (HEAD: 200 = יש, 403 = אין), ושומרים את התשובה:
//   catalog/chain-images.json - בתוך הפרויקט (גיטהאב), נבנה מהמחשב הביתי
//   data/chain-images.json    - תוספות מהעדכון השעתי (מוצרים חדשים)
// התמונה עצמה נטענת מהשרת של הרשת (לא מועתקת), כמו שמוצגת באתר שלהם.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const REPO = join(ROOT, "catalog", "chain-images.json");
const LOCAL = join(ROOT, "data", "chain-images.json");
export const RL_URL = (bc) => `https://img.rami-levy.co.il/product/${bc}/small.jpg`;

// רשימת ברקודים ממוינת נשמרת כהפרשים (חוסך הרבה מקום)
const pack = (set) => { const a = [...set].map(Number).sort((x, y) => x - y); return a.map((v, i) => (i ? v - a[i - 1] : v)); };
const unpack = (d = []) => { let v = 0; return d.map((x) => String((v += x))); };

function read(file) {
  try { const j = JSON.parse(readFileSync(file, "utf8")); return { yes: unpack(j.rl?.yes), no: unpack(j.rl?.no) }; } catch { return { yes: [], no: [] }; }
}
export function loadChainImages() {
  const yes = new Set(), no = new Set();
  for (const f of [REPO, LOCAL, join(ROOT, "data", "chain-images.home.json")]) { const r = read(f); r.yes.forEach((b) => yes.add(b)); r.no.forEach((b) => no.add(b)); }
  for (const b of yes) no.delete(b);
  return { yes, no };
}
function save(st, toRepo) {
  const out = JSON.stringify({ v: 1, rl: { yes: pack(st.yes), no: pack(st.no) } });
  mkdirSync(join(ROOT, "data"), { recursive: true });
  writeFileSync(LOCAL, out);
  if (toRepo) { mkdirSync(join(ROOT, "catalog"), { recursive: true }); writeFileSync(REPO, out); }
}

// barcodes: לפי סדר עדיפות (הנפוצים קודם)
// בקצב מנומס; אם השרת מבקש להאט (429) עוצרים לגמרי וממשיכים בריצה הבאה
export async function checkChainImages(barcodes, { max = Infinity, parallel = 2, delay = 250, toRepo = false, deadline = Infinity, log = console.log } = {}) {
  const st = loadChainImages();
  const todo = barcodes.map(String).filter((b) => !st.yes.has(b) && !st.no.has(b)).slice(0, max);
  let i = 0, found = 0, done = 0, stop = false;
  await Promise.all(Array.from({ length: parallel }, async () => {
    while (i < todo.length && !stop && Date.now() < deadline) {
      const bc = todo[i++];
      try {
        const r = await fetch(RL_URL(bc), { method: "HEAD", headers: { "User-Agent": "sal-chacham/1.0" }, signal: AbortSignal.timeout(15000) });
        if (r.status === 200 && /image/.test(r.headers.get("content-type") || "")) { st.yes.add(bc); found++; }
        else if (r.status === 403 || r.status === 404) st.no.add(bc);
        else if (r.status === 429) { stop = true; log("  תמונות רמי לוי: השרת ביקש להאט, ממשיכים בפעם הבאה"); }
      } catch { /* ננסה בפעם הבאה */ }
      if (++done % 2000 === 0) { save(st, toRepo); log(`  תמונות רמי לוי: ${done}/${todo.length}, נמצאו ${found}`); }
      await new Promise((res) => setTimeout(res, delay));
    }
  }));
  save(st, toRepo);
  log(`תמונות רמי לוי: נבדקו ${done}, נמצאו ${found}. סה"כ ${st.yes.size} מוצרים עם תמונה`);
  return st;
}
