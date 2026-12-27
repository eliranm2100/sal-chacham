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

const HERE = fileURLToPath(new URL(".", import.meta.url));
const OUT = join(HERE, "dist");
const BUCKET_BYTES = 120_000;
const ONLINE = /אונליין|online|משלוח|אינטרנט|wolt|וולט/i;

const db = openDb();
rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, "data", "p"), { recursive: true });
cpSync(join(HERE, "public"), OUT, { recursive: true });
// מסמן לאפליקציה שהיא רצה במצב סטטי
const html = readFileSync(join(OUT, "index.html"), "utf8").replace("<script src=\"app.js\"", "<script>window.SAL_STATIC = true</script>\n  <script src=\"app.js\"");
writeFileSync(join(OUT, "index.html"), html);
writeFileSync(join(OUT, ".nojekyll"), "");
const put = (name, obj) => writeFileSync(join(OUT, "data", name), JSON.stringify(obj));

// ---------- רשתות וסניפים ----------
const chains = db.prepare(`SELECT c.chain_id, c.name, c.last_ok, c.last_error, COUNT(s.sid) stores
  FROM chains c LEFT JOIN stores s USING(chain_id) GROUP BY c.chain_id ORDER BY stores DESC`).all();
const chainIdx = new Map(chains.map((c, i) => [c.chain_id, i]));
const stores = db.prepare("SELECT sid, chain_id, name, address, city, sub_chain FROM stores").all();
put("stores.json", {
  chains: chains.map((c) => c.name),
  // [sid, אינדקס רשת, שם, כתובת, עיר, אונליין]
  stores: stores.map((s) => [s.sid, chainIdx.get(s.chain_id), s.name, s.address, s.city, ONLINE.test(s.name + " " + s.sub_chain) ? 1 : 0]),
});
put("cities.json", db.prepare(`SELECT s.city, COUNT(*) stores, COUNT(DISTINCT s.chain_id) chains FROM stores s
  WHERE s.city <> '' AND EXISTS (SELECT 1 FROM prices p WHERE p.sid = s.sid LIMIT 1)
  GROUP BY s.city ORDER BY stores DESC`).all().map((c) => [c.city, c.stores, c.chains]));

// ---------- מחירים, לפי סדר ברקוד, בקבצים של ~120KB ----------
const chainOf = new Map(stores.map((s) => [s.sid, s.chain_id]));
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
const aliasesOf = (bc, main) => {
  const have = new Set(String(main).split(/\s+/));
  const extra = new Set();
  for (const n of altNames.get(bc) || []) for (const w of n.split(/\s+/)) if (w && !have.has(w)) extra.add(w);
  return [...extra].join(" ").slice(0, 160);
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
function emit(barcode, rows) {
  if (!bucket) { bucket = { sales: [], items: {} }; buckets.push(barcode); }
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

const prodInfo = db.prepare("SELECT barcode, name, manufacturer FROM products ORDER BY barcode").iterate();
let info = prodInfo.next();
let cur = null, rows = [];
const finish = () => {
  if (cur == null || !rows.length) return;
  while (!info.done && info.value.barcode < cur) info = prodInfo.next();
  const p = !info.done && info.value.barcode === cur ? info.value : { name: "", manufacturer: "" };
  const prices = rows.map((r) => r.price);
  const nChains = new Set(rows.map((r) => chainOf.get(r.sid))).size;
  // [ברקוד, שם, יצרן, מספר סניפים, מספר רשתות, מחיר מינימלי, מחיר מקסימלי, שמות נוספים, תמונה]
  products.push([String(cur), p.name, p.manufacturer, rows.length, nChains, Math.min(...prices), Math.max(...prices), aliasesOf(cur, p.name), images[cur]?.u || ""]);
  emit(cur, rows);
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
const pack = (list) => ({ m: makers, p: list.map((p) => [p[0], p[1], makerIdx.get(p[2]), p[3], p[4], p[5], p[6], p[7], p[8]]) });
put("products.json", pack(products.filter((p) => p[3] >= 6)));
put("products-rest.json", pack(products.filter((p) => p[3] < 6)));
put("buckets.json", buckets.map(String));
put("meta.json", {
  lastUpdate: db.prepare("SELECT v FROM meta WHERE k = 'last_ingest'").get()?.v || null,
  chains: chains.map((c) => ({ name: c.name, stores: c.stores, last_ok: c.last_ok, last_error: c.last_error })),
  products: products.length,
  prices: nPrices,
});
db.close();
console.log(`נבנה dist/: ${products.length.toLocaleString()} מוצרים, ${nPrices.toLocaleString()} מחירים, ${buckets.length} קבצי מחירים, ${stores.length} סניפים`);
