// מבצע אפקטיבי ליחידה. DiscountedPrice לפעמים מתייחס לכל הכמות (2 ב-10) ולפעמים ליחידה.
// מבצע לכל הלקוחות עדיף על מבצע מועדון; מבצעים לא הגיוניים (יקרים מהמחיר הרגיל או זולים מדי) מסוננים.
// מבצע שמותנה בקנייה מינימלית ("מות150", "מותנה בקנייה מעל 200") → הסכום, אחרת 0
export const saleCondition = (desc = "") => +(String(desc).match(/מות(?:נה)?\s*(?:ב)?(?:קני[יה]ה?|רכישה)?\s*(?:של|מעל|ב)?\s*-?\s*(\d{2,4})/)?.[1] || 0);

export function bestSale(price, promos) {
  const today = new Date().toISOString().slice(0, 10);
  let best = null;
  for (const p of promos) {
    if (p.ends && p.ends < today) continue;
    // per_unit בקבצים הוא מחיר ליחידת מידה (למשל ל-100 גרם), לא ליחידה, ולכן לא משתמשים בו כאן.
    // DiscountedPrice: מחיר ליחידה, או מחיר כולל לכמות ("3 ב-14") כשהוא גבוה מהמחיר הרגיל
    let unit = p.discounted_price;
    if (p.min_qty > 1 && p.discounted_price >= price) unit = p.discounted_price / p.min_qty;
    if (!(unit > 0) || unit >= price - 0.009 || unit < price * 0.15) continue;
    const cand = {
      price: Math.round(unit * 100) / 100, minQty: p.min_qty,
      desc: (p.description || "") + (p.ends ? `\nבתוקף עד ${p.ends.split("-").reverse().join("/")}` : ""),
      until: p.ends, club: !!p.club,
    };
    if (!best || (best.club && !cand.club) || (best.club === cand.club && cand.price < best.price)) best = cand;
  }
  return best;
}
