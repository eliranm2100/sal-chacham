// היסטוריית מחירים: לכל מוצר נשמרים המחיר הנמוך והממוצע בכל הארץ (באגורות), רק כשהם משתנים.
// יום = מספר הימים מ-1.1.2026 לפי שעון ישראל. רץ בכל עדכון; היום הנוכחי נכתב מחדש עד שהיום נגמר.
import { tx } from "./db.mjs";
import { NO_VAT_CITY } from "./sales.mjs";
import { RENAMED } from "./sources.mjs";

const EPOCH = Date.UTC(2026, 0, 1);
export const dayOf = (d = new Date()) => {
  const il = new Date(d.toLocaleString("en-US", { timeZone: "Asia/Jerusalem" }));
  return Math.floor((Date.UTC(il.getFullYear(), il.getMonth(), il.getDate()) - EPOCH) / 864e5);
};
export const dayDate = (day) => new Date(EPOCH + day * 864e5);

export function snapshotHistory(db, log = console.log) {
  db.exec(`CREATE TABLE IF NOT EXISTS history (barcode INTEGER, day INTEGER, min INTEGER, avg INTEGER, PRIMARY KEY (barcode, day)) WITHOUT ROWID`);
  const today = dayOf();
  let n = 0;
  const EILAT = `(SELECT sid FROM stores WHERE city = '${NO_VAT_CITY}')`;
  // פעם אחת: נקודות ישנות שבהן המחיר הנמוך כלל את אילת היו נראות כמו התייקרות, ולכן נמחקות
  if (db.prepare("PRAGMA user_version").get().user_version < 1) {
    db.exec(`DELETE FROM history WHERE barcode IN (SELECT DISTINCT barcode FROM prices WHERE sid IN ${EILAT}); PRAGMA user_version = 1`);
  }
  tx(db, () => {
    db.prepare("DELETE FROM history WHERE day = ?").run(today);
    // המחיר הנמוך הוא השלישי מלמטה במוצר שנמכר ב-20 סניפים ומעלה, כדי שטעות או חיסול בסניף בודד לא יקפיצו את הגרף
    // נשמר רק אם השתנה מאז הנקודה הקודמת (מינימום שונה, או ממוצע שזז ביותר מ-1%)
    n = db.prepare(`
      INSERT INTO history (barcode, day, min, avg)
      SELECT c.barcode, :today, c.mn, c.av FROM (
        SELECT barcode, CAST(ROUND(COALESCE(MIN(CASE WHEN rn = 3 AND n >= 20 THEN price END), MIN(price)) * 100) AS INTEGER) mn, CAST(ROUND(AVG(price) * 100) AS INTEGER) av
        FROM (SELECT barcode, price, ROW_NUMBER() OVER (PARTITION BY barcode ORDER BY price) rn, COUNT(*) OVER (PARTITION BY barcode) n FROM prices WHERE sid NOT IN ${EILAT}) GROUP BY barcode
      ) c
      LEFT JOIN history h ON h.barcode = c.barcode AND h.day = (SELECT MAX(day) FROM history h2 WHERE h2.barcode = c.barcode AND h2.day < :today)
      WHERE h.barcode IS NULL OR h.min <> c.mn OR ABS(h.avg - c.av) > MAX(5, c.av / 100)`).run({ today }).changes;
  });
  log(`היסטוריית מחירים: ${n.toLocaleString()} מוצרים עם נקודה חדשה היום`);
  return n;
}

// ---------- מחיר לפי רשת, לדף "מה התייקר השבוע" ----------
// למוצרים נפוצים נשמרים המחיר האמצעי בכל רשת, והרבעון התחתון והעליון בין הסניפים (באגורות), רק כשהם משתנים.
// הממוצע הארצי לא מספיק: הוא זז גם כשרשת שלמה חסרה באותו יום.
const POPULAR_STORES = 120, CHAIN_MIN_STORES = 5;
export function snapshotChains(db, log = console.log) {
  db.exec(`CREATE TABLE IF NOT EXISTS chain_history (barcode INTEGER, chain TEXT, day INTEGER, med INTEGER, lo INTEGER, hi INTEGER, PRIMARY KEY (barcode, chain, day)) WITHOUT ROWID`);
  // רשת ששמה שונה: ההיסטוריה שלה ממשיכה תחת השם החדש
  for (const [from, to] of Object.entries(RENAMED)) db.prepare("UPDATE OR IGNORE chain_history SET chain = ? WHERE chain = ?").run(to, from);
  const today = dayOf();
  const nameOf = new Map(db.prepare("SELECT s.sid, c.name FROM stores s JOIN chains c USING(chain_id)").all().map((r) => [r.sid, r.name]));
  let n = 0;
  tx(db, () => {
    db.prepare("DELETE FROM chain_history WHERE day = ?").run(today);
    const last = new Map();
    for (const r of db.prepare("SELECT barcode, chain, med, lo, hi FROM chain_history ORDER BY day").iterate()) last.set(`${r.barcode}|${r.chain}`, `${r.med}|${r.lo}|${r.hi}`);
    const ins = db.prepare("INSERT INTO chain_history VALUES (?, ?, ?, ?, ?, ?)");
    let cur = null, rows = [];
    const flush = () => {
      if (rows.length < POPULAR_STORES) return;
      const by = new Map();
      for (const r of rows) { const c = nameOf.get(r.sid); if (c) (by.get(c) || by.set(c, []).get(c)).push(Math.round(r.price * 100)); }
      for (const [c, l] of by) {
        if (l.length < CHAIN_MIN_STORES) continue;
        l.sort((a, b) => a - b);
        const at = (q) => l[Math.floor((l.length - 1) * q)], v = [at(0.5), at(0.25), at(0.75)];
        if (last.get(`${cur}|${c}`) !== v.join("|")) { ins.run(cur, c, today, ...v); n++; }
      }
    };
    for (const r of db.prepare("SELECT barcode, sid, price FROM prices ORDER BY barcode").iterate()) {
      if (r.barcode !== cur) { flush(); cur = r.barcode; rows = []; }
      rows.push(r);
    }
    flush();
  });
  log(`מחיר לפי רשת: ${n.toLocaleString()} נקודות חדשות היום`);
  return n;
}

// השינויים מאז לפני שבוע (או מאז תחילת המעקב, אם עבר פחות משבוע): { from: יום, moves: [{ bc, chain, old, now }] }, או null כשאין עדיין למה להשוות
export function weekMoves(db, today = dayOf()) {
  let start;
  try { start = db.prepare("SELECT MIN(day) d FROM chain_history").get().d; } catch { return null; }
  if (start == null || start >= today) return null;
  const base = Math.max(today - 7, start), was = new Map(), now = new Map();
  for (const r of db.prepare("SELECT * FROM chain_history ORDER BY day").iterate()) {
    const k = `${r.barcode}|${r.chain}`;
    if (r.day <= base) was.set(k, r);
    now.set(k, r);
  }
  const moves = [];
  for (const [k, n] of now) {
    const o = was.get(k);
    if (!o || o === n) continue;
    // רק כשהמחיר זז ברוב סניפי הרשת, ולא כי הצטרפו או חסרים סניפים
    const d = Math.sign(n.med - o.med);
    if (d && Math.sign(n.lo - o.lo) === d && Math.sign(n.hi - o.hi) === d) moves.push({ bc: String(n.barcode), chain: n.chain, old: o.med / 100, now: n.med / 100 });
  }
  return { from: base, moves };
}
