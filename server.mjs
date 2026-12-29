// שרת מקומי: מגיש את האתר ועונה מתוך מסד הנתונים שנבנה מקבצי שקיפות המחירים הרשמיים.
// מריץ עדכון אוטומטי כל שעה (בתהליך נפרד, כדי שהאתר לא ייתקע בזמן העדכון).
// הרצה: node server.mjs  ←  http://localhost:3000
import http from "node:http";
import { fork } from "node:child_process";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { openDb } from "./lib/db.mjs";
import { bestSale } from "./lib/sales.mjs";
import { loadImages, imageUrl } from "./lib/images.mjs";
import { buildIndex, search as smartSearch } from "./public/smart.js";

const PORT = process.env.PORT || 3000;
const HERE = fileURLToPath(new URL(".", import.meta.url));
const ROOT = join(HERE, "public");
const UPDATE_EVERY_MIN = +(process.env.UPDATE_EVERY_MIN || 60);
const db = openDb();

// ---------- hourly update ----------
let updating = null;
function runUpdate() {
  if (updating) return;
  console.log(`[${new Date().toLocaleTimeString("he-IL")}] מתחיל עדכון מחירים…`);
  updating = fork(join(HERE, "ingest.mjs"), [], { execArgv: ["--no-warnings"], stdio: "inherit" });
  updating.on("exit", (c) => { console.log(`[${new Date().toLocaleTimeString("he-IL")}] עדכון הסתיים (${c})`); updating = null; cache.clear(); pIndex = null; loadImages().then((x) => (images = x)); });
}
function scheduleUpdates() {
  const last = db.prepare("SELECT v FROM meta WHERE k = 'last_ingest'").get()?.v;
  const age = last ? (Date.now() - Date.parse(last)) / 60000 : Infinity;
  if (process.env.NO_UPDATE) return;
  if (age >= UPDATE_EVERY_MIN) runUpdate();
  setInterval(runUpdate, UPDATE_EVERY_MIN * 60_000);
}

// ---------- queries ----------
const cache = new Map();
const cached = (key, fn) => { if (!cache.has(key)) { cache.set(key, fn()); if (cache.size > 500) cache.delete(cache.keys().next().value); } return cache.get(key); };

// אינדקס החיפוש החכם נבנה פעם אחת בזיכרון (ונבנה מחדש אחרי כל עדכון)
let images = {};
loadImages().then((x) => (images = x));
let pIndex = null;
function productIndex() {
  if (!pIndex) {
    const alt = new Map();
    for (const r of db.prepare("SELECT barcode, name FROM product_names").iterate()) (alt.get(r.barcode) || alt.set(r.barcode, []).get(r.barcode)).push(r.name);
    const list = db.prepare(`SELECT p.barcode, p.name, p.manufacturer, COUNT(*) n, COUNT(DISTINCT s.chain_id) chains
      FROM products p JOIN prices pr ON pr.barcode = p.barcode JOIN stores s ON s.sid = pr.sid GROUP BY p.barcode`).all();
    for (const p of list) p.alias = (alt.get(p.barcode) || []).join(" ");
    pIndex = { list, index: buildIndex(list, (p) => [p.name, p.manufacturer], (p) => p.alias) };
  }
  return pIndex;
}

const ONLINE = /אונליין|online|משלוח|אינטרנט|wolt|וולט/i;

const api = {
  status() {
    return cached("status", () => ({
      lastUpdate: db.prepare("SELECT v FROM meta WHERE k = 'last_ingest'").get()?.v || null,
      updating: !!updating,
      chains: db.prepare(`SELECT c.name, c.last_ok, c.last_error, COUNT(DISTINCT s.store_id) stores
        FROM chains c LEFT JOIN stores s USING(chain_id) GROUP BY c.chain_id ORDER BY stores DESC`).all(),
      products: db.prepare("SELECT COUNT(*) n FROM products").get().n,
      prices: db.prepare("SELECT COUNT(*) n FROM prices").get().n,
    }));
  },

  cities() {
    return cached("cities", () => db.prepare(`
      SELECT s.city, COUNT(*) stores, COUNT(DISTINCT s.chain_id) chains FROM stores s
      WHERE s.city <> '' AND EXISTS (SELECT 1 FROM prices p WHERE p.sid = s.sid LIMIT 1)
      GROUP BY s.city ORDER BY stores DESC`).all());
  },

  // חיפוש חכם (אותו מנוע כמו באתר הציבורי) על כל המוצרים, ואז סינון לפי העיר
  search(q) {
    const term = (q.get("term") || "").trim(), city = q.get("city") || "", from = +(q.get("from") || 0);
    if (term.length < 2) return { items: [] };
    return cached(`s|${term}|${city}|${from}`, () => {
      const { list, index } = productIndex();
      const cands = /^\d{5,14}$/.test(term)
        ? list.filter((p) => p.barcode === +term.replace(/^0+/, ""))
        : smartSearch(index, term, (p) => p.chains * 10000 + p.n, 400);
      if (!cands.length) return { items: [] };
      const ids = cands.map((p) => p.barcode);
      const stats = new Map(db.prepare(`
        SELECT pr.barcode, MIN(pr.price) mn, MAX(pr.price) mx, COUNT(*) n, COUNT(DISTINCT s.chain_id) chains
        FROM prices pr CROSS JOIN stores s ON s.sid = pr.sid ${city ? "AND s.city = ?" : ""}
        WHERE pr.barcode IN (${ids.map(() => "?").join(",")}) GROUP BY pr.barcode`).all(...(city ? [city] : []), ...ids).map((r) => [r.barcode, r]));
      const found = cands.filter((p) => stats.has(p.barcode));
      return {
        items: found.slice(from, from + 20).map((p) => {
          const r = stats.get(p.barcode);
          return { id: String(p.barcode), barcode: String(p.barcode), name: p.name, manufacturer: p.manufacturer, image: imageUrl(images[p.barcode]?.u), priceMin: r.mn, priceMax: r.mx, stores: r.n, chains: r.chains };
        }),
        nextFrom: found.length > from + 20 ? from + 20 : null,
      };
    });
  },

  prices(q) {
    const id = q.get("id"), city = q.get("city") || "";
    if (!id) throw new Error("missing id");
    return cached(`p|${id}|${city}`, () => {
      const bc = +id;
      const prod = db.prepare("SELECT * FROM products WHERE barcode = ?").get(bc);
      const rows = db.prepare(`
        SELECT s.sid, pr.price, s.name store, s.address, s.city, s.sub_chain, c.name chain
        FROM prices pr JOIN stores s ON s.sid = pr.sid
        JOIN chains c ON c.chain_id = s.chain_id
        WHERE pr.barcode = ? ${city ? "AND s.city = ?" : ""}`).all(...(city ? [bc, city] : [bc]));
      const byStore = new Map();
      for (const p of db.prepare("SELECT * FROM promos WHERE barcode = ?").all(bc)) (byStore.get(p.sid) || byStore.set(p.sid, []).get(p.sid)).push(p);
      const stores = rows.map((r) => ({
        key: String(r.sid), chain: r.chain, store: r.store, address: [r.address, r.city].filter(Boolean).join(", "),
        city: r.city,
        price: r.price, sale: bestSale(r.price, byStore.get(r.sid) || [], !!prod?.weighted),
        online: ONLINE.test(r.store + " " + r.sub_chain),
      }));
      return { id, name: prod?.name || "", manufacturer: prod?.manufacturer || "", image: "", stores, source: "קבצי שקיפות מחירים רשמיים" };
    });
  },
};

// ---------- static + routing ----------
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".json": "application/json", ".png": "image/png", ".ico": "image/x-icon" };

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  try {
    if (url.pathname.startsWith("/api/")) {
      const fn = api[url.pathname.slice(5)];
      if (!fn) { res.writeHead(404).end(); return; }
      const out = fn(url.searchParams);
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(out));
      return;
    }
    const rel = normalize(decodeURIComponent(url.pathname)).replace(/^([\\/]|\.\.)+/, "") || "index.html";
    const file = join(ROOT, rel);
    if (!file.startsWith(ROOT)) { res.writeHead(403).end(); return; }
    const body = await readFile(file).catch(() => readFile(join(ROOT, "index.html")));
    res.writeHead(200, { "Content-Type": MIME[extname(file)] || "text/html; charset=utf-8" });
    res.end(body);
  } catch (e) {
    console.error(url.pathname, e.message);
    res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ error: "שגיאה בשליפת הנתונים. נסו שוב בעוד רגע." }));
  }
}).listen(PORT, process.env.HOST || "127.0.0.1", () => { // נגיש רק מהמחשב הזה
  console.log(`🛒  זול בסל רץ על http://localhost:${PORT}  (עדכון מחירים כל ${UPDATE_EVERY_MIN} דקות)`);
  scheduleUpdates();
});
