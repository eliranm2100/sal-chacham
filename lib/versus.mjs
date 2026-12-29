// "רשת מול רשת": prices/vs/<רשת>-<רשת>.html, וריכוז ב-prices/vs/index.html.
// ההשוואה היא על המוצרים הנפוצים שנמכרים בשתי הרשתות (אותו ברקוד), לפי המחיר הממוצע בסניפי כל רשת.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { CATEGORIES } from "./names.mjs";

// שמות הקבצים קבועים, כדי שהכתובות לא ישתנו בין בנייה לבנייה
const SLUGS = { "שופרסל": "shufersal", "רמי לוי": "rami-levy", "אושר עד": "osher-ad", "יוחננוף": "yochananof", "ויקטורי": "victory", "קרפור": "carrefour", "חצי חינם": "hazi-hinam", "מחסני השוק": "machsanei-hashuk", "נתיב החסד / ברכל": "netiv-hahesed", "טיב טעם": "tiv-taam", "קינג סטור": "king-store", "שוק העיר": "shuk-hair" };
const MIN_COMMON = 60, MIN_CAT = 10, BASKET = 20, SAME = 0.01;
const SKIP = /סיגר|טבק|פיקוח|נרות נשמה/;

const geo = (l) => Math.exp(l.reduce((a, x) => a + Math.log(x), 0) / l.length);
const cheaperBy = (r) => { const v = Math.abs(r - 1) * 100; return `${v < 9.95 ? +v.toFixed(1) : Math.round(v)}%`; };

export function writeVersus(OUT, { page, esc, nis, chainName, products, link, cities, storeIdx, chainOf, cityCode, staples }) {
  mkdirSync(join(OUT, "prices", "vs"), { recursive: true });
  const ids = new Map();
  for (const p of products) for (const c of p.chains) if (SLUGS[chainName(c.c)]) ids.set(chainName(c.c), c.c);
  const names = Object.keys(SLUGS).filter((n) => ids.has(n));
  const pairs = [];
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
    const A = names[i], B = names[j], a = ids.get(A), b = ids.get(B), common = [];
    for (const p of products) {
      const x = p.chains.find((c) => c.c === a), y = p.chains.find((c) => c.c === b);
      // הפרש של פי 2.5 הוא כמעט תמיד טעות בקבצים (מארז מול יחידה)
      if (x && y && Math.min(x.n, y.n) >= 3 && !SKIP.test(p.name) && Math.max(x.avg / y.avg, y.avg / x.avg) < 2.5) common.push({ p, x, y, r: x.avg / y.avg });
    }
    if (common.length >= MIN_COMMON) pairs.push({ A, B, a, b, common, r: geo(common.map((q) => q.r)), file: `${SLUGS[A]}-${SLUGS[B]}.html` });
  }
  const verdict = (v) => Math.abs(v.r - 1) < SAME ? null : v.r < 1 ? { win: v.A, lose: v.B, d: v.r } : { win: v.B, lose: v.A, d: 1 / v.r };

  for (const v of pairs) {
    const { A, B, common } = v, w = verdict(v);
    // סל לדוגמה: קודם מוצרי היסוד של "סל בסיסי", ואז המוצרים הנפוצים ביותר (עד 2 מקטגוריה, בלי שני מוצרים שמתחילים באותה מילה)
    const pop = [...common].filter((q) => q.p.cat > 1 && q.p.cat !== 4).sort((m, n) => n.p.n - m.p.n);
    const words = new Set(), per = new Map(), basket = [];
    const put = (q) => { words.add(q.p.name.split(" ")[0]); basket.push(q); };
    for (const t of staples) { const re = new RegExp(t), q = pop.find((q) => !basket.includes(q) && re.test(q.p.name)); if (q && basket.length < BASKET) put(q); }
    for (const q of pop) {
      const k = per.get(q.p.cat) || 0;
      if (basket.length >= BASKET) break;
      if (k >= 2 || basket.includes(q) || words.has(q.p.name.split(" ")[0])) continue;
      per.set(q.p.cat, k + 1); put(q);
    }
    const sum = (f) => basket.reduce((t, q) => t + f(q), 0);
    // מבצע נספר לפי חלק הסניפים שבהם הוא תקף
    const open = (c) => (c.single && c.single.price < c.avg ? (c.single.price * c.single.n + c.avg * (c.n - c.single.n)) / c.n : c.avg);
    const sa = sum((q) => q.x.avg), sb = sum((q) => q.y.avg), da = sum((q) => open(q.x)), db = sum((q) => open(q.y));
    const bWin = sa < sb ? A : B;
    const cheapA = common.filter((q) => q.x.avg < q.y.avg - 0.005).length, cheapB = common.filter((q) => q.y.avg < q.x.avg - 0.005).length, same = common.length - cheapA - cheapB;
    const share = (n) => Math.round((n / common.length) * 100);
    const cats = CATEGORIES.map(([n, ic], i) => { const l = common.filter((q) => q.p.cat === i); return l.length >= MIN_CAT ? { n, ic, r: geo(l.map((q) => q.r)) } : null; }).filter(Boolean).sort((m, n) => m.r - n.r);
    const towns = [];
    for (const [city, list] of cities) {
      const best = (c) => Math.min(...list.filter((s) => chainOf.get(s.sid) === c && storeIdx.has(s.sid)).map((s) => storeIdx.get(s.sid).r));
      const x = best(v.a), y = best(v.b);
      if (isFinite(x) && isFinite(y)) towns.push({ city, r: x / y });
    }
    const tA = towns.filter((t) => t.r < 1 - SAME).length, tB = towns.filter((t) => t.r > 1 + SAME).length;
    const gaps = (up) => {
      const seen = new Set();
      return common.filter((q) => (up ? q.r > 1.05 : q.r < 0.95)).sort((m, n) => Math.abs(Math.log(n.r)) * Math.log2(n.p.n) - Math.abs(Math.log(m.r)) * Math.log2(m.p.n))
        .filter((q) => { const k = q.p.name.split(" ").slice(0, 2).join(" "); return seen.has(k) ? false : seen.add(k); }).slice(0, 8);
    };
    const gapList = (l, win, k, o) => l.length ? `<h2>מה כדאי לקנות ב${esc(win)}</h2><ul class="list">${l.map((q) => `<li>${link(q.p.bc, q.p.name)} <b class="down">${nis(q[k].avg)}</b> <span>במקום ${nis(q[o].avg)}</span></li>`).join("")}</ul>` : "";
    const cell = (m, n) => `<td>${m < n - 0.005 ? `<b class="down">${nis(m)}</b>` : nis(m)}</td>`;
    const others = pairs.filter((q) => q !== v && [q.A, q.B].some((n) => n === A || n === B)).slice(0, 14);
    page(`prices/vs/${v.file}`, {
      depth: 2,
      title: `${A} או ${B}: מי זולה יותר? · זול בסל`,
      desc: `${w ? `${w.win} זולה יותר מ${w.lose} ב-${cheaperBy(w.d)} בממוצע` : `המחירים ב${A} וב${B} כמעט זהים`}, לפי ${common.length.toLocaleString("he-IL")} מוצרים שנמכרים בשתי הרשתות. סל לדוגמה, קטגוריות וערים.`,
      crumbs: [["רשת מול רשת", "index.html"], [`${A} או ${B}`, null]],
      body: `<h1>${esc(A)} או ${esc(B)}: מי זולה יותר?</h1>
<section class="vs-win"><p class="vs-t">${w ? `🏆 ${esc(w.win)} זולה יותר` : "🤝 כמעט תיקו"}</p>
<p>${w ? `המחירים בה נמוכים בממוצע ב-<b>${cheaperBy(w.d)}</b> מאשר ב${esc(w.lose)}` : "ההפרש הממוצע בין הרשתות קטן מאחוז אחד"}, לפי ${common.length.toLocaleString("he-IL")} מוצרים נפוצים שנמכרים בשתיהן.</p>
<div class="vs-bar${cheapB > cheapA ? " b" : ""}" aria-hidden="true"><i style="flex:${cheapA}"></i><i style="flex:${same}"></i><i style="flex:${cheapB}"></i></div>
<p class="vs-leg"><span>${esc(A)} זולה ב-${share(cheapA)}% מהמוצרים</span><span>${esc(B)} זולה ב-${share(cheapB)}%</span></p></section>
<h2>סל לדוגמה: ${basket.length} מוצרים</h2>
<p>הסל עולה <b>${nis(Math.min(sa, sb))}</b> ב${esc(bWin)} ו-<b>${nis(Math.max(sa, sb))}</b> ב${esc(bWin === A ? B : A)}: הפרש של ${nis(Math.abs(sa - sb))}.${w && bWin !== w.win ? " בסל הקטן הזה התוצאה הפוכה מהממוצע של כל המוצרים, ולכן כדאי לבדוק את הסל שלכם." : ""}</p>
<div class="tbl wrap"><table><thead><tr><th>מוצר</th><th>${esc(A)}</th><th>${esc(B)}</th></tr></thead><tbody>${basket.map((q) => `<tr><td>${link(q.p.bc, q.p.name)}</td>${cell(q.x.avg, q.y.avg)}${cell(q.y.avg, q.x.avg)}</tr>`).join("")}
<tr class="sum"><td>סך הכול</td>${cell(sa, sb)}${cell(sb, sa)}</tr><tr class="sum"><td>עם מבצעים שפתוחים לכולם</td>${cell(da, db)}${cell(db, da)}</tr></tbody></table></div>
<p><a class="btn" href="../../index.html#/basket?l=${basket.map((q) => `${q.p.bc}*1`).join(",")}">כמה הסל הזה עולה באזור שלי ←</a></p>
${cats.length ? `<h2>מי זולה בכל קטגוריה</h2><div class="tbl wrap"><table><thead><tr><th>קטגוריה</th><th>הזולה יותר</th><th>בכמה</th></tr></thead><tbody>${cats.map((c) => `<tr><td>${c.ic} ${esc(c.n)}</td>${Math.abs(c.r - 1) < SAME ? "<td>כמעט זהה</td><td>—</td>" : `<td><b>${esc(c.r < 1 ? A : B)}</b></td><td>${cheaperBy(c.r < 1 ? c.r : 1 / c.r)}</td>`}</tr>`).join("")}</tbody></table></div>` : ""}
${gapList(gaps(false), A, "x", "y")}
${gapList(gaps(true), B, "y", "x")}
${towns.length ? `<h2>ומה בעיר שלכם?</h2><p>${towns.length === 1 ? "בעיר אחת" : `ב-${towns.length} ערים`} יש סניפים של שתי הרשתות. ליד כל עיר כתוב באיזו רשת נמצא הסניף הזול יותר${towns.length > 1 ? `: ${esc(A)} ב-${tA} ערים, ${esc(B)} ב-${tB}` : ""}.</p>
<ul class="tiles">${towns.slice(0, 24).map((t) => `<li><a href="../city/${cityCode(t.city)}.html">${esc(t.city)} <span>${Math.abs(t.r - 1) < SAME ? "כמעט זהה" : esc(t.r < 1 ? A : B)}</span></a></li>`).join("")}</ul>` : ""}
<h2>איך חישבנו</h2>
<ul class="how"><li>השווינו רק מוצרים עם אותו ברקוד, שנמכרים ב-3 סניפים לפחות בכל אחת מהרשתות.</li><li>המחיר של רשת הוא הממוצע של כל הסניפים שלה. בסניף מסוים הוא יכול להיות אחר.</li><li>ההשוואה היא במחיר הרגיל. מבצעים שפתוחים לכולם מופיעים בשורה נפרדת בסל. מחירי מועדון ומבצעי כמות לא נכללים.</li><li>מוצרי מותג פרטי שנמכרים רק ברשת אחת לא נכנסים להשוואה.</li></ul>
${others.length ? `<h2>עוד השוואות</h2><ul class="tiles">${others.map((q) => `<li><a href="${q.file}">${esc(q.A)} או ${esc(q.B)}</a></li>`).join("")}</ul>` : ""}`,
    });
  }

  if (pairs.length) page("prices/vs/index.html", {
    depth: 2,
    title: "רשת מול רשת: מי זולה יותר? · זול בסל",
    desc: `${pairs.length} השוואות ישירות בין רשתות הסופר בישראל: שופרסל, רמי לוי, אושר עד, יוחננוף, ויקטורי, קרפור ועוד, על אותם מוצרים בדיוק.`,
    crumbs: [["רשת מול רשת", null]],
    body: `<h1>⚖️ רשת מול רשת</h1>
<p>מתלבטים בין שתי רשתות? כאן משווים ביניהן על אותם מוצרים בדיוק. התוצאות מתעדכנות עם המחירים.</p>
${names.map((n) => { const l = pairs.filter((q) => q.A === n); return l.length ? `<h2>${esc(n)} מול...</h2><ul class="tiles">${l.map((q) => { const w = verdict(q); return `<li><a href="${q.file}">${esc(q.B)} <span>${w ? `${esc(w.win)} זולה ב-${cheaperBy(w.d)}` : "כמעט תיקו"}</span></a></li>`; }).join("")}</ul>` : ""; }).join("")}
<p><a href="../chains.html">הדירוג של כל הרשתות</a></p>`,
  });
  return pairs;
}
