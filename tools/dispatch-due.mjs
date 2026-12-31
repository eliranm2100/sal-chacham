// התזמון של GitHub לא אמין (לפעמים הוא מדלג על ריצות מתוזמנות לגמרי). לכן שרשרת עדכון המחירים,
// שרצה ברצף כל רבע שעה בערך, מפעילה בעצמה את התהליכים האחרים כשמגיע הזמן שלהם (שעון ישראל):
//   status.yml     דוח מצב בטלגרם     06, 12, 18, 00
//   israel.yml     השרת בירושלים       07, 13, 19
//   superpharm.yml סופר פארם מהמאגר   03, 08 (המאגר מתעדכן בסביבות 01:30)
// תהליך מופעל אם השעה מתאימה, ולא הייתה לו ריצה (או ריצה שממתינה) בשעתיים האחרונות.
import { execFileSync } from "node:child_process";

const REPO = process.env.GITHUB_REPOSITORY || "eliranm2100/sal-chacham";
const DUE = { "status.yml": [6, 12, 18, 0], "israel.yml": [7, 13, 19], "superpharm.yml": [3, 8] };
const hour = +new Date().toLocaleString("en-US", { timeZone: "Asia/Jerusalem", hour: "numeric", hourCycle: "h23" });
const gh = (...a) => execFileSync("gh", a, { encoding: "utf8" });

for (const [file, hours] of Object.entries(DUE)) {
  if (!hours.includes(hour)) continue;
  try {
    const runs = JSON.parse(gh("run", "list", "-R", REPO, "-w", file, "-L", "5", "--json", "createdAt,status"));
    const recent = runs.some((r) => Date.now() - Date.parse(r.createdAt) < 2 * 36e5 || r.status === "queued" || r.status === "in_progress");
    if (recent) { console.log(`${file}: כבר רץ בשעתיים האחרונות`); continue; }
    gh("workflow", "run", file, "-R", REPO);
    console.log(`${file}: הופעל (שעה ${hour})`);
  } catch (e) { console.log(`${file}: ${e.message.split("\n")[0]}`); }
}
