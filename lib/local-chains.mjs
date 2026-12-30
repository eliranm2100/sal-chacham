// העברת הרשתות שחוסמות גישה מחו"ל מהמחשב הביתי אל האתר הציבורי.
//   exportLocal(): במכונה בישראל (Oracle) או במחשב הביתי. אורז את הנתונים של הרשתות האלה לקובץ SQLite קטן (data/local-*.db.gz)
//   importLocal(): בשרתים של גיטהאב. מחליף את הנתונים של הרשתות האלה במסד הראשי בנתונים מכל הקבצים שהורדו
// כל מקור מעלה קובץ משלו (למשל סופר פארם חוסם גם שרתים בישראל, ולכן נשאב רק מהמחשב הביתי)
// הזיהוי לפי סניף הוא (מזהה רשת, מזהה סניף), כי מספרי הסניפים הפנימיים (sid) שונים בין המסדים.
import { DatabaseSync } from "node:sqlite";
import { rmSync, readFileSync, writeFileSync, readdirSync } from "node:fs";
import { gzipSync, gunzipSync } from "node:zlib";
import { join, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { openDb, tx } from "./db.mjs";
import { SOURCES } from "./sources.mjs";

const DATA = join(fileURLToPath(new URL("..", import.meta.url)), "data");
export const LOCAL_NAMES = SOURCES.filter((s) => s.israelOnly).map((s) => s.name);

export function exportLocal(NAMES = LOCAL_NAMES, base = "local-chains") {
  const FILE = join(DATA, `${base}.db`);
  // גם קובצי העזר של SQLite: קובץ journal שנשאר מריצה שנכשלה "משחזר" את עצמו לתוך הקובץ החדש ומפיל את האריזה
  for (const f of [FILE, FILE + "-journal", FILE + "-wal", FILE + "-shm"]) rmSync(f, { force: true });
  const db = openDb();
  db.exec(`ATTACH '${FILE.replace(/'/g, "''")}' AS L`);
  const marks = NAMES.map(() => "?").join(",");
  db.exec(`
    CREATE TABLE L.chains (chain_id TEXT PRIMARY KEY, name TEXT, last_ok TEXT, last_error TEXT);
    CREATE TABLE L.stores (chain_id TEXT, store_id TEXT, name TEXT, sub_chain TEXT, address TEXT, city TEXT, sid INTEGER);
    CREATE TABLE L.products (barcode INTEGER PRIMARY KEY, name TEXT, manufacturer TEXT, unit_qty TEXT, quantity REAL, unit_measure TEXT, weighted INTEGER);
    CREATE TABLE L.product_names (barcode INTEGER, name TEXT);
    CREATE TABLE L.prices (barcode INTEGER, chain_id TEXT, store_id TEXT, price REAL);
    CREATE TABLE L.promos (barcode INTEGER, chain_id TEXT, store_id TEXT, promo_id TEXT, description TEXT, min_qty REAL, discounted_price REAL, per_unit REAL, ends TEXT, club INTEGER);
  `);
  tx(db, () => {
    db.prepare(`INSERT INTO L.chains SELECT chain_id, name, last_ok, last_error FROM chains WHERE name IN (${marks})`).run(...NAMES);
    db.exec(`
      INSERT INTO L.stores SELECT s.chain_id, s.store_id, s.name, s.sub_chain, s.address, s.city, s.sid FROM stores s JOIN L.chains c USING(chain_id);
      INSERT INTO L.prices SELECT p.barcode, s.chain_id, s.store_id, p.price FROM prices p JOIN L.stores s ON s.sid = p.sid;
      INSERT INTO L.promos SELECT p.barcode, s.chain_id, s.store_id, p.promo_id, p.description, p.min_qty, p.discounted_price, p.per_unit, p.ends, p.club
        FROM promos p JOIN L.stores s ON s.sid = p.sid;
      INSERT INTO L.products SELECT * FROM products WHERE barcode IN (SELECT DISTINCT barcode FROM L.prices);
      INSERT INTO L.product_names SELECT * FROM product_names WHERE barcode IN (SELECT barcode FROM L.products);
    `);
  });
  const counts = db.prepare("SELECT (SELECT COUNT(*) FROM L.chains) c, (SELECT COUNT(*) FROM L.stores) s, (SELECT COUNT(*) FROM L.prices) p, (SELECT COUNT(*) FROM L.promos) m").get();
  db.exec("DETACH L");
  db.close();
  const gz = gzipSync(readFileSync(FILE), { level: 9 });
  writeFileSync(FILE + ".gz", gz);
  rmSync(FILE, { force: true });
  console.log(`נארזו ${counts.c} רשתות, ${counts.s} סניפים, ${counts.p.toLocaleString()} מחירים, ${counts.m.toLocaleString()} מבצעים → ${(gz.length / 1e6).toFixed(1)}MB`);
  return FILE + ".gz";
}

export function importLocal() {
  const files = readdirSync(DATA).filter((f) => /^local-.+\.db\.gz$/.test(f));
  if (!files.length) { console.log("אין קבצים מהמכונה בישראל או מהמחשב הביתי, מדלגים"); return; }
  for (const f of files) importFile(join(DATA, f.slice(0, -3)));
}

// רשת נכנסת רק אם הנתונים שלה חדשים יותר ממה שכבר במסד, ורק אם לא חסרים בהם הרבה סניפים.
// כך ריצה שנקטעה באמצע (או עותק יומי ישן יותר) לא מוחקת מחירים טובים יותר שכבר קיימים
function importFile(FILE) {
  writeFileSync(FILE, gunzipSync(readFileSync(FILE + ".gz")));
  const db = openDb();
  db.exec(`ATTACH '${FILE.replace(/'/g, "''")}' AS L`);
  const cur = db.prepare("SELECT last_ok, (SELECT COUNT(DISTINCT p.sid) FROM prices p JOIN stores s USING(sid) WHERE s.chain_id = c.chain_id) n FROM chains c WHERE chain_id = ?");
  const incoming = db.prepare("SELECT c.chain_id, c.name, c.last_ok, (SELECT COUNT(DISTINCT store_id) FROM L.prices p WHERE p.chain_id = c.chain_id) n FROM L.chains c").all();
  db.exec("CREATE TEMP TABLE IF NOT EXISTS pick (chain_id TEXT PRIMARY KEY); DELETE FROM pick;");
  const add = db.prepare("INSERT INTO pick VALUES (?)");
  const taken = [];
  for (const c of incoming) {
    const old = cur.get(c.chain_id);
    if (!c.last_ok) { console.log(`  ${c.name}: אין עדכון שהושלם, נשארים הנתונים הקיימים`); continue; }
    if (old?.last_ok && c.last_ok <= old.last_ok) continue;
    if (old?.n && c.n < old.n * 0.7) { console.log(`  ${c.name}: רק ${c.n} סניפים עם מחירים (במסד ${old.n}), נשארים הנתונים הקיימים`); continue; }
    add.run(c.chain_id);
    taken.push(c.name);
  }
  if (taken.length) tx(db, () => {
    db.exec(`
      INSERT INTO chains(chain_id, name, source, last_ok, last_error) SELECT chain_id, name, 'local', last_ok, last_error FROM L.chains WHERE chain_id IN (SELECT chain_id FROM pick)
        ON CONFLICT(chain_id) DO UPDATE SET name = excluded.name, source = 'local', last_ok = excluded.last_ok, last_error = excluded.last_error;
      DELETE FROM prices WHERE sid IN (SELECT s.sid FROM stores s JOIN pick USING(chain_id));
      DELETE FROM promos WHERE sid IN (SELECT s.sid FROM stores s JOIN pick USING(chain_id));
      INSERT INTO stores(chain_id, store_id, name, sub_chain, address, city)
        SELECT chain_id, store_id, name, sub_chain, address, city FROM L.stores WHERE chain_id IN (SELECT chain_id FROM pick)
        ON CONFLICT(chain_id, store_id) DO UPDATE SET name = excluded.name, sub_chain = excluded.sub_chain, address = excluded.address, city = excluded.city;
      INSERT OR IGNORE INTO products SELECT * FROM L.products;
      INSERT OR IGNORE INTO product_names SELECT * FROM L.product_names;
      INSERT OR REPLACE INTO prices SELECT p.barcode, s.sid, p.price FROM L.prices p JOIN stores s ON s.chain_id = p.chain_id AND s.store_id = p.store_id
        WHERE p.chain_id IN (SELECT chain_id FROM pick);
      INSERT OR REPLACE INTO promos SELECT p.barcode, s.sid, p.promo_id, p.description, p.min_qty, p.discounted_price, p.per_unit, p.ends, p.club
        FROM L.promos p JOIN stores s ON s.chain_id = p.chain_id AND s.store_id = p.store_id WHERE p.chain_id IN (SELECT chain_id FROM pick);
    `);
  });
  db.exec("DETACH L");
  db.close();
  rmSync(FILE, { force: true });
  console.log(`${basename(FILE)}: ${taken.length ? `יובאו ${taken.join(", ")}` : "אין נתונים חדשים יותר"}`);
}
