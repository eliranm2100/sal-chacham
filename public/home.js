// דף הבית ומה שהוא צריך. משמש גם את האפליקציה וגם את הבנייה (build-static.mjs),
// ששותלת את דף הבית המוכן בתוך index.html כדי שיוצג עוד לפני שהקוד נטען
export const esc = (s = "") => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const ils = (n) => (n == null ? "—" : "₪" + n.toLocaleString("he-IL", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
// מוצר בלי תמונה אמיתית מקבל תמונת אווירה גנרית לפי סוג המוצר (public/cats-photo),
// בלי אריזות ממותגות, במקום אימוג'י ענק. הערך הוא מספר הקטגוריה של התמונה
const PHOTO = [[/לכלב|לחתול|חתולים|כלבים/, "1"], [/חיתול|מגבונים לתינוק|תרכובת מזון|מטרנה|סימילאק/, "0"],
  [/אקונומיקה|כביסה|נוזל כלים|ספוג|שקיות אשפה/, "2"], [/סבון|שמפו|מרכך|דאודורנט|תחליב|סרום|קרם|טיפוח|איפור|בושם|שיער|גילוח/, "3"],
  [/^בירה|^יין /, "4"], [/ברוקולי|כרובית|אפונה|שעועית|תפוח|בננ|ירק|פרי|עגבני|מלפפון/, "5"],
  [/שוקולד|ופל|במבה|ביסלי|חטיף|עוגי|ממתק|סוכרי|מרשמלו|מסטיק|ביסקוויט/, "10"],
  [/חלב|שמנת|יוגורט|מעדן|גבינ|קוטג|חמאה|ביצ/, "7"], [/לחם|פית|לחמני|חלה|באגט/, "11"],
  [/קפה|נס |אספרסו|תה |שמן|פסטה|ספגטי|אטריות|אורז|דגני|קורנפלקס|גרנולה|רוטב|קטשופ|מיונז|חומוס|טחינה/, "12"],
  [/עוף|שניצל|בשר|נקניק|קבב|המבורגר|דג|טונה|סלמון/, "8"], [/מיץ|משקה|קולה|מים|סודה/, "6"],
  [/נייר|טואלט|מגבות/, "2"], [/גלידה|ארטיק|קפוא/, "9"]];
export const photoFor = (name = "") => `cats-photo/${(PHOTO.find(([re]) => re.test(name)) || [, "cart"])[1]}.svg`;
// תמונה אמיתית אם יש; אם אין או שנכשלה בטעינה, תמונת אווירה לפי סוג המוצר
export const img = (src, cls = "s-img", name = "") => src
  ? `<img class="${cls}" src="${esc(src)}" alt="" loading="lazy" referrerpolicy="no-referrer" data-ph="${photoFor(name)}" onerror="this.onerror=null;this.src=this.dataset.ph;this.classList.add('ph-img')">`
  : `<img class="${cls} ph-img" src="${photoFor(name)}" alt="" loading="lazy" decoding="async">`;

// שמות הקטגוריות (אותו סדר כמו CATEGORIES ב-lib/names.mjs)
export const CATS = [["תינוקות", "👶"], ["חיות מחמד", "🐶"], ["ניקיון ונייר", "🧻"], ["טיפוח ופארם", "🧴"], ["יין ואלכוהול", "🍷"], ["פירות וירקות", "🍎"], ["משקאות", "🥤"],
  ["חלב, גבינות וביצים", "🥛"], ["בשר, עוף ודגים", "🥩"], ["קפואים", "🧊"], ["חטיפים וממתקים", "🍫"], ["לחם ומאפים", "🍞"], ["מכולת ושימורים", "🥫"]];
const CAT_ORDER = [7, 12, 10, 11, 8, 6, 5, 9, 2, 3, 0, 4, 1];
// גוון הרקע של כל אריח, לפי מספר הקטגוריה
const CAT_HUE = [330, 30, 200, 300, 345, 100, 195, 265, 5, 210, 15, 35, 50];
// אריחי קטגוריות: בגריד הגדול תמונת אוכל מלאה (public/cats-photo), ברצועה הקטנה אייקון תלת-ממד
// (Fluent Emoji של מיקרוסופט, רישיון MIT, public/cats/LICENSE.txt), כי בגודל 26px תמונה לא קריאה
export const catTiles = (active = null, photo = false) => CAT_ORDER.map((i, k) => photo
  ? `<a class="cat-tile photo ${i === active ? "on" : ""}" href="#/c/${i}" style="--i:${k};--h:${CAT_HUE[i]}" aria-label="${esc(CATS[i][0])}"><img src="cats-photo/${i}.svg" alt="" width="640" height="640" loading="lazy" decoding="async"><b>${esc(CATS[i][0])}</b></a>`
  : `<a class="cat-tile ${i === active ? "on" : ""}" href="#/c/${i}" style="--i:${k};--h:${CAT_HUE[i]}"><img src="cats/${i}.png" alt="" width="256" height="256" loading="lazy" decoding="async"><b>${esc(CATS[i][0])}</b></a>`).join("");
export const narrow = () => typeof matchMedia === "function" && matchMedia("(max-width: 720px)").matches;
const QUICK = ["מחיר מפוקח", "חלב 3%", "לחם אחיד", "ביצים L", "במבה", "קוטג'", "קפה נמס", "שמן קנולה", "פסטה", "אורז", "נייר טואלט"];


// אייקוני SVG נקיים (קו אחד, צבע מהטקסט) במקום אימוג'י בשורת הכלים ובכרטיסי ההסבר
const ICON = {
  receipt: '<path d="M6 3h12v18l-2-1.6L14 21l-2-1.6L10 21l-2-1.6L6 21z"/><path d="M9 8h6M9 12h6"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>',
  list: '<rect x="5" y="4" width="14" height="17" rx="2.5"/><path d="M9 4.5V3h6v1.5M9 10h6M9 14h6M9 18h4"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-8M21 20H3"/>',
  flame: '<path d="M12 3c1 3.5-3.5 5-3.5 9a3.5 3.5 0 0 0 7 0c0-1.5-.8-2.6-1.6-3.7C15.6 10 17 11.7 17 14a5 5 0 0 1-10 0c0-5 4-6.5 5-11z"/>',
  pin: '<path d="M12 21s-6.5-5.3-6.5-10.4A6.5 6.5 0 0 1 12 4a6.5 6.5 0 0 1 6.5 6.6C18.5 15.7 12 21 12 21z"/><circle cx="12" cy="10.5" r="2.3"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/>',
  basket: '<path d="M4 9h16l-1.6 9.2a2 2 0 0 1-2 1.8H7.6a2 2 0 0 1-2-1.8z"/><path d="M8 9l3.2-5.5M16 9l-3.2-5.5M9 13v3.5M12 13v3.5M15 13v3.5"/>',
  trophy: '<path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 5H4.5a2.5 2.5 0 0 0 2.6 4.5M17 5h2.5a2.5 2.5 0 0 1-2.6 4.5M12 14v3M8.5 20h7M10 17h4l.7 3H9.3z"/>',
};
const icon = (n) => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[n]}</svg>`;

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
      <div class="hero-float" aria-hidden="true"><img src="cats-photo/cart.svg" alt=""><img src="cats-photo/7.svg" alt=""><img src="cats-photo/11.svg" alt=""><img src="cats-photo/5.svg" alt=""></div>
      <span class="live"><i></i>32 רשתות · מתעדכן כמה פעמים ביום</span>
      <h1>איפה הכי <span class="grad">זול</span> היום?</h1>
      <p>חפשו מוצר, בנו סל, ונראה לכם באיזה סופר תשלמו הכי פחות. בלי בלגן.</p>
      ${searchHTML(true)}
      <div class="quick">${QUICK.map((q, i) => `<button class="chip" data-quick="${esc(q)}" style="--i:${i}">${esc(q)}</button>`).join("")}</div>
    </section>
    <div id="fixedCard"></div>
    <div class="tools-row fade-up" style="--i:2">
      <a class="tool" href="#/receipt">${icon("receipt")}סריקת קבלה</a>
      <button class="tool" type="button" id="homeVoice">${icon("mic")}הוספה בקול</button>
      <a class="tool" href="#/lists">${icon("list")}הרשימות שלי</a>
      <a class="tool" href="#/savings">${icon("chart")}כמה חסכתי</a>
    </div>
    <a class="deals-banner fade-up" href="#/deals" style="--i:2">
      <span class="db-emoji">${icon("flame")}</span>
      <span><b id="homeArea">המציאות של היום</b><small>המבצעים עם ההנחה הכי גדולה באזור שלכם, מתעדכן כמה פעמים ביום</small></span>
      <span class="db-go">לכל המבצעים ←</span>
    </a>
    <div id="homeMore">${more}</div>
    <h2 class="section-title">מה קונים היום?</h2>
    <div class="cat-grid">${catTiles(null, true)}</div>
    <section class="how">
      <div class="how-card" style="--i:0"><div class="n">${icon("pin")}</div><h3>בוחרים אזור</h3><p>עיר או רחוב, ומקבלים את כל הסניפים באזור.</p></div>
      <div class="how-card" style="--i:1"><div class="n">${icon("search")}</div><h3>מחפשים מוצר</h3><p>רואים מיד את הסניף הכי זול, כולל מבצעים.</p></div>
      <div class="how-card" style="--i:2"><div class="n">${icon("basket")}</div><h3>בונים סל</h3><p>מוסיפים מוצרים ומשנים כמויות בלחיצה.</p></div>
      <div class="how-card" style="--i:3"><div class="n">${icon("trophy")}</div><h3>יודעים לאן ללכת</h3><p>דירוג של הסופרים לפי מחיר הסל כולו.</p></div>
    </section>`;

// תמונה לכל סל מוכן לפי המזהה שלו ב-lib/seo-pages.mjs
const BASKET_PHOTO = { basic: "cart", breakfast: "7", movie: "10", cleaning: "2", shabbat: "11", "rosh-hashana": "4", pesach: "4", chanuka: "10", baby: "0" };
/** סלים מוכנים ומחירים מהמדף (data/home.json) */
export const homeMoreHTML = (d) => `${d.baskets?.length ? `<h2 class="section-title">מתחילים מסל מוכן</h2>
    <div class="ready">${d.baskets.map((b) => `<a href="#/basket?l=${b.l.map((bc) => `${encodeURIComponent(bc)}*1`).join(",")}"><img class="r-ic" src="cats-photo/${BASKET_PHOTO[b.id] || "cart"}.svg" alt="" width="640" height="640" loading="lazy" decoding="async"><b>${esc(b.title)}</b><small>${b.n} מוצרים${b.from ? ` · מ-${ils(b.from)}` : ""}</small><span class="r-go">לסל ←</span></a>`).join("")}</div>` : ""}
    ${d.shelf?.length ? `<h2 class="section-title">מחירים מהמדף <span class="count">· המחיר הכי נמוך בארץ</span></h2>
    <div class="shelf-wrap"><div class="shelf" style="--n:${d.shelf.length}">${shelfItems(d.shelf)}${shelfItems(d.shelf, true)}</div></div>` : ""}`;
// המדף זז לבד: הפריטים מופיעים פעמיים כדי שהתנועה תהיה רציפה. העותק השני מוסתר מקוראי מסך ומהמקלדת
const shelfItems = (list, copy = false) => list.map((p) => `<a href="#/p/${encodeURIComponent(p.bc)}"${copy ? ` aria-hidden="true" tabindex="-1"` : ""}>${img(p.img, "", p.name)}<b><small>מ-</small>${ils(p.low)}</b><span>${esc(p.name)}</span><small>${esc(p.c)}</small></a>`).join("");
