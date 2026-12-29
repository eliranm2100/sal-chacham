// דפים קבועים שמנועי חיפוש (Google) יכולים לקרוא: דף לכל מוצר נפוץ, דף לכל עיר, דירוג רשתות ומחירון לפי קטגוריות.
// האפליקציה עצמה מחפשת בתוך הדפדפן, ולכן Google לא "רואה" את המחירים. הדפים האלה נבנים יחד עם האתר:
//   prices/index.html        – מחירון: קטגוריות, ערים, דירוג הרשתות
//   prices/chains.html       – איזו רשת הכי זולה (מדד מחירים)
//   prices/c/<קטגוריה>.html  – המוצרים הנפוצים בקטגוריה
//   prices/p/<ברקוד>.html    – מחיר המוצר בכל רשת
//   prices/city/<סמל>.html   – הסניפים בעיר מהזול ליקר, והמבצעים בה
//   prices/guide/*.html      – מדריכי חיסכון (lib/guides.mjs)
//   prices/recipe/*.html     – מתכונים עם מחיר (lib/recipes.mjs)
//   prices/week.html         – מה התייקר השבוע (lib/week.mjs)
//   game.html                – נחשו את המחיר (lib/game.mjs)
//   about.html, contact.html – אודות וצור קשר
//   sitemap.xml, robots.txt
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { saleCondition, chainLow } from "./sales.mjs";
import { CATEGORIES } from "./names.mjs";
import { createGuides } from "./guides.mjs";
import { createRecipes } from "./recipes.mjs";
import { writeWeek } from "./week.mjs";
import { writeGame } from "./game.mjs";

const SITE = (process.env.SITE_URL || "https://eliranm2100.github.io/sal-chacham/").replace(/\/?$/, "/");
// מוצר מקבל דף אם הוא נמכר בהרבה סניפים ובכמה רשתות
const MIN_STORES = 120, MIN_CHAINS = 3, MAX_PAGES = 10000;
// מדד מחירים לסניף: רק מוצרים מאוד נפוצים, וסניף שיש בו מספיק מהם
const INDEX_MIN_STORES = 400, INDEX_MIN_ITEMS = 60;
const inStores = (n) => (n === 1 ? "בסניף אחד" : `ב-${n} סניפים`);
// מבצע נכנס לכותרת "הכי זול" רק אם הוא תקף בכמה סניפים (מבצע חיסול בסניף אחד לא מייצג)
const SALE_MIN_STORES = 5;

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const nis = (n) => `${(+n).toFixed(2)} ₪`;
const median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const IMG_BASE = "https://images.openfoodfacts.org/images/products/";
const imgUrl = (bc, u) => (!u ? "" : u === "rl" ? `https://img.rami-levy.co.il/product/${bc}/small.jpg` : u.startsWith("http") ? u : IMG_BASE + u);
const pct = (r) => { const v = Math.round((r - 1) * 100); return v === 0 ? "כמו המקובל" : v > 0 ? `יקר ב-${v}%` : `זול ב-${-v}%`; };

export function createSeo({ chainNames, stores, chainOf, cityCode }) {
  const storeById = new Map(stores.map((s) => [s.sid, s]));
  const cands = [];
  const guides = createGuides({ chainNames, chainOf });
  const recipes = createRecipes();
  const idx = new Map(); // sid → [סכום לוגים, מספר מוצרים]

  // נקרא לכל מוצר בזמן הבנייה
  function add(barcode, p, rows, saleOf) {
    if (rows.length >= INDEX_MIN_STORES) {
      // המחיר המקובל = החציון של המחיר הנפוץ בכל רשת (כדי שרשת עם הרבה סניפים לא תקבע לבד)
      const per = new Map();
      for (const r of rows) { const c = chainOf.get(r.sid); (per.get(c) || per.set(c, []).get(c)).push(r.price); }
      const med = per.size >= 5 ? median([...per.values()].map(median)) : 0;
      if (med > 0) for (const r of rows) {
        const a = idx.get(r.sid) || idx.set(r.sid, [0, 0]).get(r.sid);
        a[0] += Math.log(r.price / med); a[1]++;
      }
    }
    const chains = new Map();
    for (const r of rows) {
      const c = chainOf.get(r.sid);
      const g = chains.get(c) || chains.set(c, { prices: [], sales: new Map() }).get(c);
      g.prices.push(r.price);
      const s = saleOf.get(r.sid);
      if (s && !s.club && !saleCondition(s.desc)) {
        const k = `${s.price}|${s.minQty || 1}`, x = g.sales.get(k);
        if (x) x.n++; else g.sales.set(k, { price: s.price, minQty: s.minQty || 1, until: s.until || "", n: 1 });
      }
    }
    // המבצע שמוצג לרשת: הזול ביותר שתקף בכמה סניפים, ורק אם אין כזה – הזול ביותר בכלל
    for (const g of chains.values()) {
      const l = [...g.sales.values()].sort((a, b) => a.price - b.price), need = Math.min(SALE_MIN_STORES, g.prices.length);
      g.sale = l.find((x) => x.n >= need) || l[0] || null;
      g.single = l.find((x) => x.n >= need && x.minQty <= 1) || null;
    }
    guides.add(barcode, p, rows, saleOf, chains);
    recipes.add(barcode, p, rows, chains);
    if (rows.length < MIN_STORES || chains.size < MIN_CHAINS || !p.name) return;
    cands.push({
      bc: String(barcode), name: p.name, maker: p.maker, size: p.size, img: imgUrl(barcode, p.img), cat: p.cat, n: rows.length,
      chains: [...chains].map(([c, g]) => ({ c, min: Math.min(...g.prices), usual: chainLow([...g.prices].sort((a, b) => a - b)), med: median(g.prices), max: Math.max(...g.prices), n: g.prices.length, sale: g.sale, single: g.single }))
        // usual = המחיר הרגיל הנמוך שמופיע ביותר מסניף אחד; low = המחיר הנמוך ביותר ליחידה אחת, כולל מבצע שפתוח לכולם
        .map((x) => ({ ...x, low: x.single && x.single.price < x.usual ? x.single.price : x.usual }))
        .sort((a, b) => a.low - b.low || a.usual - b.usual),
    });
  }

  function write(OUT, { updated, deals, dealProducts, hist, reports, week, gameFile, version }) {
    const dir = join(OUT, "prices");
    for (const d of ["p", "c", "city"]) mkdirSync(join(dir, d), { recursive: true });
    const when = updated ? new Date(updated).toLocaleString("he-IL", { timeZone: "Asia/Jerusalem", dateStyle: "short", timeStyle: "short" }) : "";
    const day = (updated ? new Date(updated) : new Date()).toISOString().slice(0, 10);
    const urls = [];
    const page = (rel, { title, desc, body, depth, ld, img, root, crumbs = [] }) => {
      const up = "../".repeat(depth);
      const canon = SITE + rel.replace(/index\.html$/, "");
      urls.push(canon);
      const bc = [["דף הבית", up + "index.html"], ...(root ? [] : [["מחירון", up + "prices/index.html"]]), ...crumbs];
      writeFileSync(join(OUT, rel), `<!doctype html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(canon)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:type" content="website">
<meta property="og:locale" content="he_IL">
<meta property="og:site_name" content="סל חכם">
<meta property="og:url" content="${esc(canon)}">
<meta property="og:image" content="${esc(img || `${SITE}og.png`)}">
<meta name="twitter:card" content="${img ? "summary" : "summary_large_image"}">
<link rel="icon" href="${up}icon-192.png" type="image/png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Rubik:wght@400;500;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="${up}prices/seo.css">
<script>try{if(JSON.parse(localStorage.a11y||"{}").dark)document.documentElement.dataset.theme="dark"}catch(e){}</script>
${ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>` : ""}
</head>
<body>
<header class="top"><a class="logo" href="${up}index.html"><span class="mark">₪</span>סל<b>חכם</b></a><a class="cta" href="${up}index.html">להשוואת הסל שלי ←</a></header>
<main>
<nav class="crumbs" aria-label="מיקום באתר">${bc.map(([t, h], i) => i === bc.length - 1 && h == null ? `<span>${esc(t)}</span>` : `<a href="${esc(h)}">${esc(t)}</a>`).join(" › ")}</nav>
${body}
<p class="upd">המחירים מתוך הקבצים שהרשתות מפרסמות לפי חוק המזון (שקיפות מחירים)${when ? `, עודכנו ב-${esc(when)}` : ""}. מחיר בסניף מסוים יכול להיות שונה; לפני קנייה כדאי לבדוק באפליקציה לפי האזור שלכם.</p>
</main>
<footer class="foot"><a href="${up}index.html">סל חכם: השוואת מחירים בסופר</a> · <a href="${up}prices/index.html">מחירון</a> · <a href="${up}prices/deals.html">מבצעי היום</a> · <a href="${up}prices/report.html">מדד חודשי</a> · <a href="${up}prices/chains.html">איזו רשת הכי זולה</a> · <a href="${up}prices/guide/index.html">מדריכי חיסכון</a> · <a href="${up}prices/recipe/index.html">מתכונים עם מחיר</a> · <a href="${up}game.html">נחשו את המחיר</a> · <a href="${up}about.html">מי אנחנו</a> · <a href="${up}contact.html">צור קשר</a> · <a href="${up}index.html#/privacy">פרטיות</a> · <a href="${up}index.html#/terms">תנאי שימוש</a></footer>
</body>
</html>
`);
    };
    const chainName = (c) => chainNames[c] || "";
    // "סופר פארם סופר-פארם גרנד" → "סופר פארם גרנד": שם הסניף בלי שם הרשת שכבר מופיע בו
    const norm = (t) => t.replace(/[-־\s]+/g, " ").trim();
    const storeLabel = (s) => {
      const ch = chainName(chainOf.get(s.sid)), nm = norm(s.name || "");
      return nm.startsWith(norm(ch)) ? `${ch}${nm.slice(norm(ch).length)}` : `${ch} ${nm}`;
    };
    const addr = (a = "") => String(a).replace(/https?:\S*/g, "").replace(/^(unknown|null|none|n\/a|לא ידוע|-+|0)$/i, "").replace(/\s+0$/, "").trim();

    // ---------- מדד מחירים: סניפים ורשתות ----------
    const storeIdx = new Map();
    for (const [sid, [sum, n]] of idx) if (n >= INDEX_MIN_ITEMS) storeIdx.set(sid, { r: Math.exp(sum / n), n });
    const byChain = new Map();
    for (const [sid, v] of storeIdx) { const c = chainOf.get(sid), a = byChain.get(c) || byChain.set(c, []).get(c); a.push(v.r); }
    const chainRank = [...byChain].filter(([, a]) => a.length >= 3)
      .map(([c, a]) => ({ c, r: Math.exp(a.reduce((x, y) => x + Math.log(y), 0) / a.length), n: a.length })).sort((a, b) => a.r - b.r);

    // ---------- דפי מוצר ----------
    cands.sort((a, b) => b.chains.length - a.chains.length || b.n - a.n);
    const chosen = cands.slice(0, MAX_PAGES);
    const hasPage = new Set(chosen.map((p) => p.bc));
    const byCat = new Map();
    for (const p of chosen) (byCat.get(p.cat) || byCat.set(p.cat, []).get(p.cat)).push(p);
    const catName = (i) => (i >= 0 ? CATEGORIES[i][0] : "שונות");
    const catIcon = (i) => (i >= 0 ? CATEGORIES[i][1] : "🛒");
    const catFile = (i) => `c/${i >= 0 ? i : "x"}.html`;
    for (const p of chosen) {
      // best = הכי זול כולל מבצע פתוח, cheap = הכי זול במחיר הרגיל
      const best = p.chains[0], onSale = best.low < best.usual;
      const reg = [...p.chains].sort((a, b) => a.usual - b.usual), cheap = reg[0], worst = reg[reg.length - 1];
      // מבצע כמות שיורד אפילו מתחת למחיר הזול ליחידה ("3 ב-10")
      const multi = p.chains.filter((c) => c.sale?.minQty > 1 && c.sale.n >= Math.min(SALE_MIN_STORES, c.n) && c.sale.price < best.low - 0.05).sort((a, b) => a.sale.price - b.sale.price)[0];
      const full = `${p.name}${p.size && !p.name.includes(p.size) ? ` ${p.size}` : ""}`;
      const saving = worst.usual - cheap.usual;
      const h30 = hist?.(p.bc);
      const trend = h30 && Math.abs(h30.now / h30.old - 1) >= 0.02 && Math.abs(h30.now - h30.old) >= 0.1
        ? `<p>לפני כחודש המחיר הממוצע בארץ היה ${nis(h30.old)}: המוצר ${h30.now < h30.old ? "<b class=\"down\">הוזל</b>" : "<b class=\"up\">התייקר</b>"} מאז ב-${nis(Math.abs(h30.now - h30.old))}.</p>` : "";
      const sales = p.chains.filter((c) => c.sale);
      const similar = (byCat.get(p.cat) || []).filter((q) => q !== p).slice(0, 400)
        .map((q) => ({ q, s: q.name.split(" ").filter((w) => w.length > 1 && p.name.split(" ").includes(w)).length })).filter((x) => x.s > 0)
        .sort((a, b) => b.s - a.s).slice(0, 8).map((x) => x.q);
      page(`prices/p/${p.bc}.html`, {
        depth: 2,
        title: `${full}: מחיר בכל הרשתות, הכי זול ב${chainName(best.c)} · סל חכם`,
        desc: `${full} – המחיר הזול ביותר היום ${nis(best.low)} ב${chainName(best.c)}${onSale ? " (במבצע)" : ""}. השוואת מחירים ב-${p.chains.length} רשתות וב-${p.n} סניפים${sales.length ? `, כולל ${sales.length} מבצעים` : ""}.`,
        crumbs: [[catName(p.cat), "../" + catFile(p.cat)], [p.name, null]],
        img: p.img,
        ld: { "@context": "https://schema.org", "@type": "Product", name: full, ...(p.maker ? { brand: { "@type": "Brand", name: p.maker } } : {}),
          gtin13: p.bc.length === 13 ? p.bc : undefined, ...(p.img ? { image: p.img } : {}),
          offers: { "@type": "AggregateOffer", priceCurrency: "ILS", lowPrice: best.low.toFixed(2), highPrice: Math.max(...p.chains.map((c) => c.max)).toFixed(2), offerCount: p.n } },
        body: `<article class="prod">
${p.img ? `<img class="pimg" src="${esc(p.img)}" alt="${esc(full)}" width="120" height="120" loading="lazy">` : ""}
<div>
<h1>${esc(full)}</h1>
${p.maker ? `<p class="muted">${esc(p.maker)}</p>` : ""}
<p class="big">הכי זול: <b>${nis(best.low)}</b> ב${esc(chainName(best.c))}${onSale ? ` <span class="tagsale">🔥 במבצע, ${inStores(best.single.n)}</span>` : ""}</p>
${onSale ? `<p>המחיר הרגיל הזול ביותר, בלי מבצע: <b>${nis(cheap.usual)}</b> ב${esc(chainName(cheap.c))}.</p>` : ""}
${multi ? `<p>בקניית ${multi.sale.minQty}: <b>${nis(multi.sale.price)}</b> ליחידה ב${esc(chainName(multi.c))}, ${inStores(multi.sale.n)}.</p>` : ""}
<p>נמכר ב-${p.n} סניפים של ${p.chains.length} רשתות.${saving >= 0.5 ? ` ההפרש במחיר הרגיל בין הרשת הזולה ליקרה: <b>${nis(saving)}</b> (${Math.round((saving / worst.usual) * 100)}%).` : ""}</p>
${trend}
<a class="btn" href="../../index.html#/p/${p.bc}">המחיר בסניפים באזור שלי ←</a>
</div>
</article>
<h2>המחיר בכל רשת</h2>
<div class="tbl"><table>
<thead><tr><th>רשת</th><th>הכי זול</th><th>מחיר נפוץ</th><th>הכי יקר</th><th>סניפים</th><th>מבצע פתוח לכולם</th></tr></thead>
<tbody>${p.chains.map((c) => `<tr><td>${esc(chainName(c.c))}</td><td><b>${nis(c.usual)}</b></td><td>${nis(c.med)}</td><td>${nis(c.max)}</td><td>${c.n}</td><td>${c.sale ? `${nis(c.sale.price)} ליח'${c.sale.minQty > 1 ? ` בקניית ${c.sale.minQty}` : ""}, ${inStores(c.sale.n)}${c.sale.until ? ` (עד ${c.sale.until.slice(8, 10)}/${c.sale.until.slice(5, 7)})` : ""}` : "—"}</td></tr>`).join("")}</tbody>
</table></div>
<p class="muted">"הכי זול" הוא מחיר שמופיע ביותר מסניף אחד ברשת, כדי שטעות בסניף בודד לא תטעה אתכם.</p>
${similar.length ? `<h2>מוצרים דומים</h2><ul class="list">${similar.map((q) => `<li><a href="${q.bc}.html">${esc(q.name)}</a> <span>מ-${nis(q.chains[0].low)}</span></li>`).join("")}</ul>` : ""}
<p><a href="../${catFile(p.cat)}">כל המוצרים בקטגוריה ${esc(catName(p.cat))}</a></p>`,
      });
    }

    // ---------- דפי קטגוריה ----------
    const cats = [...byCat.keys()].sort((a, b) => (a < 0) - (b < 0) || a - b);
    for (const i of cats) {
      const l = byCat.get(i);
      page(`prices/${catFile(i)}`, {
        depth: 2,
        title: `מחירי ${catName(i)} בסופר: השוואה בין הרשתות · סל חכם`,
        desc: `המחירים של ${Math.min(500, l.length).toLocaleString("he-IL")} מוצרים נפוצים בקטגוריה ${catName(i)}, בכל רשתות המזון והפארם בישראל. איפה הכי זול היום.`,
        crumbs: [[catName(i), null]],
        body: `<h1>${catIcon(i)} ${esc(catName(i))}</h1>
<p>${Math.min(500, l.length).toLocaleString("he-IL")} המוצרים הנפוצים ביותר בקטגוריה, עם המחיר הזול ביותר היום והרשת שבה הוא נמצא.</p>
<ul class="list">${l.slice(0, 500).map((q) => `<li><a href="../p/${q.bc}.html">${esc(q.name)}</a> <span>מ-${nis(q.chains[0].low)} · ${esc(chainName(q.chains[0].c))}</span></li>`).join("")}</ul>`,
      });
    }

    // ---------- דירוג הרשתות ----------
    // רשתות פארם מוכרות בעיקר טיפוח וניקיון, ולכן מדורגות בנפרד
    const PHARM = /פארם|pharm/i;
    const rankRows = (l) => l.map((x, k) => `<tr><td>${k + 1}</td><td>${esc(chainName(x.c))}</td><td><b class="${x.r < 1 ? "down" : "up"}">${pct(x.r)}</b></td><td>${x.n}</td></tr>`).join("");
    const groceries = chainRank.filter((x) => !PHARM.test(chainName(x.c))), pharms = chainRank.filter((x) => PHARM.test(chainName(x.c)));
    const head = `<thead><tr><th>#</th><th>רשת</th><th>לעומת המחיר המקובל</th><th>סניפים במדד</th></tr></thead>`;
    page("prices/chains.html", {
      depth: 1,
      title: "איזו רשת סופרמרקטים הכי זולה? מדד מחירים מעודכן · סל חכם",
      desc: `דירוג רשתות המזון בישראל לפי המחיר, מתוך המחירים הרשמיים של כל הסניפים. ${groceries[0] ? `הרשת הזולה ביותר כרגע: ${chainName(groceries[0].c)}.` : ""}`,
      crumbs: [["איזו רשת הכי זולה", null]],
      body: `<h1>איזו רשת הכי זולה?</h1>
<p>לכל סניף חישבנו כמה המחירים בו גבוהים או נמוכים מהמחיר המקובל בארץ, על המוצרים הנפוצים ביותר (כאלה שנמכרים ב-${INDEX_MIN_STORES} סניפים ויותר: חלב, לחם, ביצים, שתייה, ניקיון ועוד). "המחיר המקובל" של מוצר הוא האמצע בין המחירים הנפוצים בכל הרשתות, כך שרשת עם הרבה סניפים לא קובעת אותו לבד. המדד של רשת הוא הממוצע של הסניפים שלה. המחירים הם המחירים הרגילים, בלי מבצעים ובלי מועדון לקוחות.</p>
<h2>רשתות מזון</h2>
<div class="tbl"><table>${head}<tbody>${rankRows(groceries)}</tbody></table></div>
${pharms.length ? `<h2>רשתות פארם</h2><p class="muted">רשתות הפארם נמדדות בעיקר על מוצרי טיפוח, ניקיון ותינוקות.</p><div class="tbl"><table>${head}<tbody>${rankRows(pharms)}</tbody></table></div>` : ""}
<p class="muted">הסל של כל משפחה שונה, והמחיר יכול להשתנות בין סניפים של אותה רשת. כדי לדעת איפה הסל <b>שלכם</b> הכי זול, הכניסו אותו <a href="../index.html">לאפליקציה</a>.</p>
<p><a href="index.html">לבחירת עיר: הסניף הכי זול באזור שלכם</a></p>`,
    });

    // ---------- דפי ערים ----------
    const cityStores = new Map();
    for (const s of stores) if (s.city && cityCode(s.city)) (cityStores.get(s.city) || cityStores.set(s.city, []).get(s.city)).push(s);
    const cityList = [...cityStores].filter(([, l]) => l.length >= 2).sort((a, b) => b[1].length - a[1].length);
    for (const [city, list] of cityList) {
      // סניפי פארם לא מדורגים מול סופרמרקטים (סל מוצרים אחר)
      const isPharm = (s) => PHARM.test(chainName(chainOf.get(s.sid)));
      const ranked = list.filter((s) => storeIdx.has(s.sid) && !isPharm(s)).map((s) => ({ s, ...storeIdx.get(s.sid) })).sort((a, b) => a.r - b.r);
      const rest = list.filter((s) => !storeIdx.has(s.sid) || isPharm(s));
      const chainsHere = [...new Set(list.map((s) => chainName(chainOf.get(s.sid))))];
      const dl = (deals?.[city] || []).slice(0, 12);
      const top = ranked[0];
      page(`prices/city/${cityCode(city)}.html`, {
        depth: 2,
        title: `הסופר הכי זול ב${city}: השוואת מחירים בין ${list.length} סניפים · סל חכם`,
        desc: `${top ? `הסניף הזול ביותר ב${city}: ${storeLabel(top.s)}. ` : ""}השוואת מחירים בין ${list.length} סניפים של ${chainsHere.length} רשתות ב${city}, ומבצעים באזור.`,
        crumbs: [[city, null]],
        body: `<h1>הסופר הכי זול ב${esc(city)}</h1>
<p>ב${esc(city)} יש ${list.length} סניפים של ${chainsHere.length} רשתות: ${esc(chainsHere.join(", "))}.${top ? ` לפי מדד המחירים שלנו, הסניף הזול ביותר הוא <b>${esc(storeLabel(top.s))}</b> (${pct(top.r)}).` : ""}</p>
${ranked.length ? `<h2>הסניפים מהזול ליקר</h2>
<div class="tbl"><table><thead><tr><th>#</th><th>סניף</th><th>כתובת</th><th>מחירים</th></tr></thead><tbody>${ranked.map((x, k) => `<tr><td>${k + 1}</td><td>${esc(storeLabel(x.s))}</td><td>${esc(addr(x.s.address))}</td><td><b class="${x.r < 1 ? "down" : "up"}">${pct(x.r)}</b></td></tr>`).join("")}</tbody></table></div>
<p class="muted">המדד משווה את המחירים הרגילים של המוצרים הנפוצים ביותר למחיר המקובל בארץ (<a href="../chains.html">איך זה מחושב</a>).</p>` : ""}
${rest.length ? `<h2>${ranked.length ? "סניפים נוספים" : "הסניפים בעיר"}</h2><ul class="list">${rest.map((s) => `<li>${esc(storeLabel(s))} <span>${esc(addr(s.address))}</span></li>`).join("")}</ul>` : ""}
${dl.length ? `<h2>מבצעים חזקים ב${esc(city)}</h2><ul class="list">${dl.map((d) => { const pr = dealProducts[d[0]], st = storeById.get(d[1]); return pr ? `<li>${hasPage.has(String(d[0])) ? `<a href="../p/${d[0]}.html">${esc(pr[0])}</a>` : esc(pr[0])} <span>${nis(d[3])} במקום ${nis(d[2])}${d[4] > 1 ? ` (בקניית ${d[4]})` : ""}${d[5] ? " · למועדון" : ""} · ${esc(st ? storeLabel(st) : "")}</span></li>` : ""; }).join("")}</ul>` : ""}
<a class="btn" href="../../index.html">השוואת הסל שלי בסניפים ב${esc(city)} ←</a>`,
      });
    }

    // ---------- מבצעי היום (כל הארץ) ----------
    const prodLink = (bc, name, depth) => hasPage.has(String(bc)) ? `<a href="${"../".repeat(depth - 1)}p/${bc}.html">${esc(name)}</a>` : `<a href="${"../".repeat(depth)}index.html#/p/${bc}">${esc(name)}</a>`;
    const dealLi = (d, depth) => {
      const pr = dealProducts[d[0]], st = storeById.get(d[1]);
      if (!pr) return "";
      const off = Math.round((1 - d[3] / d[2]) * 100);
      return `<li>${prodLink(d[0], pr[0], depth)} <b class="down">${nis(d[3])}</b> <span>במקום ${nis(d[2])} (−${off}%)${d[4] > 1 ? ` · בקניית ${d[4]}` : ""}${d[5] ? " · למועדון" : ""}${d[7] ? ` · ${esc(d[7])}` : ""}${d[6] ? ` · עד ${esc(d[6])}` : ""} · ${d[8] > 1 && st ? `${esc(chainName(chainOf.get(st.sid)))}, ב-${d[8]} סניפים` : `${esc(st ? storeLabel(st) : "")}${st?.city ? `, ${esc(st.city)}` : ""}`}</span></li>`;
    };
    const national = (deals?.["*"] || []);
    const openDeals = national.filter((d) => !d[5] && !d[7]);
    page("prices/deals.html", {
      depth: 1,
      title: "המבצעים הכי חזקים בסופר היום · סל חכם",
      desc: `המבצעים עם ההנחה הגדולה ביותר היום בכל רשתות המזון והפארם בישראל${openDeals[0] ? `, למשל ${dealProducts[openDeals[0][0]]?.[0] || ""} ב-${nis(openDeals[0][3])}` : ""}. מתעדכן כמה פעמים ביום.`,
      crumbs: [["מבצעי היום", null]],
      body: `<h1>🔥 המבצעים הכי חזקים היום</h1>
<p>הרשימה מתעדכנת אוטומטית כמה פעמים ביום, מתוך כל המבצעים שהרשתות מפרסמות. רק מבצעים של 15% הנחה ומעלה, עם עדיפות למבצעים שתקפים בהרבה סניפים.</p>
<h2>פתוחים לכולם</h2><ul class="list">${openDeals.slice(0, 40).map((d) => dealLi(d, 1)).join("")}</ul>
${national.length > openDeals.length ? `<h2>למועדון לקוחות או בתנאי קנייה</h2><ul class="list">${national.filter((d) => d[5] || d[7]).slice(0, 25).map((d) => dealLi(d, 1)).join("")}</ul>` : ""}
<p>📣 רוצים לקבל את המבצעים האלה כל בוקר? <a href="https://t.me/salchacham" target="_blank" rel="noopener">הצטרפו לערוץ הטלגרם</a> (הודעה אחת ביום).</p>
<p>מבצעים לפי עיר: בחרו את העיר שלכם <a href="index.html#cities">ברשימת הערים</a>, או <a href="../index.html#/deals">פתחו את המבצעים באזור שלכם באפליקציה</a>.</p>`,
    });

    // ---------- סלים: סל בסיסי ולחגים, מה העלות בכל רשת ----------
    // כל פריט = ביטוי לתחילת שם המוצר; נבחר המוצר הנפוץ ביותר שמתאים (שנמכר ב-8 רשתות לפחות)
    const BASKET_CHAINS = 12;
    const BASKETS = [
      ["basic", "סל בסיסי", "🛒", "מוצרי יסוד שכמעט כל משפחה קונה", ["^חלב (טרי )?3%", "^לחם (אחיד|לבן|פרוס|קל|מלא)", "^קוטג", "^גבינה לבנה", "^(גבינה צהובה|עמק)", "^שמן קנולה", "^סוכר (לבן|קריסטל)", "^קמח (לבן|חיטה|רב תכליתי)", "^אורז", "^(ספגטי|פסטה)", "^קפה נמס", "^נייר טואלט", "^טחינה", "^חומוס", "^במבה (קלאסי|אסם)", "^טונה (בשמן|בהירה|לבנה|במים)", "^שוקו(?!לד)", "^יוגורט (טבעי|ביו|[0-9])", "^חמאה", "^מים מינרליים"]],
      ["shabbat", "סל לשבת", "🕯️", "מה שקונים לקראת שבת", ["^חלה", "^יין", "^מיץ ענבים", "^חומוס", "^טחינה", "^(מטבוחה|סלט חצילים|חצילים)", "^עוגת", "^גפילטע", "^(קוקה קולה|קולה)", "^במבה", "^(ביסלי|בייגלה)", "^שוקולד"]],
      ["rosh-hashana", "סל לראש השנה", "🍯", "דבש, חלה עגולה, יין וכל מה שצריך לחג", ["^דבש", "^סילאן", "^חלה", "^יין", "^מיץ ענבים", "^עוגת דבש", "^גפילטע", "^שקדי מרק", "^(מיץ רימונים|רימון)", "^תמר"]],
      ["pesach", "סל לפסח", "🍷", "מצות, יין ומוצרי החג (מוצרי פסח נכנסים לרשתות כמה שבועות לפני החג)", ["^(מצות|מצה )", "^קמח מצה", "^יין", "^מיץ ענבים", "^חרוסת", "^גפילטע", "^שקדי מרק", "^(קניידל|כופתאות)", "^שמן (קנולה|זית|חמניות)", "^(מקרון|עוגיות מקרון)", "^(חזרת|חריין)"]],
      ["chanuka", "סל לחנוכה", "🕎", "סופגניות, שמן, נרות ומטבעות שוקולד", ["^סופגני", "^שמן (קנולה|חמניות)", "^קמח", "^סוכר (לבן|אבקה)", "^ריב(ה|ת)", "^מטבעות", "^נרות", "^שמרים", "^(תפוחי אדמה|תפו\"א)"]],
      ["baby", "סל לתינוק", "👶", "חיתולים, מגבונים, תרכובת מזון ומחיות", ["^(חיתולים|האגיס.*חיתול|פמפרס)", "^מגבונים.*(לתינוק|בייבי|Baby|האגיס|פמפרס)", "^(מטרנה|סימילאק|נוטרילון|תרכובת)", "^(מחית|דייסה|דייסת)", "^שמפו.*(תינוק|ילדים)", "^(קרם החתלה|קרם להחתלה|משחת החתלה|משחה (להחתלה|לתינוק))"]],
    ];
    mkdirSync(join(dir, "basket"), { recursive: true });
    const byPop = chosen.filter((p) => !/ללא גלוטן|אשבל|בארגז|בצנצנת|נרות נשמה/.test(p.name)).sort((a, b) => b.chains.length - a.chains.length || b.n - a.n);
    const basketInfo = [];
    for (const [id, title, icon, about, terms] of BASKETS) {
      // מבין המוצרים הנפוצים שמתאימים נבחר זה שמשאיר בהשוואה הכי הרבה סניפים; פריט שמוציא יותר מדי רשתות לא נכנס
      const used = new Set(), items = [];
      let left = null;
      for (const t of terms) {
        const re = new RegExp(t);
        let pick = null;
        for (const p of byPop.filter((p) => !used.has(p.bc) && p.chains.length >= 8 && re.test(p.name)).slice(0, 12)) {
          const keep = p.chains.filter((c) => !left || left.has(c.c)), stores = keep.reduce((a, c) => a + c.n, 0);
          if (!pick || stores > pick.stores) pick = { p, keep, stores };
        }
        if (!pick || (left && pick.keep.length < Math.min(BASKET_CHAINS, left.size))) continue;
        used.add(pick.p.bc); items.push(pick.p); left = new Set(pick.keep.map((c) => c.c));
      }
      // עלות הסל בכל רשת שמוכרת את כל המוצרים בו (לפי המחיר הנפוץ ברשת)
      const totals = [];
      if (items.length >= 4) {
        const all = new Set(items[0].chains.map((c) => c.c));
        for (const q of items.slice(1)) { const have = new Set(q.chains.map((c) => c.c)); for (const c of all) if (!have.has(c)) all.delete(c); }
        for (const c of all) totals.push({ c, sum: items.reduce((a, q) => a + q.chains.find((x) => x.c === c).med, 0), cheap: items.reduce((a, q) => a + q.chains.find((x) => x.c === c).usual, 0) });
        totals.sort((a, b) => a.sum - b.sum);
      }
      basketInfo.push({ id, title, icon, items, totals });
      const best = totals[0], worst = totals[totals.length - 1];
      page(`prices/basket/${id}.html`, {
        depth: 2,
        title: `${title}: כמה הוא עולה בכל רשת? · סל חכם`,
        desc: best ? `${title} (${items.length} מוצרים) עולה ${nis(best.sum)} ב${chainName(best.c)} לעומת ${nis(worst.sum)} ב${chainName(worst.c)}. השוואה מעודכנת בין ${totals.length} רשתות.` : `${title}: השוואת מחירים בין הרשתות.`,
        crumbs: [[title, null]],
        body: `<h1>${icon} ${esc(title)}: כמה הוא עולה בכל רשת?</h1>
<p>${esc(about)}. ${best ? `הסל עולה <b>${nis(best.sum)}</b> ב${esc(chainName(best.c))}, ועד <b>${nis(worst.sum)}</b> ב${esc(chainName(worst.c))}: הפרש של ${nis(worst.sum - best.sum)} (${Math.round((1 - best.sum / worst.sum) * 100)}%).` : "חלק מהמוצרים בסל לא נמכרים כרגע בכל הרשתות; הדף יתעדכן כשהם יחזרו למדפים."}</p>
${totals.length ? `<h2>העלות בכל רשת</h2>
<div class="tbl"><table><thead><tr><th>#</th><th>רשת</th><th>מחיר נפוץ ברשת</th><th>בסניף הזול ביותר</th></tr></thead><tbody>${totals.map((x, k) => `<tr><td>${k + 1}</td><td>${esc(chainName(x.c))}</td><td><b>${nis(x.sum)}</b></td><td>${nis(x.cheap)}</td></tr>`).join("")}</tbody></table></div>
<p class="muted">"מחיר נפוץ" הוא המחיר האמצעי בין הסניפים של הרשת. מבצעים לא נכללים.</p>` : ""}
${items.length ? `<h2>מה בסל</h2><ul class="list">${items.map((q) => `<li><a href="../p/${q.bc}.html">${esc(q.name)}</a> <span>מ-${nis(q.chains[0].low)} · ${esc(chainName(q.chains[0].c))}</span></li>`).join("")}</ul>` : ""}
<a class="btn" href="../../index.html${items.length ? `#/basket?l=${items.map((q) => `${q.bc}*1`).join(",")}` : ""}">השוואת הסל הזה בסניפים באזור שלי ←</a>
<p>סלים נוספים: ${BASKETS.filter((b) => b[0] !== id).map((b) => `<a href="${b[0]}.html">${b[2]} ${esc(b[1])}</a>`).join(" · ")}</p>`,
      });
    }

    // ---------- מדד סל חכם: דוח חודשי (נשמר בכל חודש, כך שאפשר להשוות לחודש הקודם) ----------
    const month = day.slice(0, 7);
    const MONTHS = ["ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"];
    const monthName = (m) => `${MONTHS[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}`;
    // שינוי מחיר בחודש האחרון: המחיר הממוצע בארץ היום לעומת לפני כ-30 יום
    const moves = [];
    for (const p of chosen) { const h = hist?.(p.bc); if (h && h.old >= 1 && h.now >= 1) moves.push([p.bc, p.name, +h.old.toFixed(2), +h.now.toFixed(2), h.now / h.old - 1]); }
    const rises = moves.filter((m) => m[4] >= 0.03).sort((a, b) => b[4] - a[4]).slice(0, 15);
    const drops = moves.filter((m) => m[4] <= -0.03).sort((a, b) => a[4] - b[4]).slice(0, 15);
    const avgMove = moves.length ? Math.exp(moves.reduce((a, m) => a + Math.log(1 + m[4]), 0) / moves.length) - 1 : null;
    // ערים: הממוצע של הסניפים (בלי פארם) בכל עיר עם 5 סניפים במדד לפחות
    const cityRank = [];
    for (const [city, list] of cityList) {
      const rs = list.filter((s) => storeIdx.has(s.sid) && !PHARM.test(chainName(chainOf.get(s.sid)))).map((s) => storeIdx.get(s.sid).r);
      if (rs.length >= 5) cityRank.push([city, cityCode(city), +Math.exp(rs.reduce((a, r) => a + Math.log(r), 0) / rs.length).toFixed(4), rs.length]);
    }
    cityRank.sort((a, b) => a[2] - b[2]);
    const basic = basketInfo.find((b) => b.id === "basic");
    const snap = {
      month, updated: updated || null,
      chains: groceries.map((x) => [chainName(x.c), +x.r.toFixed(4), x.n]), pharms: pharms.map((x) => [chainName(x.c), +x.r.toFixed(4), x.n]),
      rises, drops, avgMove, moves: moves.length,
      cheapCities: cityRank.slice(0, 10), expCities: cityRank.slice(-10).reverse(),
      basket: basic?.totals.map((x) => [chainName(x.c), +x.sum.toFixed(2)]) || [], basketItems: basic?.items.length || 0,
    };
    const all = { ...(reports || {}), [month]: snap };
    const months = Object.keys(all).sort();
    mkdirSync(join(dir, "report"), { recursive: true });
    const renderReport = (m, rel, depth) => {
      const s = all[m], prev = all[months[months.indexOf(m) - 1]];
      const up = "../".repeat(depth - 1);
      const was = new Map((prev?.chains || []).map(([n, r]) => [n, r]));
      const pl = (bc, name) => hasPage.has(String(bc)) ? `<a href="${up}p/${bc}.html">${esc(name)}</a>` : esc(name);
      const mv = (l) => `<ul class="list">${l.map(([bc, name, o, n, d]) => `<li>${pl(bc, name)} <b class="${d > 0 ? "up" : "down"}">${d > 0 ? "+" : "−"}${Math.abs(Math.round(d * 100))}%</b> <span>${nis(o)} ← ${nis(n)}</span></li>`).join("")}</ul>`;
      const cheapest = s.chains[0], b0 = s.basket[0], b1 = s.basket[s.basket.length - 1];
      page(rel, {
        depth,
        title: `מדד סל חכם ל${monthName(m)}: איזו רשת הכי זולה, ומה התייקר · סל חכם`,
        desc: `${cheapest ? `הרשת הזולה ביותר ב${monthName(m)}: ${cheapest[0]}. ` : ""}${b0 ? `סל בסיסי עולה מ-${nis(b0[1])} ועד ${nis(b1[1])}. ` : ""}המוצרים שהתייקרו והוזלו, והערים הזולות ביותר.`,
        crumbs: [["מדד סל חכם", m === month ? null : `${up}report.html`], ...(m === month ? [] : [[monthName(m), null]])],
        body: `<h1>📊 מדד סל חכם: ${monthName(m)}</h1>
<p>${m === month ? "הדוח של החודש הנוכחי מתעדכן אוטומטית עם כל עדכון מחירים, וננעל בסוף החודש." : "הדוח כפי שהיה בסוף החודש."} הכול מחושב מהמחירים הרשמיים שהרשתות מפרסמות, בלי מבצעים.</p>
<h2>בקיצור</h2><ul class="list">
${cheapest ? `<li>הרשת הזולה ביותר: <b>${esc(cheapest[0])}</b> (${pct(cheapest[1])} מהמחיר המקובל)</li>` : ""}
${b0 ? `<li>סל בסיסי של ${s.basketItems} מוצרים: מ-<b>${nis(b0[1])}</b> ב${esc(b0[0])} ועד <b>${nis(b1[1])}</b> ב${esc(b1[0])}</li>` : ""}
${s.avgMove != null ? `<li>המחירים ב-30 הימים האחרונים: ${Math.abs(s.avgMove) < 0.0005 ? "בלי שינוי" : `<b class="${s.avgMove > 0 ? "up" : "down"}">${s.avgMove > 0 ? "עלייה" : "ירידה"} של ${Math.abs(s.avgMove * 100).toFixed(1)}%</b>`} בממוצע (${s.moves.toLocaleString("he-IL")} מוצרים נפוצים)</li>` : ""}
${s.cheapCities[0] ? `<li>העיר הזולה ביותר לקניות: <b>${esc(s.cheapCities[0][0])}</b></li>` : ""}
</ul>
<h2>דירוג הרשתות</h2>
<div class="tbl"><table><thead><tr><th>#</th><th>רשת</th><th>לעומת המחיר המקובל</th>${prev ? `<th>בחודש הקודם</th>` : ""}</tr></thead><tbody>${s.chains.map(([n, r], k) => `<tr><td>${k + 1}</td><td>${esc(n)}</td><td><b class="${r < 1 ? "down" : "up"}">${pct(r)}</b></td>${prev ? `<td>${was.has(n) ? pct(was.get(n)) : "—"}</td>` : ""}</tr>`).join("")}</tbody></table></div>
${s.basket.length ? `<h2>כמה עולה סל בסיסי</h2><div class="tbl"><table><thead><tr><th>#</th><th>רשת</th><th>${s.basketItems} מוצרים</th></tr></thead><tbody>${s.basket.map(([n, v], k) => `<tr><td>${k + 1}</td><td>${esc(n)}</td><td><b>${nis(v)}</b></td></tr>`).join("")}</tbody></table></div><p><a href="${up}basket/basic.html">מה בסל הבסיסי</a></p>` : ""}
${s.rises.length ? `<h2>התייקרו הכי הרבה (30 יום)</h2>${mv(s.rises)}` : ""}
${s.drops.length ? `<h2>הוזלו הכי הרבה (30 יום)</h2>${mv(s.drops)}` : ""}
${s.cheapCities.length ? `<h2>הערים הזולות ביותר</h2><ul class="list">${s.cheapCities.map(([c, code, r, n]) => `<li><a href="${up}city/${code}.html">${esc(c)}</a> <span>${pct(r)} · ${n} סניפים</span></li>`).join("")}</ul>
<h2>הערים היקרות ביותר</h2><ul class="list">${s.expCities.map(([c, code, r, n]) => `<li><a href="${up}city/${code}.html">${esc(c)}</a> <span>${pct(r)} · ${n} סניפים</span></li>`).join("")}</ul>` : ""}
${months.length > 1 ? `<h2>דוחות קודמים</h2><ul class="tiles">${months.filter((x) => x !== m).reverse().map((x) => `<li><a href="${up}${x === month ? "report.html" : `report/${x}.html`}">${monthName(x)}</a></li>`).join("")}</ul>` : ""}
<p class="muted"><a href="${up}chains.html">איך מחושב המדד</a></p>`,
      });
    };
    renderReport(month, "prices/report.html", 1);
    for (const m of months) if (m !== month) renderReport(m, `prices/report/${m}.html`, 2);

    // ---------- מדריכי חיסכון ----------
    const guideList = guides.write(OUT, { page, esc, nis, chainName, link: (bc, name) => prodLink(bc, name, 2) });

    // ---------- מתכונים, מה התייקר השבוע, והמשחק היומי ----------
    const recipeList = recipes.write(OUT, { page, esc, nis, link: (bc, name) => prodLink(bc, name, 2) });
    if (week) writeWeek({ page, esc, nis, chainNames, week, site: SITE, products: new Map(chosen.map((p) => [p.bc, p])), link: (bc, name) => prodLink(bc, name, 1) });
    const gameOn = writeGame(OUT, { page, FILE: gameFile, cands: chosen, version });

    // ---------- אודות וצור קשר ----------
    page("about.html", {
      depth: 0, root: true, title: "מי אנחנו ואיך סל חכם עובד (סרטון קצר)", crumbs: [["מי אנחנו", null]],
      ld: { "@context": "https://schema.org", "@type": "VideoObject", name: "סל חכם: איך משלמים פחות בסופר", description: "סרטון של דקה: הסיפור של דנה, ואיך משווים את מחיר הסל בין הסופרים.", thumbnailUrl: `${SITE}about.jpg`, contentUrl: `${SITE}about.mp4`, uploadDate: "2026-12-29T16:30:00+02:00", duration: "PT1M12S", inLanguage: "he" },
      desc: "סל חכם הוא שירות חינמי להשוואת מחירים בסופר ובפארם, מתוך הקבצים הרשמיים שהרשתות מפרסמות לפי חוק.",
      body: `<h1>מי אנחנו</h1>
<video controls playsinline preload="none" poster="about.jpg" width="1080" height="1080" style="display:block;width:100%;max-width:520px;height:auto;margin:16px auto;border-radius:24px" aria-label="סרטון: איך סל חכם עובד"><source src="about.mp4" type="video/mp4"></video>
<h2>הסיפור שלנו</h2>
<p>כולם מכירים את זה: נכנסים לסופר רק בשביל חלב ולחם, ויוצאים עם חשבונית באורך של מגילת אסתר. ואז מגלים שבסופר שממול, אותו סל בדיוק עולה פחות.</p>
<p>המחירים עולים, המשכורת לא ממהרת לשום מקום, ולאף אחד אין כוח לעבור בין סופרים ולהשוות. בשביל זה הקמנו את סל חכם. את יוקר המחיה לא נפתור לבד, אבל לדעת איפה הסל שלכם עולה פחות? את זה אפשר, ובכמה שניות.</p>
<h2>איך משתמשים</h2>
<ol><li><b>בוחרים עיר</b>, כדי לראות סופרים שקרובים אליכם.</li><li><b>בונים סל:</b> מחפשים מוצרים או סורקים ברקוד, ולוחצים על ＋.</li><li><b>משווים:</b> פותחים את הסל ולוחצים על "🏆 איפה הכי זול לקנות את הסל?".</li><li><b>בסופר:</b> פותחים "🛒 מצב קנייה" ומסמנים מה כבר בעגלה.</li></ol>
<a class="btn" href="index.html">להתחיל לחסוך ←</a>
<h2>מה זה סל חכם</h2>
<p>סל חכם הוא שירות חינמי שעוזר לשלם פחות בסופר. מחפשים מוצר או בונים סל, ורואים איפה הוא הכי זול באזור שלכם. אין צורך בהרשמה.</p>
<h2>מאיפה המחירים</h2><p>לפי חוק המזון (שקיפות מחירים), הרשתות הגדולות חייבות לפרסם את המחירים והמבצעים של כל סניף. אנחנו אוספים את הקבצים הרשמיים האלה מ-${chainNames.length} רשתות, כמה פעמים ביום, ומציגים אותם במקום אחד.</p>
<h2>איך מחושב הדירוג</h2><ul><li>דירוג הרשתות מחושב רק מהמחירים. <a href="prices/chains.html">כך זה מחושב</a>.</li><li>מבצע למועדון או מבצע בתנאי קנייה מסומן בנפרד מהמבצעים שפתוחים לכולם.</li><li>רשתות פארם מדורגות בנפרד מסופרמרקטים.</li></ul>
<h2>מה כדאי לדעת</h2><p>המחיר הקובע הוא המחיר בקופה. לפעמים יש בקבצים של הרשתות טעויות או עיכוב, ולכן כדאי לבדוק את המחיר על המדף. מצאתם טעות? <a href="contact.html">ספרו לנו</a>.</p>
<h2>פרטיות</h2><p>איזה מידע נשמר ואיפה? הכול כתוב ב<a href="index.html#/privacy">מדיניות הפרטיות</a>.</p>
<a class="btn" href="index.html">להתחיל לחסוך ←</a>`,
    });
    page("contact.html", {
      depth: 0, root: true, title: "צור קשר · סל חכם", crumbs: [["צור קשר", null]],
      desc: "מצאתם מחיר שגוי, סניף חסר או רעיון לשיפור? כך יוצרים קשר עם סל חכם.",
      body: `<h1>צור קשר</h1><p>מצאתם מחיר שגוי, סניף חסר, או שיש לכם רעיון לשיפור? נשמח לשמוע.</p>
<ul class="list"><li>📞 <a href="index.html#/terms">טלפון ופרטי המפעיל</a> <span>מופיעים בתנאי השימוש</span></li><li>📝 <a href="https://github.com/eliranm2100/sal-chacham/issues" target="_blank" rel="noopener">עמוד הפניות של האתר</a> <span>הפניות גלויות לכולם, אז לא כותבים שם פרטים אישיים</span></li><li>📣 <a href="https://t.me/salchacham" target="_blank" rel="noopener">ערוץ הטלגרם</a> <span>מבצעי היום, הודעה אחת ביום</span></li></ul>
<h2>מדווחים על מחיר שגוי?</h2><p>כדי שנוכל לבדוק מהר, ציינו את שם המוצר או הברקוד, את הרשת והסניף, ואת המחיר שראיתם על המדף.</p>`,
    });

    // ---------- דף הפתיחה של המחירון ----------
    page("prices/index.html", {
      depth: 1,
      title: "מחירון סופרמרקטים: מחירי מוצרים בכל הרשתות · סל חכם",
      desc: "מחירים מעודכנים של אלפי מוצרים בכל רשתות המזון והפארם בישראל, לפי קטגוריה ולפי עיר, ודירוג הרשתות מהזולה ליקרה.",
      body: `<h1>מחירון: כל המחירים בכל הרשתות</h1>
<p>המחירים הרשמיים שהרשתות מפרסמות, מתעדכנים כמה פעמים ביום. בחרו קטגוריה או עיר, או <a href="../index.html">חפשו מוצר באפליקציה</a>.</p>
<ul class="tiles big">
<li><a href="deals.html">🔥 המבצעים הכי חזקים היום</a></li>
<li><a href="report.html">📊 מדד סל חכם: ${monthName(month)}</a></li>
<li><a href="chains.html">🏆 איזו רשת הכי זולה</a></li>
${week ? `<li><a href="week.html">📈 מה התייקר השבוע</a></li>` : ""}
<li><a href="recipe/index.html">🍲 מתכונים עם מחיר</a></li>
<li><a href="guide/index.html">💡 מדריכי חיסכון</a></li>
${gameOn ? `<li><a href="../game.html">🎮 נחשו את המחיר</a></li>` : ""}
</ul>
<h2>כמה עולה הסל</h2>
<ul class="tiles">${basketInfo.map((b) => `<li><a href="basket/${b.id}.html">${b.icon} ${esc(b.title)}${b.totals[0] ? ` <span>מ-${nis(b.totals[0].sum)}</span>` : ""}</a></li>`).join("")}</ul>
<h2>קטגוריות</h2>
<ul class="tiles">${cats.map((i) => `<li><a href="${catFile(i)}">${catIcon(i)} ${esc(catName(i))} <span>${byCat.get(i).length.toLocaleString("he-IL")}</span></a></li>`).join("")}</ul>
<h2 id="cities">ערים</h2>
<ul class="tiles cities">${cityList.map(([city, l]) => `<li><a href="city/${cityCode(city)}.html">${esc(city)} <span>${l.length}</span></a></li>`).join("")}</ul>`,
    });

    writeFileSync(join(dir, "seo.css"), CSS);
    writeFileSync(join(OUT, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[SITE, ...urls].map((u) => `<url><loc>${esc(u)}</loc><lastmod>${day}</lastmod></url>`).join("\n")}\n</urlset>\n`);
    writeFileSync(join(OUT, "robots.txt"), `User-agent: *\nAllow: /\nSitemap: ${SITE}sitemap.xml\n`);
    return { products: chosen.length, cities: cityList.length, chains: chainRank.length, guides: guideList.length, recipes: recipeList.length, reports: all };
  }
  return { add, write };
}

const CSS = `:root{--bg:#f7f8fa;--card:#fff;--ink:#14181f;--muted:#5d6675;--line:#e3e6ec;--brand:#0f9d58;--up:#c62828;--down:#0b8043}
/* כמו באפליקציה: בהיר, אלא אם בחרו "מצב כהה" בתפריט הנגישות */
:root[data-theme=dark]{color-scheme:dark;--bg:#101318;--card:#181c23;--ink:#eef1f5;--muted:#a3abb8;--line:#2a303a;--brand:#34c77b;--up:#ff6b6b;--down:#4cd68a}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 Rubik,system-ui,sans-serif}
a{color:var(--brand)}.top{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px 16px;background:var(--card);border-bottom:1px solid var(--line)}
.logo{display:flex;align-items:center;gap:6px;font-size:20px;color:var(--ink);text-decoration:none}.mark{display:grid;place-items:center;width:32px;height:32px;border-radius:10px;background:var(--brand);color:#fff;font-weight:700}
.cta,.btn{display:inline-block;padding:9px 16px;border-radius:999px;background:var(--brand);color:#fff;text-decoration:none;font-weight:500}
main{max-width:920px;margin:0 auto;padding:16px}.crumbs{font-size:14px;color:var(--muted);margin-bottom:8px}
h1{font-size:26px;line-height:1.3;margin:8px 0}h2{font-size:20px;margin:28px 0 10px}.muted,.upd{color:var(--muted)}.upd{font-size:13px;margin-top:32px}
.prod{display:flex;gap:18px;align-items:flex-start;background:var(--card);border:1px solid var(--line);border-radius:16px;padding:16px}
.pimg{width:120px;height:120px;object-fit:contain;background:#fff;border-radius:12px;flex:none}.big{font-size:20px}
.tbl{overflow-x:auto;background:var(--card);border:1px solid var(--line);border-radius:14px}table{border-collapse:collapse;width:100%;font-size:15px}
th,td{padding:9px 12px;text-align:right;border-bottom:1px solid var(--line);white-space:nowrap}th{color:var(--muted);font-weight:500}tr:last-child td{border-bottom:0}
.tagsale{font-size:14px;color:var(--down);font-weight:500}.up{color:var(--up)}.down{color:var(--down)}
.list{list-style:none;padding:0;margin:0;background:var(--card);border:1px solid var(--line);border-radius:14px}.list li{padding:9px 14px;border-bottom:1px solid var(--line)}.list li:last-child{border-bottom:0}.list span{color:var(--muted);font-size:14px;margin-inline-start:6px}
.tiles{list-style:none;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:8px}.tiles a{display:block;padding:10px 14px;background:var(--card);border:1px solid var(--line);border-radius:12px;color:var(--ink);text-decoration:none}.tiles.big{grid-template-columns:repeat(auto-fill,minmax(240px,1fr))}.tiles.big a{font-weight:500;padding:14px 16px}.tiles span{color:var(--muted);font-size:13px}
.wrap th,.wrap td{white-space:normal}.wrap td:last-child{white-space:nowrap}
.btn{border:0;font:inherit;font-weight:500;cursor:pointer}
.g-card{max-width:460px;margin:16px auto;padding:20px;text-align:center;background:var(--card);border:1px solid var(--line);border-radius:20px}.g-card h2{margin:12px 0 4px}.g-card p{margin:8px 0}.g-card h2:focus{outline:0}
.g-img{width:180px;height:180px;object-fit:contain;background:#fff;border-radius:16px}.g-price{display:block;font-size:34px;font-weight:700;margin:12px 0}.g-face{font-size:48px;line-height:1}.g-sq{font-size:28px;letter-spacing:3px}
.g-row{display:flex;align-items:center;gap:12px}.g-row input{flex:1;min-width:0;height:44px;accent-color:var(--brand)}.g-row button{width:44px;height:44px;border-radius:50%;border:1px solid var(--line);background:var(--bg);color:var(--ink);font-size:22px;cursor:pointer}.g-go{width:100%;margin-top:14px;padding:13px;font-size:18px}.g-alt{background:var(--bg);color:var(--ink);border:1px solid var(--line)}
.foot{text-align:center;padding:24px 16px;color:var(--muted);font-size:14px}
@media (max-width:560px){.prod{flex-direction:column}.pimg{width:96px;height:96px}h1{font-size:22px}.cta{padding:7px 12px;font-size:14px}}
`;
