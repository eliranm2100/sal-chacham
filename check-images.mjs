// בדיקת תמונות לכל המוצרים (הנפוצים קודם). מריצים מהמחשב הביתי; התוצאה נשמרת ב-catalog/ ונכנסת לגיטהאב.
import { openDb } from "./lib/db.mjs";
import { checkChainImages } from "./lib/chain-images.mjs";

const db = openDb();
const list = db.prepare("SELECT barcode FROM prices GROUP BY barcode ORDER BY COUNT(*) DESC").all().map((r) => r.barcode);
db.close();
await checkChainImages(list, { max: +(process.env.MAX || Infinity), parallel: +(process.env.PARALLEL || 10), toRepo: true });
