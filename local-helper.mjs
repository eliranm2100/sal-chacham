// רץ במחשב הביתי כל שעה (משימה מתוזמנת של Windows):
// שואב את הרשתות שחוסמות גישה מחו"ל, אורז אותן ומעלה לגיטהאב, שם העדכון השעתי ממזג אותן לאתר.
import { execFileSync } from "node:child_process";
import { runIngest } from "./lib/ingest.mjs";
import { exportLocal } from "./lib/local-chains.mjs";
import { checkChainImages } from "./lib/chain-images.mjs";
import { openDb } from "./lib/db.mjs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = "eliranm2100/sal-chacham";
const TAG = "local-data";

process.env.ISRAEL = "only";
await runIngest({});
const file = exportLocal();
const gh = (...args) => execFileSync("gh", args, { stdio: ["ignore", "pipe", "pipe"] }).toString();
try { gh("release", "view", TAG, "-R", REPO); } catch {
  gh("release", "create", TAG, "-R", REPO, "--title", "נתונים מהמחשב הביתי", "--notes", "רשתות שחוסמות גישה מחו\"ל. מתעדכן כל שעה אוטומטית.", "--latest=false");
}
// תמונות מוצרים מרמי לוי: עוד מוצרים בכל ריצה, בקצב מנומס (נעצר אם השרת מבקש להאט)
let imgFile = null;
try {
  const db = openDb();
  const list = db.prepare("SELECT barcode FROM prices GROUP BY barcode ORDER BY COUNT(*) DESC").all().map((r) => r.barcode);
  db.close();
  await checkChainImages(list, { max: +(process.env.CHAIN_IMAGES_PER_RUN || 8000) });
  imgFile = join(fileURLToPath(new URL(".", import.meta.url)), "data", "chain-images.json");
} catch (e) { console.log("תמונות:", e.message); }
gh("release", "upload", TAG, file, ...(imgFile ? [imgFile] : []), "-R", REPO, "--clobber");
console.log(`הועלה לגיטהאב (${new Date().toLocaleString("he-IL")})`);
