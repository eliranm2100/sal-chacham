// דפים קבועים שמנועי חיפוש (Google) יכולים לקרוא: דף לכל מוצר נפוץ, דף לכל עיר, דירוג רשתות ומחירון לפי קטגוריות.
// האפליקציה עצמה מחפשת בתוך הדפדפן, ולכן Google לא "רואה" את המחירים. הדפים האלה נבנים יחד עם האתר:
//   prices/index.html        – מחירון: קטגוריות, ערים, דירוג הרשתות
//   prices/chains.html       – איזו רשת הכי זולה (מדד מחירים)
//   prices/c/<קטגוריה>.html  – המוצרים הנפוצים בקטגוריה
//   prices/p/<ברקוד>.html    – מחיר המוצר בכל רשת
//   prices/city/<סמל>.html   – הסניפים בעיר מהזול ליקר, והמבצעים בה
//   sitemap.xml, robots.txt
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { saleCondition } from "./sales.mjs";
import { CATEGORIES } from "./names.mjs";

const SITE = (process.env.SITE_URL || "https://eliranm2100.github.io/sal-chacham/").replace(/\/?$/, "/");
// מוצר מקבל דף אם הוא נמכר בהרבה סניפים ובכמה רשתות
const MIN_STORES = 120, MIN_CHAINS = 3, MAX_PAGES = 10000;
// מדד מחירים לסניף: רק מוצרים מאוד נפוצים, וסניף שיש בו מספיק מהם
const INDEX_MIN_STORES = 400, INDEX_MIN_ITEMS = 60;

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const nis = (n) => `${(+n).toFixed(2)} ₪`;
const median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const IMG_BASE = "https://images.openfoodfacts.org/images/products/";
const imgUrl = (bc, u) => (!u ? "" : u === "rl" ? `https://img.rami-levy.co.il/product/${bc}/small.jpg` : u.startsWith("http") ? u : IMG_BASE + u);
const pct = (r) => { const v = Math.round((r - 1) * 100); return v === 0 ? "כמו המקובל" : v > 0 ? `יקר ב-${v}%` : `זול ב-${-v}%`; };

export function createSeo({ chainNames, stores, chainOf, cityCode }) {
  const storeById = new Map(stores.map((s) => [s.sid, s]));
  const cands = [];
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
      const g = chains.get(c) || chains.set(c, { prices: [], sale: null }).get(c);
      g.prices.push(r.price);
      const s = saleOf.get(r.sid);
      if (s && !s.club && !saleCondition(s.desc) && (!g.sale || s.price < g.sale.price)) g.sale = { price: s.price, minQty: s.minQty || 1, until: s.until || "" };
    }
    if (rows.length < MIN_STORES || chains.size < MIN_CHAINS || !p.name) return;
    cands.push({
      bc: String(barcode), name: p.name, maker: p.maker, size: p.size, img: imgUrl(barcode, p.img), cat: p.cat, n: rows.length,
      chains: [...chains].map(([c, g]) => ({ c, min: Math.min(...g.prices), med: median(g.prices), max: Math.max(...g.prices), n: g.prices.length, sale: g.sale }))
        .sort((a, b) => a.min - b.min),
    });
  }

  function write(OUT, { updated, deals, dealProducts, histMin }) {
    const dir = join(OUT, "prices");
    for (const d of ["p", "c", "city"]) mkdirSync(join(dir, d), { recursive: true });
    const when = updated ? new Date(updated).toLocaleString("he-IL", { timeZone: "Asia/Jerusalem", dateStyle: "short", timeStyle: "short" }) : "";
    const day = (updated ? new Date(updated) : new Date()).toISOString().slice(0, 10);
    const urls = [];
    const page = (rel, { title, desc, body, depth, ld, crumbs = [] }) => {
      const up = "../".repeat(depth);
      const canon = SITE + rel.replace(/index\.html$/, "");
      urls.push(canon);
      const bc = [["דף הבית", up + "index.html"], ["מחירון", up + "prices/index.html"], ...crumbs];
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
<link rel="icon" href="${up}icon-192.png" type="image/png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Rubik:wght@400;500;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="${up}prices/seo.css">
${ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>` : ""}
</head>
<body>
<header class="top"><a class="logo" href="${up}index.html"><span class="mark">₪</span>סל<b>חכם</b></a><a class="cta" href="${up}index.html">להשוואת הסל שלי ←</a></header>
<main>
<nav class="crumbs" aria-label="מיקום באתר">${bc.map(([t, h], i) => i === bc.length - 1 && h == null ? `<span>${esc(t)}</span>` : `<a href="${esc(h)}">${esc(t)}</a>`).join(" › ")}</nav>
${body}
<p class="upd">המחירים מתוך הקבצים שהרשתות מפרסמות לפי חוק המזון (שקיפות מחירים)${when ? `, עודכנו ב-${esc(when)}` : ""}. מחיר בסניף מסוים יכול להיות שונה; לפני קנייה כדאי לבדוק באפליקציה לפי האזור שלכם.</p>
</main>
<footer class="foot"><a href="${up}index.html">סל חכם: השוואת מחירים בסופר</a> · <a href="${up}prices/index.html">מחירון</a> · <a href="${up}prices/chains.html">איזו רשת הכי זולה</a> · <a href="${up}index.html#/privacy">פרטיות</a> · <a href="${up}index.html#/terms">תנאי שימוש</a></footer>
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
      const best = p.chains[0], worst = p.chains[p.chains.length - 1];
      const full = `${p.name}${p.size && !p.name.includes(p.size) ? ` ${p.size}` : ""}`;
      const saving = worst.min - best.min;
      const old = histMin?.(p.bc);
      const trend = old && best.min > 0 && Math.abs(old - best.min) >= 0.05
        ? `<p>לפני כחודש המחיר הזול ביותר היה ${nis(old)}: המוצר ${best.min < old ? "<b class=\"down\">הוזל</b>" : "<b class=\"up\">התייקר</b>"} מאז ב-${nis(Math.abs(old - best.min))}.</p>` : "";
      const sales = p.chains.filter((c) => c.sale);
      const similar = (byCat.get(p.cat) || []).filter((q) => q !== p).slice(0, 400)
        .map((q) => ({ q, s: q.name.split(" ").filter((w) => w.length > 1 && p.name.split(" ").includes(w)).length })).filter((x) => x.s > 0)
        .sort((a, b) => b.s - a.s).slice(0, 8).map((x) => x.q);
      page(`prices/p/${p.bc}.html`, {
        depth: 2,
        title: `${full}: מחיר בכל הרשתות, הכי זול ב${chainName(best.c)} · סל חכם`,
        desc: `${full} – המחיר הזול ביותר היום ${nis(best.min)} ב${chainName(best.c)}. השוואת מחירים ב-${p.chains.length} רשתות וב-${p.n} סניפים${sales.length ? `, כולל ${sales.length} מבצעים` : ""}.`,
        crumbs: [[catName(p.cat), "../" + catFile(p.cat)], [p.name, null]],
        ld: { "@context": "https://schema.org", "@type": "Product", name: full, ...(p.maker ? { brand: { "@type": "Brand", name: p.maker } } : {}),
          gtin13: p.bc.length === 13 ? p.bc : undefined, ...(p.img ? { image: p.img } : {}),
          offers: { "@type": "AggregateOffer", priceCurrency: "ILS", lowPrice: best.min.toFixed(2), highPrice: Math.max(...p.chains.map((c) => c.max)).toFixed(2), offerCount: p.n } },
        body: `<article class="prod">
${p.img ? `<img class="pimg" src="${esc(p.img)}" alt="${esc(full)}" width="120" height="120" loading="lazy">` : ""}
<div>
<h1>${esc(full)}</h1>
${p.maker ? `<p class="muted">${esc(p.maker)}</p>` : ""}
<p class="big">הכי זול: <b>${nis(best.min)}</b> ב${esc(chainName(best.c))}</p>
<p>נמכר ב-${p.n} סניפים של ${p.chains.length} רשתות.${saving >= 0.5 ? ` ההפרש בין הרשת הזולה ליקרה: <b>${nis(saving)}</b> (${Math.round((saving / worst.min) * 100)}%).` : ""}</p>
${trend}
<a class="btn" href="../../index.html#/p/${p.bc}">המחיר בסניפים באזור שלי ←</a>
</div>
</article>
<h2>המחיר בכל רשת</h2>
<div class="tbl"><table>
<thead><tr><th>רשת</th><th>הכי זול</th><th>מחיר נפוץ</th><th>הכי יקר</th><th>סניפים</th><th>מבצע פתוח לכולם</th></tr></thead>
<tbody>${p.chains.map((c) => `<tr><td>${esc(chainName(c.c))}</td><td><b>${nis(c.min)}</b></td><td>${nis(c.med)}</td><td>${nis(c.max)}</td><td>${c.n}</td><td>${c.sale ? `${nis(c.sale.price)} ליח'${c.sale.minQty > 1 ? ` בקניית ${c.sale.minQty}` : ""}${c.sale.until ? ` (עד ${c.sale.until.slice(8, 10)}/${c.sale.until.slice(5, 7)})` : ""}` : "—"}</td></tr>`).join("")}</tbody>
</table></div>
${similar.length ? `<h2>מוצרים דומים</h2><ul class="list">${similar.map((q) => `<li><a href="${q.bc}.html">${esc(q.name)}</a> <span>מ-${nis(q.chains[0].min)}</span></li>`).join("")}</ul>` : ""}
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
<ul class="list">${l.slice(0, 500).map((q) => `<li><a href="../p/${q.bc}.html">${esc(q.name)}</a> <span>מ-${nis(q.chains[0].min)} · ${esc(chainName(q.chains[0].c))}</span></li>`).join("")}</ul>`,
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

    // ---------- דף הפתיחה של המחירון ----------
    page("prices/index.html", {
      depth: 1,
      title: "מחירון סופרמרקטים: מחירי מוצרים בכל הרשתות · סל חכם",
      desc: "מחירים מעודכנים של אלפי מוצרים בכל רשתות המזון והפארם בישראל, לפי קטגוריה ולפי עיר, ודירוג הרשתות מהזולה ליקרה.",
      body: `<h1>מחירון: כל המחירים בכל הרשתות</h1>
<p>המחירים הרשמיים שהרשתות מפרסמות, מתעדכנים כמה פעמים ביום. בחרו קטגוריה או עיר, או <a href="../index.html">חפשו מוצר באפליקציה</a>.</p>
<p><a class="btn" href="chains.html">איזו רשת הכי זולה? ←</a></p>
<h2>קטגוריות</h2>
<ul class="tiles">${cats.map((i) => `<li><a href="${catFile(i)}">${catIcon(i)} ${esc(catName(i))} <span>${byCat.get(i).length.toLocaleString("he-IL")}</span></a></li>`).join("")}</ul>
<h2>ערים</h2>
<ul class="tiles cities">${cityList.map(([city, l]) => `<li><a href="city/${cityCode(city)}.html">${esc(city)} <span>${l.length}</span></a></li>`).join("")}</ul>`,
    });

    writeFileSync(join(dir, "seo.css"), CSS);
    writeFileSync(join(OUT, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[SITE, ...urls].map((u) => `<url><loc>${esc(u)}</loc><lastmod>${day}</lastmod></url>`).join("\n")}\n</urlset>\n`);
    writeFileSync(join(OUT, "robots.txt"), `User-agent: *\nAllow: /\nSitemap: ${SITE}sitemap.xml\n`);
    return { products: chosen.length, cities: cityList.length, chains: chainRank.length };
  }
  return { add, write };
}

const CSS = `:root{--bg:#f7f8fa;--card:#fff;--ink:#14181f;--muted:#5d6675;--line:#e3e6ec;--brand:#0f9d58;--up:#c62828;--down:#0b8043}
@media (prefers-color-scheme:dark){:root{--bg:#101318;--card:#181c23;--ink:#eef1f5;--muted:#a3abb8;--line:#2a303a;--brand:#34c77b;--up:#ff6b6b;--down:#4cd68a}}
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
.up{color:var(--up)}.down{color:var(--down)}
.list{list-style:none;padding:0;margin:0;background:var(--card);border:1px solid var(--line);border-radius:14px}.list li{padding:9px 14px;border-bottom:1px solid var(--line)}.list li:last-child{border-bottom:0}.list span{color:var(--muted);font-size:14px;margin-inline-start:6px}
.tiles{list-style:none;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:8px}.tiles a{display:block;padding:10px 14px;background:var(--card);border:1px solid var(--line);border-radius:12px;color:var(--ink);text-decoration:none}.tiles span{color:var(--muted);font-size:13px}
.foot{text-align:center;padding:24px 16px;color:var(--muted);font-size:14px}
@media (max-width:560px){.prod{flex-direction:column}.pimg{width:96px;height:96px}h1{font-size:22px}.cta{padding:7px 12px;font-size:14px}}
`;
