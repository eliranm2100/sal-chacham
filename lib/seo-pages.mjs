// דפים קבועים שמנועי חיפוש (Google) יכולים לקרוא: דף לכל מוצר נפוץ, דף לכל עיר, דירוג רשתות ומחירון לפי קטגוריות.
// האפליקציה עצמה מחפשת בתוך הדפדפן, ולכן Google לא "רואה" את המחירים. הדפים האלה נבנים יחד עם האתר:
//   prices/index.html        – מחירון: קטגוריות, ערים, דירוג הרשתות
//   prices/chains.html       – איזו רשת הכי זולה (מדד מחירים)
//   prices/c/<קטגוריה>.html  – המוצרים הנפוצים בקטגוריה
//   prices/p/<ברקוד>.html    – מחיר המוצר בכל רשת
//   prices/city/<סמל>.html   – הסניפים בעיר מהזול ליקר, והמבצעים בה
//   prices/guide/*.html      – מדריכי חיסכון (lib/guides.mjs)
//   prices/best/*.html       – איזה מוצר הכי משתלם לאותה כמות (lib/best.mjs)
//   prices/recipe/*.html     – מתכונים עם מחיר (lib/recipes.mjs)
//   prices/week.html         – מה התייקר השבוע (lib/week.mjs)
//   prices/vs/*.html         – רשת מול רשת (lib/versus.mjs)
//   prices/deals/<רשת>.html  – מבצעי הרשת השבוע, רק לרשת עם מבצעים חיים בכמות ממשית
//   game.html                – נחשו את המחיר (lib/game.mjs)
//   about.html, contact.html – אודות וצור קשר
//   sitemap.xml, robots.txt
import { LANG_PAGES, writeLangPages } from "./lang-pages.mjs";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { saleCondition, chainLow, mainland } from "./sales.mjs";
import { ADS } from "../public/legal.js";
import { CATEGORIES, isSmoking } from "./names.mjs";
import { createGuides } from "./guides.mjs";
import { createBest } from "./best.mjs";
import { createRecipes } from "./recipes.mjs";
import { writeWeek } from "./week.mjs";
import { writeVersus } from "./versus.mjs";
import { writeGame } from "./game.mjs";
import { photoFor } from "../public/home.js";

const SITE = (process.env.SITE_URL || "https://zolbasal.com/").replace(/\/?$/, "/");
// מוצר מקבל דף אם הוא נמכר בהרבה סניפים ובכמה רשתות
const MIN_STORES = 120, MIN_CHAINS = 3, MAX_PAGES = 25000; // כל מוצר כשיר (120+ סניפים, 3+ רשתות) מקבל דף; התקרה רק נגד התפוצצות
// מדד מחירים לסניף: רק מוצרים מאוד נפוצים, וסניף שיש בו מספיק מהם
const INDEX_MIN_STORES = 400, INDEX_MIN_ITEMS = 60;
const inStores = (n) => (n === 1 ? "בסניף אחד" : `ב-${n} סניפים`);
// מבצע נכנס לכותרת "הכי זול" רק אם הוא תקף בכמה סניפים (מבצע חיסול בסניף אחד לא מייצג)
const SALE_MIN_STORES = 5;

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const nis = (n) => `${(+n).toFixed(2)} ₪`;
const median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const IMG_BASE = "https://images.openfoodfacts.org/images/products/";
const safeExtImg = (u) => { try { const x = new URL(u); return x.protocol === "https:" && ["images.openfoodfacts.org", "img.rami-levy.co.il"].includes(x.hostname) ? u : ""; } catch { return ""; } };
const imgUrl = (bc, u) => (!u ? "" : u === "rl" ? `https://img.rami-levy.co.il/product/${bc}/small.jpg` : u.startsWith("http") ? safeExtImg(u) : IMG_BASE + u);
const genPhoto = (name, cat, up) => up + photoFor(name || "", cat ?? -1);
const pct = (r) => { const v = Math.round((r - 1) * 100); return v === 0 ? "כמו המקובל" : v > 0 ? `יקר ב-${v}%` : `זול ב-${-v}%`; };

// הקוד של גוגל נטען רק כשיש יחידת מודעה (אחרי האישור), ולא בדפי מוצרי עישון, שגוגל מגבילה
// יחידת מודעה אחרי הסיכום שבראש הדף (לפני הכותרת השנייה). הגובה שמור מראש כדי שהדף לא יקפוץ
const AD = ADS.client && ADS.slot ? `<aside class="ad" aria-label="פרסומת"><small>פרסומת</small><ins class="adsbygoogle" style="display:block" data-ad-client="${ADS.client}" data-ad-slot="${ADS.slot}" data-ad-format="auto" data-full-width-responsive="true"></ins><script>(adsbygoogle=window.adsbygoogle||[]).push({})</script></aside>
` : "";
const withAd = (body, title) => {
  const i = AD && !isSmoking(title) ? body.indexOf("<h2", body.indexOf("<h2") + 1) : -1;
  return i < 0 ? body : body.slice(0, i) + AD + body.slice(i);
};

export function createSeo({ chainNames, stores, chainOf, isEilat, cityCode }) {
  const storeById = new Map(stores.map((s) => [s.sid, s]));
  const cands = [];
  const guides = createGuides({ chainNames, chainOf });
  const best = createBest();
  const recipes = createRecipes();
  const idx = new Map(); // sid → [סכום לוגים, מספר מוצרים]
  const imgOf = new Map(); // ברקוד → תמונה (לרשימות המבצעים)

  // נקרא לכל מוצר בזמן הבנייה
  function add(barcode, p, rows, saleOf) {
    if (p.img) imgOf.set(String(barcode), imgUrl(barcode, p.img));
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
    for (const r of mainland(rows, isEilat)) {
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
    best.add(barcode, p, rows, chains);
    recipes.add(barcode, p, rows, chains);
    if (rows.length < MIN_STORES || chains.size < MIN_CHAINS || !p.name) return;
    cands.push({
      bc: String(barcode), name: p.name, maker: p.maker, size: p.size, img: imgUrl(barcode, p.img), cat: p.cat, n: rows.length,
      chains: [...chains].map(([c, g]) => ({ c, min: Math.min(...g.prices), usual: chainLow([...g.prices].sort((a, b) => a - b)), med: median(g.prices), avg: g.prices.reduce((a, b) => a + b, 0) / g.prices.length, max: Math.max(...g.prices), n: g.prices.length, sale: g.sale, single: g.single }))
        // usual = המחיר הרגיל הנמוך שמופיע ביותר מסניף אחד; low = המחיר הנמוך ביותר ליחידה אחת, כולל מבצע שפתוח לכולם
        .map((x) => ({ ...x, low: x.single && x.single.price < x.usual ? x.single.price : x.usual }))
        .sort((a, b) => a.low - b.low || a.usual - b.usual),
    });
  }

  function write(OUT, { updated, deals, dealProducts, chainDeals, hist, reports, week, gameFile, version }) {
    const dir = join(OUT, "prices");
    for (const d of ["p", "c", "city"]) mkdirSync(join(dir, d), { recursive: true });
    const when = updated ? new Date(updated).toLocaleString("he-IL", { timeZone: "Asia/Jerusalem", dateStyle: "short", timeStyle: "short" }) : "";
    const day = (updated ? new Date(updated) : new Date()).toISOString().slice(0, 10);
    const urls = [];
    const page = (rel, { title, desc, body, depth, ld, img, root, crumbs = [], lang, upd }) => {
      const L = LANG_PAGES[lang]; // דף בשפה אחרת: כותרת ותחתית משלו
      const up = "../".repeat(depth);
      const canon = SITE + rel.replace(/index\.html$/, "");
      urls.push(canon);
      const bc = [["דף הבית", up + "index.html"], ...(root ? [] : [["מחירון", up + "prices/index.html"]]), ...crumbs];
      const bcLd = L ? "" : `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: bc.map(([t, h], i) => ({ "@type": "ListItem", position: i + 1, name: t, item: h ? new URL(h, canon).href : canon })) }).replace(/</g, "\\u003c")}</script>`;
      writeFileSync(join(OUT, rel), `<!doctype html>
<html lang="${lang || "he"}" dir="${L && lang !== "ar" ? "ltr" : "rtl"}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(canon)}">${L ? ["he", ...Object.keys(LANG_PAGES), "x-default"].map((l) => `
<link rel="alternate" hreflang="${l}" href="${SITE}${LANG_PAGES[l] ? `${l}/` : ""}">`).join("") : ""}
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:type" content="website">
<meta property="og:locale" content="${L?.locale || "he_IL"}">
<meta property="og:site_name" content="${L ? "Zol BaSal" : "זול בסל"}">
<meta property="og:url" content="${esc(canon)}">
<meta property="og:image" content="${esc(img || `${SITE}og.png`)}">
<meta name="twitter:card" content="${img ? "summary" : "summary_large_image"}">
<link rel="icon" href="${up}icon-192.png" type="image/png">
<link rel="preload" href="${up}fonts/secular-he.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="${up}fonts/assistant-he.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="${up}fonts/assistant-la.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${up}prices/seo.css?v=${version || day}">
<script>try{if(JSON.parse(localStorage.a11y||"{}").dark)document.documentElement.dataset.theme="dark"}catch(e){}</script>
${ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>` : ""}${bcLd}${AD && !isSmoking(title) ? `
<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADS.client}" crossorigin="anonymous"></script>` : ""}
</head>
<body>
<header class="top"><a class="logo" href="${up}index.html${L ? `?lang=${lang}` : ""}"><span class="mark"><svg viewBox="60 85 392 316" width="20" height="20" aria-hidden="true"><path d="M158 205a98 98 0 0 1 196 0" fill="none" stroke="currentColor" stroke-width="26"/><path fill="currentColor" fill-rule="evenodd" d="M77 205h358v31h-23l-33 153H133L100 236H77zM186 256l8 102h22l-8-102zM245 256v102h22V256zM304 256l-8 102h22l8-102z"/></svg></span>${L ? `<bdi dir="ltr">Zol <b>BaSal</b></bdi>` : "זול<b>בסל</b>"}</a><a class="cta" href="${up}index.html${L ? `?lang=${lang}` : ""}">${L ? esc(L.app) : "להשוואת הסל שלי ←"}</a></header>
<main>
${L ? "" : `<nav class="crumbs" aria-label="מיקום באתר">${bc.map(([t, h], i) => i === bc.length - 1 && h == null ? `<span>${esc(t)}</span>` : `<a href="${esc(h)}">${esc(t)}</a>`).join(" › ")}</nav>`}
${withAd(body, title)}
${L ? "" : `<aside class="cta-box"><p><b>רוצים את המבצעים הכי שווים כל בוקר?</b> הודעה אחת ביום בטלגרם, בלי מועדון ובלי תנאים.</p><p><a class="btn" href="https://t.me/salchacham" target="_blank" rel="noopener">📣 מבצעי היום בטלגרם</a> <a class="btn" href="${up}index.html#/deals?mode=swipe">🃏 החלקת מבצעים באזור שלי</a> <a class="btn" href="https://wa.me/?text=${encodeURIComponent(title + " " + canon)}" target="_blank" rel="noopener">שיתוף בוואטסאפ</a></p></aside>`}
<p class="upd">${L ? esc(upd) : `המחירים מתוך הקבצים שהרשתות מפרסמות לפי חוק המזון (שקיפות מחירים)${when ? `, עודכנו ב-${esc(when)}` : ""}. מחיר בסניף מסוים יכול להיות שונה; לפני קנייה כדאי לבדוק באפליקציה לפי האזור שלכם.`}</p>
</main>
<footer class="foot">${L ? "" : `<a href="${up}index.html">זול בסל: השוואת מחירים בסופר</a> · <a href="${up}prices/index.html">מחירון</a> · <a href="${up}faq.html">שאלות נפוצות</a> · <a href="${up}prices/deals.html">מבצעי היום</a> · <a href="${up}prices/report.html">מדד חודשי</a> · <a href="${up}prices/chains.html">איזו רשת הכי זולה</a> · <a href="${up}prices/vs/index.html">רשת מול רשת</a> · <a href="${up}prices/guide/index.html">מדריכי חיסכון</a> · <a href="${up}prices/recipe/index.html">מתכונים עם מחיר</a> · <a href="${up}game.html">נחשו את המחיר</a> · <a href="${up}about.html">מי אנחנו</a> · <a href="${up}contact.html">יצירת קשר ותמיכה</a> · <a href="${up}index.html#/privacy">פרטיות</a> · <a href="${up}index.html#/terms">תנאי שימוש</a><br>`}<a href="${up}index.html?lang=he" lang="he">עברית</a>${Object.entries(LANG_PAGES).map(([l, x]) => ` · <a href="${up}${l}/index.html" lang="${l}">${x.name}</a>`).join("")}</footer>
</body>
</html>
`);
    };
    const chainName = (c) => chainNames[c] || "";
    // שאלות ותשובות עם מספרים חיים: גם לגולש וגם למנועי תשובות (כמו אצל המתחרים המדורגים)
    const faqLd = (qa) => ({ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: qa.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) });
    const faqHtml = (qa) => `<h2>שאלות ותשובות</h2>${qa.map(([q, a]) => `<details class="faq"><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("\n")}`;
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
        title: `${full}: מחיר בכל הרשתות, הכי זול ב${chainName(best.c)} · זול בסל`,
        desc: `${full} – המחיר הזול ביותר היום ${nis(best.low)} ב${chainName(best.c)}${onSale ? " (במבצע)" : ""}. השוואת מחירים ב-${p.chains.length} רשתות וב-${p.n} סניפים${sales.length ? `, כולל ${sales.length} מבצעים` : ""}.`,
        crumbs: [[catName(p.cat), "../" + catFile(p.cat)], [p.name, null]],
        img: p.img,
        ld: [faqLd([[`איפה הכי זול לקנות ${full}?`, `המחיר הזול ביותר היום הוא ${nis(best.low)} ב${chainName(best.c)}${onSale ? " במבצע שפתוח לכולם" : ""}. המחיר הרגיל הזול ביותר הוא ${nis(cheap.usual)} ב${chainName(cheap.c)}.`], [`כמה עולה ${full}?`, `בין ${nis(best.low)} ל-${nis(worst.usual)} לפי הרשת, ב-${p.n} סניפים של ${p.chains.length} רשתות.`]]), { "@context": "https://schema.org", "@type": "Product", name: full, ...(p.maker ? { brand: { "@type": "Brand", name: p.maker } } : {}),
          gtin13: p.bc.length === 13 ? p.bc : undefined, ...(p.img ? { image: p.img } : {}),
          offers: { "@type": "AggregateOffer", priceCurrency: "ILS", lowPrice: best.low.toFixed(2), highPrice: Math.max(...p.chains.map((c) => c.max)).toFixed(2), offerCount: p.n } }],
        body: `<article class="prod">
${p.img ? `<img class="pimg" src="${esc(p.img)}" alt="${esc(full)}" width="120" height="120" loading="lazy" onerror="this.onerror=null;this.src='../../${photoFor(full, p.cat)}'">` : `<img class="pimg gen" src="../../${photoFor(full, p.cat)}" alt="" width="120" height="120" loading="lazy">`}
<div>
<h1>${esc(full)}</h1>
${p.maker ? `<p class="muted">${esc(p.maker)}</p>` : ""}
<p class="big">הכי זול: <b>${nis(best.low)}</b> ב${esc(chainName(best.c))}${onSale ? ` <span class="tagsale">🔥 במבצע, ${inStores(best.single.n)}</span>` : ""}</p>
${onSale ? `<p>המחיר הרגיל הזול ביותר, בלי מבצע: <b>${nis(cheap.usual)}</b> ב${esc(chainName(cheap.c))}.</p>` : ""}
${multi ? `<p>בקניית ${multi.sale.minQty}: <b>${nis(multi.sale.price)}</b> ליחידה ב${esc(chainName(multi.c))}, ${inStores(multi.sale.n)}.</p>` : ""}
<p>נמכר ב-${p.n} סניפים של ${p.chains.length} רשתות.${saving >= 0.5 ? ` ההפרש במחיר הרגיל בין הרשת הזולה ליקרה: <b>${nis(saving)}</b> (${Math.round((saving / worst.usual) * 100)}%).` : ""}</p>
${trend}
<a class="btn" href="../../index.html#/p/${p.bc}">המחיר בסניפים באזור שלי ←</a>
${p.n >= 100 ? `<a class="btn alert" href="https://t.me/SalChachamBot?start=${p.bc}" target="_blank" rel="noopener">🔔 התראה בטלגרם כשהמחיר יורד</a>
` : ""}</div>
</article>
${p.img ? `<p class="muted cred">התמונה להמחשה בלבד, והאריזה בחנות יכולה להיראות אחרת.${p.img.startsWith(IMG_BASE) ? ` צילום: מתנדבי <a href="https://world.openfoodfacts.org/product/${p.bc}" rel="noopener" target="_blank">Open Food Facts</a>, ברישיון <a href="https://creativecommons.org/licenses/by-sa/3.0/deed.he" rel="noopener" target="_blank">CC BY-SA 3.0</a>.` : ""}</p>` : ""}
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
        title: `מחירי ${catName(i)} בסופר: השוואה בין הרשתות · זול בסל`,
        desc: `המחירים של ${Math.min(500, l.length).toLocaleString("he-IL")} מוצרים נפוצים בקטגוריה ${catName(i)}, בכל רשתות המזון והפארם בישראל. איפה הכי זול היום.`,
        crumbs: [[catName(i), null]],
        body: `<section class="dl-top">
<div class="dl-float" aria-hidden="true"><img src="../../cats-photo/${i >= 0 ? i : "generic"}.svg" alt="" width="110" height="110"><img src="../../cats-photo/cart.svg" alt="" width="110" height="110"><img src="../../cats-photo/5.svg" alt="" width="110" height="110"><img src="../../cats-photo/7.svg" alt="" width="110" height="110"></div>
<span class="dl-live"><i></i>מתעדכן כמה פעמים ביום</span>
<h1>${esc(catName(i))}</h1>
<p>${Math.min(500, l.length).toLocaleString("he-IL")} המוצרים הנפוצים ביותר בקטגוריה, עם המחיר הזול ביותר היום והרשת שבה הוא נמצא.</p>
</section>
<div class="wk-grid">${l.slice(0, 500).map((q) => `<article class="wk-card"><img class="wk-img${q.img ? "" : " gen"}" src="${q.img ? esc(q.img) : `../../${photoFor(q.name, q.cat)}`}" alt="" width="120" height="120" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src=this.dataset.ph;this.classList.add('gen')" data-ph="../../${photoFor(q.name, q.cat)}"><div class="wk-txt"><b class="wk-name"><a href="../p/${q.bc}.html">${esc(q.name)}</a></b><span class="wk-prices">מ-<b>${nis(q.chains[0].low)}</b> · ${esc(chainName(q.chains[0].c))}</span></div></article>`).join("")}</div>`,
      });
    }

    // ---------- דירוג הרשתות ----------
    // רשתות פארם מוכרות בעיקר טיפוח וניקיון, ולכן מדורגות בנפרד
    const PHARM = /פארם|pharm/i;
    const rankRows = (l) => { const mx = Math.max(...l.map((x) => x.r), 1); return `<div class="bk-rank">${l.map((x, k) => `<div class="bk-row${k === 0 ? " first" : ""}"><span class="bk-place">${["🥇", "🥈", "🥉"][k] || k + 1}</span><div class="bk-main"><b>${esc(chainName(x.c))}</b><span class="bk-bar"><i style="width:${Math.max(8, Math.round(x.r / mx * 100))}%"></i></span><span class="bk-sub">${x.n} סניפים במדד</span></div><div class="bk-price"><strong class="${x.r < 1 ? "down" : "up"}">${pct(x.r)}</strong><small>לעומת המקובל</small></div></div>`).join("")}</div>`; };
    // ---------- מבצעים לפי רשת: רק רשת עם מבצעים חיים ייחודיים בכמות ממשית מקבלת דף ----------
    const CHAIN_SLUGS = { "שופרסל": "shufersal", "רמי לוי": "rami-levy", "אושר עד": "osher-ad", "יוחננוף": "yochananof", "ויקטורי": "victory", "קרפור": "carrefour", "חצי חינם": "hazi-hinam", "מחסני השוק": "machsanei-hashuk", "נתיב החסד / ברכל": "netiv-hahesed", "טיב טעם": "tiv-taam", "קינג סטור": "king-store", "שוק העיר": "shuk-hair", "סופר פארם": "super-pharm", "גוד פארם": "good-pharm", "סטופ מרקט": "stop-market", "קשת טעמים": "keshet-teamim", "סאלח דבאח": "salah-dabah", "משנת יוסף": "mishnat-yosef", "מעיין אלפיים": "maayan-2000", "זול ובגדול": "zol-ubegadol", "שפע ברכת השם": "shefa-birkat-hashem", "פוליצר": "politzer", "סופר ספיר": "super-sapir", "ח. כהן": "h-cohen" };
    const chainDealPages = Object.entries(chainDeals || {})
      .map(([c, l]) => ({ c: +c, name: chainName(+c), slug: CHAIN_SLUGS[chainName(+c)], deals: (l || []).filter((d) => dealProducts[d[0]]) }))
      .filter((x) => x.slug && x.deals.length >= 12)
      .sort((a, b) => b.deals.length - a.deals.length);

    const groceries = chainRank.filter((x) => !PHARM.test(chainName(x.c))), pharms = chainRank.filter((x) => PHARM.test(chainName(x.c)));
    page("prices/chains.html", {
      depth: 1,
      title: "איזו רשת סופרמרקטים הכי זולה? מדד מחירים מעודכן · זול בסל",
      desc: `דירוג רשתות המזון בישראל לפי המחיר, מתוך המחירים הרשמיים של כל הסניפים. ${groceries[0] ? `הרשת הזולה ביותר כרגע: ${chainName(groceries[0].c)}.` : ""}`,
      crumbs: [["איזו רשת הכי זולה", null]],
      ld: faqLd([["איזו רשת סופר הכי זולה בישראל?", groceries[0] ? `לפי מדד זול בסל מהמחירים הרשמיים, ${chainName(groceries[0].c)} היא הזולה ביותר כרגע (${pct(groceries[0].r)}), ואחריה ${groceries.slice(1, 3).map((x) => chainName(x.c)).join(" ו")}.` : "הדירוג מתעדכן כמה פעמים ביום מהמחירים הרשמיים."], ["איזו רשת פארם הכי זולה?", pharms[0] ? `במוצרי טיפוח, ניקיון ותינוקות, ${chainName(pharms[0].c)} זולה ביותר במדד שלנו (${pct(pharms[0].r)}).` : "רשתות הפארם מדורגות בנפרד בעמוד."], ["איך מחושב הדירוג?", "מהמחירים הרגילים של המוצרים הנפוצים בכל הסניפים, לעומת המחיר המקובל בארץ, בלי מבצעים ובלי מועדון."]]),
      body: `<section class="dl-top">
<div class="dl-float" aria-hidden="true"><img src="../cats-photo/cart.svg" alt="" width="110" height="110"><img src="../cats-photo/12.svg" alt="" width="110" height="110"><img src="../cats-photo/5.svg" alt="" width="110" height="110"><img src="../cats-photo/7.svg" alt="" width="110" height="110"></div>
<span class="dl-live"><i></i>מדד מחירים מעודכן</span>
<h1>איזו רשת הכי <span>זולה</span>?</h1>
<p>דירוג רשתות המזון והפארם בישראל לפי המחירים הרשמיים בכל הסניפים.</p>
</section>
<h2>רשתות מזון</h2>
${rankRows(groceries)}
${pharms.length ? `<h2>רשתות פארם</h2><p class="muted">רשתות הפארם נמדדות בעיקר על מוצרי טיפוח, ניקיון ותינוקות.</p>${rankRows(pharms)}` : ""}
<details class="faq"><summary>איך חישבנו את המדד?</summary><p>לכל סניף חישבנו כמה המחירים בו גבוהים או נמוכים מהמחיר המקובל בארץ, על המוצרים הנפוצים ביותר (כאלה שנמכרים ב-${INDEX_MIN_STORES} סניפים ויותר: חלב, לחם, ביצים, שתייה, ניקיון ועוד). "המחיר המקובל" של מוצר הוא האמצע בין המחירים הנפוצים בכל הרשתות, כך שרשת עם הרבה סניפים לא קובעת אותו לבד. המדד של רשת הוא הממוצע של הסניפים שלה. המחירים הם המחירים הרגילים, בלי מבצעים ובלי מועדון לקוחות.</p></details>
<p class="muted">הסל של כל משפחה שונה, והמחיר יכול להשתנות בין סניפים של אותה רשת. כדי לדעת איפה הסל <b>שלכם</b> הכי זול, הכניסו אותו <a href="../index.html">לאפליקציה</a>.</p>
<p><a href="vs/index.html">⚖️ רשת מול רשת: השוואה ישירה בין שתי רשתות</a></p>
${chainDealPages.length ? `<p>🏷️ מבצעים לפי רשת: ${chainDealPages.map((x) => `<a href="deals/${x.slug}.html">מבצעי ${esc(x.name)}</a>`).join(" · ")}</p>` : ""}
<p><a href="index.html">לבחירת עיר: הסניף הכי זול באזור שלכם</a></p>
${faqHtml([["איזו רשת סופר הכי זולה בישראל?", groceries[0] ? `${chainName(groceries[0].c)} (${pct(groceries[0].r)}), ואחריה ${groceries.slice(1, 3).map((x) => chainName(x.c)).join(" ו")}, לפי המחירים הרשמיים היום.` : "הדירוג בעמוד מתעדכן כמה פעמים ביום."], ["איזו רשת פארם הכי זולה?", pharms[0] ? `${chainName(pharms[0].c)} (${pct(pharms[0].r)}) במוצרי טיפוח, ניקיון ותינוקות.` : "ראו דירוג הפארם בעמוד."]])}`,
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
        title: `הסופר הכי זול ב${city}: השוואת מחירים בין ${list.length} סניפים · זול בסל`,
        desc: `${top ? `הסניף הזול ביותר ב${city}: ${storeLabel(top.s)}. ` : ""}השוואת מחירים בין ${list.length} סניפים של ${chainsHere.length} רשתות ב${city}, ומבצעים באזור.`,
        crumbs: [[city, null]],
        ld: faqLd([[`איזה סופר הכי זול ב${city}?`, top ? `לפי מדד המחירים שלנו, ${storeLabel(top.s)} הוא הסניף הזול ביותר ב${city} (${pct(top.r)}).` : `ב${city} יש ${list.length} סניפים של ${chainsHere.length} רשתות.`], [`כמה סופרים יש ב${city}?`, `${list.length} סניפים של ${chainsHere.length} רשתות: ${chainsHere.join(", ")}.`]]),
        body: `<section class="dl-top">
<div class="dl-float" aria-hidden="true"><img src="../../cats-photo/cart.svg" alt="" width="110" height="110"><img src="../../cats-photo/5.svg" alt="" width="110" height="110"><img src="../../cats-photo/11.svg" alt="" width="110" height="110"><img src="../../cats-photo/7.svg" alt="" width="110" height="110"></div>
<span class="dl-live"><i></i>${list.length} סניפים · ${chainsHere.length} רשתות</span>
<h1>הסופר הכי <span>זול</span> ב${esc(city)}</h1>
</section>
<p>ב${esc(city)} יש ${list.length} סניפים של ${chainsHere.length} רשתות: ${esc(chainsHere.join(", "))}.${top ? ` לפי מדד המחירים שלנו, הסניף הזול ביותר הוא <b>${esc(storeLabel(top.s))}</b> (${pct(top.r)}).` : ""}</p>
${ranked.length ? `<h2>הסניפים מהזול ליקר</h2>
<div class="bk-rank">${ranked.map((x, k) => `<div class="bk-row${k === 0 ? " first" : ""}"><span class="bk-place">${["🥇", "🥈", "🥉"][k] || k + 1}</span><div class="bk-main"><b>${esc(storeLabel(x.s))}</b><span class="bk-sub">${esc(addr(x.s.address))}</span></div><div class="bk-price"><strong class="${x.r < 1 ? "down" : "up"}">${pct(x.r)}</strong><small>לעומת המקובל</small></div></div>`).join("")}</div>
<p class="muted">המדד משווה את המחירים הרגילים של המוצרים הנפוצים ביותר למחיר המקובל בארץ (<a href="../chains.html">איך זה מחושב</a>).</p>` : ""}
${rest.length ? `<h2>${ranked.length ? "סניפים נוספים" : "הסניפים בעיר"}</h2><ul class="list">${rest.map((s) => `<li>${esc(storeLabel(s))} <span>${esc(addr(s.address))}</span></li>`).join("")}</ul>` : ""}
${dl.length ? `<h2>מבצעים חזקים ב${esc(city)}</h2><ul class="list">${dl.map((d) => { const pr = dealProducts[d[0]], st = storeById.get(d[1]); return pr ? `<li>${hasPage.has(String(d[0])) ? `<a href="../p/${d[0]}.html">${esc(pr[0])}</a>` : esc(pr[0])} <span>${nis(d[3])} במקום ${nis(d[2])}${d[4] > 1 ? ` (בקניית ${d[4]})` : ""}${d[5] ? " · למועדון" : ""} · ${esc(st ? storeLabel(st) : "")}</span></li>` : ""; }).join("")}</ul>` : ""}
<a class="btn" href="../../index.html">השוואת הסל שלי בסניפים ב${esc(city)} ←</a>`,
      });
    }

    // ---------- מבצעי היום (כל הארץ) ----------
    const prodLink = (bc, name, depth) => hasPage.has(String(bc)) ? `<a href="${"../".repeat(depth - 1)}p/${bc}.html">${esc(name)}</a>` : `<a href="${"../".repeat(depth)}index.html#/p/${bc}">${esc(name)}</a>`;
    const dealCard = (d, depth) => {
      const pr = dealProducts[d[0]], st = storeById.get(d[1]);
      if (!pr) return "";
      const off = Math.round((1 - d[3] / d[2]) * 100), img = imgOf.get(String(d[0]));
      const href = hasPage.has(String(d[0])) ? `${"../".repeat(depth - 1)}p/${d[0]}.html` : `${"../".repeat(depth)}index.html#/p/${d[0]}`;
      const where = d[8] > 1 && st ? `${esc(chainName(chainOf.get(st.sid)))}, ב-${d[8]} סניפים` : `${esc(st ? storeLabel(st) : "")}${st?.city ? `, ${esc(st.city)}` : ""}`;
      const terms = [d[4] > 1 ? `בקניית ${d[4]} יחידות` : "ליחידה", d[5] ? "לחברי מועדון" : "", d[7] ? esc(d[7]) : "", d[6] ? `עד ${esc(d[6])}` : ""].filter(Boolean).join(" · ");
      return `<a class="dl-card" href="${esc(href)}"><span class="dl-img">${img ? `<img src="${esc(img)}" alt="" width="320" height="240" loading="lazy" onerror="this.onerror=null;this.src='${"../".repeat(depth)}${photoFor(pr[0])}'">` : `<img src="${"../".repeat(depth)}${photoFor(pr[0])}" alt="" width="320" height="240" loading="lazy">`}<span class="dl-pct">-${off}%</span></span><span class="dl-body"><b>${esc(pr[0])}</b><span class="dl-price"><strong>${nis(d[3])}</strong> <s>${nis(d[2])}</s> <span class="dl-save">חוסכים ${nis(d[2] - d[3])}</span></span><span class="dl-where">${where}</span><span class="dl-terms">${terms}</span></span></a>`;
    };
    const national = (deals?.["*"] || []);
    const openDeals = national.filter((d) => !d[5] && !d[7]);
    page("prices/deals.html", {
      depth: 1,
      title: "מבצעי סופר היום: ההנחות הכי גדולות, בלי מועדון · זול בסל",
      desc: `המבצעים עם ההנחה הגדולה ביותר היום בכל רשתות המזון והפארם בישראל${openDeals[0] ? `, למשל ${dealProducts[openDeals[0][0]]?.[0] || ""} ב-${nis(openDeals[0][3])}` : ""}. מתעדכן כמה פעמים ביום.`,
      crumbs: [["מבצעי היום", null]],
      ld: faqLd([["מה המבצעים הכי שווים בסופר היום?", openDeals[0] ? `למשל ${dealProducts[openDeals[0][0]]?.[0] || ""} ב-${nis(openDeals[0][3])} במקום ${nis(openDeals[0][2])}. הרשימה המלאה בעמוד, מתעדכנת כמה פעמים ביום.` : "הרשימה בעמוד מתעדכנת כמה פעמים ביום."], ["המבצעים פתוחים לכולם?", "בראש העמוד רק מבצעים שפתוחים לכולם. מבצעי מועדון או תנאי קנייה מופרדים ומסומנים."]]),
      body: `<section class="dl-top">
<div class="dl-float" aria-hidden="true"><img src="../cats-photo/cart.svg" alt="" width="110" height="110"><img src="../cats-photo/10.svg" alt="" width="110" height="110"><img src="../cats-photo/7.svg" alt="" width="110" height="110"><img src="../cats-photo/5.svg" alt="" width="110" height="110"></div>
<span class="dl-live"><i></i>מתעדכן כמה פעמים ביום</span>
<h1>המבצעים הכי <span>חזקים</span> היום</h1>
<p>הרשימה מתעדכנת אוטומטית כמה פעמים ביום, מתוך כל המבצעים שהרשתות מפרסמות. רק מבצעים של 15% הנחה ומעלה, עם עדיפות למבצעים שתקפים בהרבה סניפים.</p>
<p class="dl-cta"><a class="btn dl-go" href="../index.html#/deals?mode=swipe">🃏 למציאות באזור שלי</a></p>
</section>
<h2 class="dl-h">פתוחים לכולם</h2><div class="dl-grid">${openDeals.slice(0, 40).map((d) => dealCard(d, 1)).join("")}</div>
${national.length > openDeals.length ? `<h2 class="dl-h">למועדון לקוחות או בתנאי קנייה</h2><div class="dl-grid">${national.filter((d) => d[5] || d[7]).slice(0, 25).map((d) => dealCard(d, 1)).join("")}</div>` : ""}
<p>📣 רוצים לקבל את המבצעים האלה כל בוקר? <a href="https://t.me/salchacham" target="_blank" rel="noopener">הצטרפו לערוץ הטלגרם</a> (הודעה אחת ביום).</p>
<p>מבצעים לפי עיר: בחרו את העיר שלכם <a href="index.html#cities">ברשימת הערים</a>, או <a href="../index.html#/deals">פתחו את המבצעים באזור שלכם באפליקציה</a>.</p>
${chainDealPages.length ? `<h2 class="dl-h">מבצעים לפי רשת</h2><ul class="tiles">${chainDealPages.map((x) => `<li><a href="deals/${x.slug}.html">מבצעי ${esc(x.name)} השבוע <span>${x.deals.length} מבצעים חזקים</span></a></li>`).join("")}</ul>` : ""}`,
    });

    // ---------- דף מבצעים לכל רשת כשירה ----------
    // כל המבצעים מוצגים ככרטיסים (הרשימה כבר מוגבלת ל-60 בבנייה), כדי שהמספר בכותרת וב-FAQ
    // יהיה בדיוק מספר הכרטיסים בעמוד — לא "60 מבצעים" מעל 40 כרטיסים
    if (chainDealPages.length) mkdirSync(join(dir, "deals"), { recursive: true });
    for (const x of chainDealPages) {
      const open = x.deals.filter((d) => !d[5] && !d[7]), club = x.deals.filter((d) => d[5] || d[7]);
      const top = (open[0] || x.deals[0]);
      page(`prices/deals/${x.slug}.html`, {
        depth: 2,
        title: `מבצעי ${x.name} השבוע: ${x.deals.length} מבצעים חזקים היום · זול בסל`,
        desc: `המבצעים החזקים ב${x.name} היום, מהקבצים הרשמיים שהרשת מפרסמת${top ? `, למשל ${dealProducts[top[0]][0]} ב-${nis(top[3])} במקום ${nis(top[2])}` : ""}. ${open.length} פתוחים לכולם, מתעדכן כמה פעמים ביום.`,
        crumbs: [["מבצעי היום", "../deals.html"], [`מבצעי ${x.name}`, null]],
        ld: faqLd([[`מה המבצעים החזקים ב${x.name} השבוע?`, top ? `למשל ${dealProducts[top[0]][0]} ב-${nis(top[3])} במקום ${nis(top[2])}. בעמוד ${x.deals.length} מבצעים חזקים של ${x.name}, מתעדכנים כמה פעמים ביום.` : `בעמוד ${x.deals.length} מבצעים חזקים של ${x.name}.`], [`המבצעים ב${x.name} פתוחים לכולם?`, `${open.length} מהמבצעים בעמוד פתוחים לכולם. מבצעי מועדון או תנאי קנייה מופרדים ומסומנים.`]]),
        body: `<section class="dl-top">
<div class="dl-float" aria-hidden="true"><img src="../../cats-photo/cart.svg" alt="" width="110" height="110"><img src="../../cats-photo/10.svg" alt="" width="110" height="110"><img src="../../cats-photo/7.svg" alt="" width="110" height="110"><img src="../../cats-photo/5.svg" alt="" width="110" height="110"></div>
<span class="dl-live"><i></i>מתעדכן כמה פעמים ביום</span>
<h1>מבצעי <span>${esc(x.name)}</span> השבוע</h1>
<p>${x.deals.length} המבצעים החזקים ב${esc(x.name)} היום (הנחה של 15% ומעלה), מתוך הקבצים הרשמיים שהרשת מפרסמת. ${open.length} מהם פתוחים לכולם${club.length ? `, ו-${club.length} למועדון או בתנאי קנייה` : ""}.</p>
<p class="dl-cta"><a class="btn dl-go" href="../../index.html#/deals?mode=swipe">🃏 למציאות באזור שלי</a></p>
</section>
${open.length ? `<h2 class="dl-h">פתוחים לכולם</h2><div class="dl-grid">${open.map((d) => dealCard(d, 2)).join("")}</div>` : ""}
${club.length ? `<h2 class="dl-h">למועדון לקוחות או בתנאי קנייה</h2><div class="dl-grid">${club.map((d) => dealCard(d, 2)).join("")}</div>` : ""}
<p>לפני קנייה גדולה כדאי לבדוק אם הסל כולו זול ב${esc(x.name)}: <a href="../chains.html">דירוג הרשתות</a> ו<a href="../vs/index.html">רשת מול רשת</a>. מבצע חזק על מוצר אחד לא אומר שהסל זול.</p>
<h2 class="dl-h">מבצעים ברשתות נוספות</h2>
<ul class="tiles">${chainDealPages.filter((y) => y.slug !== x.slug).map((y) => `<li><a href="${y.slug}.html">מבצעי ${esc(y.name)} השבוע</a></li>`).join("")}<li><a href="../deals.html">כל מבצעי היום בכל הרשתות</a></li></ul>`,
      });
    }

    // ---------- סלים: סל בסיסי ולחגים, מה העלות בכל רשת ----------
    // כל פריט = ביטוי לתחילת שם המוצר; נבחר המוצר הנפוץ ביותר שמתאים (שנמכר ב-8 רשתות לפחות)
    const BASKET_CHAINS = 12;
    const BASKETS = [
      ["basic", "סל בסיסי", "🛒", "מוצרי יסוד שכמעט כל משפחה קונה", ["^חלב (טרי )?3%", "^לחם (אחיד|לבן|פרוס|קל|מלא)", "^קוטג", "^גבינה לבנה", "^(גבינה צהובה|עמק)", "^שמן קנולה", "^סוכר (לבן|קריסטל)", "^קמח (לבן|חיטה|רב תכליתי)", "^אורז", "^(ספגטי|פסטה)", "^קפה נמס", "^נייר טואלט", "^טחינה", "^חומוס", "^במבה (קלאסי|אסם)", "^טונה (בשמן|בהירה|לבנה|במים)", "^שוקו(?!לד)", "^יוגורט (טבעי|ביו|[0-9])", "^חמאה", "^מים מינרליים"]],
      ["breakfast", "סל ארוחת בוקר", "🍳", "מה שצריך לארוחת בוקר ישראלית", ["^ביצים", "^לחם (אחיד|לבן|פרוס|קל|מלא)", "^גבינה לבנה", "^קוטג", "^(גבינה צהובה|עמק)", "^חמאה", "^(ריבה|ריבת)", "^חלב (טרי )?3%", "^קפה", "^(יוגורט|דנונה)", "^(טונה)"]],
      ["movie", "סל לערב סרט", "🍿", "נשנושים ושתייה לערב מול הטלוויזיה", ["^במבה", "^ביסלי", "^(תפוצ'יפס|צ'יפס)", "^פופקורן", "^(בייגלה|בייגלך)", "^(קוקה קולה|קולה)", "^(ספרייט|פאנטה|שוופס)", "^שוקולד", "^(גלידה|ארטיק)", "^(קליק|כיפלי|מקופלת|פסק זמן)"]],
      ["cleaning", "סל ניקיון לבית", "🧽", "מוצרי ניקיון ונייר שנגמרים כל הזמן", ["^נייר טואלט", "^(מגבות נייר|מגבת נייר)", "^(נוזל כלים|סבון כלים)", "^(אבקת כביסה|ג'ל כביסה|נוזל כביסה)", "^(מרכך כביסה)", "^(אקונומיקה)", "^(שקיות אשפה|שקית אשפה)", "^(ספוג|ספוגים)", "^(מנקה|נוזל ניקוי)", "^(טבליות למדיח|קפסולות למדיח)"]],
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
      const bkPhoto = { basic: "cart", breakfast: "7", movie: "10", cleaning: "2", shabbat: "11", "rosh-hashana": "4", pesach: "4", chanuka: "10", baby: "0" }[id] || "cart";
      page(`prices/basket/${id}.html`, {
        depth: 2,
        title: `${title}: כמה הוא עולה בכל רשת? · זול בסל`,
        desc: best ? `${title} (${items.length} מוצרים) עולה ${nis(best.sum)} ב${chainName(best.c)} לעומת ${nis(worst.sum)} ב${chainName(worst.c)}. השוואה מעודכנת בין ${totals.length} רשתות.` : `${title}: השוואת מחירים בין הרשתות.`,
        crumbs: [[title, null]],
        body: `<section class="dl-top">
<div class="dl-float" aria-hidden="true"><img src="../../cats-photo/${bkPhoto}.svg" alt="" width="110" height="110"><img src="../../cats-photo/cart.svg" alt="" width="110" height="110"><img src="../../cats-photo/5.svg" alt="" width="110" height="110"><img src="../../cats-photo/7.svg" alt="" width="110" height="110"></div>
<span class="dl-live"><i></i>${items.length} מוצרים · מתעדכן כמה פעמים ביום</span>
<h1>${esc(title)}: כמה הוא עולה <span>בכל רשת?</span></h1>
<p>${esc(about)}.</p>
${best ? `<div class="bk-stats">
<div class="bk-stat best"><strong>${nis(best.sum)}</strong><small>הכי זול · ${esc(chainName(best.c))}</small></div>
<div class="bk-stat diff"><strong>${nis(worst.sum - best.sum)}</strong><small>הפרש · ${Math.round((1 - best.sum / worst.sum) * 100)}%</small></div>
<div class="bk-stat worst"><strong>${nis(worst.sum)}</strong><small>הכי יקר · ${esc(chainName(worst.c))}</small></div>
</div>` : `<p>חלק מהמוצרים בסל לא נמכרים כרגע בכל הרשתות; הדף יתעדכן כשהם יחזרו למדפים.</p>`}
<p class="dl-cta"><a class="btn dl-go" href="../../index.html${items.length ? `#/basket?l=${items.map((q) => `${q.bc}*1`).join(",")}` : ""}">🛒 לפתוח את הסל באפליקציה</a></p>
</section>
${totals.length ? `<h2 class="dl-h">העלות בכל רשת</h2>
<div class="bk-rank">${totals.map((x, k) => `<div class="bk-row${k === 0 ? " first" : ""}"><span class="bk-place">${["🥇", "🥈", "🥉"][k] || k + 1}</span><div class="bk-main"><b>${esc(chainName(x.c))}</b><span class="bk-bar"><i style="width:${Math.max(8, Math.round(x.sum / worst.sum * 100))}%"></i></span><span class="bk-sub">בסניף הזול ביותר ברשת: ${nis(x.cheap)}</span></div><div class="bk-price"><strong>${nis(x.sum)}</strong><small${x.sum - best.sum >= 0.005 ? ` class="up"` : ""}>${x.sum - best.sum >= 0.005 ? `+${nis(x.sum - best.sum)} מהזול` : "הכי זול"}</small></div></div>`).join("")}</div>
<p class="muted">המחיר הוא המחיר הנפוץ ברשת (האמצעי בין הסניפים). מבצעים לא נכללים.</p>` : ""}
${items.length ? `<h2 class="dl-h">מה בסל</h2><div class="wk-grid">${items.map((q) => `<article class="wk-card"><img class="wk-img${q.img ? "" : " gen"}" src="${q.img ? esc(q.img) : `../../${photoFor(q.name, q.cat)}`}" alt="" width="120" height="120" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src=this.dataset.ph;this.classList.add('gen')" data-ph="../../${photoFor(q.name, q.cat)}"><div class="wk-txt"><b class="wk-name"><a href="../p/${q.bc}.html">${esc(q.name)}</a></b><span class="wk-prices">מ-<b>${nis(q.chains[0].low)}</b> · ${esc(chainName(q.chains[0].c))}</span></div></article>`).join("")}</div>` : ""}
<p class="dl-cta" style="text-align:center"><a class="btn dl-go" href="../../index.html${items.length ? `#/basket?l=${items.map((q) => `${q.bc}*1`).join(",")}` : ""}">השוואת הסל הזה בסניפים באזור שלי ←</a></p>
<h2 class="dl-h">סלים נוספים</h2>
<ul class="tiles">${BASKETS.filter((b) => b[0] !== id).map((b) => `<li><a href="${b[0]}.html"><img class="tl-img" src="../../cats-photo/${{ basic: "cart", breakfast: "7", movie: "10", cleaning: "2", shabbat: "11", "rosh-hashana": "4", pesach: "4", chanuka: "10", baby: "0" }[b[0]] || "cart"}.svg" alt="" loading="lazy">${esc(b[1])}</a></li>`).join("")}</ul>`,
      });
    }

    // ---------- נתונים לדף הבית באפליקציה: סלים מוכנים ומחירים מהמדף ----------
    const perCat = new Map(); // עד 2 מוצרים מכל קטגוריה, כדי שהמדף יהיה מגוון
    const shelf = chosen.filter((p) => p.img && p.cat !== 4 && p.chains.length >= 10 && p.name.length <= 40 && !/סיגר|טבק|פיקוח/.test(p.name))
      .sort((a, b) => b.n - a.n).filter((p) => { const k = perCat.get(p.cat) || 0; perCat.set(p.cat, k + 1); return p.cat > 1 && k < 2; }).slice(0, 14)
      .map((p) => ({ bc: p.bc, name: p.name, img: p.img, low: p.chains[0].low, c: chainName(p.chains[0].c) }));
    writeFileSync(join(OUT, "data", "home.json"), JSON.stringify({
      baskets: basketInfo.filter((b) => b.items.length >= 8).map((b) => ({ id: b.id, title: b.title, icon: b.icon, n: b.items.length, from: b.totals[0]?.sum ?? null, l: b.items.map((q) => q.bc) })),
      shelf,
    }));

    // ---------- מדד זול בסל: דוח חודשי (נשמר בכל חודש, כך שאפשר להשוות לחודש הקודם) ----------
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
        title: `מדד זול בסל ל${monthName(m)}: איזו רשת הכי זולה, ומה התייקר · זול בסל`,
        desc: `${cheapest ? `הרשת הזולה ביותר ב${monthName(m)}: ${cheapest[0]}. ` : ""}${b0 ? `סל בסיסי עולה מ-${nis(b0[1])} ועד ${nis(b1[1])}. ` : ""}המוצרים שהתייקרו והוזלו, והערים הזולות ביותר.`,
        crumbs: [["מדד זול בסל", m === month ? null : `${up}report.html`], ...(m === month ? [] : [[monthName(m), null]])],
        body: `<section class="wk-top"><div class="wk-float" aria-hidden="true"><img src="${up}../cats-photo/cart.svg" alt="" width="110" height="110"><img src="${up}../cats-photo/12.svg" alt="" width="110" height="110"><img src="${up}../cats-photo/5.svg" alt="" width="110" height="110"><img src="${up}../cats-photo/11.svg" alt="" width="110" height="110"></div>
<span class="wk-live"><i></i>מדד חודשי · מהמחירים הרשמיים</span>
<h1>מדד זול בסל: <span>${monthName(m)}</span></h1>
<p>${m === month ? "הדוח של החודש הנוכחי מתעדכן אוטומטית עם כל עדכון מחירים, וננעל בסוף החודש." : "הדוח כפי שהיה בסוף החודש."} הכול מחושב מהמחירים הרשמיים שהרשתות מפרסמות, בלי מבצעים.</p></section>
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
    const bestList = best.write(OUT, { page, esc, nis, chainName, link: (bc, name) => prodLink(bc, name, 2) });
    const recipeList = recipes.write(OUT, { page, esc, nis, link: (bc, name) => prodLink(bc, name, 2) });
    if (week) writeWeek({ page, esc, nis, chainNames, week, site: SITE, products: new Map(chosen.map((p) => [p.bc, p])), link: (bc, name) => prodLink(bc, name, 1) });
    const gameOn = writeGame(OUT, { page, FILE: gameFile, cands: chosen, version });

    const versus = writeVersus(OUT, { page, esc, nis, chainName, products: chosen, link: (bc, name) => prodLink(bc, name, 2), cities: cityList, storeIdx, chainOf, cityCode, staples: BASKETS[0][4] });

    // ---------- אודות וצור קשר ----------
    page("about.html", {
      depth: 0, root: true, title: "מי אנחנו ואיך זול בסל עובד (סרטון)", crumbs: [["מי אנחנו", null]],
      ld: { "@context": "https://schema.org", "@type": "VideoObject", name: "זול בסל: איך משלמים פחות בסופר", description: "סרטון הסבר: אותו סל בדיוק יכול לעלות עשרות שקלים פחות בסופר אחר. כך בוחרים אזור, בונים סל, משווים סניפים, סורקים קבלה ועוקבים אחרי מבצעים ומחירים.", thumbnailUrl: `${SITE}about.jpg`, contentUrl: `${SITE}about.mp4`, uploadDate: "2026-12-31T23:57:00+02:00", duration: "PT1M47S", inLanguage: "he" },
      desc: "זול בסל הוא שירות חינמי להשוואת מחירים בסופר ובפארם, מתוך הקבצים הרשמיים שהרשתות מפרסמות לפי חוק.",
      body: `<section class="dl-top"><div class="dl-float" aria-hidden="true"><img src="cats-photo/cart.svg" alt="" width="110" height="110"><img src="cats-photo/5.svg" alt="" width="110" height="110"><img src="cats-photo/11.svg" alt="" width="110" height="110"><img src="cats-photo/7.svg" alt="" width="110" height="110"></div><span class="dl-live"><i></i>חינמי · בלי הרשמה</span><h1>מי <span>אנחנו</span></h1><p>אותו סל בדיוק יכול לעלות עשרות שקלים פחות בסופר אחר. אנחנו מראים איפה.</p><p class="dl-cta"><a class="btn dl-go" href="index.html">להתחיל לחסוך ←</a></p></section>
<video controls playsinline preload="none" poster="about.jpg" width="1080" height="1350" style="display:block;width:100%;max-width:520px;height:auto;margin:16px auto;border-radius:24px" aria-label="סרטון: איך זול בסל עובד"><source src="about.mp4" type="video/mp4"></video>
<h2>הסיפור שלנו</h2>
<p>כולם מכירים את זה: נכנסים לסופר רק בשביל חלב ולחם, ויוצאים עם חשבונית באורך של מגילת אסתר. ואז מגלים שבסופר שממול, אותו סל בדיוק עולה פחות.</p>
<p>המחירים עולים, המשכורת לא ממהרת לשום מקום, ולאף אחד אין כוח לעבור בין סופרים ולהשוות. בשביל זה הקמנו את זול בסל. את יוקר המחיה לא נפתור לבד, אבל לדעת איפה הסל שלכם עולה פחות? את זה אפשר, ובכמה שניות.</p>
<h2>איך משתמשים</h2>
<ol><li><b>בוחרים עיר</b>, כדי לראות סופרים שקרובים אליכם.</li><li><b>בונים סל:</b> מחפשים מוצרים או סורקים ברקוד, ולוחצים על ＋.</li><li><b>משווים:</b> פותחים את הסל ולוחצים על "🏆 איפה הכי זול לקנות את הסל?".</li><li><b>בסופר:</b> פותחים "🛒 מצב קנייה" ומסמנים מה כבר בעגלה.</li></ol>
<a class="btn" href="index.html">להתחיל לחסוך ←</a>
<h2>מה זה זול בסל</h2>
<p>זול בסל הוא שירות חינמי שעוזר לשלם פחות בסופר. מחפשים מוצר או בונים סל, ורואים איפה הוא הכי זול באזור שלכם. אין צורך בהרשמה.</p>
<h2>מאיפה המחירים</h2><p>לפי חוק המזון (שקיפות מחירים), הרשתות הגדולות חייבות לפרסם את המחירים והמבצעים של כל סניף. אנחנו אוספים את הקבצים הרשמיים האלה מ-${chainNames.length} רשתות, כמה פעמים ביום, ומציגים אותם במקום אחד. הנתונים של סופר פארם מגיעים מהמאגר הפתוח של <a href="https://github.com/OpenIsraeliSupermarkets" target="_blank" rel="noopener">OpenIsraeliSupermarkets</a>, ברישיון <a href="https://creativecommons.org/licenses/by-nc-sa/3.0/igo/" target="_blank" rel="noopener">CC BY-NC-SA 3.0 IGO</a>.</p>
<h2>איך מחושב הדירוג</h2><ul><li>דירוג הרשתות מחושב רק מהמחירים. <a href="prices/chains.html">כך זה מחושב</a>.</li><li>מבצע למועדון או מבצע בתנאי קנייה מסומן בנפרד מהמבצעים שפתוחים לכולם.</li><li>רשתות פארם מדורגות בנפרד מסופרמרקטים.</li></ul>
<h2>מה כדאי לדעת</h2><p>המחיר הקובע הוא המחיר בקופה. לפעמים יש בקבצים של הרשתות טעויות או עיכוב, ולכן כדאי לבדוק את המחיר על המדף. מצאתם טעות? <a href="contact.html">ספרו לנו</a>.</p>
<h2>פרטיות</h2><p>איזה מידע נשמר ואיפה? הכול כתוב ב<a href="index.html#/privacy">מדיניות הפרטיות</a>.</p>
<a class="btn" href="index.html">להתחיל לחסוך ←</a>`,
    });
    const FAQ = [
      ["מאיפה מגיעים המחירים?", "לפי חוק המזון (שקיפות מחירים), רשתות השיווק הגדולות חייבות לפרסם את המחירים והמבצעים של כל סניף. אנחנו אוספים את הקבצים הרשמיים האלה כמה פעמים ביום, מעשרות רשתות. הנתונים של סופר פארם מגיעים פעם ביום מהמאגר הפתוח של OpenIsraeliSupermarkets (רישיון CC BY-NC-SA 3.0 IGO)."],
      ["כמה זה עולה?", "כלום. האתר חינמי, בלי הרשמה ובלי להוריד אפליקציה."],
      ["כמה מעודכנים המחירים?", "האתר מתעדכן בערך כל חצי שעה. בדף \"מצב הרשתות\" אפשר לראות מתי כל רשת עדכנה לאחרונה."],
      ["האם המחיר באתר הוא בדיוק המחיר בקופה?", "ברוב המקרים כן, אבל המחיר הקובע הוא המחיר בקופה. לפעמים יש בקבצים של הרשתות טעויות או עיכוב, ולכן כדאי לבדוק את המחיר בסניף."],
      ["למה המחיר באילת שונה?", "באילת אין מע\"מ, ולכן הרבה מוצרים זולים בה בערך ב-15%. כדי לא להטעות, כשמשווים את כל הארץ הסניפים באילת לא נכללים. מי שבוחר את העיר אילת רואה את המחירים שבה."],
      ["מבצעים נכללים בהשוואה?", "כן. מבצע שפתוח לכולם נכלל במחיר. מבצע לחברי מועדון או מבצע עם תנאים (למשל קנייה מעל סכום מסוים) מוצג בנפרד, ואפשר לסמן אילו מועדונים יש לכם."],
      ["איך משווים סל שלם?", "מוסיפים מוצרים לסל (בחיפוש, בסריקת ברקוד, בקול או מקבלה), ולוחצים על \"איפה הכי זול לקנות את הסל\". האתר מדרג את הסניפים באזור שלכם לפי המחיר של כל הסל."],
      ["צריך לתת גישה למיקום?", "לא. אפשר פשוט לבחור עיר. אם תאשרו מיקום, הוא משמש רק כדי למצוא סניפים קרובים, ונשאר במכשיר שלכם."],
      ["איפה נשמר הסל שלי?", "רק במכשיר שלכם. אין חשבון ואין שרת ששומר את הרשימות שלכם."],
      ["למה מוצר מסוים לא מופיע?", "מוצרים מופיעים רק אם רשת כלשהי מדווחת עליהם. מוצרים שקילים, מוצרים של מותג פרטי ומוצרים חדשים מופיעים לפעמים בשם אחר. נסו לחפש לפי ברקוד."],
      ["אפשר להתקין כאפליקציה?", "כן. בטלפון לוחצים על \"התקנה\" בראש האתר (או \"הוספה למסך הבית\" בתפריט הדפדפן), והאתר נפתח כמו אפליקציה."],
      ["מצאתי מחיר שגוי. מה עושים?", "ספרו לנו בדף צור קשר: שם המוצר או הברקוד, הרשת, הסניף והמחיר שראיתם."],
    ];
    page("faq.html", {
      depth: 0, root: true, title: "שאלות נפוצות · זול בסל", crumbs: [["שאלות נפוצות", null]],
      desc: "מאיפה המחירים, כמה הם מעודכנים, האם מבצעים נכללים ואיך משווים סל שלם. כל התשובות על זול בסל.",
      ld: { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
      body: `<h1>שאלות נפוצות</h1>
${FAQ.map(([q, a]) => `<details class="faq"><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("\n")}
<p>לא מצאתם תשובה? <a href="contact.html">צרו קשר</a>.</p>
<a class="btn" href="index.html">להשוואת הסל שלי ←</a>`,
    });
    // אין לנו שרת שמקבל טפסים: הטופס פותח מייל מוכן ל-info@zolbasal.com בתוכנת המייל של הגולש, ושום פרט לא נשמר באתר
    const TOPICS = [
      ["price", "🏷️", "מחיר שגוי", "ציינו את שם המוצר או הברקוד, הרשת והסניף, והמחיר שראיתם על המדף או בקופה."],
      ["store", "📍", "סניף חסר או כתובת שגויה", "איזה סניף, באיזו עיר, ומה צריך לתקן: שם, כתובת או שעות."],
      ["bug", "🐞", "תקלה באתר או באפליקציה", "מה ניסיתם לעשות, מה קרה בפועל, ובאיזה מכשיר ודפדפן."],
      ["idea", "💡", "רעיון לשיפור", "מה היה עוזר לכם לחסוך יותר? כל רעיון נקרא."],
      ["biz", "🤝", "פרסום ושיתופי פעולה", "ספרו בקצרה על העסק ומה אתם מציעים."],
    ];
    page("contact.html", {
      depth: 0, root: true, title: "יצירת קשר ותמיכה · זול בסל", crumbs: [["יצירת קשר ותמיכה", null]],
      desc: "מצאתם מחיר שגוי, סניף חסר, תקלה או רעיון לשיפור? כך פונים לצוות זול בסל, ומקבלים תשובה במייל.",
      body: `<h1 class="ct-h">יצירת קשר ותמיכה</h1>
<p class="ct-sub">מצאתם מחיר שגוי, סניף חסר או תקלה? כל פנייה נקראת, ותיקוני מחירים נבדקים מול הקבצים של הרשת.</p>
<div class="ct">
<form class="ct-form" id="ctForm">
<h2>איך אפשר לעזור?</h2>
<label for="ctTopic">נושא הפנייה</label>
<select id="ctTopic">${TOPICS.map(([v, ic, t]) => `<option value="${v}">${ic} ${esc(t)}</option>`).join("")}</select>
<label for="ctName">שם <small>(רשות)</small></label>
<input id="ctName" autocomplete="name">
<label for="ctMsg">פרטי הפנייה</label>
<textarea id="ctMsg" rows="6" required placeholder="${esc(TOPICS[0][3])}"></textarea>
<p class="ct-note">הכפתור פותח את תוכנת המייל שלכם עם הפנייה מוכנה, ואתם שולחים. האתר לא שומר שום פרט. אל תשלחו סיסמאות או פרטי תשלום.</p>
<button class="btn ct-go" type="submit">פתיחת מייל מוכן לשליחה ←</button>
<p class="ct-alt">אפשר גם לכתוב ישירות אל <a href="mailto:info@zolbasal.com" dir="ltr">info@zolbasal.com</a> <button type="button" class="ct-copy" id="ctCopy">העתקה</button></p>
</form>
<aside class="ct-side">
<h2>במה אנחנו עוזרים</h2>
<p>בחרו נושא, והטופס יתמלא בשבילכם.</p>
${TOPICS.slice(0, 4).map(([v, ic, t, hint]) => `<button type="button" class="ct-card" data-topic="${v}"><b><span aria-hidden="true">${ic}</span> ${esc(t)} ←</b><small>${esc(hint)}</small></button>`).join("")}
<div class="ct-links">
<a href="faq.html">❓ שאלות נפוצות</a>
<a href="https://t.me/salchacham" target="_blank" rel="noopener">📣 ערוץ המבצעים בטלגרם</a>
<a href="https://t.me/SalChachamBot" target="_blank" rel="noopener">🔔 התראות מחיר בטלגרם</a>
</div>
</aside>
</div>
<script>(()=>{const T=${JSON.stringify(Object.fromEntries(TOPICS.map(([v, , t, h]) => [v, [t, h]])))},$=(i)=>document.getElementById(i),topic=$("ctTopic"),msg=$("ctMsg");
const pick=(v)=>{topic.value=v;msg.placeholder=T[v][1]};topic.onchange=()=>pick(topic.value);
document.querySelectorAll(".ct-card").forEach((b)=>b.onclick=()=>{pick(b.dataset.topic);msg.focus()});
$("ctForm").onsubmit=(e)=>{e.preventDefault();const n=$("ctName").value.trim(),s="זול בסל: "+T[topic.value][0];
location.href="mailto:info@zolbasal.com?subject="+encodeURIComponent(s)+"&body="+encodeURIComponent(msg.value+(n?"\\n\\n"+n:""))};
$("ctCopy").onclick=(e)=>{navigator.clipboard?.writeText("info@zolbasal.com").then(()=>{e.target.textContent="הועתק ✓"})}})()</script>`,
    });


    // ---------- עמודי נושא: איפה הכי זול לקנות X (כמו אצל המתחרים המדורגים) ----------
    mkdirSync(join(dir, "topic"), { recursive: true });
    const SEO_TOPICS = [
      ["diapers", "חיתולים", /חיתול|האגיס|פמפרס|טיטולים/],
      ["formula", "מטרנה ותרכובות מזון לתינוקות", /מטרנה|סימילאק|נוטרילון/],
      ["coffee", "קפה נמס", /קפה נמס|נס קפה|טסטר/],
      ["olive-oil", "שמן זית", /שמן זית/],
      ["laundry", "אבקת וג'ל כביסה", /אבקת כביסה|ג'ל כביסה|נוזל כביסה|קפסולות כביסה/],
      ["shampoo", "שמפו", /שמפו/],
      ["toothpaste", "משחת שיניים", /משחת שיניים/],
      ["cereal", "דגני בוקר", /דגני בוקר|קורנפלקס|גרנולה/],
      ["wipes", "מגבונים", /מגבונים/],
      ["deodorant", "דאודורנט", /דאודורנט|דאו /],
      ["pharm", "מוצרי פארם", /סבון|שמפו|משחת שיניים|דאודורנט|קרם גוף|מגבונים/],
    ];
    const TOPIC_GUIDE = { diapers: ["family-basket", "סל משפחתי בזול"], formula: ["family-basket", "סל משפחתי בזול"], wipes: ["pharmacy-cheap", "פארם בזול"], shampoo: ["pharmacy-cheap", "פארם בזול"], toothpaste: ["pharmacy-cheap", "פארם בזול"], deodorant: ["pharmacy-cheap", "פארם בזול"], pharm: ["pharmacy-cheap", "פארם בזול"], coffee: ["shopping-list", "רשימת קניות חסכונית"], laundry: ["shopping-list", "רשימת קניות חסכונית"], cereal: ["shopping-list", "רשימת קניות חסכונית"], "olive-oil": ["weekly-menu", "תפריט שבועי חסכוני"] };
    const topicList = [];
    for (const [id, label, re] of SEO_TOPICS) {
      const items = chosen.filter((p) => re.test(p.name) && p.chains.length >= 3).sort((a, b) => b.n - a.n).slice(0, 60);
      if (items.length < 5) continue;
      const wins = new Map();
      for (const p of items) wins.set(p.chains[0].c, (wins.get(p.chains[0].c) || 0) + 1);
      const winRank = [...wins].sort((a, b) => b[1] - a[1]);
      topicList.push([id, label]);
      page(`prices/topic/${id}.html`, {
        depth: 2,
        title: `איפה הכי זול לקנות ${label}? השוואת מחירים · זול בסל`,
        desc: `המחיר הזול ביותר היום ל${items.length} מוצרי ${label} בכל הרשתות${winRank[0] ? `. ${chainName(winRank[0][0])} זולה ב-${winRank[0][1]} מהם` : ""}. מתעדכן כמה פעמים ביום.`,
        crumbs: [[label, null]],
        ld: faqLd([[`איפה הכי זול לקנות ${label}?`, winRank[0] ? `${chainName(winRank[0][0])} היא הזולה ביותר ב-${winRank[0][1]} מתוך ${items.length} המוצרים שנבדקו היום. המחיר לכל מוצר בעמוד.` : "המחירים בעמוד מתעדכנים כמה פעמים ביום."]]),
        body: `<section class="dl-top"><span class="dl-live"><i></i>מתעדכן כמה פעמים ביום</span>
<h1>איפה הכי זול לקנות <span>${esc(label)}</span>?</h1>
<p>${items.length} המוצרים הנפוצים, עם המחיר הזול ביותר היום והרשת שבה הוא נמצא.${winRank[0] ? ` <b>${esc(chainName(winRank[0][0]))}</b> זולה ב-${winRank[0][1]} מהם.` : ""}</p></section>
<div class="wk-grid">${items.map((q) => `<article class="wk-card"><img class="wk-img${q.img ? "" : " gen"}" src="${q.img ? esc(q.img) : `../../${photoFor(q.name, q.cat)}`}" alt="" width="120" height="120" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src=this.dataset.ph;this.classList.add('gen')" data-ph="../../${photoFor(q.name, q.cat)}"><div class="wk-txt"><b class="wk-name"><a href="../p/${q.bc}.html">${esc(q.name)}</a></b><span class="wk-prices">מ-<b>${nis(q.chains[0].low)}</b> · ${esc(chainName(q.chains[0].c))}</span></div></article>`).join("")}</div>
${TOPIC_GUIDE[id] ? `<p>עוד על חיסכון בקנייה הזו: <a href="../guide/${TOPIC_GUIDE[id][0]}.html">${esc(TOPIC_GUIDE[id][1])}</a>.</p>` : ""}
<h2>איפה הכי זול לקנות עוד</h2>
<ul class="tiles">${SEO_TOPICS.filter((t) => t[0] !== id).map((t) => `<li><a href="${t[0]}.html">${esc(t[1])}</a></li>`).join("")}</ul>`,
      });
    }

    // ---------- דירוג ערים: איפה הסופר הכי זול בישראל ----------
    const citySeoRank = cityList.map(([city, list]) => {
      const ranked = list.filter((s) => storeIdx.has(s.sid) && !PHARM.test(chainName(chainOf.get(s.sid)))).map((s) => ({ s, ...storeIdx.get(s.sid) })).sort((a, b) => a.r - b.r);
      return ranked.length >= 2 ? { city, top: ranked[0], n: list.length } : null;
    }).filter(Boolean).sort((a, b) => a.top.r - b.top.r);
    if (citySeoRank.length >= 5) page("prices/city/index.html", {
      depth: 2,
      title: "איפה הסופר הכי זול בישראל? דירוג ערים · זול בסל",
      desc: `העיר עם הסופר הזול ביותר היום: ${citySeoRank[0].city} (${storeLabel(citySeoRank[0].top.s)}). דירוג ${citySeoRank.length} ערים לפי מדד המחירים, מתעדכן כמה פעמים ביום.`,
      crumbs: [["דירוג ערים", null]],
      ld: faqLd([["באיזו עיר הסופר הכי זול בישראל?", `${citySeoRank[0].city}, בסניף ${storeLabel(citySeoRank[0].top.s)} (${pct(citySeoRank[0].top.r)}), לפי מדד המחירים שלנו היום.`]]),
      body: `<section class="dl-top"><span class="dl-live"><i></i>מתעדכן כמה פעמים ביום</span>
<h1>איפה הסופר הכי <span>זול</span> בישראל?</h1>
<p>דירוג ${citySeoRank.length} ערים לפי הסניף הזול בכל עיר, מהמחירים הרשמיים.</p></section>
<div class="bk-rank">${citySeoRank.map((x, k) => `<div class="bk-row${k === 0 ? " first" : ""}"><span class="bk-place">${["🥇", "🥈", "🥉"][k] || k + 1}</span><div class="bk-main"><b><a href="${cityCode(x.city)}.html">${esc(x.city)}</a></b><span class="bk-sub">${esc(storeLabel(x.top.s))} · ${x.n} סניפים בעיר</span></div><div class="bk-price"><strong class="${x.top.r < 1 ? "down" : "up"}">${pct(x.top.r)}</strong><small>לעומת המקובל</small></div></div>`).join("")}</div>`,
    });

    // ---------- דף הפתיחה של המחירון ----------
    page("prices/index.html", {
      depth: 1,
      title: "מחירון סופרמרקטים: מחירי מוצרים בכל הרשתות · זול בסל",
      desc: "מחירים מעודכנים של אלפי מוצרים בכל רשתות המזון והפארם בישראל, לפי קטגוריה ולפי עיר, ודירוג הרשתות מהזולה ליקרה.",
      body: `<section class="wk-top"><div class="wk-float" aria-hidden="true"><img src="../cats-photo/cart.svg" alt="" width="110" height="110"><img src="../cats-photo/5.svg" alt="" width="110" height="110"><img src="../cats-photo/11.svg" alt="" width="110" height="110"><img src="../cats-photo/7.svg" alt="" width="110" height="110"></div>
<span class="wk-live"><i></i>מתעדכן כמה פעמים ביום</span>
<h1>מחירון: כל המחירים <span>בכל הרשתות</span></h1>
<p>המחירים הרשמיים שהרשתות מפרסמות. בחרו קטגוריה או עיר, או <a href="../index.html" style="color:#def78a">חפשו מוצר באפליקציה</a>.</p></section>
<ul class="tiles big">
<li><a href="deals.html"><img class="tl-img" src="../cats-photo/10.svg" alt="" loading="lazy">המבצעים הכי חזקים היום<small>ההנחות הגדולות, מתעדכן כמה פעמים ביום</small></a></li>
<li><a href="../faq.html"><img class="tl-img" src="../cats-photo/generic.svg" alt="" loading="lazy">שאלות נפוצות<small>מאיפה המחירים ואיך משווים סל</small></a></li>
<li><a href="report.html"><img class="tl-img" src="../cats-photo/cart.svg" alt="" loading="lazy">מדד זול בסל: ${monthName(month)}<small>מה התייקר, מה הוזל ואיפה הכי זול</small></a></li>
<li><a href="chains.html"><img class="tl-img" src="../cats-photo/12.svg" alt="" loading="lazy">איזו רשת הכי זולה<small>דירוג הרשתות לפי מחירים רגילים</small></a></li>
${versus.length ? `<li><a href="vs/index.html"><img class="tl-img" src="../cats-photo/12.svg" alt="" loading="lazy">רשת מול רשת<small>השוואה ישירה בין שתי רשתות</small></a></li>` : ""}
${week ? `<li><a href="week.html"><img class="tl-img" src="../cats-photo/5.svg" alt="" loading="lazy">מה התייקר השבוע<small>המוצרים שמחירם זז השבוע</small></a></li>` : ""}
<li><a href="recipe/index.html"><img class="tl-img" src="../cats-photo/11.svg" alt="" loading="lazy">מתכונים עם מחיר<small>עלות מעודכנת לכל מנה</small></a></li>
<li><a href="guide/index.html"><img class="tl-img" src="../cats-photo/7.svg" alt="" loading="lazy">מדריכי חיסכון<small>טיפים מעשיים לקנייה חכמה</small></a></li>
<li><a href="best/index.html"><img class="tl-img" src="../cats-photo/8.svg" alt="" loading="lazy">איזה מוצר הכי משתלם<small>מחיר ליחידה, בלי טריקים</small></a></li>
${gameOn ? `<li><a href="../game.html"><img class="tl-img" src="../cats-photo/cart.svg" alt="" loading="lazy">נחשו את המחיר<small>משחק יומי עם מחירים אמיתיים</small></a></li>` : ""}
</ul>
<h2>כמה עולה הסל</h2>
<ul class="tiles">${basketInfo.map((b) => `<li><a href="basket/${b.id}.html"><img class="tl-img" src="../cats-photo/${{ basic: "cart", breakfast: "7", movie: "10", cleaning: "2", shabbat: "11", "rosh-hashana": "4", pesach: "4", chanuka: "10", baby: "0" }[b.id] || "cart"}.svg" alt="" loading="lazy">${esc(b.title)}${b.totals[0] ? ` <span>מ-${nis(b.totals[0].sum)}</span>` : ""}</a></li>`).join("")}</ul>
<h2>קטגוריות</h2>
<ul class="tiles">${cats.map((i) => `<li><a href="${catFile(i)}"><img class="tl-img" src="../cats-photo/${i >= 0 ? i : "generic"}.svg" alt="" loading="lazy">${esc(catName(i))} <span>${byCat.get(i).length.toLocaleString("he-IL")}</span></a></li>`).join("")}</ul>
<h2>איפה הכי זול לקנות</h2>\n<ul class="tiles">${topicList.map(([id, label]) => `<li><a href="topic/${id}.html">${esc(label)}</a></li>`).join("")}</ul>\n<h2 id="cities">ערים</h2>\n<p><a href="city/index.html">🏆 דירוג הערים: איפה הסופר הכי זול בישראל</a></p>
<ul class="tiles cities">${cityList.map(([city, l]) => `<li><a href="city/${cityCode(city)}.html">${esc(city)} <span>${l.length}</span></a></li>`).join("")}</ul>
`,
    });

    // ---------- דפים בשפות אחרות ----------
    for (const l of Object.keys(LANG_PAGES)) mkdirSync(join(OUT, l), { recursive: true });
    writeLangPages({
      page, esc, updated, chains: groceries.map((x) => [chainName(x.c), x.r]),
      basic: basic && { n: basic.items.length, totals: basic.totals.map((x) => [chainName(x.c), x.sum]) },
      baskets: basketInfo.filter((b) => b.items.length >= 8).map((b) => ({ title: b.title, icon: b.icon, from: b.totals[0]?.sum ?? null, l: b.items.map((q) => q.bc) })),
    });

    // אותם גופנים כמו באפליקציה (ההגדרות בראש styles.css)
    const fonts = readFileSync(new URL("../public/styles.css", import.meta.url), "utf8").match(/^@font-face.*$/gm).join("\n").replaceAll("url(fonts/", "url(../fonts/");
    writeFileSync(join(dir, "seo.css"), `${fonts}\n${CSS}`);
    // sitemap index מפוצל: דפים רגילים בנפרד ממוצרים (בקבוצות של 10,000) לניטור ב-Search Console
    const allUrls = [SITE, ...urls];
    const prodUrls = allUrls.filter((u) => u.includes("/prices/p/"));
    const pageUrls = allUrls.filter((u) => !u.includes("/prices/p/"));
    const smFile = (list) => `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${list.map((u) => `<url><loc>${esc(u)}</loc><lastmod>${day}</lastmod></url>`).join("\n")}\n</urlset>\n`;
    const smNames = ["sitemap-pages.xml"];
    writeFileSync(join(OUT, "sitemap-pages.xml"), smFile(pageUrls));
    for (let i = 0; i < prodUrls.length; i += 10000) {
      const name = `sitemap-products-${i / 10000 + 1}.xml`;
      writeFileSync(join(OUT, name), smFile(prodUrls.slice(i, i + 10000)));
      smNames.push(name);
    }
    writeFileSync(join(OUT, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${smNames.map((n) => `<sitemap><loc>${SITE}${n}</loc><lastmod>${day}</lastmod></sitemap>`).join("\n")}\n</sitemapindex>\n`);
    // תקציר של האתר למנועי תשובות (ChatGPT, Claude ודומיהם)
    writeFileSync(join(OUT, "llms.txt"), `# זול בסל

> השוואת מחירים בסופרמרקטים וברשתות הפארם בישראל, מתוך הקבצים שהרשתות מפרסמות לפי חוק שקיפות המחירים. חינם. המחירים בשקלים ומתעדכנים כמה פעמים ביום.

- [איזו רשת הכי זולה](${SITE}prices/chains.html)
- [רשת מול רשת](${SITE}prices/vs/)
- [מבצעי היום](${SITE}prices/deals.html)\n- מבצעי רשת השבוע: ${SITE}prices/deals/{chain}.html (למשל shufersal, rami-levy, super-pharm)
- [מדד חודשי](${SITE}prices/report.html)
- [מחירון לפי קטגוריה ועיר](${SITE}prices/)
- [מדריכי חיסכון](${SITE}prices/guide/)
- [איזה מוצר הכי משתלם לאותה כמות](${SITE}prices/best/)
- [דירוג ערים: איפה הסופר הכי זול](${SITE}prices/city/)\n- [איפה הכי זול לקנות חיתולים](${SITE}prices/topic/diapers.html)\n- [שאלות נפוצות](${SITE}faq.html)

מחיר של מוצר בכל הרשתות: ${SITE}prices/p/{barcode}.html
`);
    if (ADS.client) writeFileSync(join(OUT, "ads.txt"), `google.com, ${ADS.client.replace("ca-", "")}, DIRECT, f08c47fec0942fa0
`);
    writeFileSync(join(OUT, "robots.txt"), `User-agent: *\nAllow: /\nSitemap: ${SITE}sitemap.xml\n`);
    return { products: chosen.length, cities: cityList.length, chains: chainRank.length, guides: guideList.length, best: bestList.length, recipes: recipeList.length, reports: all };
  }
  return { add, write };
}

const CSS = `:root{--fs:1;--bg:#fbfaf5;--card:#fff;--ink:#123228;--muted:#5b6a62;--line:#e7e3d8;--brand:#0e7a52;--dark:#123b2c;--lime:#def78a;--up:#c62828;--down:#0b7a45}
/* כמו באפליקציה: בהיר, אלא אם בחרו "מצב כהה" בתפריט הנגישות */
:root[data-theme=dark]{color-scheme:dark;--bg:#0d1411;--card:#16201b;--ink:#eef4ef;--muted:#a1b0a7;--line:#27332c;--brand:#4fd69a;--dark:#def78a;--lime:#2c4a1c;--up:#ff6b6b;--down:#4cd68a}
*{box-sizing:border-box}.ad{margin:24px 0;min-height:300px;text-align:center}.ad small{color:var(--muted,#6b746f)}body{margin:0;background:var(--bg);color:var(--ink);font:calc(17px * var(--fs))/1.6 Assistant,Rubik,system-ui,sans-serif}h1,h2,.logo{font-family:"Secular One",Rubik,sans-serif;font-weight:400}.faq{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:12px 16px;margin:8px 0}.faq summary{font-weight:700;cursor:pointer}.faq p{margin:8px 0 2px}
a{color:var(--brand)}.top{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px 16px;background:var(--card);border-bottom:1px solid var(--line)}
.logo{display:flex;align-items:center;gap:6px;font-size:calc(20px * var(--fs));color:var(--ink);text-decoration:none}.mark{display:grid;place-items:center;width:32px;height:32px;border-radius:10px;background:var(--lime);color:var(--dark);font-weight:700}
.cta,.btn{display:inline-block;padding:10px 18px;border-radius:999px;background:var(--dark);color:var(--bg);text-decoration:none;font-weight:700}
main{max-width:920px;margin:0 auto;padding:16px}.crumbs{font-size:calc(14px * var(--fs));color:var(--muted);margin-bottom:8px}
h1{font-size:calc(30px * var(--fs));line-height:1.25;margin:8px 0;letter-spacing:-.3px}h2{font-size:calc(22px * var(--fs));margin:28px 0 10px}.muted,.upd{color:var(--muted)}.upd{font-size:calc(13px * var(--fs));margin-top:32px}
.prod{display:flex;gap:18px;align-items:flex-start;background:var(--card);border:1px solid var(--line);border-radius:16px;padding:16px}
.list li.dl{display:flex;gap:12px;align-items:center}.dl>img,.dl>i{width:56px;height:56px;flex:none;object-fit:contain;background:#fff;border-radius:10px;border:1px solid var(--line)}.dl>i{display:grid;place-items:center;font-style:normal;font-size:calc(24px * var(--fs));opacity:.5}
.btn.alert{background:var(--card);color:inherit;border:1px solid var(--line);margin:8px 0 0}
.pimg{width:120px;height:120px;object-fit:contain;background:#fff;border-radius:12px;flex:none}.big{font-size:calc(20px * var(--fs))}
.tbl{overflow-x:auto;background:var(--card);border:1px solid var(--line);border-radius:14px}table{border-collapse:collapse;width:100%;font-size:calc(15px * var(--fs))}
th,td{padding:9px 12px;text-align:start;border-bottom:1px solid var(--line);white-space:normal;overflow-wrap:break-word}
@media (max-width:720px){table{font-size:calc(14px * var(--fs))}th,td{padding:8px 7px}}th{color:var(--muted);font-weight:500}tr:last-child td{border-bottom:0}
.tagsale{font-size:calc(14px * var(--fs));color:var(--down);font-weight:500}.up{color:var(--up)}.down{color:var(--down)}
.list{list-style:none;padding:0;margin:0;background:var(--card);border:1px solid var(--line);border-radius:14px}.list li{padding:9px 14px;border-bottom:1px solid var(--line)}.list li:last-child{border-bottom:0}.list span{color:var(--muted);font-size:calc(14px * var(--fs));margin-inline-start:6px}
.tiles{list-style:none;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:8px}.tiles a{display:block;padding:10px 14px;background:var(--card);border:1px solid var(--line);border-radius:12px;color:var(--ink);text-decoration:none}.tiles.big{grid-template-columns:repeat(auto-fill,minmax(240px,1fr))}.tiles.big a{font-weight:500;padding:14px 16px}.tiles span{color:var(--muted);font-size:calc(13px * var(--fs))}
.wrap th,.wrap td{white-space:normal}.wrap td:last-child{white-space:nowrap}
.btn{border:0;font:inherit;font-weight:500;cursor:pointer}
.g-card{max-width:460px;margin:16px auto;padding:20px;text-align:center;background:var(--card);border:1px solid var(--line);border-radius:20px}.g-card h2{margin:12px 0 4px}.g-card p{margin:8px 0}.g-card h2:focus{outline:0}
.g-img{width:180px;height:180px;object-fit:contain;background:#fff;border-radius:16px}.g-price{display:block;font-size:calc(34px * var(--fs));font-weight:700;margin:12px 0}.g-face{font-size:calc(48px * var(--fs));line-height:1}.g-sq{font-size:calc(28px * var(--fs));letter-spacing:3px}
.g-row{display:flex;align-items:center;gap:12px}.g-row input{flex:1;min-width:0;height:44px;accent-color:var(--brand)}.g-row button{width:44px;height:44px;border-radius:50%;border:1px solid var(--line);background:var(--bg);color:var(--ink);font-size:calc(22px * var(--fs));cursor:pointer}.g-go{width:100%;margin-top:14px;padding:13px;font-size:calc(18px * var(--fs))}.g-alt{background:var(--bg);color:var(--ink);border:1px solid var(--line)}
.vs-win{background:linear-gradient(160deg,#e6f3e4,#f3f7ea);border-radius:24px;padding:20px;margin:14px 0}.vs-t{font:400 28px/1.2 "Secular One",Rubik,sans-serif;margin:0;color:var(--dark)}.vs-bar{display:flex;height:18px;border-radius:99px;overflow:hidden;gap:3px;margin-top:14px}.vs-bar i{background:#c9d3c4}.vs-bar i:first-child{background:var(--brand)}.vs-bar i:last-child{background:#ffad4d}.vs-bar.b i:first-child{background:#ffb04d}.vs-bar.b i:last-child{background:var(--brand)}.vs-leg{display:flex;justify-content:space-between;gap:12px;margin:8px 0 0;font-size:calc(15px * var(--fs))}:root[data-theme=dark] .vs-win{background:#1a2a21}.sum td{font-weight:700;background:var(--bg)}.how{padding-inline-start:20px}.how li{margin:6px 0}.cred{font-size:calc(13px * var(--fs))}
:is([lang=ru],[lang=ar])>body{font-family:Rubik,system-ui,sans-serif}:is([lang=ru],[lang=ar]) :is(h1,h2){font-weight:700}ol{padding-inline-start:22px}html:not([lang=he]) :is(th,td){white-space:normal}
.foot{text-align:center;padding:24px 16px;color:var(--muted);font-size:calc(14px * var(--fs))}
.ct-h{font-size:clamp(30px,5vw,46px);margin:12px 0 6px}.ct-sub{color:var(--muted);margin:0 0 20px;max-width:620px}
.ct{display:grid;grid-template-columns:1.1fr 1fr;gap:20px;align-items:start}
.ct-form{display:flex;flex-direction:column;gap:6px;background:var(--card);border:1px solid var(--line);border-radius:28px;padding:24px;box-shadow:0 10px 34px rgba(18,59,44,.07)}
.ct-form h2,.ct-side h2{margin:0 0 8px;font-size:calc(24px * var(--fs))}.ct-form label{font-weight:700;margin-top:8px}.ct-form small{color:var(--muted);font-weight:400}
.ct-form :is(input,select,textarea){font:inherit;color:inherit;background:var(--bg);border:1.5px solid var(--line);border-radius:14px;padding:11px 14px;width:100%}
.ct-form :is(input,select,textarea):focus{outline:0;border-color:var(--brand);box-shadow:0 0 0 4px rgba(14,122,82,.12)}.ct-form textarea{resize:vertical;min-height:130px}
.ct-note{font-size:calc(14px * var(--fs));color:var(--muted);margin:6px 0}.ct-go{width:100%;padding:15px;font-size:calc(18px * var(--fs));border-radius:16px}
.ct-alt{font-size:calc(14px * var(--fs));color:var(--muted);margin:6px 0 0;text-align:center}.ct-copy{font:inherit;font-size:calc(13px * var(--fs));background:none;border:1px solid var(--line);border-radius:99px;padding:2px 10px;color:inherit;cursor:pointer}
.ct-side{background:#123b2c;color:#eaf3ee;border-radius:28px;padding:24px;display:flex;flex-direction:column;gap:10px}.ct-side>p{margin:0 0 4px;color:#b9cdc2}
.ct-card{display:flex;flex-direction:column;gap:4px;text-align:start;font:inherit;color:inherit;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.1);border-radius:18px;padding:14px 16px;cursor:pointer;transition:background .2s,transform .2s}
.ct-card:hover{background:rgba(255,255,255,.13);transform:translateY(-2px)}.ct-card b{color:#def78a;font-size:calc(17px * var(--fs))}.ct-card small{color:#c9d9d0;font-size:calc(14px * var(--fs));line-height:1.5}
.ct-links{display:flex;flex-direction:column;gap:6px;margin-top:6px;padding-top:12px;border-top:1px solid rgba(255,255,255,.12)}.ct-links a{color:#eaf3ee;text-decoration:none}.ct-links a:hover{color:#def78a}
:root[data-theme=dark] .ct-side{background:#16251d}
@media (max-width:760px){.ct{grid-template-columns:1fr}.ct-side{order:-1}.ct-form,.ct-side{padding:18px;border-radius:22px}}
@media (max-width:720px){:root{--fs:1.18}}
@media (max-width:560px){.prod{flex-direction:column}.pimg{width:96px;height:96px}h1{font-size:calc(22px * var(--fs))}.cta{padding:7px 12px;font-size:calc(14px * var(--fs))}}
/* ---------- מדריכי חיסכון ---------- */
.gd-top{position:relative;isolation:isolate;overflow:hidden;text-align:center;border-radius:32px;padding:clamp(34px,7vw,64px) clamp(18px,5vw,56px);margin:10px 0 18px;color:#eaf3ee;background:radial-gradient(70% 90% at 100% 0,hsl(78 70% 45%/.45),transparent 65%),radial-gradient(60% 80% at 0 100%,hsl(160 65% 40%/.5),transparent 65%),#123b2c}
.gd-top h1{font-size:clamp(38px,7vw,64px);line-height:1.05;margin:14px 0 10px;color:#fff}
.gd-top h1 span{color:#def78a}
.gd-top p{margin:0 auto;max-width:540px;color:#c9d9d0;font-size:clamp(16px,2.4vw,19px)}
.gd-live{display:inline-flex;align-items:center;gap:8px;padding:6px 14px;border-radius:999px;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.16);font-size:calc(14px * var(--fs));font-weight:700;color:#def78a}
.gd-live i{width:8px;height:8px;border-radius:50%;background:#7ee2a8;box-shadow:0 0 0 0 rgba(126,226,168,.7);animation:gdPulse 2s infinite}
@keyframes gdPulse{70%{box-shadow:0 0 0 8px transparent}100%{box-shadow:0 0 0 0 transparent}}
.gd-float{position:absolute;inset:0;z-index:-1;pointer-events:none}
.gd-float img{position:absolute;width:clamp(52px,9vw,110px);aspect-ratio:1;object-fit:cover;border-radius:26%;border:3px solid rgba(255,255,255,.85);box-shadow:0 18px 34px rgba(0,0,0,.35);animation:gdFloat 7s ease-in-out infinite}
.gd-float img:nth-child(1){top:8%;inset-inline-start:4%;rotate:8deg}
.gd-float img:nth-child(2){top:12%;inset-inline-end:5%;rotate:-10deg;animation-delay:-2s}
.gd-float img:nth-child(3){bottom:6%;inset-inline-end:9%;rotate:12deg;animation-delay:-4s;width:clamp(44px,7vw,88px)}
.gd-float img:nth-child(4){bottom:10%;inset-inline-start:8%;rotate:-6deg;animation-delay:-5.5s;width:clamp(40px,6vw,78px)}
@keyframes gdFloat{50%{transform:translateY(-12px)}}
@media (prefers-reduced-motion:reduce){.gd-float img,.gd-live i{animation:none}}
.gd-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
.gd-card{--c1:hsl(var(--h,150) 85% 92%);--c2:hsl(var(--h,150) 75% 82%);--ink2:hsl(var(--h,150) 45% 16%);position:relative;overflow:hidden;display:flex;gap:8px;min-height:190px;padding:20px;border-radius:28px;background:linear-gradient(150deg,var(--c1),var(--c2));color:var(--ink2);text-decoration:none;transition:transform .25s,box-shadow .25s}
.gd-card:hover{transform:translateY(-4px);box-shadow:0 18px 40px hsl(var(--h,150) 50% 40%/.28)}
.gd-card.feat{grid-column:1/-1;min-height:220px}
.gd-txt{display:flex;flex-direction:column;gap:8px;min-width:0;max-width:68%}
.gd-card.feat .gd-txt{max-width:62%}
.gd-txt b{font-family:"Secular One",Rubik,sans-serif;font-weight:400;font-size:clamp(20px,2.6vw,26px);line-height:1.2}
.gd-card.feat .gd-txt b{font-size:clamp(26px,4vw,38px)}
.gd-desc{font-size:calc(15px * var(--fs));line-height:1.5;opacity:.82}
.gd-stat{display:flex;align-items:center;gap:10px;margin-top:auto;padding-top:6px}
.gd-stat strong{font-family:"Secular One",Rubik,sans-serif;font-weight:400;font-size:clamp(30px,4vw,42px);line-height:1;color:hsl(var(--h,150) 60% 30%)}
.gd-stat small{font-size:calc(13px * var(--fs));line-height:1.35;opacity:.85;max-width:180px}
.gd-go{font-weight:700;font-size:calc(15px * var(--fs))}
.gd-art{position:absolute;inset-inline-end:-14px;bottom:-18px;width:38%;max-width:190px;pointer-events:none}
.gd-card.feat .gd-art{width:34%;max-width:250px;bottom:-26px}
.gd-art img{width:100%;aspect-ratio:1;object-fit:cover;border-radius:22px;border:3px solid rgba(255,255,255,.8);box-shadow:0 16px 30px hsl(var(--h,150) 50% 25%/.35);transition:transform .4s}
.gd-card:hover .gd-art img{transform:scale(1.05) rotate(-3deg)}
.gd-art i{display:grid;place-items:center;font-style:normal;font-size:96px;line-height:1.2;filter:drop-shadow(0 14px 18px hsl(var(--h,150) 50% 30%/.3))}
:root[data-theme=dark] .gd-card{--c1:hsl(var(--h,150) 32% 21%);--c2:hsl(var(--h,150) 36% 15%);--ink2:hsl(var(--h,150) 80% 90%)}
:root[data-theme=dark] .gd-stat strong{color:hsl(var(--h,150) 75% 72%)}
:root[data-theme=dark] .gd-top{background:radial-gradient(70% 90% at 100% 0,hsl(78 50% 30%/.4),transparent 65%),radial-gradient(60% 80% at 0 100%,hsl(160 50% 26%/.45),transparent 65%),#10231a}
.gd-hero{--c1:hsl(var(--h,150) 85% 92%);--c2:hsl(var(--h,150) 75% 82%);position:relative;overflow:hidden;display:flex;align-items:center;gap:18px;border-radius:28px;padding:24px;margin:10px 0 20px;background:linear-gradient(150deg,var(--c1),var(--c2));color:hsl(var(--h,150) 45% 16%)}
.gd-hero img{width:clamp(84px,16vw,140px);height:auto;align-self:center;aspect-ratio:1;object-fit:cover;border-radius:22px;border:3px solid rgba(255,255,255,.8);flex:none;box-shadow:0 14px 28px hsl(var(--h,150) 50% 25%/.35)}
.gd-hero-ic{font-size:72px;line-height:1;flex:none}
.gd-hero h1{margin:0;font-size:clamp(26px,4.5vw,40px)}
:root[data-theme=dark] .gd-hero{--c1:hsl(var(--h,150) 32% 21%);--c2:hsl(var(--h,150) 36% 15%);color:hsl(var(--h,150) 80% 90%)}
.guide h2{position:relative;padding-inline-start:14px}
.guide h2::before{content:"";position:absolute;inset-inline-start:0;top:6px;bottom:6px;width:5px;border-radius:99px;background:var(--lime)}
:root[data-theme=dark] .guide h2::before{background:#4fd69a}
.guide>ul:not(.list),.guide>ol{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:16px 18px 16px 34px;margin:12px 0}
.guide>ul:not(.list){list-style:none;padding-inline-start:18px}
.guide>ul:not(.list) li{position:relative;padding-inline-start:26px;margin:8px 0}
.guide>ul:not(.list) li::before{content:"✓";position:absolute;inset-inline-start:0;top:0;width:19px;height:19px;display:grid;place-items:center;border-radius:50%;background:#def78a;color:#123b2c;font-size:12px;font-weight:800}
.guide>ol li{margin:8px 0}
@media (max-width:720px){
.gd-top{padding-top:76px;border-radius:26px}
.gd-float img{width:56px;top:12px;bottom:auto}
.gd-float img:nth-child(1){inset-inline-start:16px}
.gd-float img:nth-child(2){inset-inline-end:16px}
.gd-float img:nth-child(n+3){display:none}
.gd-grid{grid-template-columns:minmax(0,1fr)}
.gd-card{min-height:168px;padding:18px;border-radius:24px}
.gd-txt{max-width:66%}
.gd-art{width:36%;max-width:150px}
.gd-hero{padding:18px;border-radius:24px}
}
@media (max-width:400px){.gd-desc{font-size:calc(14px * var(--fs))}.gd-stat small{max-width:130px}}
/* ---------- מה התייקר השבוע ---------- */
.wk-top{position:relative;isolation:isolate;overflow:hidden;text-align:center;border-radius:32px;padding:clamp(34px,7vw,60px) clamp(18px,5vw,56px);margin:10px 0 18px;color:#eaf3ee;background:radial-gradient(70% 90% at 100% 0,hsl(10 75% 45%/.4),transparent 65%),radial-gradient(60% 80% at 0 100%,hsl(150 65% 40%/.5),transparent 65%),#123b2c}
.wk-top h1{font-family:"Secular One",Rubik,sans-serif;font-weight:400;font-size:clamp(38px,7vw,64px);line-height:1.05;margin:14px 0 10px;color:#fff}
.wk-top h1 span{color:#ffb3ab}
.wk-top p{margin:0 auto;max-width:540px;color:#c9d9d0;font-size:clamp(16px,2.4vw,19px)}
.wk-live{display:inline-flex;align-items:center;gap:8px;padding:6px 14px;border-radius:999px;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.16);font-size:calc(14px * var(--fs));font-weight:700;color:#def78a}
.wk-live i{width:8px;height:8px;border-radius:50%;background:#7ee2a8}
.wk-float{position:absolute;inset:0;z-index:-1;pointer-events:none}
.wk-float img{position:absolute;width:clamp(52px,9vw,110px);aspect-ratio:1;object-fit:cover;border-radius:26%;border:3px solid rgba(255,255,255,.85);box-shadow:0 18px 34px rgba(0,0,0,.35)}
.wk-float img:nth-child(1){top:8%;inset-inline-start:4%;rotate:8deg}
.wk-float img:nth-child(2){top:12%;inset-inline-end:5%;rotate:-10deg}
.wk-float img:nth-child(3){bottom:6%;inset-inline-end:9%;rotate:12deg;width:clamp(44px,7vw,88px)}
.wk-float img:nth-child(4){bottom:10%;inset-inline-start:8%;rotate:-6deg;width:clamp(40px,6vw,78px)}
.wk-stats{display:flex;gap:12px;justify-content:center;margin:22px auto 6px;max-width:520px}
.wk-stat{flex:1;background:rgba(255,255,255,.09);border:1px solid rgba(255,255,255,.16);border-radius:22px;padding:16px 10px;display:flex;flex-direction:column;gap:2px}
.wk-stat strong{font-family:"Secular One",Rubik,sans-serif;font-weight:400;font-size:clamp(34px,6vw,52px);line-height:1}
.wk-stat.up strong{color:#ffb3ab}.wk-stat.down strong{color:#7ee2a8}
.wk-stat small{color:#c9d9d0;font-weight:700}
.wk-share{margin-top:16px}
.wk-wa{display:inline-flex;align-items:center;gap:8px}
.wk-h{font-family:"Secular One",Rubik,sans-serif;font-weight:400;font-size:clamp(24px,4vw,34px);margin:28px 0 12px}
.wk-h.up{color:#c0392b}.wk-h.down{color:#0e7a3e}
:root[data-theme=dark] .wk-h.up{color:#ff9d94}:root[data-theme=dark] .wk-h.down{color:#5eeaa0}
.wk-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(320px,100%),1fr));gap:12px}
.wk-card{display:flex;gap:12px;align-items:center;background:var(--card);border:1px solid var(--line);border-radius:22px;padding:12px;transition:transform .25s,box-shadow .25s}
.wk-card:hover{transform:translateY(-3px);box-shadow:0 16px 34px rgba(18,50,40,.14)}
.wk-img{width:76px;height:76px;flex:none;object-fit:contain;background:#fff;border-radius:16px;border:1px solid var(--line)}
.wk-img.gen{object-fit:cover}
.wk-txt{display:flex;flex-direction:column;gap:4px;min-width:0;flex:1}
.wk-name a{color:inherit;text-decoration:none;font-size:calc(16px * var(--fs));line-height:1.3}
.wk-name a:hover{text-decoration:underline}
.wk-prices{color:var(--muted);font-size:calc(14px * var(--fs));line-height:1.5}
.wk-badge{flex:none;font-family:"Secular One",Rubik,sans-serif;font-size:19px;padding:7px 11px;border-radius:14px}
.wk-badge.up{background:#fdecea;color:#c0392b}.wk-badge.down{background:#e7f8ee;color:#0e7a3e}
:root[data-theme=dark] .wk-badge.up{background:#3d1a16;color:#ff9d94}
:root[data-theme=dark] .wk-badge.down{background:#123528;color:#5eeaa0}
.wk-chains{display:flex;flex-direction:column;gap:8px}
.wk-chain{display:flex;align-items:center;gap:12px;background:var(--card);border:1px solid var(--line);border-radius:16px;padding:10px 14px}
.wk-chain>b{min-width:110px}
.wk-bars{flex:1;display:flex;flex-direction:column;gap:4px}
.wk-bar{height:8px;border-radius:99px;min-width:3px}
.wk-bar.up{background:#e74c3c}.wk-bar.down{background:#27ae60}
.wk-nums{white-space:nowrap;font-size:calc(14px * var(--fs))}
.tiles img.tl-img{width:44px;height:44px;object-fit:cover;border-radius:12px;vertical-align:middle;margin-inline-end:8px}
@media (max-width:720px){
.wk-top{padding-top:76px;border-radius:26px}
.wk-float img{width:56px;top:12px;bottom:auto}
.wk-float img:nth-child(1){inset-inline-start:16px}
.wk-float img:nth-child(2){inset-inline-end:16px}
.wk-float img:nth-child(n+3){display:none}
.wk-chain>b{min-width:84px}
.wk-img{width:64px;height:64px}
}

/* ---------- מבצעי היום (SEO): hero וגריד כרטיסים ---------- */
.dl-top{position:relative;isolation:isolate;overflow:hidden;text-align:center;border-radius:32px;padding:clamp(34px,7vw,60px) clamp(18px,5vw,56px);margin:10px 0 18px;color:#eaf3ee;background:radial-gradient(70% 90% at 100% 0,hsl(10 80% 50%/.45),transparent 65%),radial-gradient(60% 80% at 0 100%,hsl(150 65% 40%/.5),transparent 65%),#123b2c}
.dl-top h1{font-size:clamp(38px,7vw,64px);line-height:1.05;margin:14px 0 10px;color:#fff}
.dl-top h1 span{color:#ffb3ab}
.dl-top p{margin:0 auto;max-width:560px;color:#c9d9d0;font-size:clamp(16px,2.4vw,19px)}
.dl-live{display:inline-flex;align-items:center;gap:8px;padding:6px 14px;border-radius:999px;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.16);font-size:calc(14px * var(--fs));font-weight:700;color:#def78a}
.dl-live i{width:8px;height:8px;border-radius:50%;background:#7ee2a8}
.dl-float{position:absolute;inset:0;z-index:-1;pointer-events:none}
.dl-float img{position:absolute;width:clamp(52px,9vw,110px);aspect-ratio:1;object-fit:cover;border-radius:26%;border:3px solid rgba(255,255,255,.85);box-shadow:0 18px 34px rgba(0,0,0,.35)}
.dl-float img:nth-child(1){top:8%;inset-inline-start:4%;rotate:8deg}
.dl-float img:nth-child(2){top:12%;inset-inline-end:5%;rotate:-10deg}
.dl-float img:nth-child(3){bottom:6%;inset-inline-end:9%;rotate:12deg;width:clamp(44px,7vw,88px)}
.dl-float img:nth-child(4){bottom:10%;inset-inline-start:8%;rotate:-6deg;width:clamp(40px,6vw,78px)}
.dl-cta{margin-top:20px !important}
.dl-go{background:#b7e33c;color:#123b2c;font-size:calc(18px * var(--fs));padding:13px 28px;box-shadow:0 14px 30px rgba(0,0,0,.3)}
.dl-h{font-size:clamp(24px,4vw,34px);margin:28px 0 12px}
.dl-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(250px,100%),1fr));gap:14px}
.dl-card{display:flex;flex-direction:column;overflow:hidden;border-radius:24px;background:var(--card);border:1px solid var(--line);color:inherit;text-decoration:none;transition:transform .25s,box-shadow .25s}
.dl-card:hover{transform:translateY(-4px);box-shadow:0 18px 40px rgba(18,50,40,.16)}
.dl-img{position:relative;display:block;height:170px;background:#fff}
.dl-img img{width:100%;height:100%;object-fit:contain;display:block}
.dl-pct{position:absolute;top:12px;inset-inline-start:12px;background:#e5383b;color:#fff;font-weight:900;font-size:calc(18px * var(--fs));padding:5px 13px;border-radius:999px;box-shadow:0 10px 22px rgba(229,56,59,.4)}
.dl-body{display:flex;flex-direction:column;gap:4px;padding:14px 16px 16px;min-width:0}
.dl-body>b{font-size:calc(17px * var(--fs));line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.dl-price{color:var(--muted)}
.dl-price strong{font-size:calc(26px * var(--fs));color:var(--down)}
.dl-save{color:var(--down);font-weight:700}
.dl-where{font-weight:700}
.dl-terms{color:var(--muted);font-size:calc(14px * var(--fs))}
@media (max-width:720px){
.dl-top{padding-top:76px;border-radius:26px}
.dl-float img{width:56px;top:12px;bottom:auto}
.dl-float img:nth-child(1){inset-inline-start:16px}
.dl-float img:nth-child(2){inset-inline-end:16px}
.dl-float img:nth-child(n+3){display:none}
.dl-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.dl-img{height:120px}
.dl-body{padding:11px 12px 13px}
.dl-price strong{font-size:calc(21px * var(--fs))}
}
@media (max-width:380px){.dl-grid{grid-template-columns:minmax(0,1fr)}}

/* תמונות צפות ב-hero: גודל מוגבל תמיד, גם אם CSS ישן במטמון */
.gd-float img,.wk-float img,.dl-float img{max-width:110px;max-height:110px;object-fit:cover}
@media (max-width:720px){.gd-float img,.wk-float img,.dl-float img{width:56px;height:56px;max-width:56px;max-height:56px}}
/* ---------- סלים מוכנים + דירוגים ---------- */
.bk-stats{display:flex;gap:12px;justify-content:center;margin:22px auto 6px;max-width:640px;flex-wrap:wrap}
.bk-stat{flex:1;min-width:140px;background:rgba(255,255,255,.09);border:1px solid rgba(255,255,255,.16);border-radius:22px;padding:16px 10px;display:flex;flex-direction:column;gap:2px}
.bk-stat strong{font-family:"Secular One",Rubik,sans-serif;font-weight:400;font-size:clamp(28px,5vw,44px);line-height:1.05;color:#fff}
.bk-stat.best strong{color:#7ee2a8}.bk-stat.diff strong{color:#def78a}.bk-stat.worst strong{color:#ffb3ab}
.bk-stat small{color:#c9d9d0;font-weight:700;line-height:1.4}
.bk-rank{display:flex;flex-direction:column;gap:8px}
.bk-row{display:flex;align-items:center;gap:12px;background:var(--card);border:1px solid var(--line);border-radius:18px;padding:12px 14px;min-width:0}
.bk-row.first{border-color:#b7e33c;box-shadow:0 12px 28px rgba(14,122,82,.16);background:linear-gradient(150deg,var(--card),rgba(183,227,60,.14))}
.bk-place{flex:none;width:38px;height:38px;display:grid;place-items:center;border-radius:50%;background:var(--bg);border:1px solid var(--line);font-family:"Secular One",Rubik,sans-serif;font-size:18px}
.bk-row.first .bk-place{background:#b7e33c;border-color:#b7e33c}
.bk-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:5px}
.bk-main>b{font-size:calc(17px * var(--fs));line-height:1.25;overflow-wrap:break-word}
.bk-bar{height:9px;border-radius:99px;background:var(--line);overflow:hidden}
.bk-bar i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,#0e7a52,#b7e33c)}
.bk-row.first .bk-bar i{background:linear-gradient(90deg,#0b7a45,#7ee2a8)}
.bk-sub{color:var(--muted);font-size:calc(13px * var(--fs));line-height:1.45}
.bk-price{flex:none;text-align:end;display:flex;flex-direction:column;gap:1px}
.bk-price strong{font-family:"Secular One",Rubik,sans-serif;font-weight:400;font-size:clamp(21px,4vw,28px);line-height:1.05;color:var(--down)}
.bk-price small{color:var(--muted);font-size:calc(13px * var(--fs));white-space:nowrap}
.bk-price small.up{color:var(--up);font-weight:700}
@media (max-width:480px){.bk-row{gap:9px;padding:11px}.bk-place{width:32px;height:32px;font-size:16px}.bk-stat{min-width:118px;padding:13px 8px}}

.crumbs a,.foot a{display:inline-block;padding:7px 2px}
.tiles.big a{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.tiles.big small{flex-basis:100%;color:var(--muted);font-size:calc(13px * var(--fs));font-weight:400}
.dl-live,.wk-live,.gd-live{position:relative;z-index:2;max-width:calc(100% - 124px);flex-wrap:wrap;justify-content:center}
.rc-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(300px,100%),1fr));gap:14px}
.rc-card{display:flex;flex-direction:column;overflow:hidden;border-radius:24px;background:var(--card);border:1px solid var(--line);color:inherit;text-decoration:none;transition:transform .25s,box-shadow .25s}
.rc-card:hover{transform:translateY(-3px);box-shadow:0 16px 34px rgba(18,50,40,.14)}
.rc-card img{width:100%;height:170px;object-fit:cover}
.rc-body{padding:16px;display:flex;flex-direction:column;gap:8px}
.rc-body b{font-family:"Secular One",Rubik,sans-serif;font-weight:400;font-size:22px}
.rc-meta{display:flex;flex-wrap:wrap;gap:8px;align-items:center;color:var(--muted)}
.rc-price{background:#e7f8ee;color:#0e7a3e;font-weight:800;border-radius:999px;padding:5px 11px}
:root[data-theme=dark] .rc-price{background:#123528;color:#5eeaa0}
@media (max-width:640px){
 .dl-float img,.wk-float img,.gd-float img{width:48px !important;top:10px !important}
 .dl-live,.wk-live,.gd-live{max-width:calc(100% - 108px);font-size:calc(13px * var(--fs))}
}
`;
