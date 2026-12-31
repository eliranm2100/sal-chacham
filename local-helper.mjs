// רץ כל שעה במכונה בישראל (Oracle) ובמחשב הביתי:
// שואב את הרשתות שחוסמות גישה מחו"ל, אורז אותן ומעלה לגיטהאב, שם העדכון השעתי ממזג אותן לאתר.
// LOCAL_CHAINS: רק הרשתות האלה (מופרדות בפסיק), LOCAL_SKIP: בלי הרשתות האלה, LOCAL_FILE: שם הקובץ שמועלה,
// MIN_FREE_GB: זיכרון פנוי מינימלי (ברירת מחדל 3), SKIP_IMAGES=1: בלי תמונות רמי לוי
import { execFileSync } from "node:child_process";
import os from "node:os";
import { runIngest } from "./lib/ingest.mjs";
import { exportLocal, LOCAL_NAMES } from "./lib/local-chains.mjs";
import { SOURCES } from "./lib/sources.mjs";
import { checkChainImages } from "./lib/chain-images.mjs";
import { openDb } from "./lib/db.mjs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = "eliranm2100/sal-chacham";
const TAG = "local-data";

// לא מפריעים לעבודה במחשב: עדיפות נמוכה, ואם אין מספיק זיכרון פנוי מדלגים על הריצה הזו
try { os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL); } catch {}
const freeGb = os.freemem() / 2 ** 30;
if (freeGb < +(process.env.MIN_FREE_GB ?? 3)) { console.log(`דילוג: רק ${freeGb.toFixed(1)}GB זיכרון פנוי (${new Date().toLocaleString("he-IL")})`); process.exit(0); }

process.env.ISRAEL = "only";
const list = (v) => (v || "").split(",").map((x) => x.trim()).filter(Boolean);
// לפי שם הרשת או שם הפורטל באנגלית (למשל superpharm)
const hit = (s, v) => list(v).some((x) => x === s.name || x === s.portal || x === s.type);
const names = SOURCES.filter((s) => LOCAL_NAMES.includes(s.name) && (!process.env.LOCAL_CHAINS || hit(s, process.env.LOCAL_CHAINS)) && !hit(s, process.env.LOCAL_SKIP)).map((s) => s.name);
// כל רשת בתהליך נפרד: במכונה חלשה (Oracle בירושלים, 500MB זיכרון) זה מבטיח שהזיכרון משתחרר
// במלואו בין רשת לרשת, ולא מצטבר באותו תהליך עד שהוא נתקע בהחלפה לדיסק. INGEST_SEPARATE=0 מבטל את זה
const ingestOne = join(fileURLToPath(new URL(".", import.meta.url)), "tools", "ingest-chain.mjs");
if (process.env.INGEST_SEPARATE === "0") { await runIngest({ only: names }); }
else for (const name of names) {
  console.log(`--- ${name} ---`);
  try {
    execFileSync(process.execPath, ["--no-warnings", `--max-old-space-size=${process.env.CHAIN_MEM_MB || 320}`, ingestOne, name], { stdio: "inherit" });
  } catch (e) { console.log(`✗ ${name}: נכשל (${e.status ?? e.message})`); }
}
const file = exportLocal(names, process.env.LOCAL_FILE || "local-chains");
const gh = (...args) => execFileSync("gh", args, { stdio: ["ignore", "pipe", "pipe"] }).toString();
try { gh("release", "view", TAG, "-R", REPO); } catch {
  gh("release", "create", TAG, "-R", REPO, "--title", "נתונים מהמחשב הביתי", "--notes", "רשתות שחוסמות גישה מחו\"ל. מתעדכן כל שעה אוטומטית.", "--latest=false");
}
// תמונות מוצרים מרמי לוי: עוד מוצרים בכל ריצה, בקצב מנומס (נעצר אם השרת מבקש להאט)
let imgFile = null;
if (!process.env.SKIP_IMAGES) try {
  const db = openDb();
  const list = db.prepare("SELECT barcode FROM prices GROUP BY barcode ORDER BY COUNT(*) DESC").all().map((r) => r.barcode);
  db.close();
  await checkChainImages(list, { max: +(process.env.CHAIN_IMAGES_PER_RUN || 8000) });
  imgFile = join(fileURLToPath(new URL(".", import.meta.url)), "data", "chain-images.json");
} catch (e) { console.log("תמונות:", e.message); }
gh("release", "upload", TAG, file, ...(imgFile ? [imgFile] : []), "-R", REPO, "--clobber");
console.log(`הועלה לגיטהאב (${new Date().toLocaleString("he-IL")})`);
