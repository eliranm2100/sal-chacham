// סופר פארם חוסם שרתים (גם את Oracle בישראל וגם את גיטהאב), ולכן הנתונים שלו מגיעים מהמאגר הפתוח של
// OpenIsraeliSupermarkets בקגל: עותק יומי של הקבצים שהרשת מפרסמת, אחרי המרה ל-CSV.
//   https://www.kaggle.com/datasets/erlichsefi/israeli-supermarkets-2024 (רישיון CC BY-NC-SA 3.0 IGO)
// הכלי בונה את data/local-superpharm.db.gz באותו מבנה כמו exportLocal (lib/local-chains.mjs),
// כך שהעדכון בענן (update.yml) מייבא אותו בדיוק כמו קובץ שהגיע מהמכונה בישראל. שאר הרשתות לא מושפעות.
// בקובצי ה-CSV תא ריק פירושו "כמו בשורה שמעל", ו-'' פירושו ערך ריק.
// UPLOAD=1: מעלה את הקובץ לשחרור local-data, אלא אם יש שם כבר נתונים חדשים יותר (מהמחשב הביתי)
import { DatabaseSync } from "node:sqlite";
import { rmSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { gzipSync, gunzipSync } from "node:zlib";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadCities, cityName } from "../lib/cities.mjs";

const DATA = join(fileURLToPath(new URL("..", import.meta.url)), "data");
const FILE = join(DATA, "local-superpharm.db");
const DATASET = "https://www.kaggle.com/api/v1/datasets/download/erlichsefi/israeli-supermarkets-2024/superpharm%2F";
const CHAIN = "7290172900007";
const NAME = "סופר פארם";
const REPO = "eliranm2100/sal-chacham";

const num = (s) => { const n = parseFloat(String(s ?? "").replace(",", ".")); return Number.isFinite(n) ? n : null; };
const code = (s) => String(s || "").trim().replace(/^0+/, "");
const validCode = (c) => /^\d{7,14}$/.test(c);
const storeOf = (s) => String(parseInt(s, 10));
// PriceFull7290172900007-000-201-20261229-070052.xml → "20261229070052"
const tsOf = (f) => (f.match(/-(\d{8})-?(\d{4,6})\.\w+$/) || []).slice(1).join("").padEnd(14, "0");
// שעון ישראל → ISO
const isoOf = (ts) => { const d = new Date(`${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}T${ts.slice(8, 10)}:${ts.slice(10, 12)}:${ts.slice(12, 14)}+02:00`); return d.toISOString(); };

/** קורא CSV מהמאגר שורה אחרי שורה, עם השלמת תאים ריקים מהשורה הקודמת */
export async function* rows(name) {
  const res = await fetch(DATASET + name, { headers: { "user-agent": "zolbasal.com" } });
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  const dec = new TextDecoder();
  let head = null, prev = [], field = "", row = [], quoted = false, wasQuoted = false, buf = "";
  // תא ריק בלי מרכאות = כמו בשורה שמעל; "" או '' = ערך ריק
  const push = () => { row.push(field === "" && !wasQuoted ? null : field === "''" ? "" : field); field = ""; wasQuoted = false; };
  const end = function* () {
    push();
    if (!head) head = row.map((h) => (h ?? "").trim());
    else if (row.length > 1) {
      const full = row.map((v, i) => v ?? prev[i] ?? "");
      prev = full;
      yield Object.fromEntries(head.map((h, i) => [h, full[i] ?? ""]));
    }
    row = [];
  };
  for await (const chunk of res.body) {
    buf += dec.decode(chunk, { stream: true });
    let i = 0;
    for (; i < buf.length; i++) {
      const c = buf[i];
      if (quoted) {
        if (c === '"') { if (buf[i + 1] === '"') { field += '"'; i++; } else if (i + 1 === buf.length) break; else quoted = false; }
        else field += c;
      } else if (c === '"') { quoted = true; wasQuoted = true; }
      else if (c === ",") push();
      else if (c === "\n") yield* end();
      else if (c !== "\r") field += c;
    }
    buf = buf.slice(i);
  }
  if (field || row.length) yield* end();
}

// אותם כללים כמו ב-lib/ingest.mjs
function priceRow(r) {
  const bc = code(r.itemcode), price = num(r.itemprice);
  if (r.itemtype === "0" || !validCode(bc) || !price || price <= 0 || price > 5000) return null;
  return [+bc, price, r.itemname || r.manufactureitemdescription || "", r.manufacturename || "", r.unitqty || "", num(r.quantity), r.unitofmeasure || "", r.bisweighted === "1" ? 1 : 0];
}
const today = new Date().toISOString().slice(0, 10);
export function promoRows(r) {
  let g;
  try { g = JSON.parse(r.groups || "{}"); } catch { return []; }
  const groups = [g.group ?? []].flat();
  if (r.additionaliscoupon === "1" || /קופון|ניסיון|טסט|בדיקה|מתנה/.test(r.promotiondescription || "")) return [];
  const ends = (r.promotionenddatetime || "").slice(0, 10);
  if (ends && ends < today) return [];
  const club = String(r.clubid || "0").trim();
  const isClub = club && !/^0\b/.test(club) ? 1 : 0;
  const out = [];
  for (const gr of groups) {
    if (num(gr.minpurchaseamount) > 0) continue;
    const items = [gr.promotionitems?.promotionitem ?? []].flat();
    if (!items.length || items.length > 150) continue;
    for (const it of items) {
      const bc = code(it.itemcode);
      const dp = num(it.discountedprice), per = num(it.discountedpricepermida);
      if (!validCode(bc) || (!(dp > 0) && !(per > 0))) continue;
      out.push([+bc, r.promotionid || "", r.promotiondescription || "", Math.max(1, num(it.minqty) || 1), dp, per, ends, isClub]);
    }
  }
  return out;
}

/** לכל סניף: הקובץ המלא האחרון, ואחריו קובצי העדכון שהתפרסמו אחריו */
async function collect(fullName, incName, parse, key) {
  const stores = new Map(); // storeId → { ts, items: Map(key → row) }
  let newest = "";
  for await (const r of rows(fullName)) {
    const ts = tsOf(r.file_name), id = storeOf(r.storeid);
    if (id === "NaN") continue;
    let s = stores.get(id);
    if (!s || ts > s.ts) stores.set(id, (s = { ts, items: new Map() }));
    if (ts < s.ts) continue;
    if (ts > newest) newest = ts;
    for (const x of parse(r)) s.items.set(key(x), x);
  }
  const incs = [];
  for await (const r of rows(incName)) incs.push(r);
  incs.sort((a, b) => tsOf(a.file_name).localeCompare(tsOf(b.file_name)));
  for (const r of incs) {
    const ts = tsOf(r.file_name), s = stores.get(storeOf(r.storeid));
    if (!s || ts <= s.ts) continue;
    if (ts > newest) newest = ts;
    for (const x of parse(r)) s.items.set(key(x), x);
  }
  return { stores, newest };
}

if (import.meta.main) await main();
async function main() {
mkdirSync(DATA, { recursive: true });
await loadCities();
const t0 = Date.now();
const prices = await collect("price_full_file_super_pharm.csv", "price_file_super_pharm.csv", (r) => { const x = priceRow(r); return x ? [x] : []; }, (x) => x[0]);
console.log(`מחירים: ${prices.stores.size} סניפים (${((Date.now() - t0) / 1000).toFixed(0)} שנ')`);
// מפתח המבצע: (ברקוד, מספר המבצע), כמו ב-promos במסד
const promos = await collect("promo_full_file_super_pharm.csv", "promo_file_super_pharm.csv", promoRows, (x) => x[0] + "|" + x[1]);
console.log(`מבצעים: ${promos.stores.size} סניפים (${((Date.now() - t0) / 1000).toFixed(0)} שנ')`);
const storeRows = [];
for await (const r of rows("store_file_super_pharm.csv")) storeRows.push(r);

if (prices.stores.size < 50) throw new Error(`רק ${prices.stores.size} סניפים עם מחירים: לא מחליפים את הנתונים הקיימים`);

for (const f of [FILE, FILE + "-journal", FILE + "-wal", FILE + "-shm"]) rmSync(f, { force: true });
const db = new DatabaseSync(FILE);
db.exec(`
  CREATE TABLE chains (chain_id TEXT PRIMARY KEY, name TEXT, last_ok TEXT, last_error TEXT);
  CREATE TABLE stores (chain_id TEXT, store_id TEXT, name TEXT, sub_chain TEXT, address TEXT, city TEXT, sid INTEGER);
  CREATE TABLE products (barcode INTEGER PRIMARY KEY, name TEXT, manufacturer TEXT, unit_qty TEXT, quantity REAL, unit_measure TEXT, weighted INTEGER);
  CREATE TABLE product_names (barcode INTEGER, name TEXT);
  CREATE TABLE prices (barcode INTEGER, chain_id TEXT, store_id TEXT, price REAL);
  CREATE TABLE promos (barcode INTEGER, chain_id TEXT, store_id TEXT, promo_id TEXT, description TEXT, min_qty REAL, discounted_price REAL, per_unit REAL, ends TEXT, club INTEGER);
  BEGIN;
`);
// last_ok = מועד הקובץ החדש ביותר אצל הרשת, כדי שהאתר יציג בכנות כמה הנתונים עדכניים
db.prepare("INSERT INTO chains VALUES (?, ?, ?, NULL)").run(CHAIN, NAME, isoOf(prices.newest > promos.newest ? prices.newest : promos.newest));
const ins = {
  store: db.prepare("INSERT INTO stores VALUES (?, ?, ?, ?, ?, ?, NULL)"),
  product: db.prepare("INSERT OR IGNORE INTO products VALUES (?, ?, ?, ?, ?, ?, ?)"),
  name: db.prepare("INSERT INTO product_names VALUES (?, ?)"),
  price: db.prepare("INSERT INTO prices VALUES (?, ?, ?, ?)"),
  promo: db.prepare("INSERT INTO promos VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"),
};
const seenStores = new Set();
for (const s of storeRows) {
  const id = storeOf(s.storeid);
  if (id === "NaN" || seenStores.has(id)) continue;
  seenStores.add(id);
  ins.store.run(CHAIN, id, s.storename || `סניף ${id}`, s.subchainname || "", s.address || "", cityName(s.city, s.address, s.storename));
}
const names = new Set();
let nPrices = 0, nPromos = 0;
for (const [id, s] of prices.stores) {
  if (!seenStores.has(id)) { ins.store.run(CHAIN, id, `סניף ${id}`, "", "", ""); seenStores.add(id); }
  for (const r of s.items.values()) {
    ins.product.run(r[0], r[2], r[3], r[4], r[5], r[6], r[7]);
    ins.price.run(r[0], CHAIN, id, r[1]);
    const k = r[0] + "|" + r[2];
    if (r[2] && !names.has(k)) { names.add(k); ins.name.run(r[0], r[2]); }
    nPrices++;
  }
}
for (const [id, s] of promos.stores) {
  if (!seenStores.has(id)) continue;
  for (const r of s.items.values()) { ins.promo.run(r[0], CHAIN, id, r[1], r[2], r[3], r[4], r[5], r[6], r[7]); nPromos++; }
}
db.exec("COMMIT");
db.close();
const gz = gzipSync(readFileSync(FILE), { level: 9 });
writeFileSync(FILE + ".gz", gz);
rmSync(FILE, { force: true });
console.log(`סופר פארם מהמאגר הפתוח: ${seenStores.size} סניפים, ${nPrices.toLocaleString()} מחירים, ${nPromos.toLocaleString()} מבצעים, נכון ל-${isoOf(prices.newest)} → ${(gz.length / 1e6).toFixed(1)}MB (${((Date.now() - t0) / 1000).toFixed(0)} שנ')`);

if (process.env.UPLOAD) {
  // אם המחשב הביתי העלה בינתיים נתונים חדשים יותר (הוא שואב ישירות מהרשת), לא מחליפים אותם בעותק היומי
  const mine = isoOf(prices.newest > promos.newest ? prices.newest : promos.newest);
  let theirs = "";
  try {
    const old = join(DATA, "superpharm-release.db");
    execFileSync("gh", ["release", "download", "local-data", "-p", "local-superpharm.db.gz", "-O", old + ".gz", "--clobber", "-R", REPO], { stdio: "ignore" });
    writeFileSync(old, gunzipSync(readFileSync(old + ".gz")));
    const o = new DatabaseSync(old, { readOnly: true });
    theirs = o.prepare("SELECT MAX(last_ok) t FROM chains").get()?.t || "";
    o.close();
    rmSync(old, { force: true }); rmSync(old + ".gz", { force: true });
  } catch {}
  if (theirs > mine) console.log(`לא מעלים: בשחרור יש נתונים חדשים יותר (${theirs}) מהעותק היומי (${mine})`);
  else {
    execFileSync("gh", ["release", "upload", "local-data", FILE + ".gz", "-R", REPO, "--clobber"], { stdio: "inherit" });
    console.log(`הועלה לשחרור local-data (במקום נתונים מ-${theirs || "?"})`);
  }
}
}
