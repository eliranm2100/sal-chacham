// הרצה ידנית של עדכון המחירים:
//   node ingest.mjs                 ← כל הרשתות
//   node ingest.mjs רמי שופרסל      ← רק רשתות מסוימות
//   CITIES="חיפה,תל אביב - יפו" node ingest.mjs   ← רק סניפים בערים האלה
// בסוף כל ריצה מחפשים תמונות לעוד מוצרים (NO_IMAGES=1 כדי לדלג)
import { runIngest } from "./lib/ingest.mjs";
import { updateImages } from "./lib/images.mjs";

const only = process.argv.slice(2);
const cities = process.env.CITIES ? process.env.CITIES.split(",").map((s) => s.trim()) : undefined;
await runIngest({ only: only.length ? only : undefined, cities });
if (!process.env.NO_IMAGES) await updateImages({ max: +(process.env.IMAGES_PER_RUN || 800) });
