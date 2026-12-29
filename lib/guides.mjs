// מדריכי חיסכון: דפים קצרים שהמספרים בהם מחושבים מחדש מהמחירים בכל עדכון.
//   prices/guide/index.html          – כל המדריכים
//   prices/guide/private-label.html  – מותג פרטי מול מותג מוכר
//   prices/guide/pack-size.html      – האם מארז גדול תמיד זול יותר
//   prices/guide/branches.html       – אותה רשת, מחיר אחר בכל סניף
//   prices/guide/sales.html          – כמה מבצעים באמת פתוחים לכולם
//   prices/guide/price-control.html  – מוצרים בפיקוח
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

export function createGuides({ chainNames, chainOf }) {
  const packed = new Map();  // רשת → [{ bc, name, ws, unit, per, price, label }]
  const sizes = new Map();   // יצרן + שם בלי גודל → [{ bc, name, per, unit, chains: Map(רשת → מחיר) }]
  const spread = new Map();  // רשת → { n, diff, gaps, top }
  const sales = new Map();   // רשת → { all, open, multi, club, cond, off }
  const controlled = [];     // { g, bc, name, size, lo, hi, chains, stores }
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
    const guide = (id, icon, title, desc, body) => {
      list.push({ id, icon, title, desc });
      page(`prices/guide/${id}.html`, {
        depth: 2, title: `${title} · זול בסל`, desc, crumbs: [["מדריכי חיסכון", "index.html"], [title, null]],
        body: `<h1>${icon} ${esc(title)}</h1>\n${body}\n<p><a href="index.html">לכל מדריכי החיסכון</a></p>`,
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
<p class="muted">ההשוואה אוטומטית, לפי שם המוצר והגודל שלו, ובודקת מחיר בלבד ולא איכות או רכיבים. בלי מבצעים.</p>`);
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
<p class="muted">"ל-100" הוא המחיר ל-100 גרם או ל-100 מ"ל. המחירים הם המחיר האמצעי בין הרשתות, בלי מבצעים.</p>`);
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
<p class="muted">נבדקו מוצרים שנמכרים ב-10 סניפים ומעלה של אותה רשת. כדי שסניף חריג לא ישפיע, הפער מחושב בלי 10% הסניפים הזולים ביותר ובלי 10% היקרים ביותר.</p>`);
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
<p class="muted">כל מוצר במבצע בכל סניף נספר פעם אחת, לפי המבצע הטוב ביותר שלו (עם עדיפות למבצע שאינו למועדון). אם רשת לא ציינה תנאי בקובץ שהיא מפרסמת, לא נוכל לזהות אותו. <a href="../deals.html">למבצעים החזקים היום</a>.</p>`);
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
<p class="muted">נכללו מוצרים שהרשתות עצמן כותבות עליהם "פיקוח", ולכן ייתכן שחסרים מוצרים. המחירים כאן הם מה שהרשתות פרסמו, ולא המחיר המרבי בצו. בלי מבצעים.</p>`);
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
<p><a class="btn" href="../../index.html">להשוואת הסל שלי ←</a></p>`);
    list.unshift(list.pop());

    page("prices/guide/index.html", {
      depth: 2, title: "מדריכי חיסכון בסופר, עם מספרים אמיתיים · זול בסל",
      desc: "מדריכים קצרים לחיסכון בסופר: מותג פרטי, גודל אריזה, הבדלי מחיר בין סניפים ומבצעים. המספרים מחושבים מהמחירים של היום.",
      crumbs: [["מדריכי חיסכון", null]],
      body: `<h1>💡 מדריכי חיסכון</h1><p>לא טיפים כלליים, אלא בדיקה של המחירים בפועל. המספרים בכל מדריך מתעדכנים יחד עם המחירים.</p>
<ul class="list">${list.map((g) => `<li><a href="${g.id}.html"><b>${g.icon} ${esc(g.title)}</b></a><br><span style="margin:0">${esc(g.desc)}</span></li>`).join("")}<li><a href="../best/index.html"><b>🥇 איזה מוצר הכי משתלם?</b></a><br><span style="margin:0">שמן זית, חיתולים, קפה ועוד: דירוג לפי מחיר לאותה כמות.</span></li></ul>`,
    });
    return list;
  }
  return { add, write };
}
