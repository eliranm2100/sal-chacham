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
  j.c?.[r[9]] || "", r[10] ? chainsOf(r[10], j.c) : [], r[11] || "", r[12] || 0, r[13] || 0, r[14] ?? -1, r[15] || 0]);
const textOf = (p) => [p[1], p[2]];
const aliasOf = (p) => p[7];
// גרסת הנתונים מגיעה בכתובת של ה-worker (?d=...), כדי שכל הקבצים יהיו מאותו עדכון
const D = new URL(self.location.href).searchParams.get("d") || "";
const getJSON = (n) => fetch(`data/${n}${D ? `?v=${D}` : ""}`).then((r) => { if (!r.ok) throw new Error("שגיאה בטעינת הנתונים"); return r.json(); });

// מוצרים נפוצים קודם; השאר מצטרפים כשמוכנים
const mainList = getJSON("products.json").then(unpack);
const mainIdx = mainList.then((l) => buildIndex(l, textOf, aliasOf));
let fullReady = null;
const fullList = Promise.all([mainList, getJSON("products-rest.json").then(unpack)]).then(([a, b]) => a.concat(b));
const fullIdx = mainIdx.then(() => fullList).then((l) => buildIndex(l, textOf, aliasOf)).then((ix) => (fullReady = ix));
const pop = (p) => p[4] * 10000 + p[3];
// חיפוש לפי ברקוד: קודם ברשימה הראשית (נטענת מהר), ואז בכל המוצרים
const mainMap = mainList.then((l) => new Map(l.map((p) => [p[0], p])));
const fullMap = fullList.then((l) => new Map(l.map((p) => [p[0], p])));
const byBarcode = async (bc) => (await mainMap).get(bc) || (await fullMap).get(bc) || null;
// מחיר ליחידת מידה (ל-100 גרם/מ"ל), רק לאותו סוג יחידה
const unitPrice = (p) => (p[12] > 0 && p[13] < 2 ? p[5] / p[12] : null);

self.onmessage = async ({ data: { id, op, term, barcode, barcodes, cat, limit = 200 } }) => {
  try {
    let result;
    if (op === "many") {
      result = await Promise.all(barcodes.map(byBarcode));
    } else if (op === "similar") {
      // חלופות זולות יותר: אותה קטגוריה ואותו סוג יחידה, שם דומה, ומחיר נמוך יותר ל-100 גרם/מ"ל
      const p = await byBarcode(barcode);
      const mine = p && unitPrice(p);
      if (!mine || p[14] < 0) result = [];
      else {
        // המילים שמתארות את סוג המוצר: שלוש המילים הראשונות בשם, בלי מספרים ובלי שם היצרן
        const maker = new Set((p[2] || "").split(" "));
        const UNITS = /^(גרם|גר'?|ג'|ליטר|ל'|מ"ל|מל|ק"ג|קג|יח'?|יחידות|מארז|בקבוק)$/;
        const key = p[1].split(" ").filter((w) => w.length > 1 && !/\d/.test(w) && !maker.has(w) && !UNITS.test(w)).slice(0, 3);
        const need = Math.min(2, key.length);
        const shares = (q) => { const ws = new Set(q[1].split(" ")); return key.filter((w) => ws.has(w)).length >= need; };
        const cands = search(fullReady || (await mainIdx), key.slice(0, 2).join(" "), pop, 400);
        result = cands.filter((q) => q[0] !== p[0] && q[14] === p[14] && q[13] === p[13] && q[4] >= 3 && shares(q) && unitPrice(q) && unitPrice(q) < mine * 0.92)
          .sort((a, b) => unitPrice(a) - unitPrice(b)).slice(0, 8);
      }
    } else if (op === "cat") {
      // קטגוריה: המוצרים הנפוצים ביותר בה
      result = (await fullList).filter((p) => p[14] === cat).sort((a, b) => pop(b) - pop(a)).slice(0, limit);
    } else if (op === "lookup") {
      result = await byBarcode(barcode);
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
