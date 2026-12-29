// מבצע אפקטיבי ליחידה. DiscountedPrice לפעמים מתייחס לכל הכמות (2 ב-10) ולפעמים ליחידה.
// מבצע לכל הלקוחות עדיף על מבצע מועדון; מבצעים לא הגיוניים (יקרים מהמחיר הרגיל או זולים מדי) מסוננים.
// מבצע שמותנה בקנייה מינימלית ("מות150", "מותנה בקנייה מעל 200") → הסכום, אחרת 0
export const saleCondition = (desc = "") => +(String(desc).match(/(?:מות(?:נה)?\s*(?:ב)?(?:קני[יה]ה?|רכישה)?\s*(?:של|מעל|ב)?|(?:יח\S*|קני[יה]ה?)\s+מעל)\s*-?\s*(\d{2,4})/)?.[1] || 0);

// מחיר המבצע קרוב למחיר של יחידה אחת, אבל צריך לקנות כמה: או "2 ב-10" (מחלקים בכמות), או "2+1" (הזול חינם),
// או מתנה ("קנה 4 קבל כוס") שאין בה הנחה בכלל. רק התיאור מבדיל ביניהם. מחזיר [מחיר ליחידה, כמות] או null
const PLUS = /(?:^|[^\d.])(\d)\s*\+\s*(\d)(?!\d)/;
// "1+1", "2+1": משלמים על היקרים והזול חינם
function plusPrice(price, p) {
  const plus = String(p.description || "").match(PLUS);
  if (!plus) return null;
  const a = +plus[1], b = +plus[2], pay = Math.max(a, b), all = a + b;
  return a > 0 && b > 0 && (p.min_qty === a || p.min_qty === b || p.min_qty === all) ? [(price * pay) / all, all] : null;
}
function nearPrice(price, p) {
  const desc = String(p.description || "");
  if (PLUS.test(desc)) return plusPrice(price, p);
  if (p.min_qty % 1 && p.discounted_price >= price) return [p.discounted_price / p.min_qty, p.min_qty];
  // יקר ממחיר של יחידה אחת: זה בהכרח מחיר לכל הכמות, חוץ ממתנה, "הגדלת סל" ושילוב של שני מוצרים
  const other = /קבל|מתנה|הגדלת סל|[א-ת]\s*\+\s*[א-ת]/.test(desc);
  return p.discounted_price > price * 1.005 && !other ? [p.discounted_price / p.min_qty, p.min_qty] : null;
}

// מבצעים שיש להם תנאי שלא מפורט בקובץ ("הגדלת סל", או "/במבה ב3AR" ביילו): לא מציגים, כי אי אפשר לדעת מי זכאי
// גם הטבות לקבוצה סגורה (עובדים, שוטרים) או למי שמוסיף אשראי, ומתנות ("קנה 2 קבל סט")
const UNCLEAR = /הגדלת סל|עד\s*-?\s*\d+\s*%|^\s*\/.*AR\s*$|לעובדי|עובדים|שוטר|אשראי|קבלי? (?!ב|\d|הנחה|עוד|את)[א-ת]|מועדון רופאים|מכירת אלכוהול|תעודת זהות/;
const CLUB = /מועדון|תו זהב|תו הזהב/;

// מבצע באחוזים ("20% הנחה", "השני ב-50%"): DiscountedPrice בקבצים האלה הוא לפעמים סכום ההנחה, או מחיר של מוצר אחר
// בקבוצה, ולכן מחשבים מהמחיר הרגיל. מחזיר [מחיר ליחידה, כמות], או null אם זה לא מבצע באחוזים
function percentPrice(price, p) {
  const desc = String(p.description || "");
  const second = desc.match(/(?:ה?שני[יה]?|שנייה)\s*ב\s*-?\s*(\d{1,2})\s*%\s*(הנחה)?/);
  if (second) {
    // בלי המילה "הנחה" לא ברור אם "השני ב-80%" הוא ההנחה או מה שמשלמים, אז לוקחים את ההנחה הקטנה מבין השתיים
    const off = second[2] ? +second[1] : Math.min(+second[1], 100 - second[1]);
    return [price * (1 - off / 200), 2];
  }
  const m = desc.match(/(\d{1,2})\s*%\s*הנחה|(?:^|\s)בי?\s*-?\s*(\d?[05])\s*%(?!\s*שומן)|הנחה\s*(?:של\s*)?(\d{1,2})\s*%|מגוון(?!.*(?:גבינ|יוגורט|שמנת|שומן))\D*?(\d?[05])\s*%/);
  return m ? [price * (1 - (m[1] ?? m[2] ?? m[3] ?? m[4]) / 100), p.min_qty] : null;
}

// "השני ב-10 ₪", "השני בחצי מחיר", "1+1", "השלישי חינם": גם כאן DiscountedPrice הוא מחיר של מוצר אחר בקבוצה
function groupPrice(price, p) {
  const desc = String(p.description || "");
  if (/שני[יה]?\s+ב(?:ה)?חצי/.test(desc)) return [price * 0.75, 2];
  const second = desc.match(/(?:^|[\s\d])ה?שני[יה]?\s*ב\s*-?\s*(\d+(?:\.\d+)?)/);
  if (second) return [(price + Math.min(price, +second[1])) / 2, 2];
  if (/קנה 2 השלישי חינם/.test(desc)) return [(price * 2) / 3, 3];
  // כשכתוב גם סכום ("8+8 ב-10.90") המחיר הוא הסכום הזה
  return /₪|ש"?ח|ב\s*-?\s*\d/.test(desc) ? null : plusPrice(price, p);
}

// "3 ב-21.90": בחלק מהקבצים DiscountedPrice הוא הסכום הכולל, ובחלק כבר המחיר ליחידה (7.30). התיאור מבדיל ביניהם
function bundlePrice(p) {
  if (!(p.min_qty > 1)) return null;
  const m = [...String(p.description || "").matchAll(/(?:^|[^\d.])(\d{1,2})\s*(?:יח[^\s\d]*)?\s*ב\s*-?\s*(\d+(?:\.\d+)?)(?!\d*\s*%)/g)].find((x) => +x[1] === p.min_qty);
  if (!m) return null;
  const total = +m[2], unit = total / p.min_qty, d = p.discounted_price;
  return [Math.abs(d - unit) < Math.abs(d - total) ? d : d / p.min_qty, p.min_qty];
}

// מוצר במשקל: המחיר הרגיל הוא לק"ג, והמבצע לפעמים לכמות קטנה ("300 גרם ב-22"). מחזיר מחיר לק"ג
function weightPrice(p) {
  const m = String(p.description || "").match(/(?:^|[^\d.])([1-9]\d{2})\s*(?:גרם|גר'?|ג'?)?\s*ב\s*-?\s*(\d+(?:\.\d+)?)/);
  return m ? +m[2] / (m[1] / 1000) : 0;
}

export function bestSale(price, promos, weighted = false) {
  const today = new Date().toISOString().slice(0, 10);
  let best = null;
  for (const p of promos) {
    if (p.ends && p.ends < today) continue;
    if (UNCLEAR.test(p.description || "")) continue;
    // per_unit בקבצים הוא מחיר ליחידת מידה (למשל ל-100 גרם), לא ליחידה, ולכן לא משתמשים בו כאן.
    // DiscountedPrice: מחיר ליחידה, או מחיר כולל לכמות ("3 ב-14") כשהוא גבוה מהמחיר הרגיל
    let unit = p.discounted_price, minQty = p.min_qty;
    const off = percentPrice(price, p) || groupPrice(price, p) || bundlePrice(p), kg = weighted || /משקל/.test(p.description || "") ? weightPrice(p) : 0;
    if (off) [unit, minQty] = off;
    else if (kg) [unit, minQty] = [kg, 1];
    // מחיר נמוך מאוד על מוצר במשקל, בלי שכתוב לאיזו כמות: כנראה לא מחיר לק"ג
    else if ((weighted || /משקל/.test(p.description || "")) && unit < price * 0.5) continue;
    else if (p.min_qty > 1 && p.discounted_price >= price * 0.9 && p.discounted_price <= price * 1.25) {
      const n = nearPrice(price, p);
      if (n) [unit, minQty] = n;
      // אין בתיאור "N ב-" ולא "1+1": המחיר הוא ליחידה (אם הוא נמוך מהרגיל) או שאין הנחה
    } else if (p.min_qty > 1 && p.discounted_price >= price) unit = p.discounted_price / p.min_qty;
    if (!(unit > 0) || unit >= price - 0.009 || unit < price * 0.15) continue;
    const cand = {
      price: Math.round(unit * 100) / 100, minQty,
      desc: (p.description || "") + (p.ends ? `\nבתוקף עד ${p.ends.split("-").reverse().join("/")}` : ""),
      until: p.ends, club: !!p.club || CLUB.test(p.description || ""),
    };
    if (!best || (best.club && !cand.club) || (best.club === cand.club && cand.price < best.price)) best = cand;
  }
  return best;
}

// באילת אין מע"מ, ולכן המחיר בה נמוך ב-15% בערך. בהשוואה של כל הארץ הסניפים בה לא נכללים, כדי ש"הכי זול" יהיה
// מחיר שאפשר למצוא גם בשאר הארץ. מוצר שנמכר רק באילת נשאר. בחיפוש לפי העיר אילת הכול מוצג כרגיל
export const NO_VAT_CITY = "אילת";
export const mainland = (rows, isEilat) => { const l = rows.filter((r) => !isEilat(r.sid)); return l.length ? l : rows; };

// המחיר הנמוך והגבוה שמוצגים ככותרת ("החל מ-"): מחיר שמופיע ביותר מסניף אחד של אותה רשת, כדי שחיסול בסניף בודד
// או טעות בקובץ לא יקבעו את המחיר של כל הארץ. list = מחירים של רשת אחת, ממוינים מהנמוך לגבוה
const needed = (n) => (n < 5 ? 1 : n < 10 ? 2 : 3);
export const chainLow = (list) => list[needed(list.length) - 1];
export const chainHigh = (list) => list[list.length - needed(list.length)];
