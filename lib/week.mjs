// "מה התייקר השבוע": prices/week.html. השינויים מגיעים מ-weekMoves (lib/history.mjs).
import { dayDate } from "./history.mjs";
import { photoFor } from "../public/home.js";

const MIN_MOVE = 0.03, MAX_MOVE = 0.6, MIN_PRICE = 2, MIN_STORES = 15, SHOW = 25;

export function writeWeek({ page, esc, nis, link, products, chainNames, week, site }) {
  const from = dayDate(week.from).toLocaleDateString("he-IL", { timeZone: "UTC", day: "numeric", month: "numeric" });
  const by = new Map(), chains = new Map();
  for (const m of week.moves) {
    const p = products.get(m.bc), d = m.now / m.old - 1;
    // המוצר חייב להימכר ברשת גם היום
    const c = p?.chains.find((x) => chainNames[x.c] === m.chain);
    if (!c || m.old < MIN_PRICE || Math.abs(d) < MIN_MOVE || Math.abs(d) > MAX_MOVE) continue;
    const k = `${m.bc}|${d > 0}`;
    if (!by.has(k)) by.set(k, { p, up: d > 0, l: [] });
    by.get(k).l.push({ ...m, d, n: c.n });
    const g = chains.get(m.chain) || chains.set(m.chain, { up: 0, down: 0 }).get(m.chain);
    g[d > 0 ? "up" : "down"]++;
  }
  const all = [...by.values()].map((x) => {
    x.l.sort((a, b) => b.n - a.n);
    x.stores = x.l.reduce((a, q) => a + q.n, 0);
    x.d = x.l.reduce((a, q) => a + q.d * q.n, 0) / x.stores;
    return x;
  });
  const ups = all.filter((x) => x.up).length, downs = all.length - ups;
  // כמה טעמים של אותו מוצר שהתייקרו יחד מופיעים פעם אחת
  const top = (up) => {
    const seen = new Set();
    return all.filter((x) => x.up === up && x.stores >= MIN_STORES).sort((a, b) => Math.abs(b.d) * Math.log2(b.stores) - Math.abs(a.d) * Math.log2(a.stores))
      .filter((x) => { const k = `${x.p.name.split(" ").slice(0, 2).join(" ")}|${x.l[0].chain}|${x.l[0].now}`; return !seen.has(k) && seen.add(k); }).slice(0, SHOW);
  };
  const pc = (d) => `${Math.round(Math.abs(d) * 100)}%`;
  const WA = `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="#25D366" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2z"/><path fill="#fff" d="M8.9 7.1c.2-.5.5-.6.8-.6h.7c.2 0 .5.1.7.6l.9 2.2c.1.2 0 .5-.2.7l-.6.7c.7 1.4 1.9 2.6 3.3 3.3l.7-.6c.2-.2.5-.3.7-.2l2.2.9c.5.2.6.5.6.7v.7c0 .3-.1.6-.5.8-2.9 1.1-7.5-1.4-9.5-5-.8-1.5-.9-3-.4-4.2z"/></svg>`;
  // תמונת מוצר אמיתית אם יש, אחרת תמונת אווירה לפי קטגוריה
  const card = (x) => `<article class="wk-card">
    <img class="wk-img${x.p.img ? "" : " gen"}" src="${x.p.img ? esc(x.p.img) : `../${photoFor(x.p.name, x.p.cat)}`}" alt="" width="120" height="120" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='../${photoFor(x.p.name, x.p.cat)}';this.classList.add('gen')">
    <div class="wk-txt"><b class="wk-name">${link(x.p.bc, x.p.name)}</b>
    <span class="wk-prices">${x.l.slice(0, 3).map((q) => `${esc(q.chain)}: היה <s>${nis(q.old)}</s> ← עכשיו <b>${nis(q.now)}</b>`).join("<br>")}${x.l.length > 3 ? `<br>ועוד ${x.l.length - 3} רשתות` : ""}</span></div>
    <span class="wk-badge ${x.up ? "up" : "down"}">${x.up ? "▲" : "▼"} ${pc(x.d)}</span></article>`;
  const rises = top(true), drops = top(false);
  const say = `מאז ${from}: ${ups.toLocaleString("he-IL")} מוצרים נפוצים התייקרו ו-${downs.toLocaleString("he-IL")} הוזלו`;
  const share = `https://wa.me/?text=${encodeURIComponent(`📈 מה התייקר השבוע בסופר?\n${say}\n${site}prices/week.html`)}`;
  const chainRows = [...chains].sort((a, b) => b[1].up - a[1].up || b[1].down - a[1].down);
  const maxChain = Math.max(1, ...chainRows.map(([, g]) => Math.max(g.up, g.down)));
  page("prices/week.html", {
    depth: 1, title: "מה התייקר השבוע בסופר, ומה הוזל · זול בסל",
    desc: `${say}. הרשימה המלאה לפי רשת, מתוך המחירים הרשמיים.`,
    crumbs: [["מה התייקר השבוע", null]],
    body: `<section class="wk-top">
<div class="wk-float" aria-hidden="true"><img src="../cats-photo/cart.svg" alt="" width="110" height="110"><img src="../cats-photo/5.svg" alt="" width="110" height="110"><img src="../cats-photo/7.svg" alt="" width="110" height="110"><img src="../cats-photo/11.svg" alt="" width="110" height="110"></div>
<span class="wk-live"><i></i>מתעדכן עם המחירים · מאז ${from}</span>
<h1>מה <span>התייקר</span> השבוע?</h1>
<p>מוצרים נפוצים שמחירם זז ברשת אחת לפחות, מתוך המחירים הרשמיים שהרשתות מפרסמות.</p>
<div class="wk-stats">
<div class="wk-stat up"><strong>${ups.toLocaleString("he-IL")}</strong><small>מוצרים התייקרו</small></div>
<div class="wk-stat down"><strong>${downs.toLocaleString("he-IL")}</strong><small>מוצרים הוזלו</small></div>
</div>
<p class="wk-share"><a class="btn wk-wa" href="${esc(share)}" target="_blank" rel="noopener">${WA} שיתוף בוואטסאפ</a></p>
</section>
<h2 class="wk-h up">▲ התייקרו</h2>${rises.length ? `<div class="wk-grid">${rises.map(card).join("")}</div>` : "<p>לא מצאנו התייקרויות בולטות.</p>"}
<h2 class="wk-h down">▼ הוזלו</h2>${drops.length ? `<div class="wk-grid">${drops.map(card).join("")}</div>` : "<p>לא מצאנו הוזלות בולטות.</p>"}
${chains.size ? `<h2 class="wk-h">לפי רשת</h2><div class="wk-chains">${chainRows.map(([c, g]) => `<div class="wk-chain"><b>${esc(c)}</b><span class="wk-bars"><span class="wk-bar up" style="width:${Math.round(g.up / maxChain * 100)}%"></span><span class="wk-bar down" style="width:${Math.round(g.down / maxChain * 100)}%"></span></span><span class="wk-nums"><b class="up">▲ ${g.up}</b> <b class="down">▼ ${g.down}</b></span></div>`).join("")}</div>` : ""}
<p class="muted">נבדק המחיר הרגיל, בלי מבצעים, במוצרים שנמכרים בהרבה סניפים. שינוי נספר רק כשהמחיר זז ברוב סניפי הרשת, ב-3% לפחות. שינוי של יותר מ-60% לא נספר, כי ייתכן שזו טעות בקובץ של הרשת.</p>
<p><a href="report.html">מדד זול בסל החודשי</a> · <a href="guide/index.html">מדריכי חיסכון</a></p>`,
  });
  return all.length;
}
