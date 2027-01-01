// מדריכי חיסכון: דפים קצרים שהמספרים בהם מחושבים מחדש מהמחירים בכל עדכון.
//   prices/guide/index.html          – כל המדריכים
//   prices/guide/private-label.html  – מותג פרטי מול מותג מוכר
//   prices/guide/pack-size.html      – האם מארז גדול תמיד זול יותר
//   prices/guide/branches.html       – אותה רשת, מחיר אחר בכל סניף
//   prices/guide/sales.html          – כמה מבצעים באמת פתוחים לכולם
//   prices/guide/price-control.html  – מוצרים בפיקוח
//   prices/guide/pharmacy-cheap.html – פארם בזול: איפה הכי זול לקנות מוצרי טיפוח
//   prices/guide/how-to-save.html    – איך לחסוך בסופר: כל המסקנות במקום אחד
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { saleCondition, chainLow } from "./sales.mjs";

const median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
// שם הרשת → איך נראה המותג הפרטי שלה בשם המוצר או ביצרן
const LABELS = { "רמי לוי": /רמי לוי/, "שופרסל": /שופרסל/, "קרפור": /קרפור|carrefour/i, "יוחננוף": /יוחננוף/ };
const words = (t) => String(t).replace(/["'״׳().,\-–]/g, " ").split(/\s+/).filter((w) => /^[א-ת]{2,}/.test(w));
const UNIT_WORD = /^(גרם|גר|מל|ליטר|קג|יח|יחידות|מארז|במארז|חבילה|זוג|שישיית|שישייה|רביעיית|בקבוק|פחית|מבצע|גדול|קטן|ענק|מיני)$/;

// הגודל שכתוב בשם (גרם/מ"ל), כדי לפסול זוגות שבהם ה"גדול" קטן יותר לפי השם. מארז לא נבדק
const nameSize = (n) => {
  const m = String(n).match(/(\d+(?:\.\d+)?)\s*(ק"?ג|קילו|ל'|ליטר|גר|ג'|מ"?ל|מ'ל)/);
  return !m || /מארז|שישי|רביעי/.test(n) ? 0 : +m[1] * (/^(ק|ל)/.test(m[2]) ? 1000 : 1);
};

// מוצר מיוחד (אורגני, כוסמין, ללא גלוטן…) יקר מטבעו, ולכן משווים רגיל לרגיל ומיוחד למיוחד
const SPECIAL = /גלוטן|כוסמין|כוסמת|אורגני|שיפון|מלא(?=\s|$)|מלאה|טבעוני|ללא סוכר|לל"ס|נטול|חלבון|פרוטאין|שקדים|קוקוס|תופח|פרימיום/;
// מוצרים שהרשתות עצמן מסמנות בשם כמפוקחים, לפי סוג
const CONTROLLED = [
  ["חלב", /^(?:תנובה |טרה )?חלב/, 1], ["גבינה לבנה", /גבינה לבנה/, 0], ["שמנת, אשל וגיל", /שמנת|אשל|^גיל|לבניה/, 1], ["גבינה צהובה", /צהובה|^עמק|גלבוע/, 0],
  ["לחם וחלה", /לחם|חלה/, 0], ["ביצים", /ביצים/, 2], ["מלח", /^מלח/, 0],
];
const NOT_CONTROLLED = /אורגני|קוקוס|מועשר|עמיד|נטול|ללא לקטוז|עיזים|סויה|חופש/;
// תת-קטגוריות פארם למדריך "פארם בזול" (לפי שם המוצר)
const PHARM_SUB = [
  ["שמפו ומרכך לשיער", /שמפו|מרכך לשיער|מרכך שיער/],
  ["משחת שיניים ומברשות", /משחת שיניים|משחת שינים|מברשת שיניים|מברשות שיניים|מי פה/],
  ["דאודורנט", /דאודורנט|רול און|רול-און/],
  ["סבון ותחליב רחצה", /סבון|תחליב רחצה|ג'ל רחצה|אל ?סבון|אלסבון/],
  ["קרמים וטיפוח עור", /קרם (יום|לילה|פנים|גוף|ידיים|לחות|הגנה)|סרום|חלב גוף/],
  ["גילוח", /גילוח|סכיני גילוח|סכין גילוח|אפטרשייב/],
];

export function createGuides({ chainNames, chainOf }) {
  const packed = new Map();  // רשת → [{ bc, name, ws, unit, per, price, label }]
  const sizes = new Map();   // יצרן + שם בלי גודל → [{ bc, name, per, unit, chains: Map(רשת → מחיר) }]
  const spread = new Map();  // רשת → { n, diff, gaps, top }
  const sales = new Map();   // רשת → { all, open, multi, club, cond, off }
  const controlled = [];     // { g, bc, name, size, lo, hi, chains, stores }
  const pharm = [];          // מוצרי טיפוח ופארם: { bc, name, kind, sub, c, lo, mid, stores }
  const labelIdx = new Map(chainNames.map((n, i) => [i, LABELS[n]]).filter(([, re]) => re));

  // נקרא לכל מוצר; chains = Map(רשת → { prices })
  function add(bc, p, rows, saleOf, chains) {
    for (const r of rows) {
      const s = saleOf.get(r.sid);
      if (!s) continue;
      const c = chainOf.get(r.sid);
      if (!sales.has(c)) sales.set(c, { all: 0, open: 0, multi: 0, club: 0, cond: 0, off: 0 });
      const g = sales.get(c);
      g.all++;
      if (s.club) g.club++; else if (saleCondition(s.desc)) g.cond++; else if (s.minQty > 1) g.multi++; else g.open++;
      g.off += 1 - s.price / r.price;
    }
    if (!p.name) return;
    const g = p.ctrl && chains.size >= 5 && p.unit !== 3 && !NOT_CONTROLLED.test(p.name) ? CONTROLLED.findIndex(([, re]) => re.test(p.name)) : -1;
    if (g >= 0) {
      const low = [...chains].map(([c, x]) => [c, chainLow([...x.prices].sort((a, b) => a - b))]).sort((a, b) => a[1] - b[1]);
      controlled.push({ g, bc: String(bc), name: p.name, size: p.size, c: low[0][0], lo: low[0][1], mid: median(low.map((x) => x[1])), stores: rows.length });
    }
    for (const [c, g] of chains) {
      if (g.prices.length < 10) continue;
      const s = [...g.prices].sort((a, b) => a - b), lo = s[Math.floor(s.length * 0.1)], hi = s[Math.floor(s.length * 0.9)];
      if (!spread.has(c)) spread.set(c, { n: 0, diff: 0, gaps: 0, top: [] });
      const x = spread.get(c);
      x.n++;
      if (hi - lo >= 0.1) {
        x.diff++; x.gaps += hi / lo - 1;
        if (chains.size >= 8 && hi / lo < 2) x.top.push([String(bc), p.name, lo, hi, g.prices.length]);
      }
    }
    // פארם בזול: מוצר טיפוח שנמכר ב-5 רשתות ומעלה, המחיר הרגיל הזול מול המקובל
    if (p.cat === 3 && chains.size >= 5) {
      const low = [...chains].map(([c, x]) => [c, chainLow([...x.prices].sort((a, b) => a - b))]).filter(([, v]) => v > 0).sort((a, b) => a[1] - b[1]);
      if (low.length >= 5) {
        const mid = median(low.map((x) => x[1]));
        if (mid > 0 && low[0][1] <= mid) pharm.push({ bc: String(bc), name: p.name, kind: p.name.split(/\s+/).slice(0, 2).join(" "), sub: PHARM_SUB.findIndex(([, re]) => re.test(p.name)), c: low[0][0], lo: low[0][1], mid, stores: rows.length });
      }
    }
    if (!(p.per > 0)) return;
    const ws = words(p.name);
    if (!ws.length) return;
    for (const [c, re] of labelIdx) {
      const g = chains.get(c);
      if (!g || g.prices.length < 5) continue;
      if (!packed.has(c)) packed.set(c, []);
      packed.get(c).push({ bc: String(bc), name: p.name, ws: ws.filter((w) => !UNIT_WORD.test(w) && !re.test(w)), unit: p.unit, per: p.per, price: median(g.prices), label: re.test(p.name) || re.test(p.maker || "") });
    }
    if (chains.size >= 5 && p.maker) {
      const key = `${p.maker}|${p.unit}|${ws.filter((w) => !UNIT_WORD.test(w)).sort().join(" ")}`;
      if (!sizes.has(key)) sizes.set(key, []);
      sizes.get(key).push({ bc: String(bc), name: p.name, per: p.per, unit: p.unit, chains: new Map([...chains].map(([c, g]) => [c, median(g.prices)])) });
    }
  }

  // אותו מוצר בכמה ריחות או טעמים מופיע פעם אחת
  const distinct = (l) => { const seen = new Set(); return l.filter((x) => !seen.has(x.kind) && seen.add(x.kind)); };

  function privateLabel() {
    const out = [];
    for (const [c, l] of packed) {
      const byWord = new Map();
      for (const x of l) if (!x.label && x.ws[0]) { if (!byWord.has(x.ws[0])) byWord.set(x.ws[0], []); byWord.get(x.ws[0]).push(x); }
      const cmp = [];
      for (const x of l) {
        if (!x.label || x.ws.length < 2) continue;
        // אותו סוג מוצר (שתי המילים הראשונות משותפות) בגודל קרוב
        const peers = (byWord.get(x.ws[0]) || []).filter((q) => q.unit === x.unit && q.per >= x.per * 0.7 && q.per <= x.per * 1.4 && q.ws.includes(x.ws[1]) && SPECIAL.test(q.name) === SPECIAL.test(x.name));
        if (peers.length < 3) continue;
        const brand = median(peers.map((q) => q.price / q.per)), r = x.price / x.per / brand;
        if (r < 0.25 || r > 2.5) continue;
        cmp.push({ kind: `${x.ws[0]} ${x.ws[1]}`, bc: x.bc, name: x.name, price: x.price, brand: brand * x.per, r });
      }
      if (cmp.length >= 10) out.push({ c, n: cmp.length, r: median(cmp.map((x) => x.r)), cheaper: cmp.filter((x) => x.r < 0.98).length / cmp.length, top: distinct(cmp.sort((a, b) => a.r - b.r)) });
    }
    return out.sort((a, b) => a.r - b.r);
  }

  function packSize() {
    const pairs = [];
    for (const l of sizes.values()) {
      if (l.length < 2 || l.length > 6) continue;
      l.sort((a, b) => a.per - b.per);
      const s = l[0], b = l[l.length - 1];
      if (b.per < s.per * 1.5 || b.per > s.per * 12) continue;
      const ns = nameSize(s.name), nb = nameSize(b.name);
      if (ns && nb && nb <= ns) continue;
      const common = [...s.chains.keys()].filter((c) => b.chains.has(c));
      if (common.length < 4) continue;
      const r = median(common.map((c) => (b.chains.get(c) / b.per) / (s.chains.get(c) / s.per)));
      // המחירים בטבלה הם מאותן רשתות שבהן נמכרים שני הגדלים
      if (r > 0.3 && r < 2) pairs.push({ s, b, r, us: median(common.map((c) => s.chains.get(c))) / s.per, ub: median(common.map((c) => b.chains.get(c))) / b.per });
    }
    return pairs;
  }

  function write(OUT, { page, esc, nis, link, chainName }) {
    mkdirSync(join(OUT, "prices", "guide"), { recursive: true });
    const pc = (x) => (x > 0 && x < 0.005 ? "פחות מ-1%" : `${Math.round(x * 100)}%`);
    const table = (head, rows) => `<div class="tbl"><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((d) => `<td>${d}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
    const list = [];
    // opts: hue = גוון הכרטיס, img = תמונת תלת-ממד מ-public/cats, stat = [מספר בולט, הסבר קצר]
    const guide = (id, icon, title, desc, body, opts = {}) => {
      list.push({ id, icon, title, desc, ...opts });
      page(`prices/guide/${id}.html`, {
        depth: 2, title: `${title} · זול בסל`, desc, crumbs: [["מדריכי חיסכון", "index.html"], [title, null]],
        ld: { "@context": "https://schema.org", "@type": "Article", headline: title, description: desc, inLanguage: "he", dateModified: new Date().toISOString().slice(0, 10), mainEntityOfPage: `https://zolbasal.com/prices/guide/${id}.html`, author: { "@type": "Organization", name: "זול בסל", url: "https://zolbasal.com/" }, publisher: { "@type": "Organization", name: "זול בסל", url: "https://zolbasal.com/" } },
        body: `<div class="gd-hero" style="--h:${opts.hue ?? 150}">${opts.img ? `<img src="../../cats-photo/${opts.img}.svg" alt="" width="256" height="256">` : `<span class="gd-hero-ic">${icon}</span>`}<h1>${esc(title)}</h1></div>
<div class="guide">
${body}
</div>
<p><a class="btn" href="index.html">לכל מדריכי החיסכון ←</a></p>`,
      });
    };

    const pl = privateLabel();
    if (pl.length) {
      const top = pl[0];
      guide("private-label", "🏷️", "מותג פרטי מול מותג מוכר: כמה באמת חוסכים",
        `השוואה של המותג הפרטי של ${pl.map((x) => chainName(x.c)).join(", ")} למוצרים דומים באותה רשת, לפי המחירים של היום.`,
        `<p>השווינו כל מוצר של המותג הפרטי למוצרים מאותו סוג ובגודל דומה, <b>באותה רשת</b>, לפי המחיר לאותה כמות. ב${esc(chainName(top.c))} המותג הפרטי ${top.r < 0.98 ? `זול בדרך כלל ב-<b class="down">${pc(1 - top.r)}</b> ממוצר דומה` : "עולה בערך כמו מוצר דומה"}.</p>
${table(["רשת", "מוצרים שהושוו", "מחיר לעומת מוצר דומה", "בכמה מהמקרים הוא זול יותר"], pl.map((x) => [esc(chainName(x.c)), x.n, x.r < 0.995 ? `<b class="down">זול ב-${pc(1 - x.r)}</b>` : x.r > 1.005 ? `<b class="up">יקר ב-${pc(x.r - 1)}</b>` : "<b>אותו מחיר</b>", pc(x.cheaper)]))}
${pl.map((x) => `<h2>${esc(chainName(x.c))}: איפה הפער הכי גדול</h2><ul class="list">${x.top.slice(0, 8).map((q) => `<li>${link(q.bc, q.name)} <b class="down">${nis(q.price)}</b> <span>מוצר דומה באותו גודל: כ-${nis(q.brand)}</span></li>`).join("")}</ul>`).join("\n")}
<h2>מה עושים עם זה</h2><ul><li>במוצרי יסוד, כמו קמח, סוכר ושימורים, קל לנסות את המותג הפרטי ולראות אם הוא מתאים לכם.</li><li>לא מניחים שהוא תמיד זול יותר: מותג מוכר במבצע יכול לעלות פחות.</li><li>משווים מחיר ל-100 גרם, לא מחיר לאריזה.</li></ul>
<p class="muted">ההשוואה אוטומטית, לפי שם המוצר והגודל שלו, ובודקת מחיר בלבד ולא איכות או רכיבים. בלי מבצעים.</p>`,
        { hue: 45, img: "12", stat: top.r < 0.98 ? [pc(1 - top.r), `חיסכון טיפוסי במותג הפרטי של ${chainName(top.c)}`] : [pc(top.cheaper), "מהמקרים המותג הפרטי זול יותר"] });
    }

    const ps = packSize();
    if (ps.length >= 20) {
      const cheap = ps.filter((x) => x.r < 0.98), dear = ps.filter((x) => x.r > 1.02);
      const UNITS = ["ל-100 גרם", "ל-100 מ\"ל"];
      const row = (x) => [link(x.s.bc, x.s.name), nis(x.us), link(x.b.bc, x.b.name), nis(x.ub)];
      const show = (l) => l.filter((x) => UNITS[x.s.unit] && (x.r < 1) === (x.ub < x.us)).slice(0, 10);
      const head = ["אריזה קטנה", "ל-100", "אריזה גדולה", "ל-100"];
      const dearRows = show([...dear].sort((a, b) => b.r - a.r)), cheapRows = show([...cheap].sort((a, b) => a.r - b.r));
      guide("pack-size", "📦", "האם אריזה גדולה תמיד זולה יותר?",
        `בדקנו ${ps.length} מוצרים שנמכרים בכמה גדלים: ב-${pc(dear.length / ps.length)} מהמקרים דווקא האריזה הגדולה יקרה יותר לאותה כמות.`,
        `<p>לא תמיד. בדקנו ${ps.length} מוצרים שנמכרים באריזה קטנה וגדולה של אותו יצרן, והשווינו את המחיר לאותה כמות, באותן רשתות.</p>
<ul class="list"><li>האריזה הגדולה זולה יותר: <b>${pc(cheap.length / ps.length)}</b> מהמקרים${cheap.length ? `, בדרך כלל ב-${pc(1 - median(cheap.map((x) => x.r)))}` : ""}</li><li>אין הבדל של ממש: <b>${pc(1 - (cheap.length + dear.length) / ps.length)}</b></li><li>האריזה הגדולה <b class="up">יקרה יותר</b>: <b>${pc(dear.length / ps.length)}</b></li></ul>
${dearRows.length ? `<h2>כאן עדיף לקנות קטן</h2>${table(head, dearRows.map(row))}` : ""}
${cheapRows.length ? `<h2>כאן הגדול משתלם</h2>${table(head, cheapRows.map(row))}` : ""}
<h2>מה עושים עם זה</h2><ul><li>מסתכלים על המחיר ל-100 גרם שמופיע בתווית המדף.</li><li>שתי אריזות קטנות במבצע יכולות לעלות פחות מאחת גדולה.</li><li>מוצר שמתקלקל מהר לא חוסך כסף אם חלק ממנו נזרק.</li></ul>
<p class="muted">"ל-100" הוא המחיר ל-100 גרם או ל-100 מ"ל. המחירים הם המחיר האמצעי בין הרשתות, בלי מבצעים.</p>`,
        { hue: 200, img: "2", stat: [pc(dear.length / ps.length), "מהמקרים האריזה הגדולה יקרה יותר"] });
    }

    const sp = [...spread].filter(([, x]) => x.n >= 200).map(([c, x]) => ({ c, n: x.n, share: x.diff / x.n, gap: x.diff ? x.gaps / x.diff : 0, top: x.top })).sort((a, b) => b.share - a.share);
    if (sp.length >= 3) {
      const top = sp[0], one = sp.filter((x) => x.share < 0.05).reverse();
      const ex = sp.flatMap((x) => x.top.map((t) => [x.c, ...t])).filter((t) => t[5] >= 30).sort((a, b) => b[4] / b[3] - a[4] / a[3]);
      const seen = new Map(), pick = ex.filter((t) => { const k = seen.get(t[0]) || 0; seen.set(t[0], k + 1); return k < 3; }).slice(0, 15);
      guide("branches", "🏪", "אותה רשת, מחיר אחר: כמה משנה הסניף",
        `ב${chainName(top.c)}, ${pc(top.share)} מהמוצרים עולים אחרת בסניפים שונים של אותה רשת. הנה הפערים בכל רשת.`,
        `<p>הרבה אנשים בטוחים שמחיר של מוצר אחיד בכל סניפי הרשת. ב${esc(chainName(top.c))}, <b>${pc(top.share)}</b> מהמוצרים עולים אחרת בסניפים שונים.${one.length ? ` לעומת זאת, ב${esc(one.slice(0, 4).map((x) => chainName(x.c)).join(", "))} המחיר כמעט אחיד.` : ""}</p>
${table(["רשת", "מוצרים עם מחיר שונה בין סניפים", "פער ממוצע במוצרים האלה"], sp.map((x) => [esc(chainName(x.c)), `<b>${pc(x.share)}</b>`, x.share < 0.005 ? "—" : pc(x.gap)]))}
${pick.length ? `<h2>דוגמאות מהיום</h2><ul class="list">${pick.map(([c, bc, name, lo, hi]) => `<li>${link(bc, name)} <span>${esc(chainName(c))}: מ-${nis(lo)} עד ${nis(hi)}</span></li>`).join("")}</ul>` : ""}
<h2>מה עושים עם זה</h2><ul><li>בודקים את המחיר בסניף עצמו, לא "ברשת".</li><li>סניף שכונתי וסניף גדול של אותה רשת יכולים להיות שונים מאוד במחיר.</li><li><a href="../../index.html">באפליקציה</a> אפשר להשוות את הסל לפי הסניפים שקרובים אליכם.</li></ul>
<p class="muted">נבדקו מוצרים שנמכרים ב-10 סניפים ומעלה של אותה רשת. כדי שסניף חריג לא ישפיע, הפער מחושב בלי 10% הסניפים הזולים ביותר ובלי 10% היקרים ביותר.</p>`,
        { hue: 35, img: "11", stat: [pc(top.share), `מהמוצרים ב${chainName(top.c)} במחיר שונה בין סניפים`] });
    }

    const sl = [...sales].filter(([, x]) => x.all >= 2000).map(([c, x]) => ({ c, ...x })).sort((a, b) => b.open / b.all - a.open / a.all);
    if (sl.length >= 3) {
      const t = { all: 0, open: 0, multi: 0, club: 0, cond: 0 };
      for (const x of sl) for (const k in t) t[k] += x[k];
      guide("sales", "🔎", "כמה מהמבצעים באמת פתוחים לכולם?",
        `${pc(t.open / t.all)} מהמבצעים בסופר נותנים הנחה על יחידה אחת, בלי מועדון ובלי תנאי. בדיקה של המבצעים שהרשתות פרסמו היום.`,
        `<p>עברנו על המבצעים שהרשתות פרסמו היום. <b>${pc(t.open / t.all)}</b> מהם נותנים הנחה על יחידה אחת, לכל לקוח, בלי תנאים.</p>
<ul class="list"><li>הנחה על יחידה אחת, לכולם: <b>${pc(t.open / t.all)}</b></li><li>צריך לקנות שתי יחידות או יותר: <b>${pc(t.multi / t.all)}</b></li><li>רק לחברי מועדון: <b>${pc(t.club / t.all)}</b></li><li>רק בתנאי, כמו קנייה מעל סכום מסוים: <b>${pc(t.cond / t.all)}</b></li></ul>
<h2>לפי רשת</h2>
${table(["רשת", "יחידה אחת, לכולם", "כמה יחידות", "מועדון", "בתנאי", "הנחה ממוצעת"], sl.map((x) => [esc(chainName(x.c)), `<b>${pc(x.open / x.all)}</b>`, pc(x.multi / x.all), pc(x.club / x.all), pc(x.cond / x.all), pc(x.off / x.all)]))}
<h2>מה עושים עם זה</h2><ul><li>במבצע "3 ב-…" בודקים כמה באמת צריך. יחידה שלישית שנזרקת מוחקת את ההנחה.</li><li>במבצע עם סכום מינימלי בודקים אם הסל ממילא מגיע אליו.</li><li>לפני שמצטרפים למועדון עם כרטיס אשראי בודקים את דמי הכרטיס.</li></ul>
<p class="muted">כל מוצר במבצע בכל סניף נספר פעם אחת, לפי המבצע הטוב ביותר שלו (עם עדיפות למבצע שאינו למועדון). אם רשת לא ציינה תנאי בקובץ שהיא מפרסמת, לא נוכל לזהות אותו. <a href="../deals.html">למבצעים החזקים היום</a>.</p>`,
        { hue: 345, img: "10", stat: [pc(t.open / t.all), "מהמבצעים פתוחים לכולם, בלי תנאים"] });
    }

    if (controlled.length >= 10) {
      const by = CONTROLLED.map(([name], i) => [name, controlled.filter((x) => x.g === i).sort((a, b) => b.stores - a.stores).slice(0, 8)]).filter(([, l]) => l.length);
      const below = controlled.filter((x) => x.lo < x.mid * 0.97).length;
      guide("price-control", "⚖️", "מוצרים בפיקוח: מה המחיר היום בכל רשת",
        `${by.map(([n]) => n).join(", ")}: אילו מוצרי יסוד בפיקוח מחירים, כמה הם עולים היום, ובאיזו רשת הם זולים יותר.`,
        `<p>על חלק ממוצרי היסוד המדינה קובעת <b>מחיר מרבי</b>. אסור לחנות למכור ביוקר ממנו, אבל מותר למכור בזול ממנו, וזה קורה: ב-${below} מתוך ${controlled.length} המוצרים שבדקנו יש רשת שמוכרת בזול מהמחיר הרגיל ברוב הרשתות.</p>
${by.map(([n, l]) => `<h2>${esc(n)}</h2>${table(["מוצר", "המחיר ברוב הרשתות", "הכי זול", "איפה"], l.map((x) => [link(x.bc, x.name), nis(x.mid), `<b${x.lo < x.mid * 0.97 ? ' class="down"' : ""}>${nis(x.lo)}</b>`, x.lo < x.mid * 0.97 ? esc(chainName(x.c)) : "כמעט אותו מחיר"])).replace('class="tbl"', 'class="tbl wrap"')}`).join("\n")}
<h2>מה חשוב לדעת</h2><ul><li>הפיקוח חל על המוצר הבסיסי. חלב מועשר, לחם מיוחד או גבינה בטעמים הם מוצרים אחרים, ובהם החנות קובעת את המחיר.</li><li>כשהמוצר המפוקח חסר במדף, המוצר שלידו יכול לעלות הרבה יותר. כדאי לשאול בחנות אם נשאר.</li><li>חלב בשקית זול יותר מחלב בקרטון, גם כששניהם בפיקוח.</li><li>באילת המחיר נמוך יותר, כי אין בה מע"מ. הסניפים באילת לא נכללים בטבלאות כאן.</li></ul>
<h2>מה המחיר המרבי הרשמי?</h2><p>המחיר המרבי משתנה מדי פעם. הרשימה המעודכנת נמצאת <a href="https://www.gov.il/he/departments/dynamiccollectors/food-price-control-search" rel="noopener">באתר הממשלתי של מוצרי הצריכה בפיקוח</a>. אם גבו מכם יותר, אפשר לפנות עם החשבונית לחנות, ואחר כך לרשות להגנת הצרכן.</p>
<p class="muted">נכללו מוצרים שהרשתות עצמן כותבות עליהם "פיקוח", ולכן ייתכן שחסרים מוצרים. המחירים כאן הם מה שהרשתות פרסמו, ולא המחיר המרבי בצו. בלי מבצעים.</p>`,
        { hue: 265, img: "7", stat: [`${below}`, `מוצרים בפיקוח שנמכרים בזול מהמחיר הרגיל (מתוך ${controlled.length})`] });
    }

    if (pharm.length >= 50) {
      const wins = new Map();
      for (const x of pharm) wins.set(x.c, (wins.get(x.c) || 0) + 1);
      const topChains = [...wins].map(([c, n]) => ({ c, n })).sort((a, b) => b.n - a.n).slice(0, 8);
      const top = topChains[0];
      const gap = median(pharm.map((x) => 1 - x.lo / x.mid));
      const examples = distinct(pharm.filter((x) => x.stores >= 100 && x.mid - x.lo >= 2).sort((a, b) => (b.mid - b.lo) - (a.mid - a.lo))).slice(0, 10);
      const subs = PHARM_SUB.map(([name], i) => {
        const l = pharm.filter((x) => x.sub === i);
        if (l.length < 20) return null;
        const w = new Map();
        for (const x of l) w.set(x.c, (w.get(x.c) || 0) + 1);
        const [c, n] = [...w].sort((a, b) => b[1] - a[1])[0];
        return { name, n: l.length, c, share: n / l.length, gap: median(l.map((x) => 1 - x.lo / x.mid)) };
      }).filter(Boolean);
      guide("pharmacy-cheap", "🧴", "פארם בזול: איפה הכי זול לקנות שמפו, משחת שיניים ודאודורנט",
        `בדקנו ${pharm.length} מוצרי טיפוח ופארם שנמכרים ב-5 רשתות ומעלה: ב${chainName(top.c)} נמצא המחיר הרגיל הזול ביותר ב-${pc(top.n / pharm.length)} מהמוצרים, והחיסכון הטיפוסי מול המחיר המקובל הוא ${pc(gap)}.`,
        `<p>מוצרי פארם הם בדיוק המקום שבו קונים בלי לבדוק: שמפו, משחת שיניים ודאודורנט נכנסים לעגלה על הדרך, והמחיר שלהם משתנה מאוד בין רשת לרשת. בדקנו <b>${pharm.length} מוצרי טיפוח ופארם</b> שנמכרים ב-5 רשתות ומעלה, לפי המחיר הרגיל (בלי מבצעים), והשווינו את הרשת הזולה ביותר למחיר המקובל ברוב הרשתות.</p>
<h2>איפה הכי זול לקנות מוצרי פארם?</h2>
<p>ב<b>${esc(chainName(top.c))}</b> נמצא המחיר הרגיל הזול ביותר ב-<b>${top.n} מתוך ${pharm.length}</b> המוצרים שבדקנו (${pc(top.n / pharm.length)}). החיסכון הטיפוסי מול המחיר המקובל הוא <b class="down">${pc(gap)}</b> למוצר, והוא מצטבר מהר כשקונים כמה מוצרי טיפוח יחד.</p>
${table(["רשת", "מוצרי פארם שבהם היא הזולה ביותר", "חלק מהמוצרים"], topChains.map((x) => [esc(chainName(x.c)), x.n, `<b>${pc(x.n / pharm.length)}</b>`]))}
${subs.length ? `<h2>לפי סוג מוצר</h2>${table(["סוג מוצר", "מוצרים שנבדקו", "הרשת הזולה ביותר הכי הרבה פעמים", "חיסכון טיפוסי מול המקובל"], subs.map((x) => [esc(x.name), x.n, `${esc(chainName(x.c))} (${pc(x.share)})`, x.gap > 0.005 ? `<b class="down">${pc(x.gap)}</b>` : "כמעט אותו מחיר"]))}` : ""}
${examples.length ? `<h2>דוגמאות מהיום: איפה הפער גדול</h2><ul class="list">${examples.map((x) => `<li>${link(x.bc, x.name)} <b class="down">${nis(x.lo)}</b> <span>ב${esc(chainName(x.c))}, לעומת מחיר מקובל של ${nis(x.mid)} (חיסכון של ${nis(x.mid - x.lo)})</span></li>`).join("")}</ul>` : ""}
<h2>האם בסופר זול יותר מברשת פארם?</h2>
<p>אין תשובה אחת: זה תלוי במוצר. לכן לא בודקים את שם הרשת אלא את המחיר של המוצר עצמו. בטבלה למעלה רואים אילו רשתות מובילות היום, ו<a href="../chains.html">בדירוג הרשתות</a> רשתות הפארם מדורגות בנפרד מהסופרמרקטים. את כל מוצרי הטיפוח והפארם הנפוצים, עם המחיר הזול ביותר היום, אפשר לראות <a href="../c/3.html">בעמוד הקטגוריה</a>, או לפי מוצר: <a href="../topic/shampoo.html">איפה הכי זול לקנות שמפו</a>, <a href="../topic/toothpaste.html">משחת שיניים</a>, <a href="../topic/deodorant.html">דאודורנט</a> ו<a href="../topic/wipes.html">מגבונים</a>.</p>
<h2>איך קונים פארם בזול, בלי להתאמץ</h2>
<ul>
<li><b>קונים טיפוח יחד עם הקנייה השבועית:</b> בודקים את המחיר לפני שמגיעים לקופה, ומוסיפים את מוצרי הפארם לסל. <a href="../../index.html">השוואת הסל בסניפים הקרובים</a>.</li>
<li><b>מחכים למבצע פתוח לכולם:</b> שמפו ומשחת שיניים לא מתקלקלים, ולכן במבצע טוב כדאי לקנות יחידה נוספת. <a href="../deals.html">מבצעי היום</a>, ו<a href="deal-worth-it.html">מתי מבצע באמת משתלם</a>.</li>
<li><b>משווים מחיר לאותה כמות:</b> אריזה גדולה של שמפו לא תמיד זולה יותר ל-100 מ"ל. <a href="pack-size.html">בדקנו</a>.</li>
<li><b>מנסים מותג פרטי ביסודות:</b> סבון, מגבונים ומוצרי ניקיון הם מקום טוב להתחיל בו. <a href="private-label.html">כמה חוסכים במותג פרטי</a>, ו<a href="../basket/cleaning.html">סל ניקיון לבית</a>.</li>
<li><b>בודקים את העיר שלכם:</b> הרשת הזולה בארץ לא תמיד זולה ליד הבית. <a href="../index.html#cities">איזה סופר הכי זול בעיר שלכם</a>.</li>
</ul>
<p><a class="btn" href="../c/3.html">למחירי טיפוח ופארם היום ←</a></p>
<p class="muted">נכללו מוצרי טיפוח ופארם שנמכרים ב-5 רשתות ומעלה. "המחיר המקובל" הוא החציון של המחיר הרגיל הנמוך בכל רשת, בלי מבצעים ובלי סניפי אילת. המספרים מתעדכנים יחד עם המחירים שהרשתות מפרסמות.</p>`,
        { hue: 190, img: "3", stat: gap > 0.005 ? [pc(gap), "חיסכון טיפוסי בפארם מול המחיר המקובל"] : [pc(top.n / pharm.length), `מהמוצרים הזולים ביותר נמצאו ב${chainName(top.c)}`] });
    }

    // מדריכים כלליים לחיסכון (טקסט קבוע, עם קישורים לנתונים באתר)
    guide("household", "🏠", "טיפים לחיסכון בהוצאות הבית: 10 דברים שעובדים",
      "איך להוריד את ההוצאות הקבועות של הבית: סופר, חשמל, סלולר, ביטוחים, מינויים וכסף שנשכח. צעדים פשוטים שאפשר לעשות כבר השבוע.",
      `<p>רוב החיסכון לא מגיע מוויתור על דברים, אלא מתשלום על אותם דברים במחיר נמוך יותר. הנה עשרה צעדים, מהקל לקשה. כל אחד מהם לוקח פחות משעה.</p>
<h2>1. רושמים לאן הכסף הולך, חודש אחד</h2><p>עוברים על דף חשבון הבנק ועל פירוט האשראי של החודש האחרון ומחלקים לקבוצות: סופר, דיור, רכב, תקשורת, ביטוחים, מינויים, בילויים. בדרך כלל מתגלות שם הפתעות, כמו מינוי שכבר לא משתמשים בו.</p>
<h2>2. מבטלים מינויים שלא משתמשים בהם</h2><p>שירותי צפייה, אפליקציות, חדר כושר, עיתון. מינוי של 30 ₪ בחודש הוא 360 ₪ בשנה. אם לא השתמשתם בו בחודש האחרון, מבטלים. תמיד אפשר לחזור.</p>
<h2>3. סופר: משווים את הסל, לא מוצר בודד</h2><p>הסופר הוא אחת ההוצאות הגדולות של משפחה, וההבדל בין סניפים באותו אזור יכול להגיע לעשרות שקלים על אותו סל. <a href="../../index.html">משווים את הסל שלכם</a> בסניפים הקרובים, ובודקים מה <a href="../deals.html">במבצע היום</a>. עוד דרכים: <a href="how-to-save.html">איך לחסוך בסופר</a>.</p>
<h2>4. תקשורת: בודקים את החבילה פעם בשנה</h2><p>מחירי הסלולר, האינטרנט והטלוויזיה יורדים כל הזמן, אבל לקוחות ותיקים נשארים לרוב במחיר הישן. משווים מול חבילות חדשות, ומתקשרים לחברה לבקש את המחיר שמקבלים לקוחות חדשים. הרבה פעמים מספיקה שיחה אחת.</p>
<h2>5. חשמל: ספק פרטי והנחה לפי שעות</h2><p>היום אפשר לקנות חשמל מספק פרטי במקום מחברת החשמל, עם הנחה על התעריף, בלי להחליף מונה. משווים בין ההצעות ובודקים אם ההנחה קבועה או רק בשעות מסוימות. אם יש לכם מונה חכם, כדאי להפעיל מכונת כביסה ומדיח בשעות הזולות.</p>
<h2>6. ביטוחים: בודקים שאין כפל</h2><p>באתר הממשלתי <a href="https://harb.cma.gov.il/" rel="noopener">הר הביטוח</a> רואים את כל הביטוחים שלכם במקום אחד. לא מעט אנשים משלמים פעמיים על אותו כיסוי, למשל בביטוח בריאות פרטי ובביטוח דרך העבודה. בביטוח רכב ודירה משווים מחיר כל שנה לפני החידוש.</p>
<h2>7. מחפשים כסף ששכחתם</h2><p>במערכת הממשלתית "הר הכסף" (מחפשים בגוגל "הר הכסף") אפשר לבדוק אם יש לכם כסף בחשבונות ישנים, בקופות גמל ובפנסיה שנשכחו, או בפיקדונות שלא נמשכו.</p>
<h2>8. מבשלים יותר, וזורקים פחות</h2><p>ארוחה ביתית עולה הרבה פחות מאוכל בחוץ או במשלוח. <a href="../recipe/index.html">המתכונים שלנו</a> מראים כמה עולה כל מנה לפי מחירי היום, למשל <a href="../recipe/shakshuka.html">שקשוקה</a> או <a href="../recipe/mujaddara.html">מג'דרה</a>. מבשלים כמות גדולה ומקפיאים מנות, כדי שלא יתקלקל אוכל.</p>
<h2>9. קונים לפי רשימה, ופעם בשבוע</h2><p>כל ביקור נוסף בסופר מוסיף קניות שלא תכננתם. רשימה קבועה עוזרת. אפשר להתחיל מ<a href="../basket/basic.html">הסל הבסיסי</a> ולהתאים אותו. עוד על זה: <a href="shopping-list.html">רשימת קניות חסכונית</a>.</p>
<h2>10. קובעים יעד אחד, קטן</h2><p>לא צריך לעשות הכל בבת אחת. בוחרים צעד אחד לחודש הזה ובודקים כמה נחסך. שינוי קטן שנשמר שווה יותר משינוי גדול שנזנח.</p>
<p class="muted">המידע כאן כללי ואינו ייעוץ פיננסי אישי. לפני שינוי בביטוח או בחיסכון ארוך טווח כדאי להתייעץ עם בעל מקצוע.</p>`,
      { hue: 300, img: "3", stat: ["10", "צעדים פשוטים, כל אחד פחות משעה"] });

    guide("shopping-list", "📝", "רשימת קניות חסכונית: מה לקנות ואיך לכתוב אותה",
      "איך בונים רשימת קניות שחוסכת כסף: מה המוצרים הבסיסיים, מה כדאי לקנות במבצע ומה לא, ואיך לא לקנות יותר מדי.",
      `<p>רשימת קניות היא הכלי הפשוט ביותר לחסוך בסופר. היא מונעת קנייה כפולה, קנייה מתוך רעב ופיתויים ליד הקופה. הנה איך לכתוב רשימה שבאמת עובדת.</p>
<h2>מתחילים מהמקרר, לא מהסופר</h2><p>לפני שכותבים, בודקים מה כבר יש בבית: במקרר, במקפיא ובארון. ככה לא קונים שוב משהו שכבר קיים, ומשתמשים קודם במה שעומד להתקלקל.</p>
<h2>מתכננים ארוחות לשבוע</h2><p>מחליטים מראש על 4 או 5 ארוחות עיקריות, וכותבים את מה שצריך להן. ארוחות שמשתמשות באותם מוצרים חוסכות יותר: אותו שק תפוחי אדמה יכול לשמש לשלוש ארוחות שונות. רעיונות: <a href="weekly-menu.html">תפריט שבועי חסכוני</a>.</p>
<h2>הבסיס: מוצרים שכמעט כל בית צריך</h2><ul><li><b>מזווה:</b> אורז, פסטה, קמח, סוכר, שמן, עדשים, חומוס יבש, טונה, רסק עגבניות.</li><li><b>מקרר:</b> חלב, ביצים, גבינה לבנה, קוטג', יוגורט, חמאה.</li><li><b>ירקות ופירות:</b> לפי העונה, כי ירק בעונה זול יותר.</li><li><b>לחם</b>, ואם יש מקום, גם אחד במקפיא.</li><li><b>ניקיון:</b> נייר טואלט, נוזל כלים, אבקת כביסה, שקיות אשפה.</li></ul>
<p>כמה עולה סל כזה בכל רשת, לפי מחירי היום: <a href="../basket/basic.html">הסל הבסיסי</a>. יש גם <a href="../basket/breakfast.html">סל ארוחת בוקר</a> ו<a href="../basket/cleaning.html">סל ניקיון</a>.</p>
<h2>מה כדאי לקנות במבצע, ומה לא</h2><ul><li><b>כן:</b> מוצרים שלא מתקלקלים ושממילא קונים: שימורים, חומרי ניקוי, נייר טואלט, אורז, פסטה, קפה. במבצע טוב אפשר לקנות כמה יחידות. לפני שמצטיידים בודקים את המחיר הזול היום: <a href="../topic/coffee.html">קפה נמס</a>, <a href="../topic/laundry.html">אבקת וג'ל כביסה</a>, <a href="../topic/cereal.html">דגני בוקר</a>.</li><li><b>בזהירות:</b> מוצרים טריים במבצע "3 ב-...". אם יחידה אחת נזרקת, ההנחה נעלמת.</li><li><b>לא:</b> מוצר שלא הייתם קונים בלי המבצע. זו הוצאה, לא חיסכון.</li></ul>
<p>כמה מהמבצעים באמת פתוחים לכולם: <a href="sales.html">בדקנו</a>. המבצעים החזקים היום: <a href="../deals.html">כאן</a>.</p>
<h2>כותבים לפי סדר המעברים</h2><p>מסדרים את הרשימה לפי מחלקות: ירקות, מקרר, מזווה, ניקיון. ככה עוברים בכל מעבר פעם אחת ולא מסתובבים בין המדפים, ושם בדיוק נכנסים מוצרים מיותרים לעגלה.</p>
<h2>בסופר: שלושה כללים</h2><ol><li>לא הולכים רעבים.</li><li>מסתכלים גם על המדפים העליונים והתחתונים: המוצרים בגובה העיניים הם לא תמיד הזולים.</li><li>משווים לפי המחיר ל-100 גרם שבתווית, לא לפי מחיר האריזה. <a href="pack-size.html">למה זה חשוב</a>.</li></ol>
<h2>שומרים את הרשימה</h2><p>רשימה קבועה חוסכת זמן כל שבוע. <a href="../../index.html">באפליקציה</a> אפשר לשמור את הסל, לראות כמה הוא עולה בכל סניף קרוב ולשתף אותו עם בני הבית.</p>`,
      { hue: 100, img: "5", stat: ["4–5", "ארוחות מתכננים מראש, וקונים רק מה שצריך"] });

    guide("weekly-menu", "🍲", "תפריט שבועי חסכוני: ארוחות זולות למשפחה",
      "איך מתכננים תפריט שבועי זול למשפחה: ארוחות בסיס זולות, שימוש חוזר במוצרים, בישול מראש ומתכונים עם מחיר לכל מנה.",
      `<p>תכנון של ארוחות לשבוע שלם נשמע מסובך, אבל הוא אחת הדרכים היעילות לחסוך: קונים רק מה שצריך, זורקים פחות, ומזמינים פחות משלוחים בערב עייף.</p>
<h2>הבסיס הזול: קטניות, דגנים, ביצים וירקות</h2><p>עדשים, חומוס, אורז, בורגול, פסטה, תפוחי אדמה וביצים הם מקורות האנרגיה והחלבון הזולים ביותר בסופר. ארוחה שבנויה עליהם, עם ירקות בעונה, עולה בדרך כלל כמה שקלים למנה.</p>
<h2>דוגמה לשבוע</h2><ul>
<li><b>ראשון:</b> <a href="../recipe/mujaddara.html">מג'דרה</a> עם סלט ירקות</li>
<li><b>שני:</b> <a href="../recipe/shakshuka.html">שקשוקה</a> עם לחם</li>
<li><b>שלישי:</b> <a href="../recipe/lentil-soup.html">מרק עדשים</a></li>
<li><b>רביעי:</b> <a href="../recipe/spaghetti.html">ספגטי</a></li>
<li><b>חמישי:</b> <a href="../recipe/tuna-patties.html">קציצות טונה</a> עם אורז</li>
<li><b>שישי:</b> <a href="../recipe/corn-quiche.html">פשטידת תירס</a></li>
<li><b>מתוק לשבוע:</b> <a href="../recipe/oat-cookies.html">עוגיות שיבולת שועל</a></li></ul>
<p>בכל מתכון מופיע כמה הוא עולה לפי המחירים של היום. <a href="../recipe/index.html">לכל המתכונים</a>.</p>
<h2>משתמשים באותו מוצר כמה פעמים</h2><p>קונים שק בצל אחד לשבוע ומשתמשים בו במג'דרה, בשקשוקה ובמרק. ביצים משמשות לשקשוקה, לקציצות ולפשטידה. ככה אפשר לקנות אריזות גדולות יותר, ושום דבר לא נשאר להתקלקל.</p>
<p>גם שמן הזית לבישול שווה בדיקה לפני הקנייה: <a href="../topic/olive-oil.html">איפה הכי זול לקנות שמן זית</a> היום, לפי המחירים בכל הרשתות.</p>
<h2>מבשלים פעם אחת, אוכלים פעמיים</h2><p>מרק, רוטב עגבניות וקטניות מבושלות נשמרים במקפיא היטב. מבשלים כמות כפולה ומקפיאים מנות לימים עמוסים. זה התחליף הכי זול למשלוח.</p>
<h2>משאירים מקום לשאריות</h2><p>מתכננים ערב אחד בשבוע שבו אוכלים מה שנשאר. זה חוסך ארוחה שלמה ומונע זריקת אוכל.</p>
<h2>קונים לפי התפריט</h2><p>אחרי שהתפריט מוכן, כותבים רשימה (<a href="shopping-list.html">איך כותבים רשימה חסכונית</a>) ובודקים <a href="../../index.html">איזה סניף קרוב הכי זול לסל הזה</a>.</p>`,
      { hue: 15, img: "8", stat: ["7", "ארוחות לשבוע, עם מחיר לכל מנה"] });


    // שלושה מדריכים לפי כוונות חיפוש: בלי קופונים, מתי מבצע משתלם, סל משפחתי
    {
      const slAll = sl.reduce((n, x) => n + x.all, 0), slOpen = sl.reduce((n, x) => n + x.open, 0);
      guide("no-coupons", "🎟️", "איך לחסוך בסופר בלי קופונים ובלי מועדון",
        `לא צריך כרטיס מועדון כדי לשלם פחות: ${slAll ? pc(slOpen / slAll) + " מהמבצעים היום פתוחים לכולם, " : ""}והמותג הפרטי והסניף הנכון חוסכים יותר מקופון.`,
        `<p>הרבה אנשים בטוחים שחיסכון בסופר דורש קופונים, כרטיסי מועדון ואפליקציות. בפועל, החיסכון הגדול נמצא במקומות אחרים לגמרי, והוא פתוח לכולם.</p>
<h2>1. מבצעים פתוחים לכולם</h2><p>${slAll ? `מהמבצעים שהרשתות פרסמו היום, <b>${pc(slOpen / slAll)}</b> נותנים הנחה על יחידה אחת, בלי מועדון ובלי תנאי. ` : ""}הם מרוכזים כל יום ב<a href="../deals.html">מבצעי היום</a>, ואפשר לקבל אותם <a href="https://t.me/salchacham" rel="noopener">בטלגרם</a> בהודעה אחת בבוקר.</p>
<h2>2. מותג פרטי במקום מותג מוכר</h2><p>${pl.length && pl[0].r < 0.98 ? `ב${esc(chainName(pl[0].c))} המותג הפרטי זול בדרך כלל ב-<b class="down">${pc(1 - pl[0].r)}</b> ממוצר דומה באותה רשת. ` : ""}במוצרי יסוד כמו קמח, סוכר ושימורים כדאי לנסות. <a href="private-label.html">ההשוואה המלאה</a>.</p>
<h2>3. הסניף הנכון</h2><p>${sp.length && sp[0].share > 0.1 ? `ב${esc(chainName(sp[0].c))}, ${pc(sp[0].share)} מהמוצרים עולים אחרת בסניפים שונים של אותה רשת. ` : ""}בודקים את המחיר בסניף עצמו, לא "ברשת". <a href="branches.html">הפערים בכל רשת</a>, ו<a href="../../index.html">השוואת הסל בסניפים הקרובים</a>.</p>
<h2>4. מוצרים בפיקוח</h2><p>לחלב, ביצים, לחם אחיד וגבינה לבנה יש מחיר מרבי, ובחלק מהרשתות הם נמכרים בפחות. <a href="price-control.html">המחירים היום</a>.</p>
<h2>5. רשימה קבועה</h2><p>סל קבוע שחוזר כל שבוע מונע קניות מיותרות. מתחילים מ<a href="../basket/basic.html">הסל הבסיסי</a> ומתאימים אותו לבית. <a href="shopping-list.html">איך כותבים רשימה חסכונית</a>.</p>
<p><a class="btn" href="../../index.html">להשוואת הסל שלי ←</a></p>`,
        { hue: 160, img: "cart", stat: slAll ? [pc(slOpen / slAll), "מהמבצעים היום פתוחים לכולם"] : ["0", "קופונים צריך בשביל לחסוך"] });

      guide("deal-worth-it", "🤔", "מתי מבצע בסופר באמת משתלם?",
        "מבצע של 50% יכול להיות הוצאה מיותרת, ומבצע של 15% יכול להיות מציאה. שלושה מבחנים פשוטים לפני ששמים בעגלה.",
        `<p>שלט אדום עם אחוז הנחה גדול לא אומר שהמבצע שווה. הנה שלושה מבחנים שעוברים לפני שמכניסים מוצר במבצע לעגלה.</p>
<h2>מבחן 1: הייתם קונים את זה בלי המבצע?</h2><p>אם לא, זו הוצאה ולא חיסכון, גם ב-70% הנחה. מבצע משתלם רק על מוצר שממילא ברשימה, או תחליף זול למוצר שברשימה.</p>
<h2>מבחן 2: מה המחיר ליחידה, ומה המחיר הרגיל?</h2><p>במבצע "3 ב-20" בודקים את המחיר ליחידה מול המחיר הרגיל של יחידה אחת, ומול רשתות אחרות. ${slAll ? `מהמבצעים היום, ${pc(sl.reduce((n, x) => n + x.multi, 0) / slAll)} דורשים שתי יחידות או יותר, ו-${pc(sl.reduce((n, x) => n + x.club, 0) / slAll)} הם לחברי מועדון בלבד. ` : ""}<a href="sales.html">כל הנתונים על מבצעים</a>.</p>
<h2>מבחן 3: זה ייאכל לפני שיתקלקל?</h2><p>יחידה שלישית שנזרקת מוחקת את כל ההנחה. במוצרים טריים קונים כמות שתספיק, ובמוצרי מזווה וניקיון אפשר להצטייד במבצע טוב.</p>
<h2>איפה מוצאים מבצעים שעוברים את המבחנים?</h2><p>ב<a href="../deals.html">מבצעי היום</a> מופיעים רק מבצעים של 15% ומעלה, עם המחיר הרגיל והחיסכון בשקלים ליד כל מוצר. באפליקציה אפשר <a href="../../index.html#/deals?mode=swipe">להחליק מבצעים באזור שלכם</a> ולהוסיף לסל רק את מה שצריך.</p>
<p class="muted">המחיר הרגיל שמוצג הוא המחיר שהרשתות פרסמו לפני המבצע, לפי קבצי שקיפות המחירים.</p>`,
        { hue: 25, img: "10", stat: ["3", "מבחנים לפני שמבצע נכנס לעגלה"] });

      guide("family-basket", "👨‍👩‍👧‍👦", "סל משפחתי בזול: כמה עולה שבוע קניות למשפחה",
        "כמה עולה סל שבועי למשפחה בכל רשת, אילו ארוחות מורידות את החשבון, ואיך בונים סל משפחתי בלי לוותר על אוכל טוב.",
        `<p>קניות למשפחה הן אחת ההוצאות הגדולות בבית, אבל הפער בין סניפים באותו אזור על אותו סל יכול להגיע לעשרות שקלים בשבוע, כלומר מאות שקלים בחודש.</p>
<h2>כמה עולה סל שבועי?</h2><p>בדקו את <a href="../basket/basic.html">הסל הבסיסי</a> ואת שאר <a href="../basket/basic.html">הסלים המוכנים</a>: כל סל מראה כמה הוא עולה בכל רשת היום, מהזולה ליקרה. אחר כך בנו את הסל של המשפחה שלכם <a href="../../index.html">באפליקציה</a> ובדקו אותו בסניפים הקרובים לבית.</p>
<h2>הארוחות שמורידות את החשבון</h2><p>קטניות, דגנים, ביצים וירקות בעונה הם הבסיס הזול ביותר. <a href="weekly-menu.html">תפריט שבועי חסכוני</a> עם מחיר לכל מנה, ו<a href="../recipe/index.html">מתכונים עם מחיר מעודכן</a> כמו מג'דרה, שקשוקה ומרק עדשים.</p>
<h2>שלושה כללים לסל משפחתי</h2><ul><li><b>רשימה קבועה:</b> אותו בסיס כל שבוע, שינויים רק לפי מבצעים שעוברים את <a href="deal-worth-it.html">מבחן המבצע</a>.</li><li><b>מותג פרטי ביסודות:</b> קמח, סוכר, שימורים וחומרי ניקיון. <a href="private-label.html">כמה חוסכים</a>.</li><li><b>בלי קופונים:</b> מבצעים פתוחים לכולם מספיקים. <a href="no-coupons.html">איך</a>.</li></ul>
<h2>עם תינוק בבית</h2><p>חיתולים ומטרנה הם מההוצאות הקבועות הגדולות של משפחה צעירה, והפער בין רשתות עליהם מצטבר מהר. בדקו <a href="../topic/diapers.html">איפה הכי זול לקנות חיתולים</a>, <a href="../topic/formula.html">מטרנה ותרכובות מזון לתינוקות</a> ו<a href="../topic/wipes.html">מגבונים</a>, ואת <a href="../basket/baby.html">סל התינוק המלא</a> בכל רשת.</p>
<h2>סופר זול ליד הבית</h2><p>הרשת הזולה בארץ לא תמיד זולה בעיר שלכם. בדקו <a href="../index.html#cities">איזה סופר הכי זול בעיר שלכם</a> ואת <a href="../chains.html">דירוג הרשתות החודשי</a>.</p>
<p><a class="btn" href="../../index.html">לבנות את הסל המשפחתי שלי ←</a></p>`,
        { hue: 200, img: "5", stat: ["₪", "עשרות שקלים הפרש בשבוע על אותו סל"] });
    }

    // המדריך המרכזי: כל המסקנות במקום אחד, עם אותם מספרים
    const tips = [];
    const tip = (h, t) => tips.push(`<h2>${tips.length + 1}. ${h}</h2><p>${t}</p>`);
    tip("משווים סל שלם, לא מוצר אחד", `רשת אחת זולה בחלב ויקרה בחומרי ניקוי. מה שקובע הוא הסכום בקופה. אפשר לבנות את הסל <a href="../../index.html">באפליקציה</a> ולראות כמה הוא עולה בכל סניף קרוב, או להתחיל מ<a href="../chains.html">דירוג הרשתות</a>.`);
    tip("מסתכלים על המחיר ל-100 גרם", `שתי אריזות דומות יכולות להכיל כמות שונה. המחיר לאותה כמות כתוב בקטן בתווית המדף. עשינו את החישוב בשבילכם: <a href="../best/index.html">איזה מוצר הכי משתלם</a>.`);
    if (ps.length >= 20) tip("לא מניחים שגדול זה זול", `ב-<b>${pc(ps.filter((x) => x.r > 1.02).length / ps.length)}</b> מהמוצרים שבדקנו, דווקא האריזה הגדולה יקרה יותר לאותה כמות. <a href="pack-size.html">הדוגמאות המלאות</a>.`);
    if (pl.length && pl[0].r < 0.98) tip("נותנים הזדמנות למותג הפרטי", `ב${esc(chainName(pl[0].c))} המותג הפרטי זול בדרך כלל ב-<b class="down">${pc(1 - pl[0].r)}</b> ממוצר דומה באותה רשת. <a href="private-label.html">ההשוואה בכל הרשתות</a>.`);
    if (sl.length >= 3) { const all = sl.reduce((n, x) => n + x.all, 0); tip("קוראים את האותיות הקטנות במבצע", `<b>${pc(sl.reduce((n, x) => n + x.multi, 0) / all)}</b> מהמבצעים דורשים לקנות שתי יחידות או יותר, ו-<b>${pc(sl.reduce((n, x) => n + x.club, 0) / all)}</b> הם לחברי מועדון בלבד. מבצע על מוצר שלא תשתמשו בו הוא הוצאה, לא חיסכון. <a href="sales.html">כל הנתונים</a>.`); }
    if (sp.length >= 3 && sp[0].share > 0.1) tip("בודקים את הסניף, לא רק את הרשת", `ב${esc(chainName(sp[0].c))}, <b>${pc(sp[0].share)}</b> מהמוצרים עולים אחרת בסניפים שונים. <a href="branches.html">הפערים בכל רשת</a>.`);
    if (controlled.length >= 10) tip("מכירים את המוצרים בפיקוח", `לחלב, לביצים, ללחם אחיד ולגבינה לבנה יש מחיר מרבי, ובחלק מהרשתות הם נמכרים אפילו בפחות. <a href="price-control.html">המחירים היום</a>.`);
    tip("קונים לפי רשימה, ופעם אחת", `רשימה מונעת קנייה כפולה וקנייה מתוך רעב, וקנייה אחת מסודרת חוסכת גם דלק. אפשר לשמור <a href="../basket/basic.html">סל בסיסי</a> ולחזור אליו כל שבוע.`);
    guide("how-to-save", "💡", `איך לחסוך בסופר: ${tips.length} דרכים שבדקנו במספרים`,
      `${tips.length} דרכים לחסוך בקניות בסופר, עם נתונים אמיתיים מהמחירים של היום: מותג פרטי, גודל אריזה, מבצעים, הבדלים בין סניפים ומוצרים בפיקוח.`,
      `<p>כולם יודעים שצריך "להשוות מחירים". השאלה היא איפה זה באמת עושה הבדל. בדקנו את המחירים שהרשתות מפרסמות, ואלה המסקנות. המספרים מתעדכנים יחד עם המחירים.</p>
${tips.join("\n")}
<h2>מאיפה מתחילים?</h2><p>בוחרים שינוי אחד בקנייה הבאה: לבדוק את הסל בעוד סניף אחד קרוב. זה לוקח דקה.</p>
<p><a class="btn" href="../../index.html">להשוואת הסל שלי ←</a></p>`,
      { hue: 150, img: "cart", stat: [`${tips.length}`, "דרכים שבדקנו במספרים אמיתיים"] });
    list.unshift(list.pop());

    page("prices/guide/index.html", {
      depth: 2, title: "מדריכי חיסכון בסופר, עם מספרים אמיתיים · זול בסל",
      desc: "מדריכים קצרים לחיסכון בסופר: מותג פרטי, גודל אריזה, הבדלי מחיר בין סניפים ומבצעים. המספרים מחושבים מהמחירים של היום.",
      crumbs: [["מדריכי חיסכון", null]],
      body: `<section class="gd-top">
<div class="gd-float" aria-hidden="true"><img src="../../cats-photo/cart.svg" alt="" width="110" height="110"><img src="../../cats-photo/7.svg" alt="" width="110" height="110"><img src="../../cats-photo/11.svg" alt="" width="110" height="110"><img src="../../cats-photo/5.svg" alt="" width="110" height="110"></div>
<span class="gd-live"><i></i>${list.length + 1} מדריכים · מתעדכנים עם המחירים</span>
<h1>מדריכי <span>חיסכון</span></h1>
<p>לא טיפים כלליים, אלא בדיקה של המחירים בפועל. המספרים בכל מדריך מתעדכנים יחד עם המחירים.</p>
</section>
<div class="gd-grid">${[...list, { id: null, icon: "🥇", img: "12", hue: 45, title: "איזה מוצר הכי משתלם?", desc: "שמן זית, חיתולים, קפה ועוד: דירוג לפי מחיר לאותה כמות.", stat: ["ל-100", "גרם או מ\"ל: ככה משווים באמת"] }].map((g, i) => `
<a class="gd-card${i === 0 ? " feat" : ""}" style="--h:${g.hue ?? 150}" href="${g.id ? `${g.id}.html` : "../best/index.html"}">
<span class="gd-txt"><b>${esc(g.title)}</b><span class="gd-desc">${esc(g.desc)}</span>${g.stat ? `<span class="gd-stat"><strong>${esc(g.stat[0])}</strong><small>${esc(g.stat[1])}</small></span>` : ""}<span class="gd-go">לקריאת המדריך ←</span></span>
<span class="gd-art">${g.img ? `<img src="../../cats-photo/${g.img}.svg" alt="" width="256" height="256" loading="lazy" decoding="async">` : `<i>${g.icon}</i>`}</span>
</a>`).join("")}
</div>`,
    });
    return list;
  }
  return { add, write };
}
