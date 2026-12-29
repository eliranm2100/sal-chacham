// "מה התייקר השבוע": prices/week.html. השינויים מגיעים מ-weekMoves (lib/history.mjs).
import { dayDate } from "./history.mjs";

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
  const li = (x) => `<li>${link(x.p.bc, x.p.name)} <b class="${x.up ? "up" : "down"}">${x.up ? "+" : "−"}${pc(x.d)}</b><br><span style="margin:0">${x.l.slice(0, 3).map((q) => `${esc(q.chain)}: מ-${nis(q.old)} ל-${nis(q.now)}`).join(" · ")}${x.l.length > 3 ? ` · ועוד ${x.l.length - 3} רשתות` : ""}</span></li>`;
  const rises = top(true), drops = top(false);
  const say = `מאז ${from}: ${ups.toLocaleString("he-IL")} מוצרים נפוצים התייקרו ו-${downs.toLocaleString("he-IL")} הוזלו`;
  const share = `https://wa.me/?text=${encodeURIComponent(`📈 מה התייקר השבוע בסופר?\n${say}\n${site}prices/week.html`)}`;
  page("prices/week.html", {
    depth: 1, title: "מה התייקר השבוע בסופר, ומה הוזל · זול בסל",
    desc: `${say}. הרשימה המלאה לפי רשת, מתוך המחירים הרשמיים.`,
    crumbs: [["מה התייקר השבוע", null]],
    body: `<h1>📈 מה התייקר השבוע?</h1>
<p>מאז ${from}: <b class="up">${ups.toLocaleString("he-IL")}</b> מוצרים נפוצים התייקרו ברשת אחת לפחות, ו-<b class="down">${downs.toLocaleString("he-IL")}</b> הוזלו.</p>
<p><a class="btn" href="${esc(share)}" target="_blank" rel="noopener">שיתוף בוואטסאפ</a></p>
<h2>התייקרו</h2>${rises.length ? `<ul class="list">${rises.map(li).join("")}</ul>` : "<p>לא מצאנו התייקרויות בולטות.</p>"}
<h2>הוזלו</h2>${drops.length ? `<ul class="list">${drops.map(li).join("")}</ul>` : "<p>לא מצאנו הוזלות בולטות.</p>"}
${chains.size ? `<h2>לפי רשת</h2><div class="tbl"><table><thead><tr><th>רשת</th><th>התייקרו</th><th>הוזלו</th></tr></thead><tbody>${[...chains].sort((a, b) => b[1].up - a[1].up || b[1].down - a[1].down).map(([c, g]) => `<tr><td>${esc(c)}</td><td><b class="up">${g.up}</b></td><td><b class="down">${g.down}</b></td></tr>`).join("")}</tbody></table></div>` : ""}
<p class="muted">נבדק המחיר הרגיל, בלי מבצעים, במוצרים שנמכרים בהרבה סניפים. שינוי נספר רק כשהמחיר זז ברוב סניפי הרשת, ב-3% לפחות. שינוי של יותר מ-60% לא נספר, כי ייתכן שזו טעות בקובץ של הרשת.</p>
<p><a href="report.html">מדד זול בסל החודשי</a> · <a href="guide/index.html">מדריכי חיסכון</a></p>`,
  });
  return all.length;
}
