// כמה זמן עבר מאז שהמחשב הביתי שאב לאחרונה את הרשתות שחוסמות גישה מחו"ל.
// מדפיס שורה אחת: "ok <שעות>" / "stale <שעות> <רשתות>" / "none" (אין רשתות מהבית)
// בעדכון האוטומטי: כשהנתונים ישנים מ-3 שעות נפתחת התראה (issue) ב-GitHub, ונסגרת כשהם מתעדכנים שוב
import { openDb } from "../lib/db.mjs";

const LIMIT_H = +(process.env.HOME_STALE_HOURS || 3);
const db = openDb();
const rows = db.prepare("SELECT name, last_ok FROM chains WHERE source = 'local'").all();
db.close();
if (!rows.length) { console.log("none"); process.exit(0); }
const newest = Math.max(...rows.map((r) => (r.last_ok ? Date.parse(r.last_ok) : 0)));
const h = (Date.now() - newest) / 36e5;
const names = [...new Set(rows.map((r) => r.name))].join(", ");
console.log(h >= LIMIT_H ? `stale ${h.toFixed(1)} ${names}` : `ok ${h.toFixed(1)}`);
