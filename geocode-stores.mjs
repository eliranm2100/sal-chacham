// איתור מיקום מדויק לסניפים חדשים (מריצים מדי פעם; התוצאות נשמרות ב-geo/stores.json)
import { readFileSync } from "node:fs";
import { openDb } from "./lib/db.mjs";
import { loadGeo } from "./lib/geo.mjs";
import { geocodeStores } from "./lib/store-geo.mjs";

const db = openDb();
const geo = await loadGeo();
let settlements = [];
try { settlements = JSON.parse(readFileSync(new URL("./data/settlements.json", import.meta.url), "utf8")); } catch {}
const codeOf = new Map(settlements.map((s) => [s.name, s.code]));
const stores = db.prepare("SELECT chain_id, store_id, name, address, city FROM stores WHERE city <> ''").all().map((s) => {
  const c = geo[codeOf.get(s.city)];
  return { key: `${s.chain_id}:${s.store_id}`, name: s.name, address: s.address, city: s.city, cx: c?.[0], cy: c?.[1] };
});
db.close();
const r = await geocodeStores(stores, { max: +(process.env.MAX || Infinity) });
console.log(`סיום: נבדקו ${r.tried} סניפים, אותרו ${r.found}`);
