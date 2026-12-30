// דף הבית ומה שהוא צריך. משמש גם את האפליקציה וגם את הבנייה (build-static.mjs),
// ששותלת את דף הבית המוכן בתוך index.html כדי שיוצג עוד לפני שהקוד נטען
export const esc = (s = "") => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const ils = (n) => (n == null ? "—" : "₪" + n.toLocaleString("he-IL", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const EMOJI = [[/לכלב|לחתול|חתולים|כלבים/, "🐾"], [/סבון|שמפו|מרכך|אקונומיקה|כביסה|דאודורנט|תחליב|סרום|קרם (?:פנים|ידיים|גוף|לחות|הגנה|לטיפוח|לעור)|טיפוח|לעור|מסכת|מסיכת|איפור|מייקאפ|שפתון|בושם|שיער|גילוח|נוזל כלים/, "🧴"], [/^בירה/, "🍺"], [/^יין /, "🍷"], [/ברוקולי|כרובית|אפונה|שעועית/, "🥦"], [/שוקולד|ופל|במבה|ביסלי|חטיף|עוגי|ממתק|סוכרי|מרשמלו|גומי|מסטיק|ביסקוויט/, "🍫"], [/חלב|שמנת|יוגורט|מעדן|גבינ|קוטג|חמאה/, "🥛"], [/לחם|פית|לחמני|חלה|באגט/, "🍞"], [/ביצ/, "🥚"], [/קפה|נס |אספרסו/, "☕"], [/תה /, "🍵"], [/שוקולד|ופל|במבה|ביסלי|חטיף|עוגי|ממתק|סוכרי/, "🍫"], [/שמן/, "🫒"], [/פסטה|ספגטי|אטריות/, "🍝"], [/אורז/, "🍚"], [/עוף|שניצל|בשר|נקניק|קבב|המבורגר/, "🍗"], [/דג|טונה|סלמון/, "🐟"], [/מיץ|משקה|קולה|מים|סודה|בירה|יין/, "🥤"], [/נייר|טואלט|מגבות/, "🧻"], [/סבון|שמפו|מרכך|ניקוי|אקונומיקה|כביסה|כלים/, "🧴"], [/תפוח|בננ|ירק|פרי|עגבני|מלפפון/, "🍎"], [/דגני|קורנפלקס|גרנולה/, "🥣"], [/גלידה|ארטיק/, "🍦"], [/רוטב|קטשופ|מיונז|חומוס|טחינה/, "🥫"]];
export const emojiFor = (name = "") => (EMOJI.find(([re]) => re.test(name)) || [, "🛍️"])[1];
// תמונה אמיתית אם יש; אם אין או שנכשלה בטעינה, איור לפי קטגוריה
export const img = (src, cls = "s-img", name = "") => src
  ? `<img class="${cls}" src="${esc(src)}" alt="" loading="lazy" referrerpolicy="no-referrer" data-ph="${emojiFor(name)}" onerror="this.outerHTML='<div class=&quot;'+this.className+' ph&quot;>'+this.dataset.ph+'</div>'">`
  : `<div class="${cls} ph">${emojiFor(name)}</div>`;

// שמות הקטגוריות (אותו סדר כמו CATEGORIES ב-lib/names.mjs)
export const CATS = [["תינוקות", "👶"], ["חיות מחמד", "🐶"], ["ניקיון ונייר", "🧻"], ["טיפוח ופארם", "🧴"], ["יין ואלכוהול", "🍷"], ["פירות וירקות", "🍎"], ["משקאות", "🥤"],
  ["חלב, גבינות וביצים", "🥛"], ["בשר, עוף ודגים", "🥩"], ["קפואים", "🧊"], ["חטיפים וממתקים", "🍫"], ["לחם ומאפים", "🍞"], ["מכולת ושימורים", "🥫"]];
const CAT_ORDER = [7, 12, 10, 11, 8, 6, 5, 9, 2, 3, 0, 4, 1];
// גוון הרקע של כל אריח, לפי מספר הקטגוריה
const CAT_HUE = [330, 30, 200, 300, 345, 100, 195, 265, 5, 210, 15, 35, 50];
// אייקוני תלת-ממד: Fluent Emoji של מיקרוסופט (רישיון MIT, public/cats/LICENSE.txt)
export const catTiles = (active = null) => CAT_ORDER.map((i, k) => `<a class="cat-tile ${i === active ? "on" : ""}" href="#/c/${i}" style="--i:${k};--h:${CAT_HUE[i]}"><img src="cats/${i}.png" alt="" width="256" height="256" loading="lazy" decoding="async"><b>${esc(CATS[i][0])}</b></a>`).join("");
export const narrow = () => typeof matchMedia === "function" && matchMedia("(max-width: 720px)").matches;
const QUICK = ["מחיר מפוקח", "חלב 3%", "לחם אחיד", "ביצים L", "במבה", "קוטג'", "קפה נמס", "שמן קנולה", "פסטה", "אורז", "נייר טואלט"];

export function searchHTML(big, value = "") {
  return `
  <div class="search" id="search">
    <div class="search-box">
      <svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M10 2a8 8 0 0 1 6.32 12.9l5.39 5.4-1.41 1.4-5.4-5.38A8 8 0 1 1 10 2Zm0 2a6 6 0 1 0 0 12 6 6 0 0 0 0-12Z"/></svg>
      <input id="q" type="search" autocomplete="off" value="${esc(value)}" placeholder="${big ? (narrow() ? "מה קונים היום?" : "מה קונים היום? אפשר לכתוב חופשי, שם, מותג או ברקוד") : "חיפוש מוצר נוסף…"}" aria-label="חיפוש מוצר: אפשר לכתוב חופשי, שם, מותג או ברקוד">
      <button class="scan-btn" id="qScan" type="button" title="סריקת ברקוד במצלמה" aria-label="סריקת ברקוד">
        <svg viewBox="0 0 24 24" width="22" height="22"><path fill="currentColor" d="M3 5a2 2 0 0 1 2-2h3v2H5v3H3V5Zm13-2h3a2 2 0 0 1 2 2v3h-2V5h-3V3ZM3 16h2v3h3v2H5a2 2 0 0 1-2-2v-3Zm16 0h2v3a2 2 0 0 1-2 2h-3v-2h3v-3ZM7 7h2v10H7V7Zm3 0h1v10h-1V7Zm2 0h2v10h-2V7Zm3 0h1v10h-1V7Zm2 0h1v10h-1V7Z"/></svg>
      </button>
      <button class="search-go" id="qGo">חיפוש</button>
    </div>
    <div class="suggest" id="qSuggest"></div>
  </div>`;
}

export const homeHTML = (more = "") => `
    <section class="hero">
      <div class="hero-float" aria-hidden="true"><img src="cats/cart.png" alt=""><img src="cats/7.png" alt=""><img src="cats/11.png" alt=""><img src="cats/5.png" alt=""></div>
      <span class="live"><i></i>32 רשתות · מחירים מתעדכנים כמה פעמים ביום</span>
      <h1>איפה הכי <span class="grad">זול</span> היום?</h1>
      <p>חפשו מוצר, בנו סל, ונראה לכם באיזה סופר תשלמו הכי פחות. בלי בלגן.</p>
      ${searchHTML(true)}
      <div class="quick">${QUICK.map((q, i) => `<button class="chip" data-quick="${esc(q)}" style="--i:${i}">${esc(q)}</button>`).join("")}</div>
    </section>
    <div id="fixedCard"></div>
    <div class="tools-row fade-up" style="--i:2">
      <a class="tool" href="#/receipt"><span>🧾</span>סריקת קבלה</a>
      <button class="tool" type="button" id="homeVoice"><span>🗣️</span>הוספה בקול</button>
      <a class="tool" href="#/lists"><span>📂</span>הרשימות שלי</a>
      <a class="tool" href="#/savings"><span>📊</span>כמה חסכתי</a>
    </div>
    <a class="deals-banner fade-up" href="#/deals" style="--i:2">
      <span class="db-emoji">🔥</span>
      <span><b id="homeArea">המציאות של היום</b><small>המבצעים עם ההנחה הכי גדולה באזור שלכם, מתעדכן כמה פעמים ביום</small></span>
      <span class="db-go">לכל המבצעים ←</span>
    </a>
    <div id="homeMore">${more}</div>
    <h2 class="section-title">מה קונים היום?</h2>
    <div class="cat-grid">${catTiles()}</div>
    <section class="how">
      <div class="how-card" style="--i:0"><div class="n">📍</div><h3>בוחרים אזור</h3><p>עיר או רחוב, ומקבלים את כל הסניפים באזור.</p></div>
      <div class="how-card" style="--i:1"><div class="n">🔎</div><h3>מחפשים מוצר</h3><p>רואים מיד את הסניף הכי זול, כולל מבצעים.</p></div>
      <div class="how-card" style="--i:2"><div class="n">🧺</div><h3>בונים סל</h3><p>מוסיפים מוצרים ומשנים כמויות בלחיצה.</p></div>
      <div class="how-card" style="--i:3"><div class="n">🏆</div><h3>יודעים לאן ללכת</h3><p>דירוג של הסופרים לפי מחיר הסל כולו.</p></div>
    </section>`;

/** סלים מוכנים ומחירים מהמדף (data/home.json) */
export const homeMoreHTML = (d) => `${d.baskets?.length ? `<h2 class="section-title">מתחילים מסל מוכן</h2>
    <div class="ready">${d.baskets.map((b) => `<a href="#/basket?l=${b.l.map((bc) => `${encodeURIComponent(bc)}*1`).join(",")}"><span class="r-ic">${esc(b.icon)}</span><b>${esc(b.title)}</b><small>${b.n} מוצרים${b.from ? ` · מ-${ils(b.from)}` : ""}</small><span class="r-go">לסל ←</span></a>`).join("")}</div>` : ""}
    ${d.shelf?.length ? `<h2 class="section-title">מחירים מהמדף <span class="count">· המחיר הכי נמוך בארץ</span></h2>
    <div class="shelf-wrap"><div class="shelf" style="--n:${d.shelf.length}">${shelfItems(d.shelf)}${shelfItems(d.shelf, true)}</div></div>` : ""}`;
// המדף זז לבד: הפריטים מופיעים פעמיים כדי שהתנועה תהיה רציפה. העותק השני מוסתר מקוראי מסך ומהמקלדת
const shelfItems = (list, copy = false) => list.map((p) => `<a href="#/p/${encodeURIComponent(p.bc)}"${copy ? ` aria-hidden="true" tabindex="-1"` : ""}>${img(p.img, "", p.name)}<b><small>מ-</small>${ils(p.low)}</b><span>${esc(p.name)}</span><small>${esc(p.c)}</small></a>`).join("");
