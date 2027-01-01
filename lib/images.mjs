// תמונות מוצרים אמיתיות לפי ברקוד, מ-Open Food Facts (מאגר פתוח, רישיון CC BY-SA).
// בכל ריצה בודקים עוד מוצרים (הנפוצים קודם) בקצב מנומס, ושומרים את התוצאה (כולל "אין תמונה")
// בקובץ data/images.json כדי לא לבדוק שוב. מוצר בלי תמונה נבדק שוב אחרי 30 יום.
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { openDb } from "./db.mjs";

const FILE = join(fileURLToPath(new URL("..", import.meta.url)), "data", "images.json");
const UA = "SalChacham/1.0 (https://zolbasal.com)";
const PREFIX = "https://images.openfoodfacts.org/images/products/";
const RETRY_DAYS = 30;

export async function loadImages() {
  try { return JSON.parse(await readFile(FILE, "utf8")); } catch { return {}; }
}

// deadline: זמן (Date.now) שאחריו מפסיקים ושומרים את מה שנמצא, כדי שהעדכון לא יתארך
export async function updateImages({ max = 600, parallel = 2, deadline = Infinity, log = console.log } = {}) {
  const known = await loadImages();
  const db = openDb();
  const top = db.prepare(`SELECT barcode, COUNT(*) n FROM prices GROUP BY barcode ORDER BY n DESC LIMIT 60000`).all();
  db.close();
  const now = Date.now();
  const todo = top.filter((r) => {
    const k = known[r.barcode];
    return k == null || (k.u === "" && now - k.t > RETRY_DAYS * 86400_000);
  }).slice(0, max);
  let found = 0, i = 0;
  await Promise.all(Array.from({ length: parallel }, async () => {
    while (i < todo.length && Date.now() < deadline) {
      const bc = String(todo[i++].barcode);
      try {
        const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${bc}?fields=image_front_small_url,image_front_url,image_url`, {
          headers: { "User-Agent": UA }, signal: AbortSignal.timeout(20_000),
        });
        if (r.status === 429) { await new Promise((res) => setTimeout(res, 30_000)); i--; continue; }
        const j = await r.json();
        const url = j.product?.image_front_small_url || j.product?.image_front_url || j.product?.image_url || "";
        known[bc] = { u: url.startsWith(PREFIX) ? url.slice(PREFIX.length) : imageUrl(url) ? url : "", t: now };
        if (url) found++;
      } catch { /* ננסה בריצה הבאה */ }
      await new Promise((res) => setTimeout(res, 300));
    }
  }));
  await writeFile(FILE, JSON.stringify(known));
  const withImg = Object.values(known).filter((k) => k.u).length;
  log(`תמונות: נבדקו ${Math.min(i, todo.length)}, נמצאו ${found} חדשות. סה"כ ${withImg} מוצרים עם תמונה מתוך ${Object.keys(known).length} שנבדקו`);
}

// כתובת מלאה לתמונה מתוך הערך השמור
const IMG_HOSTS = new Set(["images.openfoodfacts.org", "img.rami-levy.co.il"]);
export const imageUrl = (u) => { if (!u) return ""; if (!u.startsWith("http")) return PREFIX + u; try { const x = new URL(u); return x.protocol === "https:" && IMG_HOSTS.has(x.hostname) ? u : ""; } catch { return ""; } };

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await updateImages({ max: +(process.argv[2] || 600) });
}
