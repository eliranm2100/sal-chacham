// בונה גרסה סטטית של האתר (לאירוח ב-GitHub Pages) מתוך מסד הנתונים.
// כל המוצרים וכל המחירים, מחולקים לקבצים קטנים כדי שהטלפון יטען רק מה שצריך:
//   data/meta.json       – זמן עדכון ומצב כל רשת
//   data/stores.json     – כל הסניפים
//   data/cities.json     – ערים עם מספר סניפים
//   data/products.json   – אינדקס חיפוש של כל המוצרים
//   data/buckets.json    – הברקוד הראשון בכל קובץ מחירים
//   data/p/<n>.json      – מחירים (ומבצעים) של קבוצת מוצרים בכל הסניפים
import { mkdirSync, rmSync, writeFileSync, readFileSync, cpSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { openDb } from "./lib/db.mjs";
import { bestSale, saleCondition, chainLow, chainHigh, mainland, NO_VAT_CITY } from "./lib/sales.mjs";
import { loadImages } from "./lib/images.mjs";
import { bestName, otherNames, sizeInfo, categoryOf, isSmoking } from "./lib/names.mjs";
import { unescape } from "./lib/xml.mjs";
import { loadGeo } from "./lib/geo.mjs";
import { loadStoreGeo } from "./lib/store-geo.mjs";
import { loadChainImages } from "./lib/chain-images.mjs";
import { createSeo } from "./lib/seo-pages.mjs";
import { stampCode, finishIndex } from "./lib/index-html.mjs";
import { weekMoves } from "./lib/history.mjs";
import "./tools/i18n.mjs"; // מעדכן את public/i18n לפני ההעתקה

const HERE = fileURLToPath(new URL(".", import.meta.url));
const OUT = join(HERE, "dist");
const BUCKET_BYTES = 120_000;
const ONLINE = /אונליין|online|משלוח|אינטרנט|wolt|וולט/i;

const db = openDb();
rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, "data", "p"), { recursive: true });
cpSync(join(HERE, "public"), OUT, { recursive: true });
// קבצים בינאריים גדולים (סרטון "מי אנחנו" והפוסטר שלו) נשמרים בריפו כטקסט
// base64 כי כלי ההעלאה לריפו תומכים רק בטקסט ומוגבלים בגודל בקשה: הסרטון
// בחלקים about.mp4.b64.0/.1/.2 והפוסטר about.jpg.b64. כאן מחברים את החלקים,
// מפענחים לקבצים האמיתיים בפלט ומסירים את קבצי ה-b64 מהפרסום.
const b64Parts = new Map();
for (const f of readdirSync(OUT)) {
  const m = f.match(/^(.+)\.b64(?:\.(\d+))?$/);
  if (m) (b64Parts.get(m[1]) || b64Parts.set(m[1], []).get(m[1])).push([+(m[2] ?? 0), f]);
}
for (const [name, parts] of b64Parts) {
  parts.sort((a, b) => a[0] - b[0]);
  writeFileSync(join(OUT, name), Buffer.from(parts.map(([, f]) => readFileSync(join(OUT, f), "utf8")).join(""), "base64"));
  for (const [, f] of parts) rmSync(join(OUT, f));
}
// מסמן לאפליקציה שהיא רצה במצב סטטי
// ?v=<גרסה> על כל קובץ קוד, כדי שהדפדפן לא יריץ גרסה ישנה מהמטמון אחרי עדכון
const V = Date.now().toString(36);
stampCode(OUT, V);
writeFileSync(join(OUT, ".nojekyll"), "");
const put = (name, obj) => writeFileSync(join(OUT, "data", name), JSON.stringify(obj));

// ---------- רשתות וסניפים ----------
const chains = db.prepare(`SELECT c.chain_id, c.name, c.source, c.last_ok, c.last_error, COUNT(s.sid) stores
  FROM chains c LEFT JOIN stores s USING(chain_id) GROUP BY c.chain_id ORDER BY stores DESC`).all();
// רשת שמפרסמת תחת כמה מזהים (למשל סיטי מרקט) מוצגת פעם אחת
const byName = new Map();
for (const c of chains) {
  const g = byName.get(c.name) || byName.set(c.name, { name: c.name, stores: 0, last_ok: null, last_error: null }).get(c.name);
  // רשת שנשאבת מהמחשב הביתי (חוסמת גישה מחו"ל)
  if (c.source === "local") g.home = true;
  g.stores += c.stores;
  if (c.last_ok && (!g.last_ok || c.last_ok > g.last_ok)) g.last_ok = c.last_ok;
  g.last_error = g.last_error || c.last_error;
}
const chainList = [...byName.values()].sort((a, b) => b.stores - a.stores);
const nameIdx = new Map(chainList.map((c, i) => [c.name, i]));
const chainIdx = new Map(chains.map((c) => [c.chain_id, nameIdx.get(c.name)]));
const stores = db.prepare("SELECT sid, chain_id, store_id, name, address, city, sub_chain FROM stores").all().filter((s) => !/ספירות מלאי/.test(s.name));
// ביילו שם הסניף ממשיך ב"ניתוב" ובשם של מפעיל התחנה: פרט פנימי שלא מציגים
for (const s of stores) s.name = s.name.replace(/\s*-\s*ניתוב.*$/, "").trim() || s.name;
const storeGeo = loadStoreGeo();
// רשתות שלא פרסמו את מיקומי הסניפים שלהן (למשל רמי לוי): פחות מ-20% מהסניפים עם עיר
const located = new Map();
for (const s of stores) { const c = chainIdx.get(s.chain_id), g = located.get(c) || located.set(c, [0, 0]).get(c); g[0]++; if (s.city) g[1]++; }
const noLoc = [...located].filter(([, [n, l]]) => l / n < 0.2).map(([c]) => c);
// הסניפים שלהן מהאתר הרשמי (tools/chain-branches.mjs): { אינדקס רשת: [[שם, כתובת, עיר, מזרח, צפון, מדויק]] }
let branches = {};
try {
  for (const [name, list] of Object.entries(JSON.parse(readFileSync(join(HERE, "geo", "branches.json"), "utf8"))))
    if (nameIdx.has(name) && list.length) branches[nameIdx.get(name)] = list.map((b) => [b.name, b.address, b.city, b.x, b.y, b.exact ? 1 : 0]);
} catch {}
const geo = await loadGeo();
let settlements = [];
try { settlements = JSON.parse(readFileSync(join(HERE, "data", "settlements.json"), "utf8")); } catch {}
const codeOf = new Map(settlements.map((s) => [s.name, s.code]));
// איתור כתובת שנפל רחוק מהעיר (רחוב באותו שם במקום אחר): עדיף בלי מיקום מדויק מאשר מיקום שגוי. ערים גדולות ורחבות: סף גבוה יותר
const WIDE = new Set(["ירושלים", "תל אביב - יפו", "ראשון לציון", "חיפה", "באר שבע"]);
const farOff = (g, city) => { const c = geo[codeOf.get(city)]; return !!c && Math.hypot(g[0] - c[0], g[1] - c[1]) > (WIDE.has(city) ? 12 : 6.5); };
put("stores.json", {
  chains: chainList.map((c) => c.name),
  noLoc,
  branches,
  // [sid, אינדקס רשת, שם, כתובת, עיר, אונליין, מזרח, צפון (מיקום מדויק של הסניף, אם ידוע)]
  stores: stores.map((s) => {
    const g = storeGeo[`${s.chain_id}:${s.store_id}`];
    // יש רשתות שכותבות "unknown" במקום כתובת
    // יש רשתות שרושמות כתובת אתר במקום כתובת, או באמצע הרחוב. סניף שהכתובת שלו היא רק אתר הוא חנות באינטרנט
    const site = /(https?:|www\.)\S*/i.test(s.address || ""), street = (s.address || "").replace(/(https?:|www\.)\S*/gi, " ").replace(/\bhttp\b/gi, " ").replace(/\s+/g, " ").trim();
    const address = /^(unknown|null|none|n\/a|לא ידוע|-+|0)$/i.test(street) ? "" : street;
    return [s.sid, chainIdx.get(s.chain_id), s.name, address, s.city, ONLINE.test(s.name + " " + s.sub_chain) || (site && !address) ? 1 : 0, ...(g && !farOff(g, s.city) ? g : [])];
  }),
});
// [עיר, סניפים, רשתות, מזרח, צפון] (ק"מ ברשת ישראל, לחישוב "עד X ק"מ")
put("cities.json", db.prepare(`SELECT s.city, COUNT(*) stores, COUNT(DISTINCT s.chain_id) chains FROM stores s
  WHERE s.city <> '' AND EXISTS (SELECT 1 FROM prices p WHERE p.sid = s.sid LIMIT 1)
  GROUP BY s.city ORDER BY stores DESC`).all().map((c) => [c.city, c.stores, c.chains, ...(geo[codeOf.get(c.city)] || [])]));

// ---------- מחירים, לפי סדר ברקוד, בקבצים של ~120KB ----------
const chainOf = new Map(stores.map((s) => [s.sid, chainIdx.get(s.chain_id)]));
const promoIt = db.prepare("SELECT * FROM promos ORDER BY barcode, sid").iterate();
let promoNext = promoIt.next();
function promosFor(barcode) {
  const out = new Map();
  while (!promoNext.done && promoNext.value.barcode < barcode) promoNext = promoIt.next();
  while (!promoNext.done && promoNext.value.barcode === barcode) {
    const p = promoNext.value;
    (out.get(p.sid) || out.set(p.sid, []).get(p.sid)).push(p);
    promoNext = promoIt.next();
  }
  return out;
}

// שמות נוספים של כל מוצר (כל רשת קוראת לו אחרת): רק המילים שלא מופיעות כבר בשם הראשי
const altNames = new Map();
for (const r of db.prepare("SELECT barcode, name FROM product_names").iterate()) (altNames.get(r.barcode) || altNames.set(r.barcode, []).get(r.barcode)).push(r.name);
const aliasesOf = (bc, main, orig) => {
  const have = new Set(String(main).split(/\s+/));
  const extra = new Set();
  for (const n of [orig, ...(altNames.get(bc) || [])]) for (const w of String(n).split(/\s+/)) if (w && !have.has(w)) extra.add(w);
  return [...extra].join(" ").slice(0, 70);
};
const images = await loadImages();
// תמונה: קודם צילום האריזה מרמי לוי ("rl"), אחרת Open Food Facts
const chainImgs = loadChainImages().yes;
const imgOf = (bc) => (chainImgs.has(String(bc)) ? "rl" : images[bc]?.u || "");

const products = [];
const buckets = [];
let bucket = null, size = 0, nPrices = 0;
const flush = () => {
  if (!bucket) return;
  writeFileSync(join(OUT, "data", "p", `${buckets.length - 1}.json`), JSON.stringify(bucket));
  bucket = null; size = 0;
};
// ---------- "המציאות באזור": המבצעים החזקים בכל עיר (הנחה של 15% ומעלה, על מוצרים שנמכרים ב-5 סניפים לפחות) ----------
const cityOf = new Map(stores.map((s) => [s.sid, s.city]));
const isEilat = (sid) => cityOf.get(sid) === NO_VAT_CITY;
const dealsByCity = new Map(), dealsByChain = new Map(), dealProducts = {};
const addDeal = (city, score, deal) => {
  const l = dealsByCity.get(city) || dealsByCity.set(city, []).get(city);
  l.push([score, deal]);
  if (l.length > 160) { l.sort((a, b) => b[0] - a[0]); l.length = 80; }
};
function collectDeals(barcode, info, rows, saleOf) {
  if (rows.length < 5) return;
  const same = new Map(); // מבצע זהה ברשת → [מחיר רגיל, ציון, המבצע] בכל סניף שבו הוא תקף
  const best = new Map(); // עיר → המבצע הכי טוב למוצר הזה בעיר
  for (const r of rows) {
    const sale = saleOf.get(r.sid);
    if (!sale || r.price < 2) continue;
    const pct = 1 - sale.price / r.price;
    if (pct < 0.15 || pct > 0.7) continue;
    const city = cityOf.get(r.sid) || "";
    const cond = saleCondition(sale.desc);
    const score = pct * Math.log2(2 + rows.length) * (sale.club ? 0.85 : 1) * (cond ? 0.45 : 1);
    const until = sale.until ? sale.until.slice(8, 10) + "/" + sale.until.slice(5, 7) : "";
    const deal = [String(barcode), r.sid, r.price, sale.price, sale.minQty || 1, sale.club ? 1 : 0, until, cond];
    if (!best.has(city) || best.get(city)[0] < score) best.set(city, [score, deal]);
    if (city === NO_VAT_CITY) continue;
    const key = [chainOf.get(r.sid), sale.price, sale.minQty || 1, sale.club ? 1 : 0, cond].join("|");
    (same.get(key) || same.set(key, []).get(key)).push([r.price, score, deal]);
  }
  // כל הארץ ולפי רשת: עדיפות למבצע שתקף בהרבה סניפים. מוצג המחיר הרגיל האמצעי ביניהם, ומספר הסניפים נוסף בסוף
  const bestChain = new Map(); // רשת → המבצע הכי טוב למוצר הזה ברשת
  for (const l of same.values()) {
    l.sort((a, b) => a[0] - b[0]);
    const [, score, deal] = l[l.length >> 1], total = score * Math.min(1, Math.log2(1 + l.length) / 5);
    if (!best.has("*") || best.get("*")[0] < total) best.set("*", [total, [...deal, l.length]]);
    const c = chainOf.get(deal[1]);
    if (!bestChain.has(c) || bestChain.get(c)[0] < total) bestChain.set(c, [total, [...deal, l.length]]);
  }
  for (const [c, [score, deal]] of bestChain) {
    const l = dealsByChain.get(c) || dealsByChain.set(c, []).get(c);
    l.push([score, deal]);
    if (l.length > 240) { l.sort((a, b) => b[0] - a[0]); l.length = 120; }
  }
  if (!best.size) return;
  dealProducts[barcode] = info;
  for (const [city, [score, deal]] of best) addDeal(city, score, deal);
}

let lastSaleOf = new Map();
function emit(barcode, rows, names, info, weighted) {
  if (!bucket) { bucket = { sales: [], items: {}, names: {} }; buckets.push(barcode); }
  if (names.length) bucket.names[barcode] = names;
  const promos = promosFor(barcode);
  const saleIdx = new Map(), saleOf = new Map();
  const list = rows.map((r) => {
    const sale = promos.has(r.sid) ? bestSale(r.price, promos.get(r.sid), weighted) : null;
    if (sale) saleOf.set(r.sid, sale);
    if (!sale) return [r.sid, r.price];
    const k = JSON.stringify(sale);
    if (!saleIdx.has(k)) { saleIdx.set(k, bucket.sales.length); bucket.sales.push([sale.price, sale.minQty, sale.desc, sale.club ? 1 : 0]); }
    return [r.sid, r.price, saleIdx.get(k)];
  });
  bucket.items[barcode] = list;
  if (saleOf.size) collectDeals(barcode, info, rows, saleOf);
  lastSaleOf = saleOf;
  size += 14 * list.length + 30;
  nPrices += list.length;
  if (size >= BUCKET_BYTES) flush();
  // מחיר המבצע הזול ביותר שפתוח לכולם (בלי מועדון ובלי תנאי קנייה מינימלית), להתראות על מוצרים במעקב
  // רק מבצע ליחידה אחת, שתקף בכמה סניפים של אותה רשת
  const open = new Map();
  for (const [sid, sale] of saleOf) if (!isEilat(sid) && !sale.club && !(sale.minQty > 1) && !saleCondition(sale.desc)) { const c = chainOf.get(sid); (open.get(c) || open.set(c, []).get(c)).push(sale.price); }
  return open.size ? Math.min(...[...open.values()].map((l) => chainLow(l.sort((a, b) => a - b)))) : 0;
}

// דפים קבועים למנועי חיפוש (lib/seo-pages.mjs)
const seo = createSeo({ chainNames: chainList.map((c) => c.name), stores, chainOf, isEilat, cityCode: (c) => codeOf.get(c) });
const prodInfo = db.prepare("SELECT barcode, name, manufacturer, quantity, unit_qty, unit_measure, weighted FROM products ORDER BY barcode").iterate();
let info = prodInfo.next();
const SHOW_SMOKING = true;
let cur = null, rows = [], nOdd = 0, nSmoke = 0;
const finish = () => {
  if (cur == null || !rows.length) return;
  while (!info.done && info.value.barcode < cur) info = prodInfo.next();
  const p = !info.done && info.value.barcode === cur ? info.value : { name: "", manufacturer: "" };
  // מחיר שרחוק מאוד מהמחיר האמצעי במוצר נפוץ הוא טעות בקובץ של הרשת (למשל 636.90 במקום 36.90)
  if (rows.length >= 20) {
    const mid = rows.map((r) => r.price).sort((a, b) => a - b)[rows.length >> 1], ok = rows.filter((r) => r.price <= mid * 5 && r.price >= mid * 0.15);
    nOdd += rows.length - ok.length;
    rows = ok;
  }
  let min = Infinity, max = -Infinity, cheap = 0, mask = 0;
  const seen = new Map();
  const land = mainland(rows, isEilat), all = new Set(rows.map((r) => chainOf.get(r.sid)));
  for (const r of land) { const c = chainOf.get(r.sid); (seen.get(c) || seen.set(c, []).get(c)).push(r.price); }
  for (const c of all) mask += 2 ** c;
  for (const [c, l] of seen) {
    l.sort((a, b) => a - b);
    if (chainLow(l) < min) { min = chainLow(l); cheap = c; }
    max = Math.max(max, chainHigh(l));
  }
  const alts = altNames.get(cur) || [];
  const name = bestName(p.name, alts);
  if (!SHOW_SMOKING && isSmoking(name)) { nSmoke++; return; }
  p.manufacturer = unescape(p.manufacturer || "");
  const [size, per, unit] = sizeInfo(p.quantity, p.unit_qty, p.unit_measure, p.weighted, name);
  // [ברקוד, שם, יצרן, סניפים, רשתות, מינ', מקס', שמות נוספים, תמונה, הרשת הכי זולה, מסכת רשתות, גודל, מחלק ליחידת מידה, סוג יחידה]
  const cat = categoryOf(name);
  products.push([String(cur), name, p.manufacturer, rows.length, all.size, min, max, aliasesOf(cur, name, p.name), imgOf(cur), cheap, mask, size, per ? +per.toFixed(3) : 0, unit, cat]);
  products[products.length - 1].push(emit(cur, rows, otherNames(name, [p.name, ...alts]), [name, imgOf(cur), size, rows.length], !!p.weighted) || 0);
  seo.add(cur, { name, maker: /^[\s\-.,_*?]*$|^(לא ידוע|כללי|unknown)$/i.test(p.manufacturer || "") ? "" : p.manufacturer, size, img: imgOf(cur), cat, per, unit, ctrl: /פיקוח|מפוקח/.test([p.name, ...alts].join(" ")) }, rows, lastSaleOf);
};
for (const r of db.prepare("SELECT barcode, sid, price FROM prices ORDER BY barcode").iterate()) {
  if (r.barcode !== cur) { finish(); cur = r.barcode; rows = []; }
  rows.push({ sid: r.sid, price: r.price });
}
finish();
flush();
console.log(`מחירים חריגים שלא נכנסו: ${nOdd.toLocaleString()}${nSmoke ? ` · מוצרי עישון שהוסתרו: ${nSmoke}` : ""}`);

// אינדקס החיפוש: שמות יצרנים במילון, ומוצרים נפוצים (100+ סניפים) בקובץ קטן שנטען ראשון. השאר נטענים ברקע או כשצריך אותם
products.sort((a, b) => b[4] - a[4] || b[3] - a[3]);
const POPULAR = 100;
const pack = (list) => {
  const makers = [...new Set(list.map((p) => p[2]))];
  const makerIdx = new Map(makers.map((m, i) => [m, i]));
  return { m: makers, c: chainList.map((c) => c.name), p: list.map((p) => [p[0], p[1], makerIdx.get(p[2]), ...p.slice(3)]) };
};
put("products.json", pack(products.filter((p) => p[3] >= POPULAR)));
// בשני חלקים: באירוח של Cloudflare קובץ אחד מוגבל ל-25MB
const rest = products.filter((p) => p[3] < POPULAR), half = Math.ceil(rest.length / 2);
put("products-rest.json", pack(rest.slice(0, half)));
put("products-rest2.json", pack(rest.slice(half)));
put("buckets.json", buckets.map(String));

const week = weekMoves(db); // מה התייקר השבוע; null עד שיש שני ימים להשוות
// deals.json: { p: {ברקוד: [שם, תמונה, גודל, סניפים]}, c: {עיר: [[ברקוד, sid, מחיר רגיל, מחיר מבצע, כמות, מועדון, עד, תנאי, סניפים (רק ב"*")], ...]} }
// העיר "*" = כל הארץ, "" = סניפים בלי מיקום ידוע
{
  const c = {}, used = new Set();
  for (const [city, l] of dealsByCity) {
    l.sort((a, b) => b[0] - a[0]);
    c[city] = l.slice(0, city === "*" ? 150 : 60).map(([, d]) => d);
    for (const d of c[city]) used.add(d[0]);
  }
  // מבצעים לפי רשת, לדפי "מבצעי [רשת] השבוע"
  const chainDeals = {};
  for (const [c, l] of dealsByChain) {
    l.sort((a, b) => b[0] - a[0]);
    chainDeals[c] = l.slice(0, 60).map(([, d]) => d);
    for (const d of chainDeals[c]) used.add(d[0]);
  }
  const p = {};
  for (const bc of used) p[bc] = dealProducts[bc];
  put("deals.json", { p, c });
  const today = Math.floor((Date.now() - Date.UTC(2026, 0, 1)) / 864e5);
  let lastQ = null, oldQ = null;
  try {
    lastQ = db.prepare("SELECT avg FROM history WHERE barcode = ? AND day >= ? ORDER BY day DESC LIMIT 1");
    oldQ = db.prepare("SELECT avg FROM history WHERE barcode = ? AND day BETWEEN ? AND ? ORDER BY day DESC LIMIT 1");
  } catch {}
  // הדוחות החודשיים הקודמים (data/reports.json, נשמר בין ריצות בשחרור site-state ב-GitHub)
  const REPORTS = join(HERE, "data", "reports.json");
  let reports = {};
  try { reports = JSON.parse(readFileSync(REPORTS, "utf8")); } catch {}
  const s = seo.write(OUT, {
    updated: db.prepare("SELECT v FROM meta WHERE k = 'last_ingest'").get()?.v || null,
    deals: c, dealProducts: p, chainDeals, reports, week, version: V, gameFile: join(HERE, "data", "game.json"),
    // המחיר הממוצע בארץ עכשיו ולפני כ-30 יום
    hist: (bc) => { const n = lastQ?.get(Number(bc), today - 3), o = oldQ?.get(Number(bc), today - 35, today - 28); return n?.avg && o?.avg ? { now: n.avg / 100, old: o.avg / 100 } : null; },
  });
  writeFileSync(REPORTS, JSON.stringify(s.reports));
  finishIndex(OUT, V);
  put("reports.json", s.reports);
  console.log(`דפים למנועי חיפוש: ${s.products.toLocaleString()} מוצרים, ${s.cities} ערים, ${s.chains} רשתות במדד, ${s.guides} מדריכים, ${s.recipes} מתכונים`);
}

// ---------- היסטוריית מחירים: data/h/<n>.json באותה חלוקה כמו קבצי המחירים ----------
// { ברקוד: [[יום, מינימום באגורות, ממוצע באגורות], ...] }, יום = ימים מ-1.1.2026
let nHist = 0, histFrom = null;
try {
  const bnums = buckets.map(Number);
  const bucketOf = (bc) => { let lo = 0, hi = bnums.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (bnums[mid] <= bc) lo = mid; else hi = mid - 1; } return lo; };
  mkdirSync(join(OUT, "data", "h"), { recursive: true });
  let cur = -1, acc = {};
  const flushH = () => { if (cur >= 0) writeFileSync(join(OUT, "data", "h", `${cur}.json`), JSON.stringify(acc)); acc = {}; };
  for (const r of db.prepare("SELECT barcode, day, min, avg FROM history ORDER BY barcode, day").iterate()) {
    const b = bucketOf(r.barcode);
    if (b !== cur) { flushH(); cur = b; }
    (acc[r.barcode] ||= []).push([r.day, r.min, r.avg]);
    nHist++;
    if (histFrom == null || r.day < histFrom) histFrom = r.day;
  }
  flushH();
} catch (e) { console.warn("אין היסטוריית מחירים:", e.message); }
put("meta.json", {
  lastUpdate: db.prepare("SELECT v FROM meta WHERE k = 'last_ingest'").get()?.v || null,
  chains: chainList,
  histFrom,
  week: !!week,
  build: V,
  products: products.length,
  prices: nPrices,
});
db.close();
console.log(`נבנה dist/: ${products.length.toLocaleString()} מוצרים, ${nPrices.toLocaleString()} מחירים, ${buckets.length} קבצי מחירים, ${stores.length} סניפים`);
