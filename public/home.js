// דף הבית ומה שהוא צריך. משמש גם את האפליקציה וגם את הבנייה (build-static.mjs),
// ששותלת את דף הבית המוכן בתוך index.html כדי שיוצג עוד לפני שהקוד נטען
export const esc = (s = "") => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const ils = (n) => (n == null ? "—" : "₪" + n.toLocaleString("he-IL", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
// מוצר בלי תמונה אמיתית מקבל תמונת אווירה גנרית לפי סוג המוצר (public/cats-photo),
// בלי אריזות ממותגות, במקום אימוג'י ענק. הערך הוא מספר הקטגוריה של התמונה.
// הסדר חשוב: טיפוח/פארם וניקיון לפני מזון, כדי ש"חלב גוף", "קרם הגנה", "מי פה"
// ו"ספריי" לא יקבלו תמונת אוכל. "פרי" נתפס רק כמילה שלמה, לא בתוך "ספריי".
const PHOTO = [
  [/לכלב|לחתול|חתולים|כלבים|מזון יבש ל|חול לחתול|פריסקיז|ויסקאס|פדיגרי|בונזו/, "1"],
  [/חיתול|מגבונים לתינוק|תרכובת מזון|מטרנה|סימילאק|נוטרילון|מוצץ|דייסת|מחית לתינוק|לתינוק|לתינוקות|האגיס|פמפרס/, "0"],
  [/מרכך כביסה|אבקת כביסה|ג'ל כביסה|נוזל כביסה|כביסה|אקונומיקה|נוזל כלים|סבון כלים|מסיר שומנים|מסיר אבנית|מסיר כתמים|מטהר אוויר|שקיות אשפה|שקית אשפה|מטליות|מטלית|ספוג|לניקוי|ניקוי רצפות|נוזל רצפות|מדיח|נייר טואלט|מגבות נייר|ממחטות|טישו|נייר אפיה|נייר כסף|ניילון נצמד|מפיות|מגבונים לניקוי/, "2"],
  [/דאודורנט|דאו(?= |$)|רול[ -]?און|ספריי|תרסיס גוף|בושם|או דה|פרפיום|לנקום|אפטרשייב|מי פה|משחת שיניים|מברשת שיניים|חוט דנטלי|פלסטר|טמפונ|תחבושת|מגן תחתון|מגבונים|שמפו|מרכך שיער|מרכך לשיער|קונדישנר|צבע שיער|צבע לשיער|מסכת|מסיכת|סרום|תחליב|קרם (?:הגנה|פנים|ידיים|גוף|לחות|גילוח|יום|לילה|עיניים|טיפוח|שיזוף)|חלב (?:גוף|פנים|ניקוי)|שמן (?:גוף|שיזוף|שיער)|מי ורדים|מיסלר|סבון|אלסבון|ג'ל רחצה|תחליב רחצה|איפור|מסקרה|מייקאפ|שפתון|לק (?:ציפורניים|ג'ל)|מסיר לק|גילוח|סכיני|שעווה|וזלין|ויטמין|תוסף תזונה|כמוסות|טבליות|אקמול|נורופן|אופטלגין|צמר גפן|קיסמי אוזניים|אלכוהול לחיטוי|טיפוח|לעור|ניוואה|קולגייט|רקסונה|ג'ילט/, "3"],
  [/חומץ|יין לבישול/, "12"],
  [/בירה|בירות|לאגר|אייל|סטאוט|פילזנר|היינקן|גולדסטאר|מכבי בירה|קרלסברג|טובורג|קורונה|הוגרדן|לף|גינס/, "beer"],
  [/ברוקולי|כרובית/, "5"],
  [/^(?:יין)|יין (?:אדום|לבן|רוזה|יבש|מתוק|מבעבע)|וודקה|וויסקי|ויסקי|ערק|ליקר|שמפניה|קאווה|למברוסקו|קברנה|מרלו|שרדונה|סוביניון|טקילה|קוניאק|ברנדי|רום |ג'ין |סיידר|מוסקטו/, "4"],
  [/גלידה|גלידת|ארטיק|שלגון|קרטיב|קפוא|קפואה|מוקפא|פיצה|בורקס|מלאווח|מלוואח|ג'חנון|גחנון|לביבות|בצק עלים|בצק פילו|אדממה|סנפרוסט|קוביות קרח/, "9"],
  [/שוקולד|ופל|וופל|במבה|ביסלי|חטיף|חטיפי|עוגיות|עוגיה|ממתק|סוכרי|מרשמלו|מסטיק|ביסקוויט|צ'יפס|תפוצ'יפס|פרינגלס|דוריטוס|פופקורן|בייגלה|בוטנים|שקדים|אגוזים|אגוזי|גרעינים|פיסטוק|קשיו|חלבה|קרמבו|מנטוס|סוכריות|גומי|טופי|פרלין|כדורי שוקולד|אוזן המן|סופגני|דונאט|קרואסון/, "10"],
  [/מיץ|משקה|קולה|קוקה|פפסי|ספרייט|פאנטה|סודה|מים מינרליים|מי עדן|נביעות|שוופס|פריגת|תפוזינה|נקטר|אייס טי|תה קר|משקה אנרגיה|רד בול|לימונדה|לימונענע|סירופ|תרכיז|חלב (?:סויה|שקדים|אורז|קוקוס|שיבולת)|שוקו(?= |$)/, "6"],
  [/חלב|שמנת|יוגורט|מעדן|גבינ|קוטג|חמאה|מרגרינה|ביצים|ביצה|לבנה|לאבנה|מוצרלה|פרמזן|ריקוטה|גאודה|בולגרית|צפתית|קצפת|קרם גבינה|קרם בישול|פודינג|מילקי|דנונה|אשל/, "7"],
  [/לחם|פיתה|פיתות|לחמני|(?:^| )חלה(?: |$)|חלות|באגט|בגט|טורטיה|לאפה|מאפה|מאפי|עוגה|עוגת|רוגלך|בייגל|פריכיות|פריכית|קרקר|מצה|מצות|כעך|פוקצ'ה|מאפין|לחמית|פירורי לחם/, "11"],
  [/דגני|קורנפלקס|גרנולה|שיבולת שועל|מרק|אבקת מרק|שקדי מרק/, "12"],
  [/עוף|פרגית|כרעיים|כנפיים|שוקיים|חזה עוף|הודו|בקר|בשר|כבש|טלה|שניצל|נקניק|נקניקיות|קבב|המבורגר|סטייק|אנטריקוט|קציצות|פסטרמה|סלמי|שווארמה|כבד|דג(?= |$)|דגים|סלמון|טונה|אמנון|דניס|לברק|בורי|הרינג|סרדינים|מקרל|פילה/, "8"],
  [/ברוקולי|כרובית|תפוחי אדמה|תפו"א|בטטה|גזר|קישוא|חציל|פלפל|עגבני|מלפפון|חסה|כרוב|בצל|שום|אבוקדו|לימון|תפוז|בננ|תפוח|אגס|ענבים|אבטיח|מלון|אפרסק|שזיף|מנגו|אננס|תות|פטל|אוכמניות|רימון|קיווי|קלמנטינ|אשכולית|פומלה|נקטרינ|פטריות|סלק|צנון|ארטישוק|אספרגוס|פטרוזיליה|כוסברה|שמיר|נענע|נבטים|ירקות|פירות|(?:^| )פרי(?: |$| הדר)|סלט ירקות/, "5"],
  [/קפה|נס קפה|אספרסו|תה (?:ירוק|שחור|צמחים|קר)|שקיות תה|חליטת|חליטה|שמן|פסטה|ספגטי|אטריות|נודלס|ראמן|אורז|קוסקוס|בורגול|קינואה|עדשים|שעועית|אפונה|תירס|חומוס|טחינה|פול |קמח|סוכר|מלח|תבלין|פפריקה|כמון|כורכום|אבקת|שמרים|קקאו|דבש|ריבה|סילאן|חמאת בוטנים|ממרח|שימורי|שימורים|רסק|זיתים|חמוצים|מלפפונים במלח|רוטב|קטשופ|מיונז|חרדל|סויה|צ'ילי|חומץ|טופו|פתיתים|מקרוני|רביולי|לזניה|פנקייק|ג'לי|קרם קרמל|קרם קוקוס|תמצית|גריסי|כוסמת|מנה חמה|פירה|קרוטונים|ממתיק|סוכרזית/, "12"],
  [/נייר|מגבות/, "2"]];
export const photoFor = (name = "", cat = -1) => {
  const hit = PHOTO.find(([re]) => re.test(name));
  // שם מובהק (טיפוח/ניקיון/תינוקות/חיות) גובר על קטגוריה, אחרת הקטגוריה מהנתונים עדיפה על ניחוש
  const strong = hit && (["0", "1", "2", "3", "beer"].includes(hit[1]) || /ברוקולי|כרובית|פסטה|ספגטי/.test(name));
  const key = strong ? hit[1] : (cat >= 0 && cat <= 12 ? String(cat) : hit ? hit[1] : "generic");
  return `cats-photo/${key}.svg`;
};
// תמונה אמיתית אם יש; אם אין או שנכשלה בטעינה, תמונת אווירה לפי סוג המוצר
const IMG_HOSTS = new Set(["images.openfoodfacts.org", "img.rami-levy.co.il"]);
export const safeImg = (src = "") => { try { const u = new URL(src); return u.protocol === "https:" && IMG_HOSTS.has(u.hostname) ? src : ""; } catch { return ""; } };
export const img = (src, cls = "s-img", name = "", cat = -1) => (src = safeImg(src))
  ? `<img class="${cls}" src="${esc(src)}" alt="" loading="lazy" referrerpolicy="no-referrer" data-ph="${photoFor(name, cat)}" onerror="this.onerror=null;this.src=this.dataset.ph;this.classList.add('ph-img')">`
  : `<img class="${cls} ph-img" src="${photoFor(name, cat)}" alt="" loading="lazy" decoding="async">`;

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
