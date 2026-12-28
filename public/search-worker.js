// בניית אינדקס החיפוש והחיפוש עצמו רצים כאן, ברקע, כדי שהדף לא ייתקע (חשוב בטלפון)
import { buildIndex, search } from "./smart.js";

const IMG_BASE = "https://images.openfoodfacts.org/images/products/";
// "rl" = תמונת האריזה מהחנות המקוונת של רמי לוי (לפי ברקוד)
const imgUrl = (bc, u) => (!u ? "" : u === "rl" ? `https://img.rami-levy.co.il/product/${bc}/small.jpg` : u.startsWith("http") ? u : IMG_BASE + u);
// [ברקוד, שם, יצרן, סניפים, רשתות, מינ', מקס', שמות נוספים, תמונה, הרשת הכי זולה, רשימת הרשתות, גודל, מחלק ליחידת מידה, סוג יחידה]
const chainsOf = (mask, names) => {
  const out = [];
  for (let i = 0; mask > 0 && i < names.length; i++, mask = Math.floor(mask / 2)) if (mask % 2) out.push(names[i]);
  return out;
};
const unpack = (j) => j.p.map((r) => [r[0], r[1], j.m[r[2]], r[3], r[4], r[5], r[6], r[7] || "", imgUrl(r[0], r[8]),
  j.c?.[r[9]] || "", r[10] ? chainsOf(r[10], j.c) : [], r[11] || "", r[12] || 0, r[13] || 0, r[14] ?? -1]);
const textOf = (p) => [p[1], p[2]];
const aliasOf = (p) => p[7];
const getJSON = (n) => fetch(`data/${n}`).then((r) => { if (!r.ok) throw new Error("שגיאה בטעינת הנתונים"); return r.json(); });

// מוצרים נפוצים קודם; השאר מצטרפים כשמוכנים
const mainList = getJSON("products.json").then(unpack);
const mainIdx = mainList.then((l) => buildIndex(l, textOf, aliasOf));
let fullReady = null;
const fullList = Promise.all([mainList, getJSON("products-rest.json").then(unpack)]).then(([a, b]) => a.concat(b));
const fullIdx = mainIdx.then(() => fullList).then((l) => buildIndex(l, textOf, aliasOf)).then((ix) => (fullReady = ix));
const pop = (p) => p[4] * 10000 + p[3];

self.onmessage = async ({ data: { id, op, term, barcode, cat, limit = 200 } }) => {
  try {
    let result;
    if (op === "cat") {
      // קטגוריה: המוצרים הנפוצים ביותר בה
      result = (await fullList).filter((p) => p[14] === cat).sort((a, b) => pop(b) - pop(a)).slice(0, limit);
    } else if (op === "lookup") {
      result = (await fullList).find((p) => p[0] === barcode) || null;
    } else if (/^\d{5,14}$/.test(term)) {
      const bc = term.replace(/^0+/, "");
      result = (await fullList).filter((p) => p[0] === bc);
    } else {
      result = search(fullReady || (await mainIdx), term, pop, limit);
      if (result.length < 20 && !fullReady) result = search(await fullIdx, term, pop);
    }
    self.postMessage({ id, result });
  } catch (e) { self.postMessage({ id, error: e.message }); }
};
