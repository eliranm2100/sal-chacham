// מבצע אפקטיבי ליחידה. DiscountedPrice לפעמים מתייחס לכל הכמות (2 ב-10) ולפעמים ליחידה.
// מבצע לכל הלקוחות עדיף על מבצע מועדון; מבצעים לא הגיוניים (יקרים מהמחיר הרגיל או זולים מדי) מסוננים.
// מבצע שמותנה בקנייה מינימלית ("מות150", "מותנה בקנייה מעל 200") → הסכום, אחרת 0
export const saleCondition = (desc = "") => +(String(desc).match(/מות(?:נה)?\s*(?:ב)?(?:קני[יה]ה?|רכישה)?\s*(?:של|מעל|ב)?\s*-?\s*(\d{2,4})/)?.[1] || 0);

// מחיר המבצע קרוב למחיר של יחידה אחת, אבל צריך לקנות כמה: או "2 ב-10" (מחלקים בכמות), או "2+1" (הזול חינם),
// או מתנה ("קנה 4 קבל כוס") שאין בה הנחה בכלל. רק התיאור מבדיל ביניהם. מחזיר [מחיר ליחידה, כמות] או null
function nearPrice(price, p) {
  const desc = String(p.description || "");
  const plus = desc.match(/(?:^|[^\d.])(\d)\s*\+\s*(\d)(?!\d)/);
  if (plus) {
    const a = +plus[1], b = +plus[2], pay = Math.max(a, b), all = a + b;
    return a > 0 && b > 0 && (p.min_qty === a || p.min_qty === b || p.min_qty === all) ? [(price * pay) / all, all] : null;
  }
  // הסכום לקוח מהתיאור: בחלק מהקבצים DiscountedPrice הוא כבר המחיר ליחידה ("3 ב-21.90" עם 7.30)
  const bundle = [...desc.matchAll(/(?:^|[^\d.])(\d{1,2})\s*(?:יח\S*|יחידות)?\s*ב\s*-?\s*(\d+(?:\.\d+)?)/g)].find((m) => +m[1] === p.min_qty);
  if (bundle) return [+bundle[2] / p.min_qty, p.min_qty];
  if (p.min_qty % 1 && p.discounted_price >= price) return [p.discounted_price / p.min_qty, p.min_qty];
  // יקר ממחיר של יחידה אחת: זה בהכרח מחיר לכל הכמות, חוץ ממתנה, "הגדלת סל" ושילוב של שני מוצרים
  const other = /קבל|מתנה|הגדלת סל|[א-ת]\s*\+\s*[א-ת]/.test(desc);
  return p.discounted_price > price * 1.005 && !other ? [p.discounted_price / p.min_qty, p.min_qty] : null;
}

// מבצעים שיש להם תנאי שלא מפורט בקובץ ("הגדלת סל", או "/במבה ב3AR" ביילו): לא מציגים, כי אי אפשר לדעת מי זכאי
const UNCLEAR = /הגדלת סל|^\s*\/.*AR\s*$/;

export function bestSale(price, promos) {
  const today = new Date().toISOString().slice(0, 10);
  let best = null;
  for (const p of promos) {
    if (p.ends && p.ends < today) continue;
    if (UNCLEAR.test(p.description || "")) continue;
    // per_unit בקבצים הוא מחיר ליחידת מידה (למשל ל-100 גרם), לא ליחידה, ולכן לא משתמשים בו כאן.
    // DiscountedPrice: מחיר ליחידה, או מחיר כולל לכמות ("3 ב-14") כשהוא גבוה מהמחיר הרגיל
    let unit = p.discounted_price, minQty = p.min_qty;
    if (p.min_qty > 1 && p.discounted_price >= price * 0.9 && p.discounted_price <= price * 1.25) {
      const n = nearPrice(price, p);
      if (n) [unit, minQty] = n;
      // אין בתיאור "N ב-" ולא "1+1": המחיר הוא ליחידה (אם הוא נמוך מהרגיל) או שאין הנחה
    } else if (p.min_qty > 1 && p.discounted_price >= price) unit = p.discounted_price / p.min_qty;
    if (!(unit > 0) || unit >= price - 0.009 || unit < price * 0.15) continue;
    const cand = {
      price: Math.round(unit * 100) / 100, minQty,
      desc: (p.description || "") + (p.ends ? `\nבתוקף עד ${p.ends.split("-").reverse().join("/")}` : ""),
      until: p.ends, club: !!p.club,
    };
    if (!best || (best.club && !cand.club) || (best.club === cand.club && cand.price < best.price)) best = cand;
  }
  return best;
}
