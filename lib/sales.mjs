// מבצע אפקטיבי ליחידה. DiscountedPrice לפעמים מתייחס לכל הכמות (2 ב-10) ולפעמים ליחידה.
// מבצע לכל הלקוחות עדיף על מבצע מועדון; מבצעים לא הגיוניים (יקרים מהמחיר הרגיל או זולים מדי) מסוננים.
export function bestSale(price, promos) {
  const today = new Date().toISOString().slice(0, 10);
  let best = null;
  for (const p of promos) {
    if (p.ends && p.ends < today) continue;
    let unit = p.per_unit > 0 ? p.per_unit : p.discounted_price;
    if (p.min_qty > 1 && !(p.per_unit > 0) && p.discounted_price >= price) unit = p.discounted_price / p.min_qty;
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
