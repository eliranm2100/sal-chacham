// מיקום מדויק של כל סניף לפי הכתובת שלו (OpenStreetMap / Nominatim), כדי שהמרחק יהיה לסניף עצמו ולא למרכז העיר.
// לפי כללי השירות: בקשה אחת בשנייה, User-Agent מזהה, ושמירה של כל תשובה (geo/stores.json בתוך הפרויקט) כדי לא לשאול שוב.
// תוצאה שרחוקה יותר מ-8 ק"מ ממרכז העיר של הסניף נפסלת (כתובת שזוהתה לא נכון).
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { toITM } from "../public/itm.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
export const STORE_GEO = join(ROOT, "geo", "stores.json");
const UA = "sal-chacham/1.0 (+https://github.com/eliranm2100/sal-chacham)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function loadStoreGeo() {
  try { return JSON.parse(readFileSync(STORE_GEO, "utf8")); } catch { return {}; }
}

const clean = (s = "") => s.replace(/\(.*?\)/g, " ").replace(/רח'|רחוב|שד'|שד׳|שדרות|כביש מס'|מתחם|קניון|פינת.*$/g, " ").replace(/[,"]/g, " ").replace(/\s+/g, " ").trim();

async function lookup(q) {
  const u = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=3&countrycodes=il&accept-language=he&q=${encodeURIComponent(q)}`;
  const r = await fetch(u, { headers: { "User-Agent": UA, Referer: "https://eliranm2100.github.io/sal-chacham/" } });
  if (r.status === 429 || r.status >= 500) { await sleep(30000); return null; }
  if (!r.ok) return [];
  return r.json();
}

// stores: [{ key, name, address, city, cx, cy }] (cx/cy = מרכז העיר בק"מ). מחזיר כמה סניפים אותרו.
export async function geocodeStores(stores, { max = Infinity, log = console.log } = {}) {
  const geo = loadStoreGeo();
  mkdirSync(join(ROOT, "geo"), { recursive: true });
  const todo = stores.filter((s) => !(s.key in geo) && s.city && s.cx != null).slice(0, max);
  let found = 0, n = 0;
  for (const s of todo) {
    const tries = [s.address && `${clean(s.address)}, ${s.city}`, `${clean(s.name)}, ${s.city}`].filter(Boolean);
    let hit = null;
    for (const q of tries) {
      const res = await lookup(q);
      await sleep(1100);
      if (!res) continue;
      for (const h of res) {
        const [x, y] = toITM(+h.lat, +h.lon);
        if (Math.hypot(x - s.cx, y - s.cy) <= 8) { hit = [+x.toFixed(3), +y.toFixed(3)]; break; }
      }
      if (hit) break;
    }
    geo[s.key] = hit || 0;
    if (hit) found++;
    if (++n % 25 === 0) { writeFileSync(STORE_GEO, JSON.stringify(geo)); log(`  מיקומי סניפים: ${n}/${todo.length}, אותרו ${found}`); }
  }
  writeFileSync(STORE_GEO, JSON.stringify(geo));
  return { tried: todo.length, found };
}
