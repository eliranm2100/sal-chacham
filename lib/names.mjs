// כל רשת מדווחת שם אחר לאותו מוצר (לפעמים קטוע, עם כוכביות או קיצורים).
// כאן בוחרים את השם המלא והברור ביותר, ומחשבים גודל אריזה ומחיר ליחידת מידה.

const clean = (s = "") => s
  .replace(/[*~{}`|_]+/g, " ")
  .replace(/\s[-–]\s/g, " ")
  .replace(/\s+/g, " ")
  .trim()
  .replace(/^[-.,'"\s]+|[-,\s]+$/g, "");

// הניקוד: כמה מילים שונות יש בשם. שם באורך 19-20 תווים הוא בדרך כלל קטוע (מגבלה של מערכות קופה)
function score(name) {
  const words = new Set(name.split(" ").filter((w) => w.length > 1 || /\d/.test(w)));
  let s = words.size + Math.min(name.length, 60) / 100;
  if (name.length >= 18 && name.length <= 20) s -= 2.5;
  if (/מחיר מפוקח|מבצע|חדש!/.test(name)) s -= 1;
  if (name.length > 70) s -= 3;
  return s;
}

export function bestName(main, alts = []) {
  let best = clean(main), bestScore = best ? score(best) : -Infinity;
  for (const a of alts) {
    const c = clean(a);
    if (!c || /^[\d\s.]+$/.test(c)) continue;
    const s = score(c);
    if (s > bestScore) { best = c; bestScore = s; }
  }
  return best || main;
}

// עד 5 שמות נוספים, שונים מהשם הראשי (כדי להראות איך כל רשת קוראת למוצר)
export function otherNames(chosen, alts = []) {
  const seen = new Set([chosen.replace(/\s/g, "")]), out = [];
  for (const a of alts) {
    const c = clean(a), k = c.replace(/\s/g, "");
    if (c.length < 4 || seen.has(k)) continue;
    seen.add(k); out.push(c);
  }
  return out.sort((a, b) => score(b) - score(a)).slice(0, 5);
}

const fmt = (n) => String(+n.toFixed(2));

// [תווית גודל, מחלק למחיר ליחידת מידה, סוג יחידה (0: ל-100 גרם, 1: ל-100 מ"ל, 2: ליחידה, 3: לק"ג)]
export function sizeInfo(quantity, unitQty = "", unitMeasure = "", weighted = 0) {
  if (weighted) return ["שקיל · מחיר לק\"ג", 0, 3];
  const q = +quantity, u = `${unitQty} ${unitMeasure}`;
  if (!(q > 0)) return ["", 0, 0];
  if (/קילו|ק"ג|קג/.test(unitQty)) return q < 1 ? [`${fmt(q * 1000)} גרם`, q * 10, 0] : [`${fmt(q)} ק"ג`, q * 10, 0];
  if (/גר/.test(unitQty)) return q < 5 ? ["", 0, 0] : q >= 1000 ? [`${fmt(q / 1000)} ק"ג`, q / 100, 0] : [`${fmt(q)} גרם`, q / 100, 0];
  if (/מיליליטר|מ"ל|מל/.test(unitQty)) return q < 5 ? ["", 0, 0] : q >= 1000 ? [`${fmt(q / 1000)} ליטר`, q / 100, 1] : [`${fmt(q)} מ"ל`, q / 100, 1];
  if (/ליטר/.test(unitQty)) return q < 1 ? [`${fmt(q * 1000)} מ"ל`, q * 10, 1] : [`${fmt(q)} ליטר`, q * 10, 1];
  if (/יחיד/.test(u) && q > 1 && q < 500 && Number.isInteger(q)) return [`${q} יח'`, q, 2];
  return ["", 0, 0];
}
