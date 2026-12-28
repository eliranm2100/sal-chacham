// הרצה ידנית של עדכון המחירים:
//   node ingest.mjs                 ← כל הרשתות
//   node ingest.mjs רמי שופרסל      ← רק רשתות מסוימות
//   CITIES="חיפה,תל אביב - יפו" node ingest.mjs   ← רק סניפים בערים האלה
// בסוף כל ריצה מחפשים תמונות לעוד מוצרים (NO_IMAGES=1 כדי לדלג)
import { runIngest } from "./lib/ingest.mjs";
import { updateImages } from "./lib/images.mjs";
import { checkChainImages } from "./lib/chain-images.mjs";
import { openDb } from "./lib/db.mjs";

const only = process.argv.slice(2);
const cities = process.env.CITIES ? process.env.CITIES.split(",").map((s) => s.trim()) : undefined;
await runIngest({ only: only.length ? only : undefined, cities });
if (!process.env.NO_IMAGES) {
  // מוצרים חדשים: בודקים אם יש להם תמונה ברמי לוי, ואז ב-Open Food Facts
  const db = openDb();
  const list = db.prepare("SELECT barcode FROM prices GROUP BY barcode ORDER BY COUNT(*) DESC").all().map((r) => r.barcode);
  db.close();
  await checkChainImages(list, { max: +(process.env.CHAIN_IMAGES_PER_RUN || 1500) });
  await updateImages({ max: +(process.env.IMAGES_PER_RUN || 800) });
}
