// היסטוריית מחירים: לכל מוצר נשמרים המחיר הנמוך והממוצע בכל הארץ (באגורות), רק כשהם משתנים.
// יום = מספר הימים מ-1.1.2026 לפי שעון ישראל. רץ בכל עדכון; היום הנוכחי נכתב מחדש עד שהיום נגמר.
import { tx } from "./db.mjs";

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
  tx(db, () => {
    db.prepare("DELETE FROM history WHERE day = ?").run(today);
    // נשמר רק אם השתנה מאז הנקודה הקודמת (מינימום שונה, או ממוצע שזז ביותר מ-1%)
    n = db.prepare(`
      INSERT INTO history (barcode, day, min, avg)
      SELECT c.barcode, :today, c.mn, c.av FROM (
        SELECT barcode, CAST(ROUND(MIN(price) * 100) AS INTEGER) mn, CAST(ROUND(AVG(price) * 100) AS INTEGER) av FROM prices GROUP BY barcode
      ) c
      LEFT JOIN history h ON h.barcode = c.barcode AND h.day = (SELECT MAX(day) FROM history h2 WHERE h2.barcode = c.barcode AND h2.day < :today)
      WHERE h.barcode IS NULL OR h.min <> c.mn OR ABS(h.avg - c.av) > MAX(5, c.av / 100)`).run({ today }).changes;
  });
  log(`היסטוריית מחירים: ${n.toLocaleString()} מוצרים עם נקודה חדשה היום`);
  return n;
}
