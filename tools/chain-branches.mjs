// סניפים של רשתות שלא מפרסמות קובץ סניפים תקין בפורטל השקיפות (רמי לוי, אושר עד, חצי חינם):
// לוקחים את רשימת הסניפים מהאתר הרשמי של הרשת, ומאתרים כל כתובת במפה (OpenStreetMap / Nominatim).
// התוצאה נשמרת ב-geo/branches.json, והאתר מציג את הסניף הקרוב, עם מרחק וניווט.
// הרצה: node tools/chain-branches.mjs   (מריצים מדי פעם; כתובת שכבר אותרה לא נשאלת שוב)
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { toITM } from "../public/itm.js";
import { loadCities, cityName } from "../lib/cities.mjs";

await loadCities();

const OUT = fileURLToPath(new URL("../geo/branches.json", import.meta.url));
const UA_WEB = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const UA_GEO = "sal-chacham/1.0 (+https://zolbasal.com)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const web = async (u) => { const r = await fetch(u, { headers: { "User-Agent": UA_WEB } }); if (!r.ok) throw new Error(`HTTP ${r.status} ${u}`); return r; };

// ---------- רשימות הסניפים מהאתרים הרשמיים ----------
async function ramiLevy() {
  const j = await (await web("https://www.rami-levy.co.il/api/stores")).json();
  return j.stores.data.filter((s) => !s.deleted_at && s.city).map((s) => ({
    name: s.name, city: s.city.trim(), address: [s.street, s.home_number].filter(Boolean).join(" ").trim(),
  }));
}
async function osherAd() {
  const html = await (await web("https://osherad.co.il/stores/")).text();
  const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, "\n")
    .replace(/&quot;/g, '"').replace(/&#8211;|&ndash;/g, "–").replace(/&amp;/g, "&").replace(/&#039;|&#8217;/g, "'");
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const out = [];
  // מבנה הדף: Waze / שם הסניף / כתובת / שעות פעילות
  for (let i = 0; i < lines.length - 2; i++) {
    if (lines[i] !== "Waze" || !/שעות/.test(lines[i + 3] || "")) continue;
    const name = lines[i + 1], full = lines[i + 2];
    const m = full.match(/^([^,]+),\s*(.+)$/);
    // "חיפה, בר יהודה 31" או "חיים לסקוב 3, עפולה"
    let city = name, address = full;
    if (m) { const [a, b] = [m[1].trim(), m[2].trim()]; if (/\d/.test(a) && !/\d/.test(b)) { address = a; city = b; } else { city = a.split(" - ")[0]; address = b; } }
    out.push({ name, city: city.replace(/^ירושלים.*/, "ירושלים"), address });
  }
  return out;
}
// מתוך https://shop.hazi-hinam.co.il/branches (העמוד נבנה בדפדפן, ולכן הרשימה כתובה כאן; נבדקה בדצמבר 2026)
const haziHinam = async () => [
  ["שרונים", "הרקון 2", "הוד השרון"], ["אם המושבות", "ראשון לציון 1", "פתח תקווה"], ["המרכבה", "המרכבה 31", "חולון"], ["הכישור", "הכישור 22", "חולון"],
  ['הלח"י', 'הלח"י 16', "ראשון לציון"], ["הכשרת היישוב", "הכשרת היישוב 3", "ראשון לציון"], ["שוק משה לוי", "משה לוי 8", "ראשון לציון"], ["רחובות", "דרך הים 1", "רחובות"],
].map(([name, address, city]) => ({ name, city, address }));
const CHAINS = { "רמי לוי": ramiLevy, "אושר עד": osherAd, "חצי חינם": haziHinam };

// ---------- איתור במפה ----------
const clean = (s = "") => s.replace(/\(.*?\)/g, " ").replace(/רח'|רחוב|שד'|שד׳|שדרות|אזור התעשייה|א\.ת\.?|מתחם|קניון|פינת.*$/g, " ").replace(/[,"]/g, " ").replace(/\s+/g, " ").trim();
async function lookup(q) {
  const u = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=3&countrycodes=il&accept-language=he&q=${encodeURIComponent(q)}`;
  const r = await fetch(u, { headers: { "User-Agent": UA_GEO, Referer: "https://zolbasal.com/" } });
  await sleep(1100);
  if (!r.ok) { if (r.status === 429) await sleep(30000); return []; }
  return r.json();
}

const prev = (() => { try { return JSON.parse(readFileSync(OUT, "utf8")); } catch { return {}; } })();
const cities = await web("https://zolbasal.com/data/cities.json").then((r) => r.json()).catch(() => JSON.parse(readFileSync(new URL("../dist/data/cities.json", import.meta.url), "utf8")));
const center = (city) => { const c = cities.find((x) => x[0] === city) || cities.find((x) => x[0].includes(city) || city.includes(x[0])); return c ? [c[3], c[4]] : null; };
const out = {};
for (const [chain, fetchList] of Object.entries(CHAINS)) {
  let list;
  try { list = await fetchList(); } catch (e) { console.log(`✗ ${chain}: ${e.message}`); out[chain] = prev[chain] || []; continue; }
  const old = new Map((prev[chain] || []).map((b) => [`${b.city}|${b.address}`, b]));
  out[chain] = [];
  let exact = 0;
  for (const b of list) {
    b.city = cityName(b.city, b.address, b.name); // כתיב אחיד: "קריית גת" ← "קרית גת"
    // סניף שעוד לא נפתח ("יפתח בשנת 2027")
    if (/יפתח|בקרוב|נפתח ב/.test(b.address + " " + b.name)) continue;
    const was = old.get(`${b.city}|${b.address}`);
    if (was?.exact) { out[chain].push(was); exact++; continue; }
    const c = center(b.city);
    let hit = null;
    for (const q of [b.address && `${clean(b.address)}, ${b.city}`, `${chain} ${b.name}, ${b.city}`].filter(Boolean)) {
      for (const h of await lookup(q)) {
        const [x, y] = toITM(+h.lat, +h.lon);
        // כתובת שזוהתה רחוק מהעיר של הסניף כנראה זוהתה לא נכון
        if (!c || Math.hypot(x - c[0], y - c[1]) <= 8) { hit = [+x.toFixed(3), +y.toFixed(3)]; break; }
      }
      if (hit) break;
    }
    if (hit) exact++;
    const xy = hit || c;
    if (!xy) { console.log(`  ? ${chain} ${b.name} (${b.city}): לא אותר`); continue; }
    out[chain].push({ ...b, x: xy[0], y: xy[1], exact: !!hit });
  }
  console.log(`${chain}: ${out[chain].length} סניפים, ${exact} במיקום מדויק (השאר לפי מרכז העיר)`);
}
writeFileSync(OUT, JSON.stringify(out, null, 1));
