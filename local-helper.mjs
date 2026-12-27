// רץ במחשב הביתי כל שעה (משימה מתוזמנת של Windows):
// שואב את הרשתות שחוסמות גישה מחו"ל, אורז אותן ומעלה לגיטהאב, שם העדכון השעתי ממזג אותן לאתר.
import { execFileSync } from "node:child_process";
import { runIngest } from "./lib/ingest.mjs";
import { exportLocal } from "./lib/local-chains.mjs";

const REPO = "eliranm2100/sal-chacham";
const TAG = "local-data";

process.env.ISRAEL = "only";
await runIngest({});
const file = exportLocal();
const gh = (...args) => execFileSync("gh", args, { stdio: ["ignore", "pipe", "pipe"] }).toString();
try { gh("release", "view", TAG, "-R", REPO); } catch {
  gh("release", "create", TAG, "-R", REPO, "--title", "נתונים מהמחשב הביתי", "--notes", "רשתות שחוסמות גישה מחו\"ל. מתעדכן כל שעה אוטומטית.", "--latest=false");
}
gh("release", "upload", TAG, file, "-R", REPO, "--clobber");
console.log(`הועלה לגיטהאב (${new Date().toLocaleString("he-IL")})`);
