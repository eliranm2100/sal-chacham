// בונה גרסה סטטית של האתר (לאירוח ב-GitHub Pages) מתוך מסד הנתונים.
// כל המוצרים וכל המחירים, מחולקים לקבצים קטנים כדי שהטלפון יטען רק מה שצריך:
//   data/meta.json       – זמן עדכון ומצב כל רשת
//   data/stores.json     – כל הסניפים
//   data/cities.json     – ערים עם מספר סניפים
//   data/products.json   – אינדקס חיפוש של כל המוצרים
//   data/buckets.json    – הברקוד הראשון בכל קובץ מחירים
//   data/p/<n>.json      – מחירים (ומבצעים) של קבוצת מוצרים בכל הסניפים
import { mkdirSync, rmSync, writeFileSync, readFileSync, cpSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { openDb } from "./lib/db.mjs";
import { bestSale } from "./lib/sales.mjs";
import { loadImages } from "./lib/images.mjs";
import { bestName, otherNames, sizeInfo } from "./lib/names.mjs";
import { loadGeo } from "./lib/geo.mjs";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const OUT = join(HERE, "dist");
const BUCKET_BYTES = 120_000;
const ONLINE = /אונליין|online|משלוח|אינטרנט|wolt|וולט/i;

const db = openDb();
rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, "data", "p"), { recursive: true });
cpSync(join(HERE, "public"), OUT, { recursive: true });
// מסמן לאפליקציה שהיא רצה במצב סטטי
// ?v=<גרסה> על כל קובץ קוד, כדי שהדפדפן לא יריץ גרסה ישנה מהמטמון אחרי עדכון
const V = Date.now().toString(36);
const html = readFileSync(join(OUT, "index.html"), "utf8")
  .replace("<script src=\"app.js\"", `<script>window.SAL_STATIC = true</script>\n  <script src="app.js?v=${V}"`)
  .replace("href=\"styles.css\"", `href="styles.css?v=${V}"`);
writeFileSync(join(OUT, "index.html"), html);
for (const f of ["app.js", "search-worker.js"]) {
  const p = join(OUT, f);
  writeFileSync(p, readFileSync(p, "utf8").replace(/from "\.\/([\w-]+\.js)"/g, (m, f) => `from "./${f}?v=${V}"`).replace("\"search-worker.js\"", `"search-worker.js?v=${V}"`));
}
writeFileSync(join(OUT, ".nojekyll"), "");
const put = (name, obj) => writeFileSync(join(OUT, "data", name), JSON.stringify(obj));

// ---------- רשתות וסניפים ----------
const chains = db.prepare(`SELECT c.chain_id, c.name, c.last_ok, c.last_error, COUNT(s.sid) stores
  FROM chains c LEFT JOIN stores s USING(chain_id) GROUP BY c.chain_id ORDER BY stores DESC`).all();
// רשת שמפרסמת תחת כמה מזהים (למשל סיטי מרקט) מוצגת פעם אחת
const byName = new Map();
for (const c of chains) {
  const g = byName.get(c.name) || byName.set(c.name, { name: c.name, stores: 0, last_ok: null, last_error: null }).get(c.name);
  g.stores += c.stores;
  if (c.last_ok && (!g.last_ok || c.last_ok > g.last_ok)) g.last_ok = c.last_ok;
  g.last_error = g.last_error || c.last_error;
}
const chainList = [...byName.values()].sort((a, b) => b.stores - a.stores);
const nameIdx = new Map(chainList.map((c, i) => [c.name, i]));
const chainIdx = new Map(chains.map((c) => [c.chain_id, nameIdx.get(c.name)]));
const stores = db.prepare("SELECT sid, chain_id, name, address, city, sub_chain FROM stores").all();
put("stores.json", {
  chains: chainList.map((c) => c.name),
  // [sid, אינדקס רשת, שם, כתובת, עיר, אונליין]
  stores: stores.map((s) => [s.sid, chainIdx.get(s.chain_id), s.name, s.address, s.city, ONLINE.test(s.name + " " + s.sub_chain) ? 1 : 0]),
});
// [עיר, סניפים, רשתות, מזרח, צפון] (ק"מ ברשת ישראל, לחישוב "עד X ק"מ")
const geo = await loadGeo();
let settlements = [];
try { settlements = JSON.parse(readFileSync(join(HERE, "data", "settlements.json"), "utf8")); } catch {}
const codeOf = new Map(settlements.map((s) => [s.name, s.code]));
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

const products = [];
const buckets = [];
let bucket = null, size = 0, nPrices = 0;
const flush = () => {
  if (!bucket) return;
  writeFileSync(join(OUT, "data", "p", `${buckets.length - 1}.json`), JSON.stringify(bucket));
  bucket = null; size = 0;
};
function emit(barcode, rows, names) {
  if (!bucket) { bucket = { sales: [], items: {}, names: {} }; buckets.push(barcode); }
  if (names.length) bucket.names[barcode] = names;
  const promos = promosFor(barcode);
  const saleIdx = new Map();
  const list = rows.map((r) => {
    const sale = promos.has(r.sid) ? bestSale(r.price, promos.get(r.sid)) : null;
    if (!sale) return [r.sid, r.price];
    const k = JSON.stringify(sale);
    if (!saleIdx.has(k)) { saleIdx.set(k, bucket.sales.length); bucket.sales.push([sale.price, sale.minQty, sale.desc, sale.club ? 1 : 0]); }
    return [r.sid, r.price, saleIdx.get(k)];
  });
  bucket.items[barcode] = list;
  size += 14 * list.length + 30;
  nPrices += list.length;
  if (size >= BUCKET_BYTES) flush();
}

const prodInfo = db.prepare("SELECT barcode, name, manufacturer, quantity, unit_qty, unit_measure, weighted FROM products ORDER BY barcode").iterate();
let info = prodInfo.next();
let cur = null, rows = [];
const finish = () => {
  if (cur == null || !rows.length) return;
  while (!info.done && info.value.barcode < cur) info = prodInfo.next();
  const p = !info.done && info.value.barcode === cur ? info.value : { name: "", manufacturer: "" };
  let min = Infinity, max = -Infinity, cheap = 0, mask = 0;
  const seen = new Set();
  for (const r of rows) {
    const c = chainOf.get(r.sid);
    if (!seen.has(c)) { seen.add(c); mask += 2 ** c; }
    if (r.price < min) { min = r.price; cheap = c; }
    if (r.price > max) max = r.price;
  }
  const alts = altNames.get(cur) || [];
  const name = bestName(p.name, alts);
  const [size, per, unit] = sizeInfo(p.quantity, p.unit_qty, p.unit_measure, p.weighted);
  // [ברקוד, שם, יצרן, סניפים, רשתות, מינ', מקס', שמות נוספים, תמונה, הרשת הכי זולה, מסכת רשתות, גודל, מחלק ליחידת מידה, סוג יחידה]
  products.push([String(cur), name, p.manufacturer, rows.length, seen.size, min, max, aliasesOf(cur, name, p.name), images[cur]?.u || "", cheap, mask, size, per ? +per.toFixed(3) : 0, unit]);
  emit(cur, rows, otherNames(name, [p.name, ...alts]));
};
for (const r of db.prepare("SELECT barcode, sid, price FROM prices ORDER BY barcode").iterate()) {
  if (r.barcode !== cur) { finish(); cur = r.barcode; rows = []; }
  rows.push({ sid: r.sid, price: r.price });
}
finish();
flush();

// אינדקס החיפוש: שמות יצרנים במילון, ומוצרים נפוצים (6+ סניפים) בקובץ נפרד שנטען ראשון
products.sort((a, b) => b[4] - a[4] || b[3] - a[3]);
const makers = [...new Set(products.map((p) => p[2]))];
const makerIdx = new Map(makers.map((m, i) => [m, i]));
const pack = (list) => ({ m: makers, c: chainList.map((c) => c.name), p: list.map((p) => [p[0], p[1], makerIdx.get(p[2]), ...p.slice(3)]) });
put("products.json", pack(products.filter((p) => p[3] >= 6)));
put("products-rest.json", pack(products.filter((p) => p[3] < 6)));
put("buckets.json", buckets.map(String));
put("meta.json", {
  lastUpdate: db.prepare("SELECT v FROM meta WHERE k = 'last_ingest'").get()?.v || null,
  chains: chainList,
  products: products.length,
  prices: nPrices,
});
db.close();
console.log(`נבנה dist/: ${products.length.toLocaleString()} מוצרים, ${nPrices.toLocaleString()} מחירים, ${buckets.length} קבצי מחירים, ${stores.length} סניפים`);
