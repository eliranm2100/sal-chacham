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
  updating.on("exit", (c) => { console.log(`[${new Date().toLocaleTimeString("he-IL")}] עדכון הסתיים (${c})`); updating = null; cache.clear(); });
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

const ONLINE = /אונליין|online|משלוח|אינטרנט|wolt|וולט/i;

function ftsQuery(term) {
  const toks = term.replace(/["'*()^:%״׳-]/g, " ").split(/\s+/).filter(Boolean).slice(0, 6);
  return toks.length ? toks.map((t) => `"${t}"*`).join(" AND ") : null;
}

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

  search(q) {
    const term = (q.get("term") || "").trim(), city = q.get("city") || "", from = +(q.get("from") || 0);
    if (term.length < 2) return { items: [] };
    return cached(`s|${term}|${city}|${from}`, () => {
      const isCode = /^\d{5,14}$/.test(term);
      const match = isCode ? null : ftsQuery(term);
      if (!isCode && !match) return { items: [] };
      const cand = isCode
        ? `SELECT barcode id FROM products WHERE barcode = ?`
        : `SELECT rowid id FROM products_fts WHERE products_fts MATCH ? LIMIT 4000`;
      const sql = `WITH m AS (${cand})
        SELECT p.barcode, p.name, p.manufacturer, MIN(pr.price) mn, MAX(pr.price) mx, COUNT(*) n, COUNT(DISTINCT s.chain_id) chains
        FROM m CROSS JOIN products p ON p.barcode = m.id
        CROSS JOIN prices pr ON pr.barcode = p.barcode
        CROSS JOIN stores s ON s.sid = pr.sid ${city ? "AND s.city = ?" : ""}
        GROUP BY p.barcode ORDER BY chains DESC, n DESC LIMIT 21 OFFSET ?`;
      const args = [isCode ? +term : match, ...(city ? [city] : []), from];
      const rows = db.prepare(sql).all(...args);
      return {
        items: rows.slice(0, 20).map((r) => ({ id: String(r.barcode), barcode: String(r.barcode), name: r.name, manufacturer: r.manufacturer, image: "", priceMin: r.mn, priceMax: r.mx, stores: r.n, chains: r.chains })),
        nextFrom: rows.length > 20 ? from + 20 : null,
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
        price: r.price, sale: bestSale(r.price, byStore.get(r.sid) || []),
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
}).listen(PORT, () => {
  console.log(`🛒  סל חכם רץ על http://localhost:${PORT}  (עדכון מחירים כל ${UPDATE_EVERY_MIN} דקות)`);
  scheduleUpdates();
});
