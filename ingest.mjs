// הרצה ידנית של עדכון המחירים:
//   node ingest.mjs                 ← כל הרשתות
//   node ingest.mjs רמי שופרסל      ← רק רשתות מסוימות
//   CITIES="חיפה,תל אביב - יפו" node ingest.mjs   ← רק סניפים בערים האלה
import { runIngest } from "./lib/ingest.mjs";

const only = process.argv.slice(2);
const cities = process.env.CITIES ? process.env.CITIES.split(",").map((s) => s.trim()) : undefined;
await runIngest({ only: only.length ? only : undefined, cities });
