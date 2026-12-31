import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = join(fileURLToPath(new URL("..", import.meta.url)), "data");
mkdirSync(DIR, { recursive: true });

// סכמה קומפקטית: ברקוד ומזהה סניף כמספרים שלמים, כדי שעשרות מיליוני מחירים ייכנסו בנפח סביר
export function openDb() {
  const db = new DatabaseSync(join(DIR, "sal.db"));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA busy_timeout = 15000;
    PRAGMA cache_size = -${1000 * +(process.env.DB_CACHE_MB || 200)};

    CREATE TABLE IF NOT EXISTS chains (
      chain_id TEXT PRIMARY KEY, name TEXT, source TEXT, last_ok TEXT, last_error TEXT, last_run TEXT
    );
    CREATE TABLE IF NOT EXISTS stores (
      sid INTEGER PRIMARY KEY, chain_id TEXT, store_id TEXT, name TEXT, sub_chain TEXT, address TEXT, city TEXT,
      UNIQUE (chain_id, store_id)
    );
    CREATE INDEX IF NOT EXISTS stores_city ON stores(city);
    CREATE TABLE IF NOT EXISTS products (
      barcode INTEGER PRIMARY KEY, name TEXT, manufacturer TEXT,
      unit_qty TEXT, quantity REAL, unit_measure TEXT, weighted INTEGER
    );
    CREATE VIRTUAL TABLE IF NOT EXISTS products_fts USING fts5(
      name, manufacturer, content='products', content_rowid='barcode', tokenize='unicode61 remove_diacritics 2'
    );
    CREATE TRIGGER IF NOT EXISTS products_ai AFTER INSERT ON products BEGIN
      INSERT INTO products_fts(rowid, name, manufacturer) VALUES (new.barcode, new.name, new.manufacturer);
    END;
    -- כל רשת קוראת למוצר בשם אחר; שומרים את כל השמות כדי שהחיפוש ימצא לפי כל אחד מהם
    CREATE TABLE IF NOT EXISTS product_names (
      barcode INTEGER, name TEXT, PRIMARY KEY (barcode, name)
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS prices (
      barcode INTEGER, sid INTEGER, price REAL,
      PRIMARY KEY (barcode, sid)
    ) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS prices_sid ON prices(sid);
    CREATE TABLE IF NOT EXISTS promos (
      barcode INTEGER, sid INTEGER, promo_id TEXT,
      description TEXT, min_qty REAL, discounted_price REAL, per_unit REAL, ends TEXT, club INTEGER,
      PRIMARY KEY (barcode, sid, promo_id)
    ) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS promos_sid ON promos(sid);
    CREATE TABLE IF NOT EXISTS files (name TEXT PRIMARY KEY, chain_id TEXT, kind TEXT, ingested_at TEXT);
    CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT);
  `);
  return db;
}

export function tx(db, fn) {
  db.exec("BEGIN");
  // אם SQLite כבר ביטל את הטרנזקציה בעצמו, ROLLBACK נכשל: מתעלמים, כדי שהשגיאה האמיתית תופיע
  try { const r = fn(); db.exec("COMMIT"); return r; } catch (e) { try { db.exec("ROLLBACK"); } catch {} throw e; }
}
