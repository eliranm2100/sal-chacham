// "נחשו את המחיר": 5 מוצרים ביום, אותם מוצרים לכולם. הדף: game.html, הלוגיקה: public/game.js
// הבחירה תלויה בתאריך ובברקוד, והמשחק של היום נשמר ב-data/game.json (ובשחרור site-state) כדי שלא ישתנה באמצע היום.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const FIRST = Date.UTC(2026, 11, 29), COUNT = 5;
const CATS = new Set([2, 6, 7, 8, 9, 10, 11, 12]); // בלי תינוקות, חיות, פארם, אלכוהול וירקות
const SCALES = [10, 15, 20, 30, 40, 60, 80, 100];
const hash = (s) => {
  let h = 2166136261;
  for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13;
  return h >>> 0;
};
const median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

function pick(date, cands) {
  const pool = cands
    .filter((p) => p.img && CATS.has(p.cat) && p.n >= 900 && p.chains.length >= 12 && /^[א-ת]/.test(p.name) && p.name.length >= 10 && p.name.length <= 48 && !/[*#()\\~]|פיקוח|סיגרי|טבק/.test(p.name))
    .map((p) => ({ p, price: median(p.chains.map((c) => c.med)), h: hash(`${date}|${p.bc}`) }))
    .filter((x) => x.price >= 4 && x.price <= 70)
    .sort((a, b) => a.h - b.h);
  const cats = new Set(), items = [];
  for (const { p, price, h } of pool) {
    if (cats.has(p.cat)) continue;
    cats.add(p.cat);
    const meds = p.chains.map((c) => c.med), k = SCALES.findIndex((s) => s >= price * 1.25);
    items.push({
      bc: p.bc, name: p.name, size: p.size && !p.name.includes(p.size) ? p.size : "", img: p.img,
      price: +price.toFixed(2), lo: Math.min(...meds), hi: Math.max(...meds),
      max: SCALES[Math.min(SCALES.length - 1, k + (h & 1))], // קצה הסרגל נבחר מבין שניים, כדי שלא יסגיר את המחיר
    });
    if (items.length === COUNT) return items;
  }
  return null;
}

export function writeGame(OUT, { page, FILE, cands, version }) {
  const date = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" });
  let game = null;
  try { game = JSON.parse(readFileSync(FILE, "utf8")); } catch {}
  if (game?.date !== date || game.items?.length !== COUNT) {
    const items = pick(date, cands);
    if (!items) return false;
    game = { date, n: Math.round((Date.parse(date) - FIRST) / 864e5) + 1, items };
    writeFileSync(FILE, JSON.stringify(game));
  }
  writeFileSync(join(OUT, "data", "game.json"), JSON.stringify(game));
  page("game.html", {
    depth: 0, root: true, title: "נחשו את המחיר: משחק יומי · זול בסל", crumbs: [["נחשו את המחיר", null]],
    desc: "5 מוצרים מהסופר, וצריך לנחש כמה הם עולים. משחק יומי קצר עם מחירים אמיתיים. כמה נקודות מתוך 100 תעשו?",
    body: `<section class="dl-top"><div class="dl-float" aria-hidden="true"><img src="cats-photo/cart.svg" alt="" width="110" height="110"><img src="cats-photo/10.svg" alt="" width="110" height="110"><img src="cats-photo/7.svg" alt="" width="110" height="110"><img src="cats-photo/5.svg" alt="" width="110" height="110"></div><span class="dl-live"><i></i>משחק יומי · 5 מוצרים</span><h1>נחשו את <span>המחיר</span></h1><p>חמישה מוצרים מהסופר, מחירים אמיתיים. כמה קרוב תגיעו?</p><p class="dl-cta"><a class="btn dl-go" href="#game">להתחיל לשחק ↓</a></p></section>
<div id="game"><p>5 מוצרים מהסופר, מחירים אמיתיים. כמה קרוב תגיעו?</p><noscript><p>כדי לשחק צריך להפעיל JavaScript בדפדפן.</p></noscript></div>
<h2>איך משחקים</h2>
<ul><li>בכל יום יש 5 מוצרים חדשים, אותם מוצרים לכולם.</li><li>מזיזים את הסרגל למחיר שנראה לכם נכון. ככל שמתקרבים מקבלים יותר נקודות, עד 20 למוצר.</li><li>בסוף אפשר לשתף את התוצאה בלי לגלות את התשובות.</li></ul>
<p class="muted">המחיר הנכון הוא המחיר האמצעי בין הרשתות, בלי מבצעים, נכון לזמן שבו נוצר המשחק של היום. הניקוד והרצף נשמרים רק במכשיר שלכם.</p>
<script type="module" src="game.js?v=${version}"></script>`,
  });
  return true;
}
