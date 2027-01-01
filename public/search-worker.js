// בניית אינדקס החיפוש והחיפוש עצמו רצים כאן, ברקע, כדי שהדף לא ייתקע (חשוב בטלפון)
import { buildIndex, search } from "./smart.js";

const IMG_BASE = "https://images.openfoodfacts.org/images/products/";
// "rl" = תמונת האריזה מהחנות המקוונת של רמי לוי (לפי ברקוד)
const safeExtImg = (u) => { try { const x = new URL(u); return x.protocol === "https:" && ["images.openfoodfacts.org", "img.rami-levy.co.il"].includes(x.hostname) ? u : ""; } catch { return ""; } };
const imgUrl = (bc, u) => (!u ? "" : u === "rl" ? `https://img.rami-levy.co.il/product/${bc}/small.jpg` : u.startsWith("http") ? safeExtImg(u) : IMG_BASE + u);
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
const mainJ = getJSON("products.json");
const mainList = mainJ.then(unpack);
const mainIdx = mainList.then((l) => buildIndex(l, textOf, aliasOf));
let fullReady = null;
// הקובץ השני גדול, ולכן נטען רק כשצריך אותו (חיפוש, מוצר נדיר) או כשהדף כבר נרגע (op: "warm").
// אם הטעינה נכשלה, הניסיון הבא מתחיל מחדש
const once = (f) => { let p = null; return () => (p ||= f().catch((e) => { p = null; throw e; })); };
const restJ = once(() => Promise.all([getJSON("products-rest.json"), getJSON("products-rest2.json")]));
const fullList = once(() => Promise.all([mainList, restJ().then((l) => l.map(unpack))]).then(([a, b]) => a.concat(...b)));
// האינדקס המלא (כבד) נבנה רק כשמחפשים, כדי שהשוואת סל, ברקודים ומוצרים דומים לא יחכו לו
const fullIdx = once(() => mainIdx.then(fullList).then((l) => buildIndex(l, textOf, aliasOf)).then((ix) => (fullReady = ix)));
const pop = (p) => p[4] * 10000 + p[3];
// חיפוש לפי ברקוד: קודם ברשימה הראשית (נטענת מהר), ואז בכל המוצרים
const mainMap = mainList.then((l) => new Map(l.map((p) => [p[0], p])));
const fullMap = once(() => fullList().then((l) => new Map(l.map((p) => [p[0], p]))));
// מילה → כל המוצרים שהשם שלהם מכיל אותה (למוצרים דומים): נבנה פעם אחת, ואז כל שאילתה מיידית
// (במקום חיפוש חכם מלא לכל מוצר בסל, שבסל של 50 מוצרים לקח יותר מדקה)
// שמות כל היצרנים והמותגים (מתוך קובץ המוצרים), לזיהוי מותג בתחילת שם המוצר
const brandNames = () => Promise.all([mainJ, restJ()]).then(([a, b]) => [a, ...b].flatMap((j) => j.m));
// מילים כלליות שרשומות לפעמים כשם יצרן, אבל הן סוג המוצר עצמו
const GENERIC = new Set(["שמן", "חלב", "מים", "יין", "לחם", "גבינה", "עוף", "בשר", "דגים", "קפה", "תה", "סוכר", "קמח", "אורז", "פסטה", "ירקות", "פירות", "ביצים", "מלח", "דבש", "טחינה", "חומוס"]);
const brandSet = once(() => brandNames().then((l) => new Set(l.map((m) => String(m).replace(/בע.?.?מ|[|"'()]/g, " ").replace(/\s+/g, " ").trim()).filter((m) => m.length > 1 && !GENERIC.has(m)))));
const wordIdx = once(() => fullList().then((l) => {
  const m = new Map();
  for (const p of l) for (const w of new Set(p[1].split(" "))) if (w.length > 1 && !/\d/.test(w)) { const a = m.get(w); if (a) a.push(p); else m.set(w, [p]); }
  return m;
}));
const byBarcode = async (bc) => (await mainMap).get(bc) || (await fullMap()).get(bc) || null;
// מחיר ליחידת מידה (ל-100 גרם/מ"ל), רק לאותו סוג יחידה
const unitPrice = (p) => (p[12] > 0 && p[13] < 2 ? p[5] / p[12] : null);

self.onmessage = async ({ data: { id, op, term, barcode, barcodes, cat, wide, all, limit = 200 } }) => {
  try {
    let result;
    if (op === "many") {
      result = await Promise.all(barcodes.map(byBarcode));
    } else if (op === "similar") {
      // חלופות זולות יותר: אותה קטגוריה ואותו סוג יחידה, שם דומה, ומחיר נמוך יותר ל-100 גרם/מ"ל
      // מוצרים דומים (גם של יצרנים אחרים): אותו סוג מוצר, ממוינים מהזול ל-100 גרם/מ"ל
      const p = await byBarcode(barcode);
      // סוג המוצר: המילה הראשונה בשם שאינה מספר, יחידה או שם היצרן ("מרשמלו", "חלב", "קפה")
      const maker = new Set((p?.[2] || "").split(" "));
      const UNITS = /^(גרם|גר'?|ג'|ליטר|ל'|מ"ל|מל|ק"ג|קג|יח'?|יחידות|מארז|בקבוק|חטיף|אסם|עלית|תנובה|שטראוס)$/;
      // שם שמתחיל במותג ("מאסטר שף פירורי לחם", גם כשהיצרן הרשום הוא אחר): המותג אינו סוג המוצר
      let words0 = p ? p[1].split(" ") : [];
      const brands = await brandSet();
      for (let k = Math.min(3, words0.length - 1); k >= 1; k--) if (brands.has(words0.slice(0, k).join(" "))) { words0 = words0.slice(k); break; }
      const keyOf = (ws) => ws.filter((w) => w.length > 1 && !/\d/.test(w) && !maker.has(w) && !UNITS.test(w)).slice(0, 3);
      let key = keyOf(words0);
      if (!key.length && p) key = keyOf(p[1].split(" "));
      if (!key.length) result = [];
      else {
        const mine = unitPrice(p);
        const wi = await wordIdx();
        // תחליף לסל (wide): גם לפי המילה השנייה, כי לפעמים הראשונה היא מותג ("מאמאמיה פיצה" → גם "פיצה")
        const words = wide ? key.slice(0, 2) : key.slice(0, 1);
        const seen = new Set(), cands = [];
        for (const w of words) for (const v of [w, "ה" + w, "ו" + w]) for (const q of wi.get(v) || []) if (!seen.has(q[0])) { seen.add(q[0]); cands.push(q); }
        const has = (q, w) => q[1].split(" ").some((x) => x === w || x === "ה" + w || x === "ו" + w);
        const same = (q) => q[0] !== p[0] && words.some((w) => has(q, w)) && (p[14] < 0 || q[14] === p[14]);
        // דמיון: כמה ממילות התיאור משותפות (מרשמלו ורוד לבן ↔ מרשמלו לבן)
        const sim = (q) => { const ws = new Set(q[1].split(" ")); return key.filter((w) => ws.has(w)).length; };
        // לתחליף בסל מעדיפים מוצר שנמכר בהרבה רשתות (סיכוי גבוה שיהיה בסניף שחסר בו); לחלופות בדף המוצר, את הזול
        result = cands.filter(same)
          .map((q) => ({ q, u: mine && q[13] === p[13] ? unitPrice(q) : null, s: sim(q) }))
          .sort((a, b) => b.s - a.s || (wide ? b.q[4] - a.q[4] : 0) || (a.u ?? 1e9) - (b.u ?? 1e9) || a.q[5] - b.q[5]).slice(0, limit === 200 ? 14 : limit).map((x) => x.q);
      }
    } else if (op === "cat") {
      // קטגוריה: המוצרים הנפוצים ביותר בה
      result = (await fullList()).filter((p) => p[14] === cat).sort((a, b) => pop(b) - pop(a)).slice(0, limit);
    } else if (op === "warm") {
      // הכנה ברקע: קודם רק המוצרים הנפוצים, ועם all גם כל השאר
      await mainIdx;
      if (all) await fullIdx();
      result = true;
    } else if (op === "lookup") {
      result = await byBarcode(barcode);
    } else if (/^\d{5,14}$/.test(term)) {
      const bc = term.replace(/^0+/, "");
      result = (await fullList()).filter((p) => p[0] === bc);
    } else {
      fullIdx().catch(() => {});
      result = search(fullReady || (await mainIdx), term, pop, limit);
      if (result.length < 20 && !fullReady) result = search(await fullIdx(), term, pop);
    }
    self.postMessage({ id, result });
  } catch (e) { self.postMessage({ id, error: e.message }); }
};
