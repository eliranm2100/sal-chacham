import { toITM, fromITM } from "./itm.js";
import { esc, ils, img, CATS, catTiles, searchHTML, narrow, homeHTML, homeMoreHTML } from "./home.js";
import { TERMS, PRIVACY, FAMILY_PRIVACY, ACCESS } from "./legal.js";
import { createFamily, familyOn } from "./family.js";
import { shareDeal } from "./share-image.js";
import { lang, LOCALES, t as tr, toHebrew, setLang } from "./i18n.js";

// ---------- helpers ----------
const $ = (s, el = document) => el.querySelector(s);
const app = $("#app");
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
let family = null; // הרשימה המשותפת (אם פעילה): כל שינוי בסל נשלח גם אליה
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} if (family && (k === "basket" || k === "shopDone")) family.touch(); };
// תגית רשת: צבע קבוע לכל רשת (לפי השם) וראשי תיבות, כדי שיהיה קל לזהות במבט
const hue = (name = "") => { let h = 7; for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
const initials = (n = "") => n.replace(/\(.*?\)/g, "").replace(/[^֐-׿a-zA-Z0-9 ]/g, " ").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("");
const chainTag = (name, cls = "") => `<span class="ctag ${cls}" style="--h:${hue(name)}"><i>${esc(initials(name))}</i><span>${esc(name)}</span></span>`;
const chainTags = (list = [], max = 4) => list.slice(0, max).map((c) => chainTag(c, "sm")).join("") + (list.length > max ? `<span class="ctag sm more">+${list.length - max}</span>` : "");

// אייקוני שיתוף ברורים: וואטסאפ אמיתי ושיתוף כללי, במקום אימוג'י מגש שלא מובן
const WA_ICON = `<svg class="wa-ic" viewBox="0 0 24 24" aria-hidden="true"><path fill="#25D366" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2z"/><path fill="#fff" d="M8.9 7.1c.2-.5.5-.6.8-.6h.7c.2 0 .5.1.7.6l.9 2.2c.1.2 0 .5-.2.7l-.6.7c.7 1.4 1.9 2.6 3.3 3.3l.7-.6c.2-.2.5-.3.7-.2l2.2.9c.5.2.6.5.6.7v.7c0 .3-.1.6-.5.8-2.9 1.1-7.5-1.4-9.5-5-.8-1.5-.9-3-.4-4.2z"/></svg>`;
const SHARE_ICON = `<svg class="share-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/></svg>`;
const PIN_ICON = `<svg class="share-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-6.5-5.3-6.5-10.4A6.5 6.5 0 0 1 12 4a6.5 6.5 0 0 1 6.5 6.6C18.5 15.7 12 21 12 21z"/><circle cx="12" cy="10.5" r="2.3"/></svg>`;
const UNIT = ["ל-100 גרם", 'ל-100 מ"ל', "ליחידה", 'לק"ג'];
const perUnit = (price, p) => (p?.per ? `${ils(price / p.per)} ${UNIT[p.unit]}` : "");
// "ב" + האזור, בעברית תקינה ("באזור שלי" ולא "בהמיקום שלי")
const inArea = (none) => (!state.loc ? none : state.loc.x != null ? `באזור שלי (${state.loc.radius} ק"מ)` : `ב${esc(state.loc.label)}`);
const scopeLabel = () => (state.loc ? state.loc.label : "כל הארץ");

async function api(path, params = {}) {
  if (window.SAL_STATIC) return staticApi[path](params);
  const r = await fetch(`api/${path}?` + new URLSearchParams(params));
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || "שגיאה");
  return data;
}

// ---------- מצב סטטי (GitHub Pages): אותן תשובות, מתוך קבצי JSON שנבנים כל שעה ----------
const fileCache = new Map();
// meta.json תמיד מהרשת: הוא אומר מה גרסת הנתונים העדכנית. כל שאר הקבצים נטענים עם ?v=<גרסה>,
// כך שהדפדפן (וה-service worker) שומרים אותם, וקבצים מגרסאות שונות לעולם לא מתערבבים
const metaP = window.SAL_STATIC ? fetch("data/meta.json", { cache: "no-store" }).then((r) => r.json()) : Promise.resolve({});
const dataV = metaP.then((m) => m.build || "", () => "");
const getJSON = (name) => {
  if (name === "meta.json") return metaP;
  if (!fileCache.has(name)) {
    const p = dataV.then((v) => fetch(`data/${name}${v ? `?v=${v}` : ""}`)).then((r) => { if (!r.ok) throw new Error("שגיאה בטעינת הנתונים"); return r.json(); });
    p.catch(() => fileCache.delete(name));
    fileCache.set(name, p);
  }
  return fileCache.get(name);
};
// החיפוש החכם רץ ב-Worker ברקע (בניית האינדקס כבדה ולא צריכה לתקוע את הדף)
const WORKER_URL = "search-worker.js";
let workerP = null, reqId = 0;
const pending = new Map();
function ask(msg) {
  workerP ||= dataV.then((v) => {
    const w = new Worker(`${WORKER_URL}${WORKER_URL.includes("?") ? "&" : "?"}d=${v}`, { type: "module" });
    w.onmessage = ({ data }) => { const p = pending.get(data.id); pending.delete(data.id); data.error ? p.reject(new Error(data.error)) : p.resolve(data.result); };
    return w;
  });
  const id = ++reqId;
  return new Promise((resolve, reject) => { pending.set(id, { resolve, reject }); workerP.then((w) => w.postMessage({ id, ...msg })); });
}
// התקנה כאפליקציה + טעינה מהירה בביקור חוזר
// כפתור "התקנה" כשהדפדפן מאפשר להתקין את האתר כאפליקציה
let installEvt = null;
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvt = e; });
addEventListener("appinstalled", () => { installEvt = null; const b = document.getElementById("menuInstall"); if (b) b.hidden = true; toast("✓ זול בסל הותקן"); });
// התקנה: באנדרואיד (כרום) חלון ההתקנה של הדפדפן. באייפון אין דרך להתקין בלחיצה, ולכן מוצגות הוראות קצרות לפי המכשיר
document.addEventListener("click", async (e) => {
  if (!e.target.closest("#menuInstall")) return;
  if (installEvt) { try { await installEvt.prompt(); installEvt = null; return; } catch {} }
  const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const inApp = /FBAN|FBAV|Instagram|Line\/|TikTok/.test(ua), samsung = /SamsungBrowser/.test(ua), android = /Android/.test(ua);
  const steps = inApp ? ["פותחים את האתר בדפדפן: לוחצים על ⋮ או על ••• למעלה ← \"פתיחה בדפדפן\"", "ממשיכים לפי ההוראות שיופיעו שם"]
    : ios ? ["לוחצים על כפתור השיתוף <b>⬆️</b> (ריבוע עם חץ למעלה)" + (/CriOS|FxiOS/.test(ua) ? " בשורת הכתובת" : " בתחתית המסך"), "גוללים ובוחרים <b>\"הוספה למסך הבית\"</b>", "לוחצים <b>\"הוספה\"</b>, והאייקון של זול בסל יופיע במסך הבית"]
    : samsung ? ["לוחצים על <b>☰</b> בתחתית המסך", "בוחרים <b>\"הוסף דף אל\"</b> ← <b>\"מסך הבית\"</b>"]
    : android ? ["לוחצים על <b>⋮</b> למעלה בצד", "בוחרים <b>\"התקנת האפליקציה\"</b> או <b>\"הוספה למסך הבית\"</b>", "מאשרים, והאייקון יופיע במסך הבית"]
    : ["במחשב: לוחצים על סמל ההתקנה בצד שורת הכתובת (בכרום או באדג')", "או פותחים את zolbasal.com בטלפון ולוחצים שוב על \"הורדת האפליקציה\" בתפריט"];
  const dlg = document.createElement("dialog");
  dlg.className = "modal";
  dlg.innerHTML = `<div class="modal-inner"><div class="modal-emoji">📲</div><h2>הורדת זול בסל לטלפון</h2>
    <p class="muted">בלי חנות אפליקציות ובלי הרשמה. האפליקציה נפתחת ממסך הבית כמו כל אפליקציה, ותופסת כמעט אפס מקום.</p>
    <ol class="install-steps">${steps.map((x) => `<li>${x}</li>`).join("")}</ol>
    <button type="button" class="btn block" id="installOk">הבנתי</button></div>`;
  document.body.append(dlg);
  dlg.showModal();
  dlg.addEventListener("click", (ev) => { if (ev.target === dlg || ev.target.closest("#installOk")) { dlg.close(); dlg.remove(); } });
});
if (matchMedia("(display-mode: standalone)").matches || navigator.standalone) document.getElementById("menuInstall")?.setAttribute("hidden", "");
if (window.SAL_STATIC && "serviceWorker" in navigator) addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
async function storesById() {
  const s = await getJSON("stores.json");
  if (!s.byId) s.byId = new Map(s.stores.map((x) => [x[0], x]));
  return s;
}
const staticApi = {
  status: () => getJSON("meta.json"),
  async cities() { return (await getJSON("cities.json")).map(([city, stores, chains, x, y]) => ({ city, stores, chains, x, y })); },
  async search({ term = "", from = 0, all }) {
    term = term.trim();
    if (!term) return { items: [] };
    // חיפוש חכם: שפה חופשית, כתיב שונה, אנגלית, כל השמות של המוצר בכל הרשתות
    const hits = await ask({ op: "search", term: await toHebrew(term), limit: all ? 1000 : 200 });
    from = +from;
    const page = all ? hits : hits.slice(from, from + 20);
    return { items: page.map(fromRow), nextFrom: !all && hits.length > from + 20 ? from + 20 : null, total: hits.length };
  },
  async prices({ id, city, radius, x, y }) {
    const [buckets, st, near, all] = await Promise.all([getJSON("buckets.json"), storesById(), city ? nearCities(city, +radius, x, y) : null, city ? getCities() : null]);
    const bc = +id, R = +radius || 0;
    let lo = 0, hi = buckets.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (+buckets[mid] <= bc) lo = mid; else hi = mid - 1; }
    const b = await getJSON(`p/${lo}.json`);
    const meta = state.meta[String(bc)]?.v === 2 ? null : await ask({ op: "lookup", barcode: String(bc) }).then((r) => r && fromRow(r));
    // נקודת המרכז: המיקום שלי (GPS) או מרכז העיר
    const center = !city ? null : x != null && x !== "" ? { x: +x, y: +y } : all.find((c) => c.city === city);
    const noLoc = new Set(st.noLoc || []), unknown = new Map();
    const saleOf = (si) => { const sale = si != null ? b.sales[si] : null; return sale ? { price: sale[0], minQty: sale[1], desc: sale[2], club: !!sale[3] } : null; };
    const stores = [];
    for (const [sid, price, si] of b.items[bc] || []) {
      const s = st.byId.get(sid);
      if (!s) continue;
      let km;
      if (near) {
        // רשת שלא פרסמה מיקומי סניפים: שורה אחת, לפי רשימת הסניפים מהאתר הרשמי שלה (בהמשך)
        if (!s[4]) { if (noLoc.has(s[1]) && !s[5]) (unknown.get(s[1]) || unknown.set(s[1], []).get(s[1])).push({ price, si }); continue; }
        if (!R) { if (s[4] !== city) continue; }
        else if (s[6] != null && center?.x != null) { km = Math.hypot(s[6] - center.x, s[7] - center.y); if (km > R) continue; }
        else { if (!near.has(s[4])) continue; km = near.get(s[4]); }
        if (km == null && s[6] != null && center?.x != null) km = Math.hypot(s[6] - center.x, s[7] - center.y);
      }
      stores.push({
        key: String(sid), chain: st.chains[s[1]], store: s[2], address: [String(s[3] || "").replace(/\s+0$/, ""), s[4]].filter(Boolean).join(", "), city: s[4], km, exact: s[6] != null, x: s[6], y: s[7],
        price, online: !!s[5], sale: saleOf(si), wholesale: /סיטונא/.test(s[2]),
      });
    }
    // כל הארץ: בלי אילת, שבה אין מע"מ והמחיר לא מייצג (אלא אם המוצר נמכר רק שם)
    if (!near && stores.some((s) => s.city !== "אילת")) stores.splice(0, stores.length, ...stores.filter((s) => s.city !== "אילת"));
    // המחיר החציוני בסניפי הרשת (מייצג סניף רגיל, ולא סניף זול במיוחד)
    for (const [c, list] of unknown) {
      const u = list.sort((a, b) => a.price - b.price)[Math.floor((list.length - 1) / 2)];
      // יש רשימת סניפים מהאתר הרשמי של הרשת: הסניף הקרוב אליי, עם מרחק וניווט (המחיר כמעט אחיד בכל סניפי הרשת)
      const br = st.branches?.[c];
      // אין רשימה כזו: לא יודעים אם יש סניף באזור, ולכן הרשת לא מוצגת בכלל
      if (!br?.length) continue;
      let best = null, bkm = Infinity;
      for (const b of br) {
        const km = center?.x != null ? Math.hypot(b[3] - center.x, b[4] - center.y) : Infinity;
        if (!R ? b[2] === city && (best == null || km < bkm) : km < bkm) { best = b; bkm = km; }
      }
      // אין סניף של הרשת באזור שבחרתי: לא מציגים אותה
      if (!best || (R && bkm > R)) continue;
      stores.push({
        key: "u" + c, chain: st.chains[c], store: best[0], address: [best[1], best[2]].filter(Boolean).join(", "), city: best[2],
        km: Number.isFinite(bkm) ? bkm : undefined, exact: !!best[5], x: best[3], y: best[4], price: u.price, online: false, uniform: true, sale: saleOf(u.si),
      });
    }
    return { ...(meta || {}), id: String(bc), stores, names: b.names?.[bc] || [] };
  },
  async category({ cat }) {
    const hits = await ask({ op: "cat", cat: +cat, limit: 1000 });
    return { items: hits.map(fromRow), nextFrom: null, total: hits.length };
  },
  deals: () => getJSON("deals.json"),
  async history({ id }) {
    const buckets = await getJSON("buckets.json"), bc = +id;
    let lo = 0, hi = buckets.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (+buckets[mid] <= bc) lo = mid; else hi = mid - 1; }
    try { return (await getJSON(`h/${lo}.json`))[bc] || []; } catch { return []; }
  },
};
// שורה מהאינדקס (ראו search-worker.js) → אובייקט מוצר
const fromRow = (p) => ({ v: 2, id: p[0], barcode: p[0], name: p[1], alias: p[7] || "", manufacturer: /^[\s\-.,_*?]*$|^(לא ידוע|כללי|unknown)$/i.test(p[2] || "") ? "" : p[2], stores: p[3], chains: p[4], priceMin: p[5], priceMax: p[6], image: p[8],
  cheapChain: p[9] || "", chainList: p[10] || [], size: p[11] || "", per: p[12] || 0, unit: p[13] || 0, cat: p[14] ?? -1, saleMin: p[15] || 0 });
const locParams = () => state.loc ? { city: state.loc.city, radius: state.loc.radius || 0, ...(state.loc.x != null ? { x: state.loc.x, y: state.loc.y } : {}) } : {};

// ערים ברדיוס מהעיר שנבחרה (או מהמיקום שלי): Map עיר → מרחק בק"מ (למרכז היישוב, בקו אווירי)
let citiesP = null;
const getCities = () => (citiesP ||= api("cities").catch((e) => { citiesP = null; throw e; }));
const dist = (a, b) => (a?.x != null && b?.x != null ? Math.hypot(a.x - b.x, a.y - b.y) : Infinity);
async function nearCities(city, radius, x, y) {
  const all = await getCities();
  const me = x != null && x !== "" ? { x: +x, y: +y } : all.find((c) => c.city === city);
  if (!radius || me?.x == null) return new Map([[city, 0]]);
  return new Map(all.map((c) => [c.city, c.city === city && x == null ? 0 : dist(me, c)]).filter(([n, d]) => d <= radius || n === city));
}

function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toast.t);
  // הודעה ארוכה נשארת יותר זמן כדי שיספיקו לקרוא
  toast.t = setTimeout(() => t.classList.remove("show"), Math.max(2400, msg.length * 75));
}

// ---------- נגישות ----------
const A11Y = [["dark", "🌙 מצב כהה"], ["big", "🔠 הגדלת טקסט"], ["contrast", "🌓 ניגודיות גבוהה"], ["links", "🔗 הדגשת קישורים"], ["still", "⏸️ עצירת אנימציות"], ["font", "🔤 גופן קריא"]];
let a11y = load("a11y", {});
const applyA11y = () => {
  for (const [k] of A11Y) document.documentElement.classList.toggle("a11y-" + k, !!a11y[k]);
  document.documentElement.dataset.theme = a11y.dark ? "dark" : "light";
  document.querySelector("meta[name=theme-color]")?.setAttribute("content", a11y.dark ? "#0b110e" : "#ffffff");
};
applyA11y();
// ---------- תפריט ----------
function setupMenu() {
  const btn = $("#menuBtn"), menu = $("#menu"), scrim = $("#menuScrim");
  if (!btn || !menu) return;
  const set = (open) => { menu.hidden = scrim.hidden = !open; btn.setAttribute("aria-expanded", open); if (open) menu.querySelector("a")?.focus(); };
  btn.addEventListener("click", () => set(menu.hidden));
  scrim.addEventListener("click", () => set(false));
  menu.addEventListener("click", (e) => { if (e.target.closest("a")) set(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !menu.hidden) { set(false); btn.focus(); } });
}
setupMenu();
// ---------- שפה ----------
$("#langs")?.addEventListener("click", (e) => { const b = e.target.closest("[data-lang]"); if (b) setLang(b.dataset.lang); });
$(`#langs [data-lang="${lang}"]`)?.setAttribute("aria-pressed", "true");
if (lang !== "he") $("#menuLang").href = `${lang}/`;
// מי שהטלפון שלו ברוסית, צרפתית או ערבית ועוד לא בחר שפה, מקבל הצעה קטנה בעמוד הבית
const LANG_OFFER = { ru: "Перейти на русский", fr: "Passer en français", ar: "الانتقال إلى العربية" };
function langOffer() {
  let picked = null;
  try { picked = localStorage.getItem("lang"); } catch {}
  const l = (navigator.language || "").slice(0, 2);
  return !picked && LANG_OFFER[l] ? `<button type="button" class="ghost-btn" id="langOffer" lang="${l}" data-l="${l}">🌐 ${LANG_OFFER[l]}</button>` : "";
}
function setupA11y() {
  const btn = $("#a11yBtn"), panel = $("#a11yPanel");

  const draw = () => {
    panel.innerHTML = `<h3>נגישות</h3>${A11Y.map(([k, t]) => `<button type="button" class="chip ${a11y[k] ? "on" : ""}" data-a="${k}" aria-pressed="${!!a11y[k]}">${t}</button>`).join("")}
      <button type="button" class="ghost-btn" data-a="reset">איפוס</button><a href="#/access" class="ghost-btn">הצהרת נגישות</a>`;
  };
  btn.addEventListener("click", () => { panel.hidden = !panel.hidden; btn.setAttribute("aria-expanded", !panel.hidden); if (!panel.hidden) { draw(); panel.querySelector("button")?.focus(); } });
  panel.addEventListener("click", (e) => {
    const b = e.target.closest("[data-a]");
    if (e.target.closest("a")) panel.hidden = true;
    if (!b) return;
    if (b.dataset.a === "reset") a11y = {}; else a11y[b.dataset.a] = !a11y[b.dataset.a];
    save("a11y", a11y); applyA11y(); draw();
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") panel.hidden = true; });
}
function viewLegal(html) {
  app.innerHTML = `${lang === "he" ? "" : `<p class="muted" style="margin-top:20px">המידע המשפטי מופיע בעברית, והנוסח העברי הוא הקובע.</p>`}<article class="card access fade-up" lang="he" dir="rtl" data-he>${html}</article>`;
  $("#wipeData")?.addEventListener("click", () => {
    try { localStorage.clear(); } catch {}
    caches?.keys().then((ks) => ks.forEach((k) => caches.delete(k))).catch(() => {});
    toast("🗑️ כל הנתונים נמחקו מהמכשיר");
    setTimeout(() => location.reload(), 1200);
  });
}
const viewAccess = () => viewLegal(ACCESS);

function countUp(el, to, ms = 900) {
  const start = performance.now();
  const step = (now) => {
    const p = Math.min(1, (now - start) / ms);
    el.textContent = ils(to * (1 - Math.pow(1 - p, 3)));
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function transition(fn) {
  if (document.startViewTransition && app.dataset.pre == null && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    // מעבר שנקטע כי עברו למסך אחר באמצע אינו שגיאה
    const t = document.startViewTransition(fn);
    for (const p of [t.ready, t.finished, t.updateCallbackDone]) p?.catch(() => {});
  }
  else fn();
}

// ---------- state ----------
const state = {
  loc: load("loc2", null),
  basket: load("basket", []),
  meta: load("meta", {}), // id -> product summary seen in search
};
const prices = new Map(); // id+loc -> promise

function getPrices(id) {
  const key = id + "|" + (state.loc ? `${state.loc.city}|${state.loc.radius || 0}|${state.loc.x ?? ""}` : "");
  if (!prices.has(key)) {
    const p = api("prices", { id, name: state.meta[id]?.name || "", ...locParams() });
    p.catch(() => prices.delete(key));
    prices.set(key, p);
  }
  return prices.get(key);
}

function remember(p) {
  const { v, id, name, image, manufacturer, barcode, priceMin, priceMax, stores, chains, cheapChain, chainList, size, per, unit, saleMin } = p;
  state.meta[p.id] = { v, id, name, image, manufacturer, barcode, priceMin, priceMax, stores, chains, cheapChain, chainList, size, per, unit, saleMin };
  const keys = Object.keys(state.meta);
  if (keys.length > 300) delete state.meta[keys[0]];
  save("meta", state.meta);
}

// ---------- favorites + sharing ----------
state.fav = load("fav", {});
const isFav = (id) => !!state.fav[id];
function toggleFav(p) {
  if (state.fav[p.id]) delete state.fav[p.id];
  else { const { id, name, image, manufacturer, barcode, priceMin, priceMax, stores, chains, cheapChain, chainList, size, per, unit, saleMin } = p; state.fav[p.id] = { v: 2, id, name, image, manufacturer, barcode, priceMin, priceMax, stores, chains, cheapChain, chainList, size, per, unit, saleMin }; }
  save("fav", state.fav);
  toast(state.fav[p.id] ? "★ במעקב! נודיע לכם כשהמחיר יורד או כשיש מבצע" : "הוסר מהמעקב");
  renderNav();
  return !!state.fav[p.id];
}
async function share(title, text, url) {
  try {
    if (navigator.share) return await navigator.share({ title, text, url });
    await navigator.clipboard.writeText(url);
    toast("🔗 הקישור הועתק");
  } catch (e) { if (e?.name !== "AbortError") toast("לא הצלחנו לשתף"); }
}
const saleCond = (sale) => +(String(sale?.desc || "").match(/(?:מות(?:נה)?\s*(?:ב)?(?:קני[יה]ה?|רכישה)?\s*(?:של|מעל|ב)?|(?:יח\S*|קני[יה]ה?)\s+מעל)\s*-?\s*(\d{2,4})/)?.[1] || 0);
const saleUntil = (sale) => sale?.desc?.match(/בתוקף עד (\d\d\/\d\d)/)?.[1] || "";

// effective unit price at a given quantity (bundle sales need the minimum quantity)
// מבצע מועדון נכלל רק אם אין בחירה של מועדונים, או שהרשת ברשימת המועדונים שלי
state.clubs = load("clubs", null);
const clubOk = (s) => !s.sale?.club || state.clubs == null || state.clubs.includes(s.chain);
const unitPrice = (s, qty = 1) => (s.sale && clubOk(s) && qty >= s.sale.minQty ? s.sale.price : s.price);

// בחירת המועדונים שאני חבר בהם (נשמר בדפדפן)
async function openClubs() {
  let chains = [];
  try { chains = (await storesById()).chains; } catch {}
  const sel = new Set(state.clubs ?? chains);
  const dlg = document.createElement("dialog");
  dlg.className = "modal";
  dlg.innerHTML = `<div class="modal-inner">
    <div class="modal-emoji">💳</div><h2>המועדונים שלי</h2>
    <p class="muted">מבצעי מועדון יחושבו רק ברשתות שבהן אתם חברים. בשאר הרשתות נציג את המחיר הרגיל.</p>
    <div class="club-list">${chains.map((c) => `<label class="club-item"><input type="checkbox" value="${esc(c)}" ${sel.has(c) ? "checked" : ""}> ${chainTag(c, "sm")}</label>`).join("")}</div>
    <div class="loc-links"><button type="button" class="ghost-btn" data-all="1">סימון הכל</button><button type="button" class="ghost-btn" data-all="0">ניקוי הכל</button></div>
    <button type="button" class="btn block" id="clubsOk" style="margin-top:10px">שמירה</button>
    <button type="button" class="ghost-btn" id="clubsReset" style="margin-top:6px">כל מבצעי המועדון (ברירת מחדל)</button></div>`;
  document.body.append(dlg);
  dlg.showModal();
  const close = () => { dlg.close(); dlg.remove(); };
  dlg.addEventListener("click", (e) => {
    const all = e.target.closest("[data-all]");
    if (all) dlg.querySelectorAll("input").forEach((i) => (i.checked = all.dataset.all === "1"));
    if (e.target.closest("#clubsOk")) {
      const picked = [...dlg.querySelectorAll("input:checked")].map((i) => i.value);
      state.clubs = picked.length === chains.length ? null : picked;
      save("clubs", state.clubs); close(); toast("💳 המועדונים נשמרו"); prices.clear(); route();
    }
    if (e.target.closest("#clubsReset")) { state.clubs = null; save("clubs", null); close(); prices.clear(); route(); }
    if (e.target === dlg) close();
  });
}
const clubsLabel = () => (state.clubs == null ? "💳 כל המועדונים" : `💳 מועדונים: ${state.clubs.length}`);

// ניווט לסניף: לנקודה המדויקת אם ידועה, אחרת לפי שם הסניף והכתובת
function navLinks(s) {
  if (!s || s.online) return "";
  let w, g;
  if (s.x != null) { const [lat, lon] = fromITM(s.x, s.y); const ll = `${lat.toFixed(6)},${lon.toFixed(6)}`; w = `https://waze.com/ul?ll=${ll}&navigate=yes`; g = `https://www.google.com/maps/dir/?api=1&destination=${ll}`; }
  else if (s.address) { const q = encodeURIComponent(`${s.chain} ${s.store} ${s.address}`); w = `https://waze.com/ul?q=${q}&navigate=yes`; g = `https://www.google.com/maps/search/?api=1&query=${q}`; }
  else return "";
  return `<span class="nav-links"><a href="${w}" target="_blank" rel="noopener" aria-label="ניווט ב-Waze אל ${esc(s.store)}">${PIN_ICON} Waze</a><a href="${g}" target="_blank" rel="noopener" aria-label="ניווט במפות Google אל ${esc(s.store)}">${PIN_ICON} מפות</a></span>`;
}

// ---------- location ----------
function renderLoc() {
  $("#locLabel").textContent = scopeLabel();
}

// שלב 1: בוחרים עיר. שלב 2: בוחרים רדיוס ("עד 10 ק"מ"), ממש כמו בהשוואות מחירים אחרות
const RADII = [0, 3, 5, 10, 15, 20, 30, 50];
const locLabel = (city, radius) => (radius ? `${city} + ${radius} ק"מ` : city);
let locChosen = null, locRadius = 10;

function openLoc(step = state.loc ? 2 : 1, picked = false) {
  const m = $("#locModal");
  if (!m.open) { m.showModal(); locMsg(""); }
  $("#locStep1").hidden = step !== 1;
  $("#locStep2").hidden = step !== 2;
  if (step === 2) { if (!picked) { locChosen = { city: state.loc.city, x: state.loc.x, y: state.loc.y, gps: state.loc.x != null }; locRadius = state.loc.radius || 0; } drawRadius(); return; }
  const inp = $("#locInput");
  inp.value = "";
  $("#locSuggest").classList.remove("open");
  setTimeout(() => inp.focus(), 50);
}

async function drawRadius() {
  const all = await getCities().catch(() => []);
  const gps = !!locChosen.gps; // לכל עיר ברשימה יש מיקום, ולכן מיקום לבד לא אומר שזה GPS
  const city = all.find((c) => c.city === locChosen.city) || { city: locChosen.city, stores: 0 };
  const me = gps ? { ...city, x: locChosen.x, y: locChosen.y } : city;
  const hasGeo = me.x != null;
  if (!hasGeo) locRadius = 0;
  const around = (r) => (r ? all.filter((c) => dist(me, c) <= r || c.city === me.city) : [city]);
  $("#locCity").textContent = gps ? `המיקום שלך (ליד ${me.city})` : me.city;
  $("#locRadii").innerHTML = (hasGeo ? RADII : [0]).map((r) => {
    const near = around(r), stores = near.reduce((s, c) => s + (c.stores || 0), 0);
    return `<button type="button" class="rad ${r === locRadius ? "on" : ""}" data-r="${r}"><b>${r ? `${r} ק"מ` : "רק בעיר"}</b><small>${stores} סניפים${r ? ` · ${near.length} יישובים` : ""}</small></button>`;
  }).join("");
  const near = around(locRadius).sort((a, b) => dist(me, a) - dist(me, b));
  $("#locNear").innerHTML = locRadius
    ? `כולל: ${near.slice(0, 12).map((c) => `<span>${esc(c.city)}${c.city === me.city ? "" : ` <small>${dist(me, c).toFixed(0)} ק"מ</small>`}</span>`).join("")}${near.length > 12 ? `<span>ועוד ${near.length - 12}</span>` : ""}`
    : hasGeo ? "" : `<span class="muted">אין לנו מיקום מדויק ליישוב הזה, לכן מוצגים רק הסניפים שבו.</span>`;
}

// ---------- GPS ----------
// בלחיצה על הכפתור מבקשים במקביל מיקום מהיר (רשת/וויי-פיי) ו-GPS, והראשון שמגיע מספיק.
// בקשת ה-GPS היא זו שגורמת לאנדרואיד להציע להדליק את המיקום כשהוא כבוי.
const getPos = (opts) => new Promise((ok, fail) => navigator.geolocation.getCurrentPosition(ok, fail, opts));
async function locateMe(byUser) {
  if (!navigator.geolocation) throw { code: 0 };
  const fast = () => getPos({ enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 });
  const pos = !byUser ? await fast() : await Promise.race([
    Promise.any([fast(), getPos({ enableHighAccuracy: true, timeout: 25000, maximumAge: 60000 })])
      .catch((e) => { throw e.errors?.find((x) => x.code === 1) || e.errors?.[0] || e; }),
    new Promise((_, no) => setTimeout(() => no({ code: 3 }), 40000)), // יש דפדפנים שלא עונים בכלל
  ]);
  const [x, y] = toITM(pos.coords.latitude, pos.coords.longitude);
  const all = (await getCities().catch(() => [])).filter((c) => c.x != null);
  if (!all.length) throw { code: 9 };
  const near = all.sort((a, c) => dist({ x, y }, a) - dist({ x, y }, c))[0];
  if (dist({ x, y }, near) > 40) return null;
  return { city: near.city, x: +x.toFixed(2), y: +y.toFixed(2) };
}
// ההודעה מוצגת בתוך החלון: הודעה רגילה (toast) מוסתרת מאחוריו
const locMsg = (msg) => { $("#locMsg").textContent = msg; };
function gpsError(e) {
  const ua = navigator.userAgent, isIOS = /iPhone|iPad/.test(ua), installed = matchMedia("(display-mode: standalone)").matches;
  locMsg(e?.code === 1
    ? (/; wv\)/.test(ua) ? "האתר פתוח בתוך אפליקציה אחרת, ושם המיקום חסום. פתחו אותו בכרום ונסו שוב, או בחרו עיר."
      : isIOS ? "המיקום חסום. בהגדרות האייפון: פרטיות ← שירותי מיקום ← Safari ← 'בזמן השימוש', ואז נסו שוב."
      : installed ? "המיקום חסום. לחיצה ארוכה על סמל האפליקציה ← פרטי האפליקציה ← הרשאות ← מיקום ← 'אפשר', ואז נסו שוב."
      : "המיקום חסום. לחצו על סמל המנעול ליד כתובת האתר ← הרשאות ← מיקום ← 'אפשר', ואז נסו שוב. אם זה לא עוזר, בדקו שגם לדפדפן יש הרשאת מיקום בהגדרות הטלפון.")
    : e?.code === 0 ? "הדפדפן לא תומך באיתור מיקום. בחרו עיר מהרשימה."
    : e?.code === 9 ? "אין חיבור לאינטרנט. נסו שוב."
    : "לא הצלחנו לאתר את המיקום (אולי ה-GPS כבוי). הדליקו מיקום בטלפון ונסו שוב, או בחרו עיר.");
}
// מי שבחר "לפי המיקום שלי": כשנכנסים שוב לאתר המיקום מתעדכן לבד (רק אם כבר יש הרשאה, בלי לשאול שוב)
async function refreshGps() {
  if (state.loc?.x == null) return;
  // עד סוף 2026 בחירת עיר מהרשימה נשמרה בטעות כ"המיקום שלי": נקודה שהיא בדיוק מרכז העיר היא עיר שנבחרה
  const c = (await getCities().catch(() => [])).find((c) => c.city === state.loc?.city);
  if (c && c.x === state.loc.x && c.y === state.loc.y) {
    const { x, y, ...loc } = state.loc;
    state.loc = { ...loc, label: locLabel(loc.city, loc.radius) };
    save("loc2", state.loc); renderLoc();
    return;
  }
  if (!navigator.permissions) return;
  try {
    if ((await navigator.permissions.query({ name: "geolocation" })).state !== "granted") return;
    const p = await locateMe();
    if (!p || Math.hypot(p.x - state.loc.x, p.y - state.loc.y) < 0.5) return;
    state.loc = { ...state.loc, ...p };
    save("loc2", state.loc); prices.clear(); renderLoc();
    toast("📍 המיקום עודכן");
    if (/^#\/(p|deals|basket)/.test(location.hash)) route();
  } catch {}
}

function setupLoc() {
  const inp = $("#locInput"), box = $("#locSuggest");
  let items = [], active = -1;
  const finish = (loc) => {
    state.loc = loc;
    save("loc2", loc);
    save("locAsked", true);
    renderLoc();
    $("#locModal").close();
    toast(loc ? `📍 מציג מחירים ${loc.x != null ? `באזור שלי (${loc.radius} ק"מ)` : `ב${loc.label}`}` : "🌍 מציג מחירים בכל הארץ");
    route();
  };
  const pick = (it) => {
    if (it.all) return finish(null);
    locChosen = it;
    if (!state.loc) locRadius = 10;
    openLoc(2, true);
  };
  const ALL = { all: true, label: "כל הארץ", city: "" };
  const draw = () => {
    box.innerHTML = items.length
      ? items.map((it, i) => `<button type="button" class="loc-item ${i === active ? "active" : ""}" data-i="${i}" style="--i:${Math.min(i, 12)}"><b>${it.all ? "🌍 " : ""}${esc(it.label)}</b> <span class="muted" style="font-size:13px">${it.all ? "· כל הסניפים של כל הרשתות" : `· ${it.stores} סניפים · ${it.chains} רשתות`}</span></button>`).join("")
      : `<div class="s-empty">לא מצאנו סניפים בעיר הזו. נסו עיר אחרת.</div>`;
    box.classList.add("open");
  };
  const norm = (s) => s.replace(/[-'"״׳\s]/g, "").replace(/קרית/g, "קריית");
  const filter = async () => {
    let all;
    try { all = (await getCities()).map((c) => ({ ...c, label: c.city })); } catch (e) { return toast(e.message); }
    const t = norm(inp.value.trim());
    items = t ? all.filter((c) => norm(c.city).includes(t) || norm(tr(c.city)).toLowerCase().includes(t.toLowerCase())).sort((a, b) => norm(b.city).startsWith(t) - norm(a.city).startsWith(t)).slice(0, 40) : [ALL, ...all.slice(0, 40)];
    active = items.length ? 0 : -1;
    draw();
  };
  inp.addEventListener("input", debounce(filter, 120));
  inp.addEventListener("focus", filter);
  inp.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); active = (active + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length; draw(); }
    if (e.key === "Enter") { e.preventDefault(); if (items[active]) pick(items[active]); }
  });
  box.addEventListener("click", (e) => { const b = e.target.closest("[data-i]"); if (b) pick(items[+b.dataset.i]); });
  $("#locRadii").addEventListener("click", (e) => { const b = e.target.closest("[data-r]"); if (b) { locRadius = +b.dataset.r; drawRadius(); } });
  $("#locOk").addEventListener("click", () => {
    const gps = locChosen.gps && locRadius > 0;
    finish({ label: gps ? `המיקום שלי + ${locRadius} ק"מ` : locLabel(locChosen.city, locRadius), city: locChosen.city, radius: locRadius, ...(gps ? { x: locChosen.x, y: locChosen.y } : {}) });
  });
  // "לפי המיקום שלי": GPS → היישוב הקרוב, והמרחקים נמדדים מהנקודה המדויקת
  $("#locGps").addEventListener("click", async () => {
    const b = $("#locGps"); b.disabled = true; b.textContent = "📡 מאתר את המיקום שלך…"; locMsg("אם מופיעה שאלה על המיקום, לחצו 'אישור'.");
    const reset = () => { b.disabled = false; b.textContent = "📡 לפי המיקום שלי"; locMsg(""); };
    try {
      const p = await locateMe(true);
      reset();
      if (!p) return locMsg("נראה שאתם מחוץ לישראל. בחרו עיר מהרשימה.");
      locChosen = { ...p, gps: true };
      if (!locRadius) locRadius = 10;
      openLoc(2, true);
    } catch (e) { reset(); gpsError(e); }
  });
  $("#locChange").addEventListener("click", () => openLoc(1));
  $("#locAll").addEventListener("click", () => finish(null));
  $("#locBtn").addEventListener("click", () => openLoc());
  $("#locModal").addEventListener("click", (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });
}

// ---------- basket ----------
function addToBasket(p, qty = 1, fromEl) {
  sessionStorage.removeItem("receiptPaidMap"); // הסל השתנה: ההשוואה לקבלה כבר לא רלוונטית
  remember(p);
  const ex = state.basket.find((b) => b.id === p.id);
  if (ex) ex.qty += qty;
  else state.basket.push({ id: p.id, name: p.name, image: p.image, manufacturer: p.manufacturer, qty });
  save("basket", state.basket);
  if (fromEl) fly(fromEl, p.image);
  else bumpCart();
  renderCartCount();
  renderDrawer();
  toast(`✓ ${p.name} נוסף לסל`);
}

function fly(fromEl, src) {
  const a = fromEl.getBoundingClientRect(), b = cartTarget().getBoundingClientRect();
  const f = document.createElement(src ? "img" : "div");
  f.className = "fly";
  if (src) f.src = src; else f.textContent = "🛍️";
  f.style.left = a.left + a.width / 2 - 28 + "px";
  f.style.top = a.top + a.height / 2 - 28 + "px";
  document.body.appendChild(f);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    f.style.transform = `translate(${b.left - a.left - a.width / 2 + 52}px, ${b.top - a.top - a.height / 2 + 24}px) scale(.25)`;
    f.style.opacity = ".4";
  }));
  setTimeout(() => { f.remove(); bumpCart(); }, 760);
}

// על מסך צר הסל נמצא בסרגל התחתון
const cartTarget = () => ($("#cartBtn").offsetParent ? $("#cartBtn") : $("#navCart"));
function bumpCart() {
  const c = cartTarget();
  c.classList.remove("bump"); void c.offsetWidth; c.classList.add("bump");
}

// מוצר שקיל (ירקות ופירות מקבלה): הכמות היא משקל בק"ג
const qtyTxt = (b) => (b.kg ? `${+(+b.qty).toFixed(3)} ק"ג` : `×${b.qty}`);
const showQty = (b) => b.kg || b.qty > 1;

function renderCartCount() {
  const n = state.basket.reduce((s, b) => s + (b.kg ? 1 : b.qty), 0);
  const el = $("#cartCount");
  el.textContent = n;
  el.classList.toggle("show", n > 0);
  if (typeof renderNav === "function") renderNav();
}

function setQty(id, qty) {
  const it = state.basket.find((b) => b.id === id);
  if (!it) return;
  it.qty = it.kg ? Math.max(0.1, +(+qty).toFixed(3)) : Math.max(1, qty);
  save("basket", state.basket);
  renderCartCount();
  renderDrawer();
  if (location.hash.startsWith("#/basket")) renderBasketResults();
}

function removeItem(id, el) {
  sessionStorage.removeItem("receiptPaidMap");
  const go = () => {
    state.basket = state.basket.filter((b) => b.id !== id);
    save("basket", state.basket);
    renderCartCount();
    renderDrawer();
    if (location.hash.startsWith("#/basket")) route();
  };
  if (el) { el.classList.add("leaving"); setTimeout(go, 280); } else go();
}

function openDrawer(open = true) {
  const dr = $("#drawer"); dr.classList.toggle("open", open); dr.inert = !open; dr.setAttribute("aria-hidden", String(!open));
  $("#scrim").classList.toggle("open", open);
}

function renderDrawer() {
  const body = $("#drawerBody"), foot = $("#drawerFoot");
  if (!state.basket.length) {
    body.innerHTML = `<div class="empty"><div class="big">🧺</div><h3>הסל ריק</h3><p>חפשו מוצרים ולחצו על ＋ כדי להוסיף</p></div>`;
    foot.innerHTML = "";
    return;
  }
  body.innerHTML = state.basket.map((b, i) => `
    <div class="b-item" style="--i:${i}" data-id="${esc(b.id)}">
      ${img(b.image, "s-img", b.name, b.cat)}
      <div><div class="b-name">${esc(b.name)}</div><div class="s-sub">${esc(b.manufacturer || "")}</div></div>
      <div class="b-ctrl">
        <div class="stepper sm"><button data-act="inc">＋</button><span>${b.kg ? qtyTxt(b) : b.qty}</span><button data-act="dec">−</button></div>
        <button class="b-del" data-act="del">הסרה</button>
      </div>
    </div>`).join("");
  const n = state.basket.length;
  foot.innerHTML = `<button class="btn block" id="compareBtn">🏆 איפה הכי זול לקנות את הסל? (${itemsText(n)})</button>
    <div class="drawer-tools">
      <a class="ghost-btn" href="#/shop" id="goShop">🛒 מצב קנייה</a>
      <a class="ghost-btn" href="#/lists" id="goLists">📂 הרשימות שלי</a>
      <button class="ghost-btn" id="voiceBtn">🗣️ הוספה בקול</button>
      <a class="ghost-btn" href="#/receipt" id="goReceipt">🧾 סריקת קבלה</a>
      <button class="ghost-btn" id="waBasket">${WA_ICON} וואטסאפ</button>
      <button class="ghost-btn" id="shareBasket">${SHARE_ICON} שיתוף</button>
      ${familyOn ? `<a class="ghost-btn" href="#/family" id="goFamily" style="grid-column:1/-1">👨‍👩‍👧 ${family?.id ? "הסל משותף" : "סל משותף למשפחה"}</a>` : ""}
      <button class="ghost-btn" id="clearBtn">ריקון הסל${family?.id ? " (לכולם)" : ""}</button>
    </div>`;
}

function setupDrawer() {
  $("#cartBtn").addEventListener("click", () => openDrawer(true));
  $("#drawerClose").addEventListener("click", () => openDrawer(false));
  $("#scrim").addEventListener("click", () => openDrawer(false));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") openDrawer(false); });
  $("#drawer").addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]");
    if (b) {
      const row = b.closest(".b-item"), id = row.dataset.id, it = state.basket.find((x) => x.id === id);
      if (b.dataset.act === "inc") setQty(id, it.qty + (it.kg ? 0.1 : 1));
      if (b.dataset.act === "dec") it.kg ? (it.qty > 0.15 ? setQty(id, it.qty - 0.1) : removeItem(id, row)) : it.qty > 1 ? setQty(id, it.qty - 1) : removeItem(id, row);
      if (b.dataset.act === "del") removeItem(id, row);
    }
    if (e.target.closest("#goShop, #goLists, #goReceipt, #goFamily")) openDrawer(false);
    if (e.target.closest("#voiceBtn")) { openDrawer(false); voiceAdd(); }
    if (e.target.closest("#waBasket")) waShare(null);
    if (e.target.closest("#shareBasket")) share("הסל שלי", `רשימת קניות (${itemsText(state.basket.length)}) · איפה הכי זול`, basketLink());
    if (e.target.closest("#compareBtn")) { openDrawer(false); location.hash = "#/basket"; }
    if (e.target.closest("#clearBtn")) { state.basket = []; save("basket", []); renderCartCount(); renderDrawer(); if (location.hash.startsWith("#/basket")) route(); }
  });
}

// ---------- search component ----------
function setupSearch() {
  const inp = $("#q"), box = $("#qSuggest");
  if (!inp) return;
  let items = [], active = -1, moved = false, nextFrom = null, total = 0, term = "", seq = 0;

  const draw = () => {
    if (!items.length) { box.innerHTML = `<div class="s-empty">לא מצאנו מוצרים עבור "${esc(term)}" 🤔<br><small>נסו מילה אחרת, שם מותג או ברקוד</small></div>`; box.classList.add("open"); return; }
    box.innerHTML = items.map((p, i) => `
      <div class="s-item ${i === active ? "active" : ""}" data-i="${i}" style="--i:${i % 12}" role="button" tabindex="-1">
        ${img(p.image, "s-img", p.name, p.cat)}
        <div class="s-main">
          <div class="s-name">${esc(p.name)}</div>
          <div class="s-sub">${esc([p.size, p.manufacturer].filter(Boolean).join(" · ") || p.barcode)}</div>
          ${p.chainList?.length ? `<div class="s-chains">${chainTags(p.chainList, 3)}</div>` : p.chains ? `<div class="s-sub">${p.chains} רשתות · ${p.stores} סניפים</div>` : ""}
        </div>
        <div class="s-price">${p.priceMin != null ? `<small>החל מ-</small>${ils(p.priceMin)}${p.cheapChain ? `<small>ב${esc(p.cheapChain)}</small>` : ""}` : ""}</div>
        <button class="s-add labeled" data-add="${i}" title="הוספה לסל" aria-label="הוספה לסל">＋ לסל</button>
      </div>`).join("") + `<button class="s-more" id="sAll">הצגת כל ${total > items.length ? total : ""} התוצאות ←</button>`;
    box.classList.add("open");
  };
  const showAll = () => { if (inp.value.trim().length >= 2) { box.classList.remove("open"); location.hash = "#/s/" + encodeURIComponent(inp.value.trim()); } };

  const run = async (more = false) => {
    term = inp.value.trim();
    if (term.length < 2) { box.classList.remove("open"); return; }
    const my = ++seq;
    if (!more) { box.innerHTML = Array.from({ length: 4 }, () => `<div class="s-item"><div class="s-img sk"></div><div class="s-main"><div class="sk" style="height:14px;width:70%"></div><div class="sk" style="height:10px;width:40%;margin-top:8px"></div></div></div>`).join(""); box.classList.add("open"); }
    try {
      const r = await api("search", { term, from: more ? nextFrom : 0, ...locParams() });
      if (my !== seq) return;
      items = (more ? items.concat(r.items) : r.items).slice(0, 8);
      nextFrom = r.nextFrom;
      total = r.total || (r.nextFrom ? 0 : items.length);
      active = -1; moved = false;
      draw();
    } catch (e) { box.innerHTML = `<div class="s-empty">${esc(e.message)}</div>`; }
  };

  const open = (p) => {
    remember(p);
    box.classList.remove("open");
    location.hash = "#/p/" + encodeURIComponent(p.id);
  };

  inp.addEventListener("input", debounce(() => run(), 260));
  inp.addEventListener("focus", () => { if (items.length && inp.value.trim() === term) box.classList.add("open"); });
  inp.addEventListener("keydown", (e) => {
    // Enter: כל התוצאות, אלא אם בחרו מוצר עם החצים
    if (e.key === "Enter") { e.preventDefault(); return moved && items[active] ? open(items[active]) : showAll(); }
    if (!items.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      moved = true;
      active = (active + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
      draw();
      box.querySelector(".s-item.active")?.scrollIntoView({ block: "nearest" });
    }
    if (e.key === "Escape") box.classList.remove("open");
  });
  $("#qGo").addEventListener("click", showAll);
  $("#qScan").addEventListener("click", openScanner);
  box.addEventListener("click", (e) => {
    if (e.target.closest("#sAll")) { e.stopPropagation(); return showAll(); }
    const add = e.target.closest("[data-add]");
    if (add) { e.stopPropagation(); return addToBasket(items[+add.dataset.add], 1, add); }
    const it = e.target.closest("[data-i]");
    if (it) open(items[+it.dataset.i]);
  });

  document.querySelectorAll("[data-quick]").forEach((b) => b.addEventListener("click", () => { inp.value = b.dataset.quick; showAll(); }));
}

// ---------- views ----------
function viewHome() {
  // בטעינה הראשונה דף הבית כבר נמצא ב-index.html (נבנה מראש): רק מחברים אליו את הכפתורים
  const ready = app.dataset.pre != null && $("#homeMore");
  delete app.dataset.pre;
  if (!ready) app.innerHTML = homeHTML();
  else if (narrow()) $("#q").placeholder = "מה קונים היום?";
  if (state.loc) $("#homeArea").innerHTML = `המציאות ${inArea("")}`;
  $(".quick").insertAdjacentHTML("afterend", langOffer());
  setupSearch();
  showDropsBanner();
  $("#langOffer")?.addEventListener("click", (e) => setLang(e.currentTarget.dataset.l));
  $("#homeVoice")?.addEventListener("click", voiceAdd);
  if (window.SAL_STATIC) { fixedBasketCard($("#fixedCard")); if (!$("#homeMore").childElementCount) homeMore($("#homeMore")); }
}

// סלים מוכנים (לחיצה מוסיפה אותם לסל) ומחירים מהמדף: data/home.json, נבנה ב-lib/seo-pages.mjs
let homeP = null;
async function homeMore(el) {
  let d;
  try { d = await (homeP ||= fetch("data/home.json", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null))); } catch { homeP = null; }
  if (d && el.isConnected) el.innerHTML = homeMoreHTML(d);
}

// ---------- results page: all the products for a search ----------
// כפילויות חיפוש: אותה סחורה טרייה נמכרת בכל רשת עם ברקוד פנימי אחר ושם זהה
// ("תותים" ×7). מקבצים שם מנורמל זהה + אותה יחידה לכרטיס אחד עם טווח מחירים,
// במקום שורת כרטיסים זהים. מחיר לק"ג (שקיל) לא מתערבב עם מחיר למארז.
const normName = (n = "") => n.replace(/["'׳״]/g, "").replace(/\s+/g, " ").trim();
const groupDupes = (items) => {
  const seen = new Map(), out = [];
  for (const p of items) {
    const key = normName(p.name) + "|" + (p.unit === 3 ? "kg" : normName(p.size || ""));
    const g = seen.get(key);
    if (!g) { const c = { ...p, variants: p.variants || 1 }; seen.set(key, c); out.push(c); continue; }
    g.variants += p.variants || 1;
    g.stores += p.stores;
    g.chainList = [...new Set([...(g.chainList || []), ...(p.chainList || [])])];
    g.chains = g.chainList.length || g.chains;
    if (p.priceMin < g.priceMin) { g.priceMin = p.priceMin; g.cheapChain = p.cheapChain; g.id = p.id; g.barcode = p.barcode; g.image = p.image || g.image; }
    g.priceMax = Math.max(g.priceMax, p.priceMax);
    g.alias = [g.alias, p.alias].filter(Boolean).join(" ");
  }
  return out;
};
const productCard = (p, i) => `
  <article class="pcard" data-id="${esc(p.id)}" style="--i:${Math.min(i, 16)}">
    <div class="pc-top">
      ${img(p.image, "pc-img", p.name, p.cat)}
      ${p.size ? `<span class="pc-size">${esc(p.size)}</span>` : ""}
    </div>
    <h3 class="pc-name">${esc(p.name)}</h3>
    <div class="pc-sub">${p.variants > 1 ? `${p.variants} גרסאות · ${p.chains} רשתות` : `${esc(p.manufacturer || "")}${p.manufacturer ? " · " : ""}<span dir="ltr">${esc(p.barcode)}</span>`}</div>
    <div class="pc-chains">${p.chainList?.length ? chainTags(p.chainList, 4) : `<span class="muted">${p.chains} רשתות</span>`}</div>
    <div class="pc-foot">
      <div class="pc-prices">
        ${p.cheapChain ? `<div class="pc-from">הכי זול ב<b>${esc(p.cheapChain)}</b></div>` : ""}
        <div class="pc-price">${ils(p.priceMin)}${p.unit === 3 ? ' <small class="pc-perkg">לק"ג</small>' : ""}</div>
        <div class="pc-range">${p.priceMax > p.priceMin ? `עד ${ils(p.priceMax)} · ` : ""}${p.stores} סניפים</div>
        ${p.per ? `<div class="pc-unit">${perUnit(p.priceMin, p)}</div>` : ""}
      </div>
      <button class="s-add labeled" data-add title="הוספה לסל" aria-label="הוספה לסל">＋ לסל</button>
    </div>
  </article>`;

async function viewResults(term, cat = null) {
  const isCat = cat != null, myHash = location.hash;
  app.innerHTML = `
    <div style="margin:22px 0 18px">${searchHTML(false, isCat ? "" : term)}</div>
    ${isCat ? `<div class="cat-strip">${catTiles(cat)}</div>` : ""}
    <div class="res-head fade-up"><h1>${isCat ? `${CATS[cat][1]} ${esc(CATS[cat][0])}` : `תוצאות עבור "${esc(term)}"`}</h1><span class="count" id="rCount"></span></div>
    <div class="res-bar">
      <div class="filters" id="rChains"></div>
      <div class="filters diet-row" id="rDiet"></div>
      <div class="sort" id="rSort">
        <button class="on" data-s="rel">הכי מתאים</button><button data-s="price">מחיר</button><button data-s="unit">ל-100 גרם/מ"ל</button><button data-s="pop">הכי נפוץ</button><button data-s="name">א-ב</button><button data-s="maker">יצרן</button>
      </div>
    </div>
    <div class="pgrid" id="rGrid">${Array.from({ length: 8 }, () => `<div class="pcard sk" style="height:330px"></div>`).join("")}</div>`;
  setupSearch();
  let r;
  try { r = isCat ? await api("category", { cat }) : await api("search", { term, all: 1, ...locParams() }); } catch (e) { $("#rGrid").innerHTML = `<div class="card err">${esc(e.message)}</div>`; return; }
  if (location.hash !== myHash) return;
  let items = groupDupes(r.items), chain = "", sort = "rel", page = 0, diet = "";
  if (!items.length) {
    $("#rGrid").outerHTML = `<div class="card empty"><div class="big">🤔</div><h3>לא מצאנו מוצרים עבור "${esc(term)}"</h3><p>נסו מילה אחרת, שם מותג או ברקוד.</p></div>`;
    return;
  }
  // הרשתות שמוכרות את המוצרים שנמצאו, לפי כמות
  const counts = new Map();
  for (const p of items) for (const c of p.chainList || []) counts.set(c, (counts.get(c) || 0) + 1);
  const chainsHere = [...counts].sort((a, b) => b[1] - a[1]);
  collapseChips($("#rChains"), chainsHere.length ? [`<button class="chip on" data-c="">כל הרשתות</button>`, ...chainsHere.map(([c, n]) => `<button class="chip" data-c="${esc(c)}">${chainTag(c, "xs")} <small>${n}</small></button>`)].join("") : "");
  // סינון לפי תזונה: רק אפשרויות שיש להן מוצרים בתוצאות
  const diets = DIETS.map(([n, re]) => [n, items.filter((p) => re.test(`${p.name} ${p.alias || ""}`)).length]).filter(([, k]) => k > 0);
  $("#rDiet").innerHTML = diets.length ? `<span class="muted diet-label">🥗 תזונה:</span>` + diets.map(([n, k]) => `<button class="chip" data-diet="${esc(n)}" aria-pressed="false">${esc(n)} <small>${k}</small></button>`).join("") : "";
  $("#rDiet").onclick = (e) => {
    const b = e.target.closest("[data-diet]"); if (!b) return;
    diet = diet === b.dataset.diet ? "" : b.dataset.diet; page = 0;
    $("#rDiet").querySelectorAll("[data-diet]").forEach((x) => { x.classList.toggle("on", x.dataset.diet === diet); x.setAttribute("aria-pressed", x.dataset.diet === diet); });
    draw();
  };

  const draw = () => {
    const dre = diet && DIETS.find((d) => d[0] === diet)[1];
    let list = items.filter((p) => (!chain || p.chainList?.includes(chain)) && (!dre || dre.test(`${p.name} ${p.alias || ""}`)));
    if (sort === "price") list.sort((a, b) => a.priceMin - b.priceMin);
    if (sort === "pop") list.sort((a, b) => b.chains - a.chains || b.stores - a.stores);
    if (sort === "unit") list.sort((a, b) => (a.per && a.unit < 2 ? a.priceMin / a.per : Infinity) - (b.per && b.unit < 2 ? b.priceMin / b.per : Infinity) || a.priceMin - b.priceMin);
    if (sort === "name") list.sort((a, b) => a.name.localeCompare(b.name, "he"));
    if (sort === "maker") list.sort((a, b) => (a.manufacturer || "תתת").localeCompare(b.manufacturer || "תתת", "he") || a.priceMin - b.priceMin);
    $("#rCount").textContent = `${list.length.toLocaleString("he-IL")} מוצרים${r.nextFrom ? "+" : ""}`;
    if (page * PAGE >= list.length) page = 0;
    const lastPage = (page + 1) * PAGE >= list.length;
    $("#rGrid").innerHTML = list.slice(page * PAGE, (page + 1) * PAGE).map(productCard).join("") +
      `<div style="grid-column:1/-1">${pagerHTML(list.length, page)}${lastPage && r.nextFrom ? `<button class="ghost-btn show-more" id="rMore">עוד מוצרים ↓</button>` : ""}</div>`;
    $("#rGrid").onclick = async (e) => {
      const pg = e.target.closest("[data-page]");
      if (pg && !pg.disabled) { page = +pg.dataset.page; draw(); return toTop(); }
      if (e.target.closest("#rMore")) {
        const more = await api("search", { term, from: r.nextFrom, ...locParams() });
        items = groupDupes(items.concat(more.items)); r.nextFrom = more.nextFrom; page++; draw(); return toTop();
      }
      const card = e.target.closest("[data-id]"); if (!card) return;
      const p = list.find((x) => x.id === card.dataset.id);
      if (e.target.closest("[data-add]")) return addToBasket(p, 1, e.target.closest("[data-add]"));
      remember(p);
      location.hash = "#/p/" + encodeURIComponent(p.id);
    };
  };
  $("#rChains").onclick = (e) => {
    const b = e.target.closest("[data-c]"); if (!b) return;
    chain = b.dataset.c; page = 0;
    $("#rChains").querySelectorAll(".chip").forEach((x) => x.classList.toggle("on", x === b));
    draw();
  };
  $("#rSort").onclick = (e) => {
    const b = e.target.closest("[data-s]"); if (!b) return;
    sort = b.dataset.s; page = 0;
    $("#rSort").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
    draw();
  };
  draw();
}

// ---------- product page ----------
async function viewProduct(id) {
  const m = state.meta[id] || { id, name: "" };
  let qty = 1, chain = "", showAll = false, sortBy = "price", filterText = "", noOnline = load("noOnline", false);
  app.innerHTML = `
    <a class="back" href="#/" id="backBtn">→ חזרה</a>
    <div style="margin-bottom:18px">${searchHTML(false)}</div>
    <div class="card p-head fade-up">
      <div class="p-imgwrap">${img(m.image, "p-img", m.name, m.cat)}</div>
      <div class="p-info">
        <div class="p-tags" id="pTags"></div>
        <h1 class="p-title">${esc(m.name) || `<span class="sk" style="display:inline-block;width:60%;height:28px"></span>`}</h1>
        <div class="p-facts" id="pFacts"></div>
        <div id="pNames"></div>
        <div class="p-actions">
          <div class="stepper" id="pQty"><button data-d="1">＋</button><span>1</span><button data-d="-1">−</button></div>
          <button class="btn" id="pAdd">＋ הוספה לסל</button>
          <button class="chip fav-btn ${isFav(id) ? "on" : ""}" id="pFav" aria-pressed="${isFav(id)}">${isFav(id) ? "★ במעקב מחיר" : "☆ מעקב מחיר"}</button>
          <button class="chip" id="pShare">${SHARE_ICON} שיתוף</button>
          ${m.stores >= 100 ? `<a class="chip" href="https://t.me/SalChachamBot?start=${encodeURIComponent(id)}" target="_blank" rel="noopener">🔔 התראה בטלגרם</a>` : ""}
        </div>
      </div>
    </div>
    <div class="scope fade-up" style="--i:1">מחירים ב: <button class="chip ${state.loc ? "" : "on"}" data-scope="all">🌍 כל הארץ</button><button class="chip ${state.loc ? "on" : ""}" data-scope="city">📍 ${state.loc ? esc(state.loc.label) : "בחירת עיר"}</button></div>
    <div class="stats" id="pStats">${Array.from({ length: 4 }, () => `<div class="stat sk" style="height:84px"></div>`).join("")}</div>
    <h2 class="section-title">השוואה בין הרשתות <span class="count" id="cCount"></span></h2>
    <div class="cgrid" id="pChains"></div>
    <div id="pAlt"></div>
    <h2 class="section-title">📈 היסטוריית מחירים</h2>
    <div class="card hist" id="pHist"><div class="sk" style="height:120px"></div></div>
    <h2 class="section-title" id="storesTitle">כל הסניפים <span class="count" id="pCount"></span></h2>
    <div class="store-tools">
      <input class="st-filter" id="pFilter" type="search" placeholder="סינון לפי עיר, רחוב או שם סניף…">
      <div class="sort" id="pSort"><button class="on" data-s="price">לפי מחיר</button>${state.loc?.radius ? `<button data-s="km">הכי קרוב</button>` : ""}<button data-s="city">לפי עיר</button></div>
      <button class="chip ${noOnline ? "on" : ""}" id="pNoOnline">ללא אונליין</button>
      <button class="chip" id="pClubs">${clubsLabel()}</button>
    </div>
    <div class="filters" id="pFilters"></div>
    <div class="rows" id="pRows">${Array.from({ length: 6 }, () => `<div class="sk" style="height:72px;border-radius:18px"></div>`).join("")}</div>`;
  setupSearch();
  if (window.SAL_STATIC) { drawHistory($("#pHist"), id); drawAlternatives($("#pAlt"), id); } else $("#pHist").remove();
  $("#backBtn").addEventListener("click", (e) => { if (history.length > 1) { e.preventDefault(); history.back(); } });
  app.querySelector(".scope").addEventListener("click", (e) => {
    const b = e.target.closest("[data-scope]"); if (!b) return;
    if (b.dataset.scope === "all") { if (state.loc) { state.loc = null; save("loc2", null); renderLoc(); route(); } }
    else openLoc();
  });

  let data;
  try { data = await getPrices(id); } catch (e) { $("#pRows").innerHTML = `<div class="card err">${esc(e.message)}</div>`; return; }
  if (!location.hash.includes(encodeURIComponent(id))) return;
  const prod = { ...data, ...Object.fromEntries(Object.entries(m).filter(([, v]) => v !== "" && v != null)), id, stores: m.stores ?? data.stores?.length };
  delete prod.names;
  if (!m.name && data.name) $(".p-title").textContent = data.name;
  if (!m.image && (data.image || (!m.name && data.name))) $(".p-imgwrap").innerHTML = img(data.image, "p-img", data.name, data.cat); // תמונה, או אייקון לפי סוג המוצר כשהשם הגיע רק עכשיו
  remember(prod);

  const nChains = new Set(data.stores.map((s) => s.chain)).size;
  $("#pTags").innerHTML = [prod.size && `<span class="tag">📦 ${esc(prod.size)}</span>`,
    data.stores.length && `<span class="tag green">נמכר ב-${nChains} רשתות · ${data.stores.length} סניפים ${inArea("בכל הארץ")}</span>`].filter(Boolean).join("");
  $("#pFacts").innerHTML = `
    ${prod.manufacturer ? `<div><span>יצרן / מותג</span><b>${esc(prod.manufacturer)}</b></div>` : ""}
    <div><span>ברקוד</span><b dir="ltr">${esc(id)}</b> <button class="copy" id="pCopy" title="העתקה">⧉</button></div>
    ${prod.size ? `<div><span>גודל אריזה</span><b>${esc(prod.size)}</b></div>` : ""}`;
  $("#pCopy").addEventListener("click", () => navigator.clipboard?.writeText(id).then(() => toast("הברקוד הועתק")));
  if (data.names?.length) $("#pNames").innerHTML = `<details class="p-names"><summary>איך הרשתות קוראות למוצר (${data.names.length})</summary><ul>${data.names.map((n) => `<li>${esc(n)}</li>`).join("")}</ul></details>`;

  $("#pAdd").addEventListener("click", (e) => addToBasket(prod, qty, e.currentTarget));
  $("#pFav").addEventListener("click", (e) => { const on = toggleFav(prod); e.currentTarget.classList.toggle("on", on); e.currentTarget.textContent = on ? "★ במעקב מחיר" : "☆ מעקב מחיר"; });
  $("#pShare").addEventListener("click", () => share(prod.name, `${prod.name}: החל מ-${ils(prod.priceMin ?? Math.min(...data.stores.map((s) => s.price)))} · השוואת מחירים בכל הרשתות`, location.href));
  $("#pClubs").addEventListener("click", openClubs);
  $("#pNoOnline").addEventListener("click", (e) => { noOnline = !noOnline; save("noOnline", noOnline); e.currentTarget.classList.toggle("on", noOnline); first = true; draw(false); });
  $("#pQty").addEventListener("click", (e) => {
    const b = e.target.closest("[data-d]"); if (!b) return;
    qty = Math.max(1, qty + +b.dataset.d);
    $("#pQty span").textContent = qty;
    first = true;
    draw(false);
  });

  if (!data.stores.length) {
    $("#pStats").innerHTML = "";
    $("#pChains").innerHTML = "";
    $("#pRows").innerHTML = `<div class="card empty"><div class="big">🔍</div><h3>לא נמצאו מחירים למוצר הזה ${inArea("בכל הארץ")}</h3><p>${state.loc ? "ייתכן שהמוצר לא נמכר בסניפים בעיר הזו. נסו &quot;כל הארץ&quot; או עיר סמוכה." : "נסו מוצר דומה."}</p></div>`;
    return;
  }

  const setChain = (c) => {
    chain = c; showAll = false;
    $("#pFilters").querySelectorAll(".chip").forEach((x) => x.classList.toggle("on", x.dataset.c === c));
    draw(true);
  };
  const chains = [...new Set(data.stores.map((s) => s.chain))];
  collapseChips($("#pFilters"), [`<button class="chip on" data-c="">כל הרשתות</button>`, ...chains.map((c) => `<button class="chip" data-c="${esc(c)}">${chainTag(c, "xs")}</button>`)].join(""));
  $("#pFilters").addEventListener("click", (e) => { const b = e.target.closest("[data-c]"); if (b) setChain(b.dataset.c); });
  $("#pChains").addEventListener("click", (e) => {
    const b = e.target.closest("[data-chain]"); if (!b) return;
    setChain(b.dataset.chain);
    $("#storesTitle").scrollIntoView({ behavior: "smooth", block: "start" });
  });
  $("#pFilter").addEventListener("input", debounce((e) => { filterText = e.target.value.trim(); showAll = false; draw(false); }, 150));
  $("#pSort").addEventListener("click", (e) => {
    const b = e.target.closest("[data-s]"); if (!b) return;
    sortBy = b.dataset.s;
    $("#pSort").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
    draw(false);
  });

  let first = true;
  const draw = (animate) => {
    const offline = data.stores.filter((s) => !s.online);
    const withUnit = (noOnline && offline.length ? offline : data.stores).map((s) => ({ ...s, unit: unitPrice(s, qty) }));
    const all = withUnit.map((s) => s.unit);
    const min = Math.min(...all), max = Math.max(...all), avg = all.reduce((a, b) => a + b, 0) / all.length;
    if (animate || first) {
      $("#pStats").innerHTML = `
        <div class="stat best fade-up"><div class="k">הכי זול${qty > 1 ? ` (×${qty})` : ""}</div><div class="v" data-n="${min * qty}"></div>${prod.per ? `<div class="k">${perUnit(min, prod)}</div>` : ""}</div>
        <div class="stat fade-up" style="--i:1"><div class="k">ממוצע</div><div class="v" data-n="${avg * qty}"></div></div>
        <div class="stat fade-up" style="--i:2"><div class="k">הכי יקר</div><div class="v" data-n="${max * qty}"></div></div>
        <div class="stat save fade-up" style="--i:3"><div class="k">חיסכון אפשרי</div><div class="v" data-n="${(max - min) * qty}"></div></div>`;
      $("#pStats").querySelectorAll("[data-n]").forEach((el) => countUp(el, +el.dataset.n, animate ? 900 : 300));
    }

    // per chain: the cheapest store in each chain
    const byChain = new Map();
    for (const s of withUnit) {
      const g = byChain.get(s.chain) || byChain.set(s.chain, { chain: s.chain, min: Infinity, max: 0, n: 0, sale: false, best: null }).get(s.chain);
      g.n++; g.max = Math.max(g.max, s.unit); g.sale ||= !!s.sale;
      if (s.unit < g.min) { g.min = s.unit; g.best = s; }
    }
    const cl = [...byChain.values()].sort((a, b) => a.min - b.min);
    const top = cl[cl.length - 1].min;
    $("#cCount").textContent = `· ${cl.length} רשתות`;
    if (animate || first) $("#pChains").innerHTML = cl.map((g, i) => `
      <button class="ccard ${g.min - cl[0].min < 0.005 ? "win" : ""} ${chain === g.chain ? "sel" : ""}" data-chain="${esc(g.chain)}" style="--i:${Math.min(i, 14)}">
        <div class="cc-head">${chainTag(g.chain)}${g.min - cl[0].min < 0.005 ? `<span class="crown">👑 הכי זול</span>` : `<span class="cc-diff">+${ils((g.min - cl[0].min) * qty)}</span>`}</div>
        <div class="cc-price">${ils(g.min * qty)}${g.best?.sale && g.best.unit < g.best.price ? ` <span class="badge">🔥 מבצע</span>` : g.sale ? ` <span class="badge gray">יש מבצעים</span>` : ""}</div>
        <div class="cc-bar"><i style="width:${Math.max(6, (g.min / top) * 100)}%"></i></div>
        <div class="cc-meta">${g.n} סניפים${g.max > g.min ? ` · עד ${ils(g.max * qty)}` : ""}</div>
        <div class="cc-meta">הכי זול: ${esc(g.best.city || g.best.store)}</div>
      </button>`).join("");
    else $("#pChains").querySelectorAll("[data-chain]").forEach((b) => b.classList.toggle("sel", b.dataset.chain === chain));

    const ft = filterText.toLowerCase();
    let list = withUnit.filter((s) => (!chain || s.chain === chain) && (!ft || `${s.store} ${s.address} ${s.chain}`.toLowerCase().includes(ft)));
    list.sort(sortBy === "city" ? (a, b) => (a.city || "").localeCompare(b.city || "", "he") || a.unit - b.unit
    : sortBy === "km" ? (a, b) => (a.km ?? 0) - (b.km ?? 0) || a.unit - b.unit : (a, b) => a.unit - b.unit);
    $("#pCount").textContent = `· ${list.length} סניפים`;
    const shown = showAll ? list : list.slice(0, 30);
    $("#pRows").innerHTML = shown.length ? shown.map((s, i) => {
      const isTop = s.unit === min;
      return `
      <div class="row ${isTop ? "top" : ""}" style="--i:${animate ? i : 0}">
        <div class="rank">${isTop ? "👑" : sortBy === "price" ? i + 1 : "•"}</div>
        <div class="r-main">
          <div class="r-chain">${chainTag(s.chain, "sm")} ${s.km > 0.5 ? `<span class="r-km">📍 ${s.km.toFixed(0)} ק"מ</span>` : s.km === 0 && state.loc?.radius ? `<span class="r-km">📍 בעיר</span>` : ""} ${s.online ? `<span class="badge gray">אונליין</span>` : ""}</div>
          <div class="r-store"><b>${esc(s.store)}</b>${s.address ? ` · ${esc(s.address)}` : ""} ${s.uniform ? `<span class="badge gray" title="הרשת לא מפרסמת מחיר לכל סניף בנפרד; זה המחיר הנפוץ בסניפי הרשת">מחיר הרשת</span>` : ""}</div>
          ${navLinks(s)}
          ${s.sale ? `<span class="badge" data-sale="${i}" style="margin-top:6px">🔥 מבצע${s.sale.minQty > 1 ? ` · ${s.sale.minQty} יח'` : ""}${s.sale.club ? (clubOk(s) ? " · מועדון" : " · מועדון (לא כלול)") : ""}${saleUntil(s.sale) ? ` · עד ${saleUntil(s.sale)}` : ""}${saleCond(s.sale) ? ` · מותנה ב-${ils(saleCond(s.sale))}` : ""} · פרטים</span>` : ""}
        </div>
        <div class="r-price">
          <div class="now">${ils(s.unit * qty)}</div>
          ${s.unit < s.price ? `<div class="was">${ils(s.price * qty)}</div>` : s.sale ? `<div class="was" style="text-decoration:none">במבצע: ${ils(s.sale.price)}</div>` : ""}
          ${qty > 1 ? `<div class="r-store">${ils(s.unit)} ליח'</div>` : prod.per ? `<div class="r-store">${perUnit(s.unit, prod)}</div>` : ""}
        </div>
      </div>`;
    }).join("") + (list.length > shown.length ? `<button class="ghost-btn show-more" id="pMore">הצגת כל ${list.length} הסניפים</button>` : "")
      : `<div class="card empty" style="padding:30px"><p>אין סניפים שמתאימים לסינון.</p></div>`;
    $("#pRows").onclick = (e) => {
      if (e.target.closest("#pMore")) { showAll = true; return draw(false); }
      const b = e.target.closest("[data-sale]"); if (!b) return;
      const row = b.closest(".row"), ex = row.querySelector(".sale-desc");
      if (ex) return ex.remove();
      const sl = shown[+b.dataset.sale].sale;
      row.insertAdjacentHTML("beforeend", `<div class="sale-desc">${esc(sl.desc)}${sl.minQty > 1 ? `\nבקנייה של ${sl.minQty} יחידות: ${ils(sl.price)} ליחידה` : `\nמחיר במבצע: ${ils(sl.price)}`}${sl.club ? "\nלחברי מועדון" : ""}</div>`);
    };
    first = false;
  };
  draw(true);
}

// ---------- basket comparison ----------
let basketData = null; // {id -> prices}
const bOpts = { complete: false, online: true, perChain: false, subs: load("subs", true) };

async function viewBasket() {
  if (!state.basket.length) {
    app.innerHTML = `<a class="back" href="#/">→ חזרה</a><div class="empty fade-up"><div class="big">🧺</div><h2>הסל עדיין ריק</h2><p>הוסיפו מוצרים ונמצא לכם את הסופר הכי משתלם.</p><a class="btn" href="#/">לחיפוש מוצרים</a></div>`;
    return;
  }
  if (!state.loc && !load("locAsked", false)) setTimeout(openLoc, 600); // פעם אחת, רק כשכבר יש מה להשוות
  app.innerHTML = `
    <a class="back" href="#/">→ חזרה לחיפוש</a>
    <div class="card fade-up" style="padding:24px;text-align:center">
      <div style="font-size:44px" class="empty"><span class="big" style="font-size:44px">🛒</span></div>
      <h2 style="margin:0">משווים ${itemsText(state.basket.length)} בכל הסופרים ${inArea("בכל הארץ")}…</h2>
      <div class="progress"><i id="bProg"></i></div>
      <div class="muted" id="bProgTxt"></div>
    </div>`;
  let done = 0;
  const results = await Promise.all(state.basket.map((b) =>
    getPrices(b.id).then((r) => r, () => ({ id: b.id, stores: [], failed: true })).finally(() => {
      done++;
      const el = $("#bProg"); if (el) el.style.width = (done / state.basket.length) * 100 + "%";
      const t = $("#bProgTxt"); if (t) t.textContent = `${done} מתוך ${state.basket.length}`;
    })));
  if (!location.hash.startsWith("#/basket")) return;
  // סניפים סיטונאיים (כמו "המפיץ סיטונאות" של שופרסל) מיועדים לעסקים, ולכן לא נכנסים להשוואת סל של צרכן
  basketData = Object.fromEntries(results.map((r) => [r.id, { ...r, stores: (r.stores || []).filter((s) => !s.wholesale) }]));
  renderBasketResults.shown = 40;
  if (bOpts.subs && window.SAL_STATIC) {
    const t = $("#bProgTxt"); if (t) t.textContent = "מחפש מוצרים דומים למקרה שמשהו חסר בסניף…";
    await loadSubs();
    if (!location.hash.startsWith("#/basket")) return;
  }
  await new Promise((r) => setTimeout(r, 250));
  transition(() => renderBasketResults(true));
}

// ---------- 🔁 החלפה במוצר דומה כשחסר בסניף ----------
// לכל מוצר בסל: כמה מוצרים דומים (אותו סוג, גודל קרוב), עם המחירים שלהם באזור. בסניף שחסר בו המוצר
// נכנס במקומו הדומה הראשון שיש בסניף, ומסומן "הוחלף"
let basketSubs = {};
async function loadSubs() {
  basketSubs = {};
  const sizeOf = (d) => (d?.per > 0 ? { per: d.per, unit: d.unit } : null);
  const areaChains = new Set(Object.values(basketData || {}).flatMap((d) => (d.stores || []).map((s) => s.chain)));
  await Promise.all(state.basket.map(async (item) => {
    const me = sizeOf(basketData[item.id]) || sizeOf(state.meta[item.id]);
    let cands = [];
    try { cands = (await ask({ op: "similar", barcode: String(item.id), limit: 40, wide: true })).map(fromRow); } catch {}
    // מוצר דומה בגודל קרוב קודם (200 גרם ↔ 200 גרם), ואחריו לפי סדר הדמיון בשם
    const score = (p, i) => {
      if (!me || !(p.per > 0) || p.unit !== me.unit) return i + 50;
      return i + Math.abs(Math.log(p.per / me.per)) * 20;
    };
    // מוצר שנשקל (ירקות, פירות) מוחלף רק במוצר שנשקל, ולהפך: מלפפון טרי ≠ מלפפון בחומץ
    const myUnit = state.meta[item.id]?.unit ?? basketData[item.id]?.unit;
    cands = cands.filter((p) => myUnit == null || (p.unit === 3) === (myUnit === 3));
    cands = cands.map((p, i) => [p, score(p, i)]).filter(([p]) => !me || !(p.per > 0) || Math.abs(Math.log(p.per / me.per)) < 0.7).sort((a, b) => a[1] - b[1]).slice(0, 30).map(([p]) => p);
    // בחירה מוקדמת בלי להוריד מחירים (רשימת הרשתות של כל מוצר כבר באינדקס): הדומה ביותר, ואחריו רק מוצרים
    // שנמכרים ברשתות שבהן המוצר שלי חסר. חוסך מאות הורדות ומונע תקיעה בטלפון
    const chainsHave = new Set((basketData[item.id]?.stores || []).map((s) => s.chain));
    const lack = new Set([...areaChains].filter((c) => !chainsHave.has(c)));
    const pick = cands.slice(0, 2);
    for (const p of pick) for (const c of p.chainList) lack.delete(c);
    for (const p of cands.slice(2)) {
      if (!lack.size || pick.length >= 7) break;
      if (p.chainList.some((c) => lack.has(c))) { pick.push(p); for (const c of p.chainList) lack.delete(c); }
    }
    cands = pick;
    const withPrices = (await Promise.all(cands.map((p) => getPrices(p.id).then((data) => ({ p, byKey: new Map(data.stores.map((s) => [s.key, s])) }), () => null)))).filter(Boolean);
    // סדר ההחלפה: הדומה ביותר קודם, ואחריו בכל פעם המוצר שמכסה הכי הרבה סניפים שעדיין חסר בהם
    // (כך גם סניף שמוכר רק "סוכר 1 ק"ג" בלי "לבן" יקבל תחליף)
    const have = new Set((basketData[item.id]?.stores || []).map((s) => s.key)), order = [];
    let pool = withPrices;
    while (pool.length) {
      let bi = 0, bn = -1;
      pool.forEach((c, i) => { let n = 0; for (const k of c.byKey.keys()) if (!have.has(k)) n++; if (n > bn) { bn = n; bi = i; } });
      if (!order.length) bi = 0; // הראשון תמיד הדומה ביותר
      else if (bn <= 0) break;
      const c = pool[bi]; order.push(c); for (const k of c.byKey.keys()) have.add(k);
      pool = pool.filter((_, i) => i !== bi);
    }
    basketSubs[item.id] = order;
  }));
}

// מספר יחידות מתוך שם המוצר: "12 יח'", "18 ביצים", "תבנית 30"
const countOf = (name = "") => +(String(name).match(/(\d{1,3})\s*(?:יח'?|יחידות|ביצים)(?=\s|$|[,.)])/)?.[1] || String(name).match(/תבנית\s*(\d{1,3})/)?.[1] || 0);
function computeStores() {
  const stores = new Map();
  for (const item of state.basket) {
    const d = basketData?.[item.id];
    if (!d) continue;
    for (const s of d.stores) {
      if (!bOpts.online && s.online) continue;
      if (!stores.has(s.key)) stores.set(s.key, { ...s, total: 0, lines: {}, have: 0, subs: 0 });
      const st = stores.get(s.key);
      const u = unitPrice(s, item.qty);
      st.lines[item.id] = { unit: u, total: u * item.qty, sale: s.sale && u < s.price };
      st.total += u * item.qty;
      st.have++;
    }
  }
  // מוצר שחסר בסניף: המוצר הדומה הראשון שכן יש בו
  if (bOpts.subs) for (const st of stores.values()) for (const item of state.basket) {
    if (st.lines[item.id]) continue;
    const me = basketData?.[item.id]?.per > 0 ? basketData[item.id] : state.meta[item.id];
    for (const sub of basketSubs[item.id] || []) {
      const s = sub.byKey.get(st.key);
      if (!s) continue;
      // תחליף בגודל אחר מחושב לפי אותה כמות כמו המוצר המקורי (מרשמלו 100 גרם במקום 180 גרם = המחיר ל-180 גרם),
      // אחרת תחליף קטן וזול "מוריד" את מחיר הסל בלי שהוא באמת זול יותר
      // ובלי גודל רשום: לפי מספר היחידות בשם ("12 יח'" מול "18 ביצים")
      const cMe = countOf(item.name || me?.name), cSub = countOf(sub.p.name);
      const k = me?.per > 0 && sub.p.per > 0 && sub.p.unit === me.unit ? me.per / sub.p.per : cMe && cSub ? cMe / cSub : 1;
      const u = unitPrice(s, item.qty) * k;
      st.lines[item.id] = { unit: u, total: u * item.qty, sale: s.sale && u < s.price * k, sub: sub.p, scaled: Math.abs(k - 1) > 0.02 };
      st.total += u * item.qty; st.have++; st.subs++;
      break;
    }
  }
  const n = state.basket.length;
  // השוואה הוגנת בין סניפים שחסרים בהם מוצרים שונים: כל מוצר חסר מתומחר לפי המחיר החציוני שלו באזור,
  // כך שסניף זול שחסרים בו כמה מוצרים לא נדחק לסוף הרשימה רק כי חסר בו משהו
  const ref = {};
  for (const item of state.basket) {
    const ps = (basketData?.[item.id]?.stores || []).filter((s) => bOpts.online || !s.online).map((s) => unitPrice(s, item.qty)).sort((a, b) => a - b);
    ref[item.id] = ps.length ? ps[Math.floor((ps.length - 1) / 2)] * item.qty : 0;
  }
  let list = [...stores.values()].map((s) => {
    const est = s.total + state.basket.reduce((a, item) => a + (s.lines[item.id] ? 0 : ref[item.id]), 0);
    return { ...s, missing: n - s.have, est };
  });
  // סניפים שחסר בהם חלק גדול מהסל (תחנות דלק, פארם) אחרי הסופרים שיש בהם רוב הסל
  const maxHave = Math.max(0, ...list.map((s) => s.have));
  // דירוג בשלוש קבוצות, כדי שסניף לא "ינצח" בזכות הערכות: קודם סניפים שיש בהם כמעט את כל הסל (חסרים עד 5%, אחרי החלפות),
  // אחריהם סניפים שחסר בהם יותר, ובסוף סניפים שחסר בהם רוב הסל. בתוך כל קבוצה: לפי מחיר הסל המלא
  const allow = Math.max(2, Math.ceil(n * 0.05));
  for (const s of list) { s.few = s.have < maxHave * 0.6; s.tier = s.missing <= allow ? 0 : s.few ? 2 : 1; }
  list.sort((a, b) => a.tier - b.tier || a.est - b.est || a.missing - b.missing);
  if (bOpts.complete && list.some((s) => s.missing === 0)) list = list.filter((s) => s.missing === 0);
  if (bOpts.perChain) { const seen = new Set(); list = list.filter((s) => !seen.has(s.chain) && seen.add(s.chain)); }
  return list;
}

// הצמד הכי משתלם של שני סניפים: כל מוצר נקנה בסניף שבו הוא זול יותר מבין השניים
function bestPair() {
  const items = state.basket, stores = new Map();
  for (const item of items) for (const s of basketData[item.id]?.stores || []) {
    if (!bOpts.online && s.online) continue;
    const st = stores.get(s.key) || stores.set(s.key, { s, p: new Map() }).get(s.key);
    st.p.set(item.id, unitPrice(s, item.qty) * item.qty);
  }
  // מועמדים: הסניפים עם הכי הרבה מוצרים, ואז הכי זולים
  const cand = [...stores.values()].map((x) => ({ ...x, sum: [...x.p.values()].reduce((a, b) => a + b, 0) }))
    .sort((a, b) => b.p.size - a.p.size || a.sum - b.sum).slice(0, 80);
  let best = null;
  for (let i = 0; i < cand.length; i++) for (let j = i + 1; j < cand.length; j++) {
    const A = cand[i], B = cand[j];
    let total = 0, ok = true, inA = 0;
    for (const item of items) {
      const a = A.p.get(item.id), b = B.p.get(item.id);
      if (a == null && b == null) { ok = false; break; }
      if (b == null || (a != null && a <= b)) { total += a; inA++; } else total += b;
    }
    if (ok && inA > 0 && inA < items.length && (!best || total < best.total)) best = { A: A.s, B: B.s, total, pA: A.p, pB: B.p };
  }
  return best;
}

// מרחק לסניף: מדויק כשהמיקום שלו ידוע, אחרת לפי מרכז העיר שלו (ולא "0.0 ק"מ" מטעה)
const kmTxt = (s) => s.km == null ? "" : s.exact ? ` · ${s.km.toFixed(1)} ק"מ` : s.km < 0.5 ? " · בעיר" : ` · כ-${s.km.toFixed(0)} ק"מ`;
function renderBasketResults(animate) {
  if (!basketData) return viewBasket();
  if (state.basket.some((b) => !basketData[b.id])) return viewBasket();
  const list = computeStores();
  const n = state.basket.length;
  const medals = ["🥇", "🥈", "🥉"], cls = ["first", "second", "third"];
  const complete = list.filter((s) => s.missing === 0);
  const best = list[0], worst = complete.length > 1 ? complete[complete.length - 1] : null;

  // cheapest possible if you split between stores
  let split = 0, splitOk = true;
  for (const item of state.basket) {
    const st = (basketData[item.id]?.stores || []).filter((s) => bOpts.online || !s.online);
    if (!st.length) { splitOk = false; continue; }
    split += Math.min(...st.map((s) => unitPrice(s, item.qty))) * item.qty;
  }

  const anim = animate ? "" : "animation:none";
  // הסניף הכי משתלם של כל רשת (הרשימה כבר ממוינת), כדי שכל הרשתות יופיעו גם כשיש מאות סניפים
  const seenChain = new Set();
  const chainBest = list.filter((s) => !seenChain.has(s.chain) && seenChain.add(s.chain));
  const rowHTML = (s, i, k) => `
        <div class="row ${i === 0 ? "top" : ""}" data-row="${i}" style="--i:${animate ? Math.min(k, 12) : 0};cursor:pointer;${anim}">
          <div class="rank">${k < 3 ? medals[k] : k + 1}</div>
          <div>
            <div class="r-chain">${esc(s.chain)} ${s.online ? `<span class="badge gray">אונליין</span>` : ""} ${s.missing ? `<span class="badge">❌ חסר ${s.missing}</span>` : `<span class="badge green">${s.subs ? "יש הכל" : "הכל במלאי"}</span>`}${s.subs ? ` <span class="badge gray">🔁 הוחלפו ${s.subs}</span>` : ""}</div>
            <div class="r-store">${esc(s.store)}${kmTxt(s)} · ${esc(s.address)} ${s.uniform ? `<span class="badge gray" title="הרשת לא מפרסמת מחיר לכל סניף בנפרד; זה המחיר הנפוץ בסניפי הרשת">מחיר הרשת</span>` : ""}</div>
            ${navLinks(s)}
          </div>
          <div class="r-price"><div class="now">${ils(s.est)}</div>${s.missing ? `<div class="r-store">${ils(s.total)} על ${n - s.missing} מוצרים</div>` : ""}${i > 0 && s.est - best.est > 0.05 ? `<div class="r-store">+${ils(s.est - best.est)}</div>` : ""}</div>
        </div>`;
  const rowsShown = renderBasketResults.shown || 40;
  app.innerHTML = `
    <a class="back" href="#/">→ חזרה לחיפוש</a>
    <h1 class="p-title fade-up" style="margin:4px 0 6px">איפה הכי משתלם לקנות את הסל</h1>
    <div class="muted fade-up" style="--i:1">${itemsText(n)} · ${esc(scopeLabel())} · <button class="badge green" id="editBasket">עריכת הסל</button></div>
    <div class="toggles">
      <button class="chip ${bOpts.complete ? "on" : ""}" data-opt="complete">✓ רק סניפים עם כל המוצרים</button>
      <button class="chip ${bOpts.perChain ? "on" : ""}" data-opt="perChain">סניף אחד לכל רשת</button>
      <button class="chip ${bOpts.online ? "on" : ""}" data-opt="online">כולל אונליין</button>
      <button class="chip ${bOpts.subs ? "on" : ""}" data-opt="subs" title="כשמוצר חסר בסניף, נכניס במקומו את המוצר הכי דומה שיש בו">🔁 החלפה במוצר דומה כשחסר</button>
      <button class="chip" id="bClubs">${clubsLabel()}</button>
    </div>
    ${list.length ? `
    <div class="podium" style="margin-top:22px">
      ${list.slice(0, 3).map((s, i) => `
        <div class="pod ${cls[i]}" data-jump="${i}" style="${anim}">
          <div class="medal">${medals[i]}</div>
          <div class="ch">${esc(s.chain)}</div>
          <div class="st">${esc(s.store)}</div>
          <div class="tot" data-n="${s.est}">${ils(s.est)}</div>
          <div class="miss">${s.missing ? `חסרים ${s.missing} מוצרים (מחושבים לפי המחיר המקובל באזור)` : s.subs ? "יש הכל, עם החלפות" : "מוכרים שם את כל המוצרים ✓"}${s.subs ? ` · 🔁 הוחלפו ${s.subs}` : ""}</div>
        </div>`).join("")}
    </div>
    ${worst && worst.est - best.est > 0.5 ? `
      <div class="save-banner" style="${anim}"><div class="big">💸</div><div>בסופר הכי משתלם תחסכו <b>${ils(worst.est - best.est)}</b> לעומת הסניף היקר ביותר באזור (${esc(worst.chain)} ${esc(worst.store)}).
      ${splitOk && split < best.est - 0.5 ? `<br><span class="muted">ואם תפצלו בין כמה סופרים, הסל יעלה ${ils(split)}.</span>` : ""}</div></div>` : ""}
    ${(() => {
      // השוואה הוגנת: בכל סניף משווים רק את המוצרים שיש בו, מול מה ששילמתם בקבלה על אותם מוצרים
      let paidMap = null;
      try { paidMap = JSON.parse(sessionStorage.getItem("receiptPaidMap") || "null"); } catch {}
      if (!paidMap || !list.length) return "";
      const cmp = list.slice(0, 60).map((s) => {
        const ids = Object.keys(s.lines).filter((id) => paidMap[id] != null && !s.lines[id].sub);
        return { s, n: ids.length, paid: ids.reduce((a, id) => a + paidMap[id], 0), cost: ids.reduce((a, id) => a + s.lines[id].total, 0) };
      }).filter((c) => c.n >= Math.max(1, Math.ceil(Object.keys(paidMap).length * 0.6)));
      const top = cmp.sort((a, b) => (b.paid - b.cost) - (a.paid - a.cost))[0];
      // ואם קונים כל מוצר בסניף הזול ביותר באזור
      let splitPaid = 0, splitCost = 0;
      for (const item of state.basket) {
        if (paidMap[item.id] == null) continue;
        const st = (basketData[item.id]?.stores || []).filter((s) => bOpts.online || !s.online);
        if (!st.length) continue;
        splitPaid += paidMap[item.id]; splitCost += Math.min(...st.map((s) => unitPrice(s, item.qty))) * item.qty;
      }
      const total = Object.values(paidMap).reduce((a, b) => a + b, 0);
      if (!top) return "";
      const diff = top.paid - top.cost;
      // למה המקום הראשון ניצח: כמה עולים אצלו בדיוק אותם מוצרים, וכמה מוצרים הוחלפו או חושבו לפי מחיר ממוצע
      const b0 = list[0], ex = Object.keys(b0.lines).filter((id) => paidMap[id] != null && !b0.lines[id].sub);
      const exPaid = ex.reduce((a, id) => a + paidMap[id], 0), exCost = ex.reduce((a, id) => a + b0.lines[id].total, 0);
      const why = `<br><span class="muted">במקום הראשון (${esc(b0.chain)}): ${ex.length} מוצרים זהים לקבלה עולים שם ${ils(exCost)}, ושילמתם עליהם ${ils(exPaid)}.${b0.subs ? ` ${b0.subs} מוצרים הוחלפו במוצר דומה` : ""}${b0.missing ? `${b0.subs ? " ו-" : " "}${b0.missing} חסרים חושבו לפי המחיר הממוצע באזור` : ""}${b0.subs || b0.missing ? ", ולכן המחיר הכולל שלו הוא הערכה." : ""}</span>`;
      return `<div class="save-banner fade-up" style="${anim}"><div class="big">🧾</div><div>בקבלה שילמתם <b>${ils(total)}</b> על ${Object.keys(paidMap).length} מוצרים.${why}<br>
        ${diff > 0.5 ? `ב<b>${esc(top.s.chain)}</b> (${esc(top.s.store)}) אותם ${top.n} מוצרים עולים ${ils(top.cost)} במקום ${ils(top.paid)} ששילמתם: <b>חיסכון של ${ils(diff)}</b>.`
          : `שילמתם מחיר טוב! באף סניף באזור אותם מוצרים לא זולים יותר.`}
        ${splitPaid - splitCost > 1 ? `<br><span class="muted">ואם קונים כל מוצר בסניף הזול ביותר באזור: ${ils(splitCost)} במקום ${ils(splitPaid)} (חיסכון של ${ils(splitPaid - splitCost)}).</span>` : ""}</div></div>`;
    })()}
    ${(() => {
      const pr = n > 1 && best && !best.missing ? bestPair() : null;
      if (!pr || pr.total > best.total - 1) return "";
      return `<div class="pair-card fade-up" style="${anim}">
        <div class="pair-head">💡 <b>טיפ: קנייה בשני סניפים</b> <span>חוסכים עוד <b>${ils(best.total - pr.total)}</b> לעומת הסניף הזול ביותר</span></div>
        <div class="pair-grid">${[[pr.A, pr.pA, pr.pB], [pr.B, pr.pB, pr.pA]].map(([s, mine, other]) => `
          <div class="pair-store">${chainTag(s.chain, "sm")}<div class="r-store">${esc(s.store)}${kmTxt(s)}</div>${navLinks(s)}
            <ul>${state.basket.filter((b) => mine.get(b.id) != null && (other.get(b.id) == null || mine.get(b.id) < other.get(b.id) || (mine === pr.pA && mine.get(b.id) === other.get(b.id)))).map((b) => `<li><span>${esc(b.name)}${showQty(b) ? ` ${qtyTxt(b)}` : ""}</span><b>${ils(mine.get(b.id))}</b></li>`).join("")}</ul>
          </div>`).join("")}</div>
        <div class="pair-total">סה"כ בשני הסניפים: <b>${ils(pr.total)}</b></div>
      </div>`;
    })()}
    <h2 class="section-title">כל הרשתות <span class="count">· ${chainBest.length}</span></h2>
    <p class="muted" style="margin:-6px 0 10px">הסניף הכי משתלם של כל רשת${state.loc ? " באזור" : ""}. לחיצה על רשת מציגה מה יש בה, מה הוחלף ומה חסר.</p>
    <div class="rows" id="cRows">${chainBest.map((s, k) => rowHTML(s, list.indexOf(s), k)).join("")}</div>
    <h2 class="section-title">כל הסניפים <span class="count">· ${list.length}</span></h2>
    <div class="rows" id="bRows">
      ${list.slice(0, rowsShown).map((s, i) => rowHTML(s, i, i)).join("")}
    </div>
    ${list.length > rowsShown ? `<button class="ghost-btn" id="bMore" style="display:block;margin:14px auto">הצגת עוד סניפים (${list.length - rowsShown} נוספים)</button>` : ""}` :`<div class="card empty" style="margin-top:20px"><div class="big">🤷</div><h3>לא נמצאו סניפים שמוכרים את המוצרים האלה</h3><p>נסו לבטל את הסינון או לבחור אזור רחב יותר.</p></div>`}`;

  if (animate) app.querySelectorAll(".pod [data-n]").forEach((el) => countUp(el, +el.dataset.n, 1200));
  $("#editBasket").addEventListener("click", () => openDrawer(true));
  $("#bClubs").addEventListener("click", openClubs);
  app.querySelector(".toggles").addEventListener("click", (e) => {
    const b = e.target.closest("[data-opt]"); if (!b) return;
    bOpts[b.dataset.opt] = !bOpts[b.dataset.opt];
    if (b.dataset.opt === "subs") {
      save("subs", bOpts.subs);
      // החלפות דורשות לטעון מוצרים דומים; אם עוד לא נטענו, טוענים עכשיו
      if (bOpts.subs && window.SAL_STATIC && !Object.keys(basketSubs).length) { b.textContent = "🔁 מחפש מוצרים דומים…"; return loadSubs().then(() => renderBasketResults(false)); }
    }
    renderBasketResults(false);
  });
  const toggleBreak = (row) => {
    if (!row) return;
    const ex = row.querySelector(".store-break");
    if (ex) return ex.remove();
    const i = +row.dataset.row, s = list[i];
    row.insertAdjacentHTML("beforeend", `<div class="store-break">${state.basket.map((b) => {
      const l = s.lines[b.id];
      if (l?.sub) return `<div class="sb-line subbed"><span>🔁 <b>${esc(l.sub.name)}</b> ${qtyTxt(b)} ${l.sale ? "🔥" : ""}<small>במקום: ${esc(b.name)} (לא נמכר בסניף)${l.scaled ? " · המחיר מחושב לפי אותה כמות כמו המקורי" : ""}</small></span><b>${ils(l.total)}</b></div>`;
      return l ? `<div class="sb-line"><span>${esc(b.name)} ${qtyTxt(b)} ${l.sale ? "🔥" : ""}</span><b>${ils(l.total)}</b></div>`
               : `<div class="sb-line miss"><span>❌ ${esc(b.name)}</span><span>חסר בסניף${bOpts.subs ? ", ואין מוצר דומה" : ""}</span></div>`;
    }).join("")}
      <div class="sb-actions"><button class="btn shop-here" data-shop="${i}">🛒 קנייה בסניף הזה</button><button class="ghost-btn shop-here" data-wa="${i}">${WA_ICON} וואטסאפ</button></div></div>`);
  };
  const onRows = (e) => {
    const sh = e.target.closest("[data-shop]"), wa = e.target.closest("[data-wa]");
    if (sh) { const full = list.filter((x) => !x.missing); shopStore = { ...list[+sh.dataset.shop], avg: full.length ? full.reduce((a, x) => a + x.total, 0) / full.length : null }; location.hash = "#/shop"; return; }
    if (wa) return waShare(list[+wa.dataset.wa]);
    if (e.target.closest(".nav-links, .shop-here, .store-break")) return;
    toggleBreak(e.target.closest("[data-row]"));
  };
  $("#bRows")?.addEventListener("click", onRows);
  $("#cRows")?.addEventListener("click", onRows);
  $("#bMore")?.addEventListener("click", () => { const y = scrollY; renderBasketResults.shown = rowsShown + 40; renderBasketResults(false); scrollTo(0, y); });
  app.querySelectorAll("[data-jump]").forEach((p) => p.addEventListener("click", () => {
    const row = app.querySelector(`#bRows [data-row="${p.dataset.jump}"]`);
    row?.scrollIntoView({ behavior: "smooth", block: "center" });
    if (row && !row.querySelector(".store-break")) toggleBreak(row);
  }));
}

// ---------- router ----------
// סרגל רשתות: עד 8 רשתות גלויות ושאר בלחיצה על "עוד" (בלי גלילה הצידה ובלי חיתוך)
function collapseChips(el, html, max = 8) {
  if (!el) return;
  el.innerHTML = html;
  el.classList.add("chips-wrap");
  const chips = [...el.querySelectorAll("[data-c]")];
  if (chips.length <= max + 1) return;
  chips.slice(max + 1).forEach((c) => c.classList.add("extra"));
  el.insertAdjacentHTML("beforeend", `<button type="button" class="chip more-chips" aria-expanded="false">＋ עוד ${chips.length - max - 1} רשתות</button>`);
  el.querySelector(".more-chips").addEventListener("click", (e) => {
    const open = el.classList.toggle("expanded");
    e.currentTarget.textContent = open ? "פחות ▲" : `＋ עוד ${chips.length - max - 1} רשתות`;
    e.currentTarget.setAttribute("aria-expanded", open);
  });
}

// ---------- עמודים: 24 מוצרים בעמוד, עם מספרי עמודים במקום גלילה אינסופית ----------
const PAGE = 24;
function pagerHTML(total, page) {
  const pages = Math.ceil(total / PAGE);
  if (pages <= 1) return "";
  const nums = new Set([0, pages - 1, page - 1, page, page + 1].filter((n) => n >= 0 && n < pages));
  if (page <= 2) [1, 2, 3].forEach((n) => n < pages && nums.add(n));
  if (page >= pages - 3) [pages - 2, pages - 3, pages - 4].forEach((n) => n >= 0 && nums.add(n));
  const list = [...nums].sort((a, b) => a - b);
  let html = `<nav class="pager" aria-label="מעבר בין עמודים"><button type="button" data-page="${page - 1}" ${page ? "" : "disabled"} aria-label="העמוד הקודם">→ הקודם</button>`;
  list.forEach((n, i) => {
    if (i && n - list[i - 1] > 1) html += `<span class="gap">…</span>`;
    html += `<button type="button" data-page="${n}" class="${n === page ? "on" : ""}" ${n === page ? `aria-current="page"` : ""} aria-label="עמוד ${n + 1}">${n + 1}</button>`;
  });
  return html + `<button type="button" data-page="${page + 1}" ${page < pages - 1 ? "" : "disabled"} aria-label="העמוד הבא">הבא ←</button></nav><div class="pager-info">עמוד ${page + 1} מתוך ${pages} · ${total.toLocaleString("he-IL")} מוצרים</div>`;
}
const toTop = () => (app.querySelector(".res-head") || app).scrollIntoView({ behavior: "smooth", block: "start" });

// ---------- categories ----------

// ---------- deals: "המציאות באזור שלי" ----------
async function viewDeals() {
  app.innerHTML = `
    <div class="res-head fade-up" style="margin-top:24px"><h1>🔥 המציאות ${inArea("בכל הארץ")}</h1><span class="count" id="dCount"></span></div>
    <p class="muted" style="margin:0 0 12px">המבצעים עם ההנחה הגדולה ביותר, לפי קבצי המבצעים הרשמיים של הרשתות. מתעדכן כמה פעמים ביום. <button class="badge green" id="dLoc">📍 ${state.loc ? "שינוי אזור" : "בחירת אזור"}</button></p>
    <div class="d-mode" role="tablist" aria-label="מצב תצוגת מבצעים">
      <button type="button" role="tab" data-mode="swipe" aria-selected="false">🃏 החלקה</button>
      <button type="button" role="tab" data-mode="grid" aria-selected="false">▦ כל המבצעים</button>
    </div>
    <div id="dSwipe" hidden></div>
    <div class="res-bar" id="dBar"><div class="filters" id="dChains"></div>
      <div class="sort" id="dSort"><button class="on" data-s="pct">הנחה הכי גדולה</button><button data-s="save">חיסכון בשקלים</button>${state.loc?.radius ? `<button data-s="km">הכי קרוב</button>` : ""}</div></div>
    <div class="pgrid" id="dGrid">${Array.from({ length: 8 }, () => `<div class="pcard sk" style="height:300px"></div>`).join("")}</div>`;
  $("#dLoc").addEventListener("click", () => openLoc());
  let data, st, near = null, all = null;
  try { [data, st] = await Promise.all([api("deals"), storesById()]); } catch (e) { $("#dGrid").innerHTML = `<div class="card err">${esc(e.message)}</div>`; return; }
  if (!location.hash.startsWith("#/deals")) return;
  // הערים באזור, ומבצעים מכל אחת; כל מוצר מופיע פעם אחת (המבצע הכי טוב שלו)
  let lists;
  if (state.loc) {
    near = await nearCities(state.loc.city, state.loc.radius || 0, state.loc.x, state.loc.y);
    all = await getCities();
    lists = [...near.keys()].map((c) => data.c[c] || []);
  } else lists = [data.c["*"] || []];
  const center = state.loc ? (state.loc.x != null ? { x: state.loc.x, y: state.loc.y } : all.find((c) => c.city === state.loc.city)) : null;
  const best = new Map();
  for (const l of lists) for (const [bc, sid, reg, sale, minQty, club, until, cond, n] of l) {
    const s = st.byId.get(sid); if (!s) continue;
    const pct = 1 - sale / reg;
    const km = center && s[6] != null ? Math.hypot(s[6] - center.x, s[7] - center.y) : near?.get(s[4]);
    if (state.loc?.radius && s[6] != null && km > state.loc.radius) continue;
    const d = { bc, sid, reg, sale, minQty, club, until, cond, n: state.loc ? 0 : n, pct, km, chain: st.chains[s[1]], store: s[2], city: s[4], x: s[6], y: s[7], address: [s[3], s[4]].filter(Boolean).join(", "), info: data.p[bc] || ["", "", "", 0] };
    if (club && state.clubs != null && !state.clubs.includes(d.chain)) continue;
    if (!best.has(bc) || best.get(bc).pct < pct) best.set(bc, d);
  }
  let items = [...best.values()], chain = "", sort = "pct", page = 0;
  if (!items.length) { document.querySelector(".d-mode")?.remove(); $("#dSwipe")?.remove(); $("#dGrid").outerHTML = `<div class="card empty"><div class="big">🔍</div><h3>לא מצאנו מבצעים חזקים באזור הזה כרגע</h3><p>נסו רדיוס גדול יותר או "כל הארץ".</p></div>`; return; }
  const counts = new Map(); for (const d of items) counts.set(d.chain, (counts.get(d.chain) || 0) + 1);
  collapseChips($("#dChains"), [`<button class="chip on" data-c="">כל הרשתות</button>`, ...[...counts].sort((a, b) => b[1] - a[1]).map(([c, n]) => `<button class="chip" data-c="${esc(c)}">${chainTag(c, "xs")} <small>${n}</small></button>`)].join(""));
  const IMG = "https://images.openfoodfacts.org/images/products/";
const safeExtImg = (u) => { try { const x = new URL(u); return x.protocol === "https:" && ["images.openfoodfacts.org", "img.rami-levy.co.il"].includes(x.hostname) ? u : ""; } catch { return ""; } };
    const dealImg = (d) => { const u = d.info[1]; return !u ? "" : u === "rl" ? `https://img.rami-levy.co.il/product/${d.bc}/small.jpg` : u.startsWith("http") ? safeExtImg(u) : IMG + u; };
  // ---------- מצב החלקה: ערימת המציאות, ימינה לסל, שמאלה לדלג ----------
  const today = new Date().toLocaleDateString("en-CA");
  let seen = load("dealsSeen", null);
  if (!seen || seen.d !== today) seen = { d: today, ids: [] };
  const markSeen = (bc, on = true) => { seen.ids = on ? [...new Set([...seen.ids, bc])] : seen.ids.filter((x) => x !== bc); save("dealsSeen", seen); };
  let mode = location.hash.includes("mode=swipe") ? "swipe" : load("dealsMode", null) || (matchMedia("(max-width: 720px)").matches ? "swipe" : "grid");
  let deck = [], deckIdx = 0, deckHist = [], deckBusy = false;
  const sortedDeals = () => items.filter((d) => !chain || d.chain === chain)
    .sort(sort === "save" ? (a, b) => (b.reg - b.sale) - (a.reg - a.sale) : sort === "km" ? (a, b) => (a.km ?? 99) - (b.km ?? 99) || b.pct - a.pct : (a, b) => b.pct - a.pct);
  const buildDeck = () => { deck = sortedDeals().filter((d) => !seen.ids.includes(d.bc)).slice(0, 20); deckIdx = 0; deckHist = []; };
  const swipeCard = (d, top, depth) => `
    <article class="sw-card${top ? " sw-top" : ""}" style="--depth:${depth}" ${top ? `tabindex="0" aria-label="${esc(d.info[0])}, הנחה ${Math.round(d.pct * 100)} אחוז. החלקה ימינה להוספה לסל, שמאלה לדילוג"` : `aria-hidden="true"`}>
      <div class="sw-img">${img(dealImg(d), "sw-pic", d.info[0])}<span class="deal-pct sw-pct">-${Math.round(d.pct * 100)}%</span>${d.info[2] ? `<span class="pc-size">${esc(d.info[2])}</span>` : ""}</div>
      ${top ? `<span class="sw-stamp add">לסל!</span><span class="sw-stamp skip">דלג</span>` : ""}
      <div class="sw-body">
        <h3>${esc(d.info[0])}</h3>
        <div class="sw-price"><strong>${ils(d.sale)}</strong> <span>במקום <s>${ils(d.reg)}</s> · חוסכים ${ils(d.reg - d.sale)}${d.minQty > 1 ? " ליחידה" : ""}</span></div>
        <div class="pc-chains">${chainTag(d.chain, "sm")}${d.km != null && d.km > 0.3 ? `<span class="r-km">📍 ${d.km.toFixed(d.km < 10 ? 1 : 0)} ק"מ</span>` : ""}</div>
        <div class="pc-sub">${d.n > 1 ? `<b>ב-${d.n} סניפים</b>, למשל ` : ""}${esc(d.store)}${d.city ? ` · ${esc(d.city)}` : ""}</div>
        <div class="pc-unit">${d.minQty > 1 ? `בקנייה של ${d.minQty} יחידות` : "ליחידה"}${d.club ? " · לחברי מועדון" : ""}${d.until ? ` · עד ${esc(d.until)}` : ""}</div>
        ${d.cond ? `<div class="pc-cond">מותנה בקנייה מעל ${ils(d.cond)}</div>` : ""}
      </div>
    </article>`;
  const renderSwipe = () => {
    const box = $("#dSwipe"); if (!box) return;
    const added = deckHist.filter((h) => h.dir > 0);
    const saved = added.reduce((sum, h) => sum + (h.d.reg - h.d.sale) * h.qty, 0);
    if (deckIdx >= deck.length) {
      box.innerHTML = `<div class="sw-end card">
        <div class="sw-end-emoji" aria-hidden="true">${added.length ? "🎉" : "🛒"}</div>
        <h2>${added.length ? `הוספת ${added.length} מציאות לסל` : "עברת על כל המציאות של היום"}</h2>
        <p>${added.length ? `חסכת <b>${ils(saved)}</b> מול המחיר הרגיל. עכשיו בואו נראה באיזה סופר הסל כולו הכי זול.` : "לא הוספת כלום הפעם, וזה בסדר גמור. אפשר לראות את כל המבצעים בגריד, או לחזור מחר למציאות חדשות."}</p>
        <div class="sw-end-btns">
          ${added.length ? `<a class="btn" href="#/basket">להשוואת הסל שלי ←</a>` : ""}
          <button type="button" class="ghost-btn" id="swAll">לכל המבצעים</button>
          <button type="button" class="ghost-btn" id="swAgain">לעבור שוב על המציאות</button>
        </div></div>`;
      $("#swAll").onclick = () => setMode("grid");
      $("#swAgain").onclick = () => { seen = { d: today, ids: [] }; save("dealsSeen", seen); buildDeck(); renderSwipe(); };
      return;
    }
    const d = deck[deckIdx];
    box.innerHTML = `
      <p class="sw-hint">החליקו <b>ימינה</b> כדי להוסיף לסל, <b>שמאלה</b> כדי לדלג</p>
      <div class="sw-prog" role="progressbar" aria-valuemin="1" aria-valuemax="${deck.length}" aria-valuenow="${deckIdx + 1}" aria-label="מציאה ${deckIdx + 1} מתוך ${deck.length}"><i style="width:${((deckIdx + 1) / deck.length) * 100}%"></i></div>
      <div class="sw-count">${deckIdx + 1} מתוך ${deck.length}</div>
      <div class="sw-deck">${deck.slice(deckIdx, deckIdx + 3).map((x, i) => swipeCard(x, i === 0, i)).reverse().join("")}</div>
      <div class="sw-actions">
        <button type="button" class="sw-btn skip" id="swSkip" aria-label="דילוג על ${esc(d.info[0])}">✕<small>דלג</small></button>
        <button type="button" class="sw-btn undo" id="swUndo" aria-label="החזרת ההחלטה הקודמת" ${deckHist.length ? "" : "disabled"}>↩<small>החזרה</small></button>
        <button type="button" class="sw-btn add" id="swAdd" aria-label="הוספת ${esc(d.info[0])} לסל">＋<small>לסל</small></button>
      </div>`;
    $("#swSkip").onclick = () => decide(-1);
    $("#swAdd").onclick = () => decide(1);
    $("#swUndo").onclick = undoSwipe;
    const card = box.querySelector(".sw-top");
    let drag = null;
    card.addEventListener("pointerdown", (e) => { if (deckBusy) return; drag = { x: e.clientX, y: e.clientY, dx: 0 }; card.setPointerCapture(e.pointerId); card.classList.add("dragging"); });
    card.addEventListener("pointermove", (e) => {
      if (!drag) return;
      drag.dx = e.clientX - drag.x;
      const dy = (e.clientY - drag.y) * 0.25, k = Math.min(1, Math.abs(drag.dx) / 110);
      card.style.transform = `translate(${drag.dx}px, ${dy}px) rotate(${drag.dx / 18}deg)`;
      card.querySelector(".sw-stamp.add").style.opacity = drag.dx > 0 ? k : 0;
      card.querySelector(".sw-stamp.skip").style.opacity = drag.dx < 0 ? k : 0;
    });
    const release = () => {
      if (!drag) return;
      const dx = drag.dx; drag = null; card.classList.remove("dragging");
      if (Math.abs(dx) > 90) decide(dx > 0 ? 1 : -1, card);
      else { card.style.transform = ""; card.querySelectorAll(".sw-stamp").forEach((el) => el.style.opacity = 0); }
    };
    card.addEventListener("pointerup", release);
    card.addEventListener("pointercancel", release);
  };
  const decide = (dir, cardEl) => {
    if (deckBusy || deckIdx >= deck.length) return;
    deckBusy = true;
    const d = deck[deckIdx], qty = Math.max(1, d.minQty);
    const card = cardEl || $("#dSwipe .sw-top");
    const finish = () => {
      if (dir > 0) {
        const p = state.meta[d.bc] || { id: d.bc, barcode: d.bc, name: d.info[0], image: dealImg(d), size: d.info[2] };
        if (!state.meta[d.bc]) state.meta[d.bc] = p;
        addToBasket(p, qty);
      }
      deckHist.push({ d, dir, qty });
      markSeen(d.bc);
      deckIdx++; deckBusy = false;
      renderSwipe();
    };
    if (card && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      card.classList.add("leaving");
      card.style.transform = `translate(${dir * (innerWidth * 0.7 + 160)}px, -30px) rotate(${dir * 18}deg)`;
      setTimeout(finish, 260);
    } else finish();
  };
  const undoSwipe = () => {
    const h = deckHist.pop(); if (!h || deckBusy) return;
    if (h.dir > 0) {
      const it = state.basket.find((b) => b.id === h.d.bc);
      if (it) { it.qty -= h.qty; if (it.qty <= 0) state.basket = state.basket.filter((b) => b.id !== h.d.bc); save("basket", state.basket); renderCartCount(); renderDrawer(); }
      toast("ההוספה בוטלה");
    }
    markSeen(h.d.bc, false);
    deckIdx = Math.max(0, deckIdx - 1);
    renderSwipe();
  };
  const setMode = (m) => {
    mode = m; save("dealsMode", m);
    document.querySelectorAll(".d-mode button").forEach((b) => { const on = b.dataset.mode === m; b.classList.toggle("on", on); b.setAttribute("aria-selected", on); });
    $("#dSwipe").hidden = m !== "swipe";
    $("#dGrid").hidden = m === "swipe";
    $("#dBar").hidden = m === "swipe";
    if (m === "swipe") { buildDeck(); renderSwipe(); }
  };
  document.querySelector(".d-mode").onclick = (e) => { const b = e.target.closest("[data-mode]"); if (b) setMode(b.dataset.mode); };
  addEventListener("keydown", (e) => {
    if (mode !== "swipe" || !location.hash.startsWith("#/deals") || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "")) return;
    if (e.key === "ArrowRight") decide(1);
    else if (e.key === "ArrowLeft") decide(-1);
  });
  const draw = () => {
    const list = items.filter((d) => !chain || d.chain === chain);
    list.sort(sort === "save" ? (a, b) => (b.reg - b.sale) - (a.reg - a.sale) : sort === "km" ? (a, b) => (a.km ?? 99) - (b.km ?? 99) || b.pct - a.pct : (a, b) => b.pct - a.pct);
    $("#dCount").textContent = `${list.length} מבצעים`;
    if (page * PAGE >= list.length) page = 0;
    $("#dGrid").innerHTML = list.slice(page * PAGE, (page + 1) * PAGE).map((d, i) => `
      <article class="pcard deal" data-id="${esc(d.bc)}" style="--i:${Math.min(i, 16)}">
        <div class="pc-top">${img(dealImg(d), "pc-img", d.info[0])}<span class="deal-pct">-${Math.round(d.pct * 100)}%</span>${d.info[2] ? `<span class="pc-size">${esc(d.info[2])}</span>` : ""}</div>
        <h3 class="pc-name">${esc(d.info[0])}</h3>
        <div class="pc-chains">${chainTag(d.chain, "sm")}${d.km != null && d.km > 0.3 ? `<span class="r-km">📍 ${d.km.toFixed(d.km < 10 ? 1 : 0)} ק"מ</span>` : ""}</div>
        <div class="pc-sub">${d.n > 1 ? `<b>ב-${d.n} סניפים</b>, למשל ` : ""}${esc(d.store)}${d.city ? ` · ${esc(d.city)}` : ""}</div>
        ${navLinks(d)}
        <div class="pc-foot"><div class="pc-prices">
          <div class="pc-price">${ils(d.sale)}</div>
          <div class="pc-range"><s>${ils(d.reg)}</s> · חוסכים ${ils(d.reg - d.sale)}${d.minQty > 1 ? ` ליח'` : ""}</div>
          <div class="pc-unit">${d.minQty > 1 ? `בקנייה של ${d.minQty} יח'` : "ליחידה"}${d.club ? " · מועדון" : ""}${d.until ? ` · עד ${d.until}` : ""}</div>
          ${d.cond ? `<div class="pc-cond">מותנה בקנייה מעל ${ils(d.cond)}</div>` : ""}
        </div><div class="deal-btns"><button class="deal-btn wa" data-share title="שיתוף המבצע בוואטסאפ" aria-label="שיתוף המבצע בוואטסאפ כתמונה">${WA_ICON}וואטסאפ</button><button class="deal-btn add" data-add title="הוספה לסל" aria-label="הוספה לסל">＋ לסל</button></div></div>
      </article>`).join("") + `<div style="grid-column:1/-1">${pagerHTML(list.length, page)}</div>`;
  };
  $("#dGrid").onclick = (e) => {
    const pg = e.target.closest("[data-page]");
    if (pg && !pg.disabled) { page = +pg.dataset.page; draw(); return toTop(); }
    if (e.target.closest(".nav-links")) return;
    const card = e.target.closest("[data-id]"); if (!card) return;
    const d = best.get(card.dataset.id);
    const sh = e.target.closest("[data-share]");
    if (sh) {
      if (sh.disabled) return;
      sh.disabled = true;
      shareDeal({ name: d.info[0], img: dealImg(d), sale: d.sale, reg: d.reg, pct: d.pct, chain: d.chain, qty: d.minQty, until: d.until,
        where: d.n > 1 ? `ב-${d.n} סניפים` : [d.store, d.city].filter(Boolean).join(", "),
        note: [d.club ? "לחברי מועדון" : "", d.cond ? `בקנייה מעל ${d.cond} ₪` : ""].filter(Boolean).join(" · ") }, `${location.origin}${location.pathname}#/p/${d.bc}`)
        .then((r) => { if (r === "saved") toast("🖼️ תמונת המבצע נשמרה במכשיר"); })
        .catch(() => toast("לא הצלחנו להכין את התמונה"))
        .finally(() => { sh.disabled = false; });
      return;
    }
    const p = state.meta[d.bc] || { id: d.bc, barcode: d.bc, name: d.info[0], image: dealImg(d), size: d.info[2] };
    if (e.target.closest("[data-add]")) return addToBasket(p, Math.max(1, d.minQty), e.target.closest("[data-add]"));
    if (!state.meta[d.bc]) state.meta[d.bc] = p;
    location.hash = "#/p/" + encodeURIComponent(d.bc);
  };
  $("#dChains").onclick = (e) => { const b = e.target.closest("[data-c]"); if (!b) return; chain = b.dataset.c; page = 0; $("#dChains").querySelectorAll(".chip").forEach((x) => x.classList.toggle("on", x === b)); draw(); if (mode === "swipe") { buildDeck(); renderSwipe(); } };
  $("#dSort").onclick = (e) => { const b = e.target.closest("[data-s]"); if (!b) return; sort = b.dataset.s; page = 0; $("#dSort").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); draw(); if (mode === "swipe") { buildDeck(); renderSwipe(); } };
  draw();
  setMode(mode);
}

// ---------- WhatsApp: רשימת הקניות כטקסט מסודר ----------
function waShare(store) {
  const lines = state.basket.map((b) => {
    const l = store?.lines?.[b.id];
    if (l?.sub) return `• ${l.sub.name}${showQty(b) ? ` ${qtyTxt(b)}` : ""} – ${ils(l.total)} (במקום ${b.name})`;
    return `• ${b.name}${showQty(b) ? ` ${qtyTxt(b)}` : ""}${l ? ` – ${ils(l.total)}` : store ? " (חסר בסניף)" : ""}`;
  });
  const head = store ? `🛒 רשימת קניות ב${store.chain} ${store.store}` : "🛒 רשימת קניות";
  const total = store ? `\nסה"כ: ${ils(store.total)}` : "";
  const text = `${head}\n${lines.join("\n")}${total}\n\nהשוואת מחירים בכל הרשתות: ${basketLink()}`;
  open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
}

// ---------- saved lists (קנייה שבועית, לחג...) ----------
state.lists = load("lists", []);
function viewLists() {
  const n = state.basket.length;
  app.innerHTML = `
    <div class="res-head fade-up" style="margin-top:24px"><h1>📂 הרשימות שלי</h1><span class="count">${state.lists.length} רשימות</span></div>
    <div class="card" style="padding:16px;margin-bottom:16px">
      <b>שמירת הסל הנוכחי (${itemsText(n)}) כרשימה</b>
      <div class="save-list"><input id="listName" class="st-filter" placeholder="שם הרשימה, למשל: קנייה שבועית" maxlength="40"><button class="btn" id="listSave" ${n ? "" : "disabled"}>שמירה</button></div>
    </div>
    <div class="rows">${state.lists.length ? state.lists.map((l, i) => `
      <div class="row" style="--i:${i}">
        <div class="rank">📝</div>
        <div class="r-main"><div class="r-chain">${esc(l.name)}</div><div class="r-store">${itemsText(l.items.length)} · נשמרה ${new Date(l.saved).toLocaleDateString("he-IL")}</div></div>
        <div class="list-actions"><button class="btn" data-load="${i}">לסל</button><button class="chip ${l.fixed ? "on" : ""}" data-fix="${i}" title="הסל הקבוע: נבדוק כל שבוע איפה הכי זול">📌 ${l.fixed ? "קבוע" : "לקבוע"}</button><button class="ghost-btn" data-del="${i}">מחיקה</button></div>
      </div>`).join("") : `<div class="card empty"><div class="big">📝</div><h3>עוד אין רשימות שמורות</h3><p>בנו סל, תנו לו שם ושמרו. בפעם הבאה הוא יחכה לכם כאן בלחיצה אחת.</p></div>`}</div>`;
  $("#listSave")?.addEventListener("click", () => {
    const name = $("#listName").value.trim() || `רשימה ${state.lists.length + 1}`;
    state.lists.unshift({ name, items: state.basket.map((b) => ({ ...b })), saved: Date.now() });
    save("lists", state.lists); toast(`💾 "${name}" נשמרה`); viewLists();
  });
  app.querySelector(".rows").addEventListener("click", (e) => {
    const ld = e.target.closest("[data-load]"), del = e.target.closest("[data-del]"), fx = e.target.closest("[data-fix]");
    if (fx) { const i = +fx.dataset.fix, on = !state.lists[i].fixed; state.lists.forEach((l) => (l.fixed = false)); state.lists[i].fixed = on; save("lists", state.lists); toast(on ? "📌 זה הסל הקבוע שלכם. בעמוד הבית תראו איפה הכי זול לקנות אותו" : "בוטל"); return viewLists(); }
    if (ld) { state.basket = state.lists[+ld.dataset.load].items.map((b) => ({ ...b })); save("basket", state.basket); renderCartCount(); renderDrawer(); toast("🧺 הרשימה נטענה לסל"); openDrawer(true); }
    if (del) { state.lists.splice(+del.dataset.del, 1); save("lists", state.lists); viewLists(); }
  });
}

// ---------- רשימה משותפת למשפחה ----------
const itemsText = (n) => (n === 1 ? "מוצר אחד" : `${n} מוצרים`);
const familyLink = () => `${location.origin}${location.pathname}#/family?j=${family.id}`;
function keepOldBasket() {
  if (!state.basket.length) return;
  state.lists.unshift({ name: "הסל שלי לפני הסל המשותף", items: state.basket.map((b) => ({ ...b })), saved: Date.now() });
  save("lists", state.lists);
}
function viewFamily(invite = "") {
  const joining = family.valid(invite) && invite !== family.id;
  app.innerHTML = `
    <div class="res-head fade-up" style="margin-top:24px"><h1>👨‍👩‍👧 סל משותף למשפחה</h1></div>
    <div class="card family">${joining ? `
      <h2>הוזמנתם לסל משותף</h2>
      <p>אחרי ההצטרפות תראו את אותו סל כמו מי שהזמין אתכם. כל אחד יכול להוסיף מוצרים, ולסמן מה כבר נלקח.</p>
      ${state.basket.length ? `<p class="muted">הסל הנוכחי שלכם (${itemsText(state.basket.length)}) יישמר ב"הרשימות שלי".</p>` : ""}
      <button class="btn" id="famJoin">הצטרפות לסל</button> <a class="ghost-btn" href="#/">לא עכשיו</a>` : family.id ? `
      <h2>✓ הסל שלכם משותף</h2>
      <p>${state.basket.length ? `${itemsText(state.basket.length)} בסל` : "הסל עדיין ריק"}. כל שינוי מופיע אצל כולם תוך כמה שניות.</p>
      ${family.error ? `<p class="err" role="alert">אין כרגע חיבור לסל המשותף. השינויים נשמרים אצלכם, ויישלחו כשהחיבור יחזור.</p>` : ""}
      <div class="sb-actions"><button class="btn" id="famInvite">${SHARE_ICON} הזמנת בני משפחה</button><a class="btn dark" href="#/shop">🛒 מצב קנייה</a></div>
      <p class="muted">מי שמקבל את הקישור יכול לראות ולשנות את הסל. שלחו אותו רק לאנשים שאתם מכירים.</p>
      <div class="sb-actions"><button class="ghost-btn" id="famLeave">יציאה מהסל המשותף</button><button class="ghost-btn" id="famDel">מחיקת הרשימה לכולם</button></div>` : `
      <h2>סל אחד, כל הבית</h2>
      <p>אחד מוסיף חלב מהבית, השני רואה את זה בסופר ומסמן וי. בלי הרשמה: שולחים קישור בוואטסאפ, וזהו.</p>
      <button class="btn" id="famNew">יצירת סל משותף${state.basket.length ? ` (עם ${itemsText(state.basket.length)} מהסל)` : ""}</button>
      <p class="muted">המוצרים שבסל יישמרו בשירות חיצוני (Firebase של Google) כדי שכולם יראו אותם. <a href="#/privacy">מדיניות הפרטיות</a></p>`}
    </div>`;
  const refresh = () => { renderDrawer(); renderCartCount(); if (location.hash.startsWith("#/family")) viewFamily(); };
  $("#famNew")?.addEventListener("click", async (e) => { e.target.disabled = true; await family.create(); refresh(); });
  $("#famJoin")?.addEventListener("click", async (e) => { e.target.disabled = true; keepOldBasket(); await family.join(invite); history.replaceState(null, "", "#/family"); refresh(); });
  $("#famInvite")?.addEventListener("click", () => share("סל משותף", "🛒 הצטרפו לסל הקניות המשותף שלנו", familyLink()));
  $("#famLeave")?.addEventListener("click", () => { family.leave(); toast("יצאתם. הסל נשאר אצלכם, אבל כבר לא משותף"); refresh(); });
  let sure = false;
  $("#famDel")?.addEventListener("click", async (e) => {
    if (!sure) { sure = true; e.target.textContent = "בטוחים? הסל יתרוקן אצל כולם. לחצו שוב"; return; }
    try { await family.destroy(); toast("הרשימה המשותפת נמחקה"); } catch { toast("המחיקה נכשלה, נסו שוב"); }
    refresh();
  });
}
if (familyOn) {
  family = createFamily({
    load, save,
    getLocal: () => ({ basket: state.basket, done: load("shopDone", {}) }),
    setLocal: (basket, done) => {
      state.basket = basket;
      try { localStorage.setItem("basket", JSON.stringify(basket)); localStorage.setItem("shopDone", JSON.stringify(done)); } catch {}
    },
    onChange: () => {
      renderCartCount(); renderDrawer();
      const h = location.hash;
      if (h.startsWith("#/shop")) viewShop();
      else if (h.startsWith("#/family") && !h.includes("?j=")) viewFamily();
    },
    isActive: () => /^#\/(shop|family|basket)/.test(location.hash) || $("#drawer").classList.contains("open"),
  });
  $("#menuFav").insertAdjacentHTML("afterend", `<a href="#/family"><span>👨‍👩‍👧</span>סל משותף למשפחה</a>`);
}

// ---------- shopping mode: רשימה עם וי בזמן הקנייה בסופר ----------
let shopStore = null, wakeLock = null;
async function keepAwake() { try { wakeLock = await navigator.wakeLock?.request("screen"); } catch {} }
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && location.hash.startsWith("#/shop")) keepAwake(); });
function viewShop() {
  const done = load("shopDone", {});
  keepAwake();
  const draw = () => {
    const items = [...state.basket].sort((a, b) => !!done[a.id] - !!done[b.id]);
    const got = state.basket.filter((b) => done[b.id]).length;
    const line = (b) => shopStore?.lines?.[b.id];
    const spent = state.basket.filter((b) => done[b.id] && line(b)).reduce((s, b) => s + line(b).total, 0);
    app.innerHTML = `
      <div class="shop-head fade-up">
        <h1>🛒 מצב קנייה</h1>
        ${shopStore ? `<div class="r-chain">${chainTag(shopStore.chain, "sm")} <span class="muted">${esc(shopStore.store)}</span></div>${navLinks(shopStore)}` : `<p class="muted">טיפ: בהשוואת הסל לחצו על סניף ואז "קנייה בסניף הזה" כדי לראות את המחירים שלו כאן.</p>`}
        <div class="progress"><i style="width:${state.basket.length ? (got / state.basket.length) * 100 : 0}%"></i></div>
        <div class="shop-sum"><b>${got} מתוך ${state.basket.length}</b> בעגלה${shopStore ? ` · ${ils(spent)} מתוך ${ils(shopStore.total)}` : ""}</div>
      </div>
      <div class="shop-list">${items.map((b) => `
        <button class="shop-item ${done[b.id] ? "done" : ""}" data-id="${esc(b.id)}">
          <span class="tick">${done[b.id] ? "✓" : ""}</span>
          ${img(b.image, "s-img", b.name, b.cat)}
          <span class="si-name">${line(b)?.sub ? `🔁 ${esc(line(b).sub.name)}<small class="si-sub">במקום: ${esc(b.name)}</small>` : esc(b.name)}${showQty(b) ? ` <b>${qtyTxt(b)}</b>` : ""}</span>
          ${line(b) ? `<span class="si-price">${ils(line(b).total)}${line(b).sale ? " 🔥" : ""}</span>` : shopStore ? `<span class="si-price muted">לא בסניף</span>` : ""}
        </button>`).join("") || `<div class="card empty"><div class="big">🧺</div><h3>הסל ריק</h3></div>`}</div>
      <div class="shop-actions">
        <button class="btn" id="shopWa">${WA_ICON} שליחה בוואטסאפ</button>
        ${shopStore?.avg ? `<button class="btn dark" id="shopFinish">✓ סיימתי את הקנייה</button>` : ""}
        <button class="ghost-btn" id="shopReset">התחלה מחדש</button>
      </div>`;
  };
  draw();
  app.onclick = (e) => {
    const it = e.target.closest(".shop-item");
    if (it) { const id = it.dataset.id; done[id] ? delete done[id] : (done[id] = true); save("shopDone", done); navigator.vibrate?.(15); draw(); }
    if (e.target.closest("#shopFinish")) {
      const saved = Math.max(0, shopStore.avg - shopStore.total);
      state.savings.push({ t: Date.now(), chain: shopStore.chain, store: shopStore.store, total: shopStore.total, saved: +saved.toFixed(2) });
      save("savings", state.savings);
      for (const k in done) delete done[k]; save("shopDone", done);
      toast(saved > 0.5 ? `🎉 כל הכבוד! חסכתם ${ils(saved)} בקנייה הזו` : "✓ הקנייה נשמרה");
      location.hash = "#/savings"; return;
    }
    if (e.target.closest("#shopReset")) { for (const k in done) delete done[k]; save("shopDone", done); draw(); }
    if (e.target.closest("#shopWa")) waShare(shopStore);
  };
}

// ---------- price-drop alerts for favorites ----------
// בכל כניסה משווים את המחיר הזול היום למחיר בזמן השמירה במועדפים; ירידה של 3% ומעלה = התראה
state.drops = {};
async function checkDrops() {
  const ids = Object.keys(state.fav);
  if (!ids.length || !window.SAL_STATIC) return;
  const now = await ask({ op: "many", barcodes: ids }).catch(() => []);
  const notified = load("notified", {}), fresh = [];
  now.forEach((r, i) => {
    const id = ids[i], f = state.fav[id];
    if (!r || !(f.priceMin > 0)) return;
    const base = Math.min(f.priceMin, f.saleMin || Infinity);
    let alert = null;
    // מבצע חדש (פתוח לכולם) שזול מהמחיר שהיה כששמרו את המוצר
    if (r[15] > 0 && r[15] <= base * 0.97) alert = { type: "sale", was: f.priceMin, now: r[15] };
    // או ירידה במחיר הרגיל הזול ביותר
    else if (r[5] <= f.priceMin * 0.97) alert = { type: "drop", was: f.priceMin, now: r[5] };
    if (!alert) return;
    state.drops[id] = alert;
    const sig = `${r[5]}|${r[15]}`;
    if (notified[id] !== sig) { fresh.push({ id, f, ...alert }); notified[id] = sig; }
  });
  save("notified", notified);
  renderNav();
  if ((location.hash || "#/") === "#/") showDropsBanner();
  if (fresh.length) showAlertsPopup(fresh);
}

// חלון קופץ: מה ירד או נכנס למבצע מאז שהוספתם למעקב (כל שינוי מוצג פעם אחת)
function showAlertsPopup(list) {
  list.sort((a, b) => (b.was - b.now) - (a.was - a.now));
  const dlg = document.createElement("dialog");
  dlg.className = "modal alerts-modal";
  dlg.innerHTML = `<div class="modal-inner">
    <div class="modal-emoji">🔔</div>
    <h2>יש חדשות על מוצרים שאתם עוקבים אחריהם!</h2>
    <div class="alert-list">${list.map((a) => `
      <a class="alert-item" href="#/p/${esc(a.id)}">
        ${img(a.f.image, "s-img", a.f.name, a.f.cat)}
        <span class="ai-main"><b>${esc(a.f.name)}</b>
          <span class="${a.type === "sale" ? "ai-sale" : "ai-drop"}">${a.type === "sale" ? "🔥 במבצע" : "⬇ המחיר ירד"}: <b>${ils(a.now)}</b> במקום ${ils(a.was)}</span></span>
        <span class="ai-save">-${Math.round((1 - a.now / a.was) * 100)}%</span>
      </a>`).join("")}</div>
    ${"Notification" in window && Notification.permission === "default" ? `<button type="button" class="btn dark block" id="askNotif">🔔 הצגת הודעה גם במכשיר</button>` : ""}
    <div class="loc-links"><a class="ghost-btn" href="#/fav" id="alertsAll">לכל המוצרים במעקב</a><button type="button" class="ghost-btn" id="alertsClose">סגירה</button></div>
  </div>`;
  document.body.append(dlg);
  dlg.showModal();
  const close = () => { dlg.close(); dlg.remove(); };
  dlg.addEventListener("click", async (e) => {
    if (e.target === dlg || e.target.closest("#alertsClose, #alertsAll, .alert-item")) return close();
    if (e.target.closest("#askNotif")) {
      const p = await Notification.requestPermission().catch(() => "denied");
      e.target.closest("#askNotif").remove();
      toast(p === "granted" ? "✓ כשתיכנסו לאתר ומחיר ירד, תופיע הודעה גם במכשיר" : "ההתראות לא אושרו. אפשר לשנות בהגדרות הדפדפן.");
    }
  });
  // התראה של המערכת (אם אושרה), גם כשהאתר ברקע
  if ("Notification" in window && Notification.permission === "granted") {
    const top = list[0], more = list.length > 1 ? ` ועוד ${list.length - 1}` : "";
    navigator.serviceWorker?.ready.then((reg) => reg.showNotification("🔔 זול בסל: ירידת מחיר", {
      body: `${top.f.name}: ${ils(top.now)} במקום ${ils(top.was)}${more}`, icon: "icon-192.png", badge: "icon-192.png", tag: "price-drop", lang: "he", dir: "rtl",
    })).catch(() => {});
  }
}
function showDropsBanner() {
  const n = Object.keys(state.drops).length;
  if (!n || $("#dropsBanner")) return;
  const best = Object.entries(state.drops).sort((a, b) => (b[1].was - b[1].now) - (a[1].was - a[1].now))[0];
  app.querySelector(".hero")?.insertAdjacentHTML("afterend", `<a class="drops-banner fade-up" id="dropsBanner" href="#/fav">
    <span class="db-emoji">🔔</span><span><b>ירידת מחיר או מבצע ב-${n} ${n === 1 ? "מוצר" : "מוצרים"} שבמעקב</b>
    <small>${esc(state.fav[best[0]].name)}: ${ils(best[1].now)} במקום ${ils(best[1].was)}</small></span><span class="db-go">לצפייה ←</span></a>`);
}

// ---------- barcode scanner (camera) ----------
// אנדרואיד/כרום: BarcodeDetector מובנה. אייפון ואחרים: ספריית ZXing (קוד פתוח) שנטענת רק כשצריך
// ספריות חיצוניות נטענות רק אם התוכן שלהן זהה לחתימה, כדי שקובץ שהוחלף בשרת זר לא ירוץ באתר
const LIB_HASH = {
  "@zxing/library@0.21.3": "sha384-BzBxP10ZE72aitqj5UMmUsbKFliP/DZqA8Wq+BNNhlIJDGoEd1tpkMYXOg9+n6sB",
  "tesseract.js@5.1.1": "sha384-GJqSu7vueQ9qN0E9yLPb3Wtpd7OrgK8KmYzC8T1IysG1bcvxvIO4qtYR/D3A991F",
  "pdf.js/3.11.174": "sha384-/1qUCSGwTur9vjf/z9lmu/eCUYbpOTgSjmpbMQZ1/CtX2v/WcAIKqRv+U1DUCG6e",
};
const loadScript = (src) => new Promise((ok, fail) => { const s = document.createElement("script"); s.crossOrigin = "anonymous"; s.integrity = Object.entries(LIB_HASH).find(([k]) => src.includes(k))[1]; s.src = src; s.onload = ok; s.onerror = fail; document.head.append(s); });
async function openScanner() {
  const dlg = document.createElement("dialog");
  dlg.className = "modal";
  dlg.innerHTML = `<div class="modal-inner">
    <h2>📷 סריקת ברקוד</h2><p class="muted">כוונו את המצלמה לברקוד שעל המוצר</p>
    <div class="scan-box"><video playsinline muted autoplay></video><i class="scan-line"></i></div>
    <label class="btn dark block photo-btn">📸 צילום המוצר (גם בלי ברקוד)<input type="file" accept="image/*" capture="environment" id="scanPhoto" hidden></label>
    <div id="photoResult"></div>
    <div class="field"><input id="scanManual" inputmode="numeric" autocomplete="off" placeholder="או הקלידו את המספר שמתחת לברקוד"></div>
    <button class="ghost-btn" type="button" id="scanClose">סגירה</button></div>`;
  document.body.append(dlg);
  dlg.showModal();
  const video = dlg.querySelector("video");
  let stream = null, reader = null, stopped = false;
  const cleanup = () => { stopped = true; stream?.getTracks().forEach((t) => t.stop()); try { reader?.reset(); } catch {} };
  const done = async (code) => {
    if (stopped) return;
    cleanup(); dlg.close(); dlg.remove();
    code = String(code || "").replace(/\D/g, "").replace(/^0+/, "");
    if (!code) return;
    navigator.vibrate?.(60);
    const p = window.SAL_STATIC ? await ask({ op: "lookup", barcode: code }).catch(() => null) : null;
    if (p) { remember(fromRow(p)); location.hash = "#/p/" + code; }
    else if (window.SAL_STATIC) toast(`לא מצאנו מוצר עם הברקוד ${code} באף רשת`);
    else location.hash = "#/p/" + code;
  };
  dlg.addEventListener("close", cleanup);
  dlg.querySelector("#scanClose").onclick = () => { cleanup(); dlg.close(); dlg.remove(); };
  dlg.querySelector("#scanManual").addEventListener("keydown", (e) => { if (e.key === "Enter") done(e.target.value); });
  dlg.querySelector("#scanPhoto").addEventListener("change", (e) => {
    const file = e.target.files?.[0]; if (!file) return;
    stream?.getTracks().forEach((t) => t.stop()); try { reader?.reset(); } catch {}
    dlg.querySelector(".scan-box")?.remove();
    identifyPhoto(file, dlg.querySelector("#photoResult"), done, () => { cleanup(); dlg.close(); dlg.remove(); });
  });
  try {
    if ("BarcodeDetector" in window) {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      video.srcObject = stream;
      await video.play();
      const det = new BarcodeDetector({ formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128"] });
      while (!stopped) {
        const r = await det.detect(video).catch(() => []);
        if (r[0]?.rawValue) return done(r[0].rawValue);
        await new Promise((ok) => setTimeout(ok, 200));
      }
    } else {
      if (!window.ZXing) await loadScript("https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js");
      reader = new ZXing.BrowserMultiFormatReader();
      await reader.decodeFromConstraints({ video: { facingMode: "environment" } }, video, (res) => { if (res) done(res.getText()); });
    }
  } catch (e) {
    dlg.querySelector(".scan-box").innerHTML = `<p class="muted" style="padding:24px">אין גישה למצלמה. אפשר להקליד את מספר הברקוד למטה.</p>`;
    dlg.querySelector("#scanManual").focus();
  }
}

// ---------- זיהוי מוצר מצילום ----------
// 1) ברקוד בתמונה (מדויק). 2) קריאת הטקסט שעל האריזה (Tesseract, קוד פתוח, רץ בטלפון) וחיפוש חכם לפיו
const OCR_JUNK = /^(ערכים|תזונתיים|רכיבים|מכיל|עלול|להכיל|יצרן|יבואן|מיוצר|ישראל|בע"מ|בעמ|תאריך|לשימוש|עד|אחסון|לאחר|הפתיחה|שמור|במקום|קריר|ויבש|כשר|כשרות|net|wt|ingredients)$/i;
async function identifyPhoto(file, box, onBarcode, closeAll) {
  const url = URL.createObjectURL(file);
  box.innerHTML = `<div class="photo-wrap"><img src="${url}" alt="הצילום שלכם"><div class="photo-status"><span class="spin"></span> <span id="ocrMsg">מחפש ברקוד בתמונה…</span></div></div>`;
  const msg = (t) => { const m = box.querySelector("#ocrMsg"); if (m) m.textContent = t; };
  // ברקוד בתמונה
  try {
    if ("BarcodeDetector" in window) {
      const bmp = await createImageBitmap(file);
      const r = await new BarcodeDetector({ formats: ["ean_13", "ean_8", "upc_a", "upc_e"] }).detect(bmp);
      if (r[0]?.rawValue) return onBarcode(r[0].rawValue);
    } else {
      if (!window.ZXing) await loadScript("https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js");
      const res = await new ZXing.BrowserMultiFormatReader().decodeFromImageUrl(url).catch(() => null);
      if (res) return onBarcode(res.getText());
    }
  } catch {}
  // קריאת הטקסט
  msg("קורא את הטקסט שעל האריזה… (בפעם הראשונה זה לוקח כמה שניות)");
  let text = "";
  try {
    if (!window.Tesseract) await loadScript("https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js");
    const r = await Tesseract.recognize(file, "heb+eng", { logger: (m) => m.status === "recognizing text" && msg(`קורא את הטקסט… ${Math.round(m.progress * 100)}%`) });
    text = r.data.text || "";
  } catch { msg("לא הצלחנו לקרוא את התמונה. נסו לצלם שוב, קרוב יותר ובאור טוב."); return; }
  // ניקוי: מילים בעברית/אנגלית ומספרים (גודל אריזה), בלי מילים כלליות מהתווית
  const words = [...new Set(text.replace(/[^֐-׿a-zA-Z0-9%'" ]+/g, " ").split(/\s+/)
    .filter((w) => ((w.length > 1 && !/^\d+$/.test(w)) || /^\d{2,4}$/.test(w)) && !OCR_JUNK.test(w)))].slice(0, 12);
  const show = async (q) => {
    const hits = q.trim().length > 1 ? (await ask({ op: "search", term: q, limit: 12 }).catch(() => [])).slice(0, 6).map(fromRow) : [];
    box.innerHTML = `<div class="photo-wrap small"><img src="${url}" alt="הצילום שלכם"></div>
      <label class="muted" for="ocrText">זיהינו את המילים (אפשר לתקן וללחוץ Enter):</label>
      <div class="field" style="margin:6px 0"><input id="ocrText" value="${esc(q)}"></div>
      ${hits.length ? `<p class="muted" style="margin:6px 0">איזה מהמוצרים האלה צילמתם?</p><div class="alert-list">${hits.map((p) => `
        <a class="alert-item" href="#/p/${esc(p.id)}" data-pick="${esc(p.id)}">${img(p.image, "s-img", p.name, p.cat)}
          <span class="ai-main"><b>${esc(p.name)}</b><span class="ai-drop">${esc([p.size, p.manufacturer].filter(Boolean).join(" · "))} · החל מ-<b>${ils(p.priceMin)}</b></span></span></a>`).join("")}</div>`
        : `<p class="muted">לא מצאנו מוצר מתאים. נסו לתקן את המילים למעלה (למשל רק שם המותג והמוצר), או לצלם שוב מקרוב.</p>`}`;
    box.querySelector("#ocrText").addEventListener("keydown", (e) => { if (e.key === "Enter") show(e.target.value); });
    box.querySelector(".alert-list")?.addEventListener("click", (e) => { const a = e.target.closest("[data-pick]"); if (a) { remember(hits.find((p) => p.id === a.dataset.pick)); closeAll(); } });
  };
  await show(words.join(" "));
}

// ---------- 🧾 סריקת קבלה ----------
// קבלה מודפסת בטקסט פשוט, ולכן קריאת טקסט בטלפון (Tesseract) עובדת עליה היטב. כל שורה עם מחיר → מוצר אצלנו
const RCPT_SKIP = /סה"?כ|סך הכל|לתשלום|מע"?מ|עודף|אשראי|מזומן|ויזה|מאסטרקארד|מסטרקארד|כרטיס|תודה|קופה|קופאי|עסקה|חשבונית|ח\.?פ|עוסק|טלפון|טל[':.]|כתובת|סניף|תאריך|שעה|חיסכון|נקודות|יתרה|זיכוי|שובר|קבלה|משלוח|מולטיפס|סיבוס|תן ביס|גיפט|תשלום|אספקה|ארגזים/;
const RCPT_HEAD = /^(תיאור|כמות|מחיר|פריטים|הערות|מסמך|פרטי|איזור)/;
// תיקון שורה מקובץ PDF: מספרים עשרוניים שנשמרו הפוך (".90 5" → "5.90") ומירכאות שנפרדו (ק " ג → ק"ג)
const fixPdfLine = (l) => l
  .replace(/(^|\s)\.(\d{1,2})\s+(\d{1,4})(?=\s|$)/g, "$1$3.$2")
  .replace(/([א-ת])\s*"\s*([א-ת])/g, '$1"$2')
  .replace(/([א-ת])\s+'(?=\s|$)/g, "$1'")
  .replace(/\s+/g, " ").trim();
function parseReceipt(text) {
  const items = []; let total = 0;
  // אם הקבלה מסמנת מחירים ב-₪ (קבלה דיגיטלית), מחיר הוא רק מספר שאחריו ₪: כך תאריכים ושעות לא ייחשבו למחירים
  const shekel = (text.match(/₪/g) || []).length >= 5;
  const priceRe = shekel ? /(-?\d{1,4}[.,]\d{1,2})\s*₪/g : /(-?\d{1,4}[.,]\d{1,2})(?![\d%])/g;
  for (let line of text.split("\n")) {
    line = line.replace(/[|_~=]/g, " ").replace(/\s+/g, " ").trim();
    if (line.length < 2) continue;
    const last = items[items.length - 1];
    // ברקוד בשורה נפרדת מתחת למוצר (כמו בקבלות של רמי לוי)
    if (/^\d{8,14}$/.test(line)) { if (last && !last.bc) last.bc = line.replace(/^0+/, ""); continue; }
    if (/^\d{1,5}$/.test(line)) continue; // מספר פנימי של ירקות ופירות
    const prices = [...line.matchAll(priceRe)].map((m) => +m[1].replace(",", "."));
    if (/לתשלום|סה"?כ|סך הכל/.test(line) && prices.length) total = Math.max(total, prices[prices.length - 1]);
    if (!prices.length) {
      // שם מוצר שנשבר לשתי שורות
      if (last && !last.bc && /[א-ת]{2}/.test(line) && line.length < 25 && !RCPT_SKIP.test(line) && !RCPT_HEAD.test(line)) last.name += " " + line;
      continue;
    }
    if (RCPT_SKIP.test(line)) continue;
    const price = prices[prices.length - 1];
    if (!(price > 0) || price > 1000) continue;
    const bc = line.match(/(?:^|\s)(\d{8,14})(?:\s|$)/)?.[1];
    // כמות: "2 יח'" (קבלה דיגיטלית) או "2 X" (קבלה מודפסת; קריאת הטקסט לפעמים הופכת X ל-א). מוצר במשקל = 1
    // הכמות שנקנתה היא ה-"N יח'" האחרון בשורה (לפני המחיר); "12 יח" שמופיע קודם הוא גודל האריזה
    const qtyTok = [...line.matchAll(/(?:^|\s)(\d{1,3})\s*יח'(?=\s|$)/g)].pop();
    // מוצר שנשקל בקופה: הכמות היא המשקל ("0.676 ק"ג" × 5.90 לק"ג = 3.99), כדי שההשוואה תהיה לאותה כמות
    const kgW = +(line.match(/(\d+\.\d+)\s*ק"ג/)?.[1] || 0);
    const qty = kgW > 0 && kgW < 30 ? kgW : +(qtyTok?.[1] || line.match(/(?:^|\s)(\d{1,2})\s*[xX*×א](?=\s)/)?.[1] || 1);
    let rest = line;
    if (qtyTok) rest = rest.slice(0, qtyTok.index) + " " + rest.slice(qtyTok.index + qtyTok[0].length);
    const name = rest.replace(priceRe, " ").replace(/-?\d+[.,]\d{1,2}(?![\d%])/g, " ").replace(/₪/g, " ")
      .replace(/(?:^|\s)\d{8,14}(?=\s|$)/, " ").replace(/(?:^|\s)\d{1,2}\s*[xX*×א](?=\s)/, " ")
      .replace(/\d+\.\d+\s*ק"ג/, " ").replace(/[‎‏]/g, "").replace(/\s+/g, " ").trim();
    if (name.replace(/[^א-תa-zA-Z]/g, "").length < 2 && !bc) continue;
    // בשורה עברית, מילה קצרה באותיות לטיניות היא בדרך כלל טעות קריאה ("אסם" שנקרא "DOR")
    const heb = (name.match(/[א-ת]{2,}/g) || []).length;
    const clean = heb >= 2 ? name.split(" ").filter((w) => !/^[A-Za-z]{1,4}$/.test(w) || /^(L|XL|M|S|A\d|\d+BX)$/i.test(w)).join(" ") : name;
    items.push({ name: clean, price, qty, bc: bc?.replace(/^0+/, ""), kg: kgW > 0 && kgW < 30 });
  }
  return { items, total };
}
function viewReceipt() {
  app.innerHTML = `
    <div class="res-head fade-up" style="margin-top:24px"><h1>🧾 סריקת קבלה</h1></div>
    <p class="muted">צלמו קבלה מהסופר או העלו קבלה דיגיטלית (PDF), ונבנה לכם את אותו סל ונראה איפה הכי זול לקנות אותו באזור. הקריאה נעשית בטלפון, והקבלה לא נשלחת לשום מקום.</p>
    <div class="rcpt-btns">
      <label class="btn photo-btn">📸 צילום קבלה<input type="file" accept="image/*" capture="environment" id="rcptFile" hidden></label>
      <label class="btn dark photo-btn">📄 העלאת קבלה (PDF או תמונה)<input type="file" accept="application/pdf,image/*" id="rcptPdf" hidden></label>
    </div>
    <p class="muted" style="font-size:13px">טיפ: קבלה דיגיטלית (PDF מה-SMS או מהמייל) נקראת הכי מדויק. בצילום: ישר, באור טוב, כשהקבלה ממלאת את המסך.</p>
    <div id="rcptOut"></div>`;
  const onFile = async (e) => {
    const file = e.target.files?.[0]; if (!file) return;
    const out = $("#rcptOut"), isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
    const url = isPdf ? "" : URL.createObjectURL(file);
    out.innerHTML = `<div class="photo-wrap">${isPdf ? `<div class="pdf-icon">📄 ${esc(file.name)}</div>` : `<img src="${url}" alt="הקבלה">`}<div class="photo-status"><span class="spin"></span> <span id="ocrMsg">קורא את הקבלה…</span></div></div>`;
    const msg = (t) => { const m = $("#ocrMsg"); if (m) m.textContent = t; };
    let text = "";
    try { text = isPdf ? await pdfText(file, msg) : await ocrImage(file, msg); }
    catch { out.innerHTML = `<div class="card err">לא הצלחנו לקרוא את הקובץ. נסו שוב, או צלמו את הקבלה.</div>`; return; }
    const { items, total } = parseReceipt(text);
    if (!items.length) { out.innerHTML = `<div class="card empty"><div class="big">🤔</div><h3>לא זיהינו שורות מוצרים בקבלה</h3><p>נסו לצלם שוב: ישר, קרוב יותר ובאור טוב.</p></div>`; return; }
    msg(`מזהה ${items.length} מוצרים…`);
    // התאמה: ברקוד אם הודפס, אחרת חיפוש חכם לפי השם המקוצר
    for (const it of items) {
      let cands = [];
      if (it.bc) { const p = await ask({ op: "lookup", barcode: it.bc.replace(/^0+/, "") }).catch(() => null); if (p) cands = [p]; }
      if (!cands.length) {
        cands = await ask({ op: "search", term: it.name, limit: it.kg ? 300 : 12 }).catch(() => []);
        // בלי ברקוד, בוחרים לפי המחיר ששולם: המוצר שטווח המחירים שלו הכי קרוב למחיר ליחידה בקבלה
        // ("עגבניה" ב-5.90 לק"ג היא עגבנייה רגילה, לא "עגבניה מגי" ב-13.90). מוצר שנשקל בקופה: קודם מוצרים שנמכרים לפי ק"ג
        const paidUnit = it.price / (it.qty || 1);
        const off = (r) => (paidUnit >= r[5] && paidUnit <= r[6] ? 0 : Math.min(2, Math.min(Math.abs(paidUnit - r[5]), Math.abs(paidUnit - r[6])) / paidUnit));
        const words = it.name.split(" ").length;
        const score = (r, i) => it.kg
          ? (r[13] === 3 ? 0 : r[14] === 5 ? 3 : 6) + off(r) * 2 + Math.abs(r[1].split(" ").length - words) * 0.15 + i * 0.005
          : i * 0.25 + off(r);
        cands = cands.map((r, i) => [r, score(r, i)]).sort((a, b) => a[1] - b[1]).map((x) => x[0]).slice(0, 3);
      }
      it.cands = cands.map(fromRow); it.pick = it.cands.length ? 0 : -1;
    }
    const paid = total || items.reduce((s, it) => s + it.price, 0);
    const draw = () => {
      const ok = items.filter((it) => it.pick >= 0).length;
      out.innerHTML = `<div class="card" style="padding:14px 16px;margin-top:12px">
        <b>זיהינו ${items.length} שורות, ${ok} מהן הותאמו למוצרים.</b> <span class="muted">סכום הקבלה: ${ils(paid)}. אפשר לתקן כל התאמה.</span></div>
        <div class="rcpt-list">${items.map((it, i) => `<div class="rcpt-row">
          <div class="rcpt-line"><span>${esc(it.name)}</span><b>${ils(it.price)}</b></div>
          <select data-i="${i}" aria-label="המוצר המתאים לשורה ${esc(it.name)}">${it.cands.map((p, k) => `<option value="${k}" ${k === it.pick ? "selected" : ""}>${esc(p.name)}${p.size ? ` (${esc(p.size)})` : ""}</option>`).join("")}<option value="-1" ${it.pick < 0 ? "selected" : ""}>✕ לא לכלול</option></select>
        </div>`).join("")}</div>
        <button class="btn block" id="rcptCompare" ${ok ? "" : "disabled"}>🏆 כמה הסל הזה עולה בסופרים אחרים?</button>`;
      out.querySelector(".rcpt-list").addEventListener("change", (e) => { const s = e.target.closest("select"); if (s) { items[+s.dataset.i].pick = +s.value; draw(); } });
      $("#rcptCompare").addEventListener("click", () => {
        state.basket = [];
        for (const it of items) if (it.pick >= 0) { const p = it.cands[it.pick]; remember(p);
          // משקל רק כשהמוצר שנבחר באמת נמכר לפי ק"ג; אחרת יחידה אחת
          if (it.kg && p.unit !== 3) { it.kg = false; it.qty = 1; } const ex = state.basket.find((b) => b.id === p.id); if (ex) ex.qty = +(ex.qty + it.qty).toFixed(3); else state.basket.push({ id: p.id, name: p.name, image: p.image, manufacturer: p.manufacturer, qty: it.qty, ...(it.kg ? { kg: 1 } : {}) }); }
        save("basket", state.basket); renderCartCount(); renderDrawer();
        // כמה שולם על כל מוצר (לפי השורות בקבלה), להשוואה הוגנת מול כל סניף
        const paidMap = {};
        for (const it of items) if (it.pick >= 0) { const id = it.cands[it.pick].id; paidMap[id] = +((paidMap[id] || 0) + it.price).toFixed(2); }
        sessionStorage.setItem("receiptPaidMap", JSON.stringify(paidMap));
        location.hash = "#/basket";
      });
    };
    draw();
  };
  $("#rcptFile").addEventListener("change", onFile);
  $("#rcptPdf").addEventListener("change", onFile);
}

// קריאת טקסט מתמונה (Tesseract, בטלפון)
async function ocrImage(src, msg) {
  if (!window.Tesseract) { msg("טוען את קורא הטקסט…"); await loadScript("https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js"); }
  const r = await Tesseract.recognize(src, "heb+eng", { logger: (m) => m.status === "recognizing text" && msg(`קורא את הקבלה… ${Math.round(m.progress * 100)}%`) });
  return r.data.text || "";
}
// קבלה דיגיטלית (PDF): הטקסט כבר בתוך הקובץ, כך שהקריאה מדויקת. PDF סרוק (תמונה) נקרא כמו צילום
async function pdfText(file, msg) {
  if (!window.pdfjsLib) {
    msg("טוען את קורא ה-PDF…");
    await loadScript("https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js");
    pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
  }
  const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
  const lines = [];
  for (let n = 1; n <= Math.min(pdf.numPages, 6); n++) {
    msg(`קורא עמוד ${n} מתוך ${pdf.numPages}…`);
    const page = await pdf.getPage(n);
    const tc = await page.getTextContent();
    // מקבצים לשורות לפי הגובה בדף, ובתוך שורה מימין לשמאל
    const rows = new Map();
    for (const it of tc.items) {
      if (!it.str?.trim()) continue;
      const y = Math.round(it.transform[5] / 3);
      (rows.get(y) || rows.set(y, []).get(y)).push({ x: it.transform[4], s: it.str });
    }
    for (const y of [...rows.keys()].sort((a, b) => b - a)) lines.push(fixPdfLine(rows.get(y).sort((a, b) => b.x - a.x).map((i) => i.s).join(" ")));
    if (n === 1 && lines.join("").replace(/\s/g, "").length < 20) {
      // אין טקסט בקובץ (סריקה): מציירים את העמוד וקוראים אותו כמו תמונה
      const vp = page.getViewport({ scale: 2.5 });
      const c = document.createElement("canvas"); c.width = vp.width; c.height = vp.height;
      await page.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise;
      return ocrImage(c, msg);
    }
  }
  let text = lines.join("\n");
  // יש קובצי PDF שבהם העברית שמורה הפוך ("םולשתל" במקום "לתשלום"): הופכים כל מילה בעברית
  if (/םולשתל|כ"הס|מ"עמ|הלבק/.test(text) && !/לתשלום|סה"כ|מע"מ|קבלה/.test(text)) {
    text = text.split("\n").map((l) => l.split(" ").map((w) => (/[א-ת]/.test(w) ? [...w].reverse().join("") : w)).reverse().join(" ")).join("\n");
  }
  return text;
}

// ---------- 🗣️ הוספה לסל בקול ----------
function voiceAdd() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return toast("הדפדפן הזה לא תומך בזיהוי דיבור. נסו בכרום או בספארי בטלפון.");
  const rec = new SR();
  rec.lang = LOCALES[lang]; rec.interimResults = false; rec.maxAlternatives = 1;
  const dlg = document.createElement("dialog");
  dlg.className = "modal";
  dlg.innerHTML = `<div class="modal-inner"><div class="modal-emoji mic-pulse">🎙️</div><h2>מה להוסיף לסל?</h2><p class="muted">אמרו את המוצרים, למשל: "חלב, ביצים, לחם וגבינה צהובה"</p><div id="voiceOut"></div><button type="button" class="ghost-btn" id="voiceClose">סגירה</button></div>`;
  document.body.append(dlg); dlg.showModal();
  const close = () => { try { rec.abort(); } catch {} dlg.close(); dlg.remove(); };
  dlg.querySelector("#voiceClose").onclick = close;
  rec.onerror = (e) => { dlg.querySelector("#voiceOut").innerHTML = `<p class="err">${e.error === "not-allowed" ? "אין הרשאה למיקרופון. אשרו אותה בהגדרות הדפדפן." : "לא שמענו. נסו שוב."}</p>`; };
  rec.onresult = async (e) => {
    const text = e.results[0][0].transcript;
    // פירוק לרשימה: פסיקים, "וגם", ו"ו" בתחילת מילה (לחם ו+גבינה)
    const chunks = text.split(/[,،]|\s+(?:וגם|and|и|et)\s+|\s+[וو](?=[א-ת\u0600-\u06ff]{2,})/).map((s) => s.trim()).filter((s) => s.length > 1);
    const out = dlg.querySelector("#voiceOut");
    out.innerHTML = `<p>שמענו: <b>${esc(text)}</b></p><div class="spin" style="margin:10px auto;border-color:var(--line);border-top-color:var(--brand)"></div>`;
    const found = [];
    for (const c of chunks) { const r = (await ask({ op: "search", term: await toHebrew(c), limit: 1 }).catch(() => []))[0]; if (r) found.push({ said: c, p: fromRow(r) }); }
    if (!found.length) { out.innerHTML = `<p>שמענו: <b>${esc(text)}</b></p><p class="muted">לא מצאנו מוצרים מתאימים. נסו שוב.</p>`; return; }
    out.innerHTML = `<p>שמענו: <b>${esc(text)}</b></p><div class="alert-list">${found.map((f, i) => `
      <label class="alert-item voice-item"><input type="checkbox" checked data-v="${i}">${img(f.p.image, "s-img", f.p.name, f.p.cat)}
        <span class="ai-main"><b>${esc(f.p.name)}</b><span class="ai-drop">"${esc(f.said)}" · החל מ-<b>${ils(f.p.priceMin)}</b></span></span></label>`).join("")}</div>
      <button type="button" class="btn block" id="voiceAddAll">🧺 הוספה לסל</button>`;
    out.querySelector("#voiceAddAll").onclick = () => {
      out.querySelectorAll("[data-v]:checked").forEach((c) => addToBasket(found[+c.dataset.v].p, 1));
      close(); openDrawer(true);
    };
  };
  rec.start();
}

// ---------- 🥗 סינון לפי תזונה (לפי מילים בשם המוצר ובשמות שהרשתות נותנות לו) ----------
const DIETS = [["ללא גלוטן", /ללא גלוטן|נטול גלוטן|לל"ג|gluten.?free/i], ["טבעוני", /טבעוני|vegan|על בסיס צמחי/i], ["ללא סוכר", /ללא (?:תוספת )?סוכר|דיאט|זירו|zero|ללא סוכר/i],
  ["ללא לקטוז", /ללא לקטוז|נטול לקטוז/], ["אורגני", /אורגני|organic/i], ["למהדרין", /מהדרין|בד"?צ|בדץ/], ["דל שומן", /דל שומן|לייט|light|(?<![\d.])[01]%/i], ["עשיר בחלבון", /חלבון|protein/i]];

// ---------- 📊 כמה חסכתי ----------
state.savings = load("savings", []);
function viewSavings() {
  const now = new Date(), key = (d) => `${d.getFullYear()}-${d.getMonth()}`;
  const months = new Map();
  for (const s of state.savings) { const k = key(new Date(s.t)); months.set(k, (months.get(k) || 0) + s.saved); }
  const thisMonth = months.get(key(now)) || 0, all = state.savings.reduce((a, s) => a + s.saved, 0);
  const last6 = Array.from({ length: 6 }, (_, i) => { const d = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1); return [d.toLocaleDateString("he-IL", { month: "short" }), months.get(key(d)) || 0]; });
  const top = Math.max(1, ...last6.map((m) => m[1]));
  app.innerHTML = `
    <div class="res-head fade-up" style="margin-top:24px"><h1>📊 כמה חסכתי</h1></div>
    <div class="stats"><div class="stat best"><div class="k">החודש</div><div class="v">${ils(thisMonth)}</div></div>
      <div class="stat"><div class="k">מאז שהתחלתם</div><div class="v">${ils(all)}</div></div>
      <div class="stat"><div class="k">קניות</div><div class="v">${state.savings.length}</div></div></div>
    <div class="card bars" aria-label="חיסכון בחצי השנה האחרונה">${last6.map(([m, v]) => `<div class="bar"><span style="height:${Math.max(3, (v / top) * 100)}%"></span><small>${m}</small><b>${v ? Math.round(v) + "₪" : ""}</b></div>`).join("")}</div>
    <h2 class="section-title">הקניות שלי</h2>
    <div class="rows">${state.savings.length ? [...state.savings].reverse().map((s) => `<div class="row"><div class="rank">🛒</div>
      <div class="r-main"><div class="r-chain">${chainTag(s.chain, "sm")}</div><div class="r-store">${esc(s.store)} · ${new Date(s.t).toLocaleDateString("he-IL")}</div></div>
      <div class="r-price"><div class="now">${ils(s.total)}</div><div class="r-store" style="color:var(--brand)">חסכתם ${ils(s.saved)}</div></div></div>`).join("")
      : `<div class="card empty"><div class="big">📊</div><h3>עוד אין קניות</h3><p>השוו סל, בחרו "קנייה בסניף הזה", ובסוף הקנייה לחצו "סיימתי את הקנייה". נחשב כמה חסכתם לעומת המחיר הממוצע באזור.</p></div>`}</div>`;
}

// ---------- 📌 הסל הקבוע: כל שבוע, איפה הכי זול לקנות אותו ----------
async function fixedBasketCard(el) {
  const l = state.lists.find((x) => x.fixed);
  if (!l || !el) return;
  el.innerHTML = `<div class="fixed-card card"><span class="db-emoji">📌</span><span><b>הסל הקבוע שלך: ${esc(l.name)}</b><small class="muted">בודקים איפה הכי זול השבוע…</small></span></div>`;
  const res = await Promise.all(l.items.map((b) => getPrices(b.id).catch(() => ({ stores: [] }))));
  const stores = new Map();
  res.forEach((d, i) => { for (const s of d.stores) { if (s.online) continue; const st = stores.get(s.key) || stores.set(s.key, { s, total: 0, have: 0 }).get(s.key); st.total += unitPrice(s, l.items[i].qty) * l.items[i].qty; st.have++; } });
  const full = [...stores.values()].filter((x) => x.have === l.items.length).sort((a, b) => a.total - b.total);
  if (!el.isConnected) return;
  if (!full.length) { el.innerHTML = ""; return; }
  const best = full[0], avg = full.reduce((a, x) => a + x.total, 0) / full.length;
  el.innerHTML = `<a class="fixed-card card fade-up" href="#/lists" id="fixedGo"><span class="db-emoji">📌</span>
    <span><b>הסל הקבוע שלך (${esc(l.name)}) הכי זול השבוע ב${esc(best.s.chain)}</b>
    <small class="muted">${esc(best.s.store)} · ${ils(best.total)}${avg - best.total > 1 ? ` · חוסכים ${ils(avg - best.total)} לעומת הממוצע` : ""}</small></span><span class="db-go">להשוואה ←</span></a>`;
  $("#fixedGo").addEventListener("click", (e) => {
    e.preventDefault();
    state.basket = l.items.map((b) => ({ ...b })); save("basket", state.basket); renderCartCount(); renderDrawer();
    location.hash = "#/basket";
  });
}

// ---------- cheaper alternatives ----------
async function drawAlternatives(el, id) {
  let list = [];
  try { list = (await ask({ op: "similar", barcode: String(id) })).map(fromRow); } catch {}
  if (!el.isConnected || !list.length) return;
  const me = state.meta[id] || {};
  const perU = (price, p) => (p.per && p.unit === me.unit && me.per ? price / p.per : null);
  const myBest = me.priceMin;
  // המחיר באזור שבחרתי: הסניף הזול ביותר לכל מוצר דומה (כולל מבצעים)
  if (state.loc) {
    const area = await Promise.all(list.slice(0, 10).map((p) => getPrices(p.id).then((d) => {
      let best = null;
      for (const s of d.stores) { const u = unitPrice(s); if (!best || u < best.u) best = { u, chain: s.chain, sale: s.sale && u < s.price }; }
      return best;
    }).catch(() => null)));
    list = list.slice(0, 10).map((p, i) => ({ ...p, area: area[i] })).filter((p) => p.area);
    if (!el.isConnected || !list.length) return;
  }
  const priceOf = (p) => (p.area ? p.area.u : p.priceMin);
  const mineUnit = me.per ? (state.loc ? null : myBest / me.per) : null;
  list.sort((a, b) => (perU(priceOf(a), a) ?? 1e9) - (perU(priceOf(b), b) ?? 1e9) || priceOf(a) - priceOf(b));
  const IMG_ALT = (p) => img(p.image, "pc-img", p.name, p.cat);
  el.innerHTML = `<h2 class="section-title">💡 מוצרים דומים <span class="count">· ${state.loc ? `המחירים ${inArea("בכל הארץ")}` : "המחיר הזול בארץ"}</span></h2>
    <div class="alt-row">${list.slice(0, 8).map((p, i) => {
      const u = perU(priceOf(p), p), cheaper = u != null && me.per && u < (myBest / me.per) * 0.95;
      return `<article class="pcard alt-card" data-id="${esc(p.id)}" style="--i:${i}">
        <div class="pc-top">${IMG_ALT(p)}${p.size ? `<span class="pc-size">${esc(p.size)}</span>` : ""}${cheaper ? `<span class="deal-pct" style="background:var(--brand)">זול יותר</span>` : ""}</div>
        <h3 class="pc-name">${esc(p.name)}</h3>
        <div class="pc-sub">${esc(p.manufacturer || "")}</div>
        <div class="pc-foot"><div class="pc-prices">
          <div class="pc-from">${p.area ? `${p.area.sale ? "🔥 " : ""}ב<b>${esc(p.area.chain)}</b>` : p.cheapChain ? `הכי זול ב<b>${esc(p.cheapChain)}</b>` : ""}</div>
          <div class="pc-price">${ils(priceOf(p))}</div>
          ${u != null ? `<div class="pc-unit">${ils(u)} ${UNIT[p.unit]}</div>` : ""}
        </div><button class="s-add labeled" data-add title="הוספה לסל" aria-label="הוספה לסל">＋ לסל</button></div>
      </article>`;
    }).join("")}</div>`;
  el.querySelector(".alt-row").addEventListener("click", (e) => {
    const card = e.target.closest("[data-id]"); if (!card) return;
    const p = list.find((x) => x.id === card.dataset.id);
    if (e.target.closest("[data-add]")) return addToBasket(p, 1, e.target.closest("[data-add]"));
    remember(p);
    location.hash = "#/p/" + encodeURIComponent(p.id);
  });
}

// ---------- price history chart (SVG) ----------
const HIST_EPOCH = Date.UTC(2026, 0, 1);
const histDate = (day, opts = { day: "2-digit", month: "2-digit" }) => new Date(HIST_EPOCH + day * 864e5).toLocaleDateString("he-IL", opts);
async function drawHistory(el, id) {
  let pts = [];
  try { pts = await api("history", { id }); } catch {}
  if (!el.isConnected) return;
  if (!pts.length) { el.innerHTML = `<p class="muted">עדיין אין היסטוריה למוצר הזה. אנחנו שומרים את המחירים כל יום, והגרף יתמלא עם הזמן.</p>`; return; }
  const today = Math.floor((Date.now() + 2 * 36e5 - HIST_EPOCH) / 864e5);
  // נקודה אחרונה נמשכת עד היום (המחיר לא השתנה מאז)
  const series = pts.map(([d, mn, av]) => ({ d, mn: mn / 100, av: av / 100 }));
  if (series[series.length - 1].d < today) series.push({ ...series[series.length - 1], d: today });
  const first = series[0], last = series[series.length - 1];
  if (series.length < 2 || last.d === first.d) {
    el.innerHTML = `<p class="muted">התחלנו לעקוב אחרי המחיר ב-${histDate(first.d)}. כרגע: הכי זול ${ils(first.mn)}, ממוצע ${ils(first.av)}. בעוד כמה ימים יופיע כאן גרף.</p>`;
    return;
  }
  const W = 640, H = 200, P = { l: 10, r: 56, t: 14, b: 26 };
  const d0 = first.d, d1 = last.d;
  const vals = series.flatMap((p) => [p.mn, p.av]);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi - lo < 0.5) { hi += 0.5; lo = Math.max(0, lo - 0.5); }
  const X = (d) => P.l + ((d - d0) / Math.max(1, d1 - d0)) * (W - P.l - P.r);
  const Y = (v) => P.t + (1 - (v - lo) / (hi - lo)) * (H - P.t - P.b);
  const step = (key) => series.map((p, i) => (i ? `H${X(p.d).toFixed(1)}V${Y(p[key]).toFixed(1)}` : `M${X(p.d).toFixed(1)},${Y(p[key]).toFixed(1)}`)).join("");
  const minEver = Math.min(...series.map((p) => p.mn));
  const change = last.mn - first.mn;
  el.innerHTML = `
    <div class="hist-sum">
      <span>הכי זול היום: <b>${ils(last.mn)}</b></span>
      <span>הכי זול מאז ${histDate(d0)}: <b>${ils(minEver)}</b></span>
      <span class="${change < 0 ? "down" : change > 0 ? "up" : ""}">${change < 0 ? `⬇ ירד ב-${ils(-change)}` : change > 0 ? `⬆ עלה ב-${ils(change)}` : "ללא שינוי"}</span>
    </div>
    <svg viewBox="0 0 ${W} ${H}" class="hist-svg" role="img" aria-label="גרף היסטוריית מחירים">
      ${[lo, (lo + hi) / 2, hi].map((v) => `<line x1="${P.l}" x2="${W - P.r}" y1="${Y(v)}" y2="${Y(v)}" class="grid"/><text x="${W - P.r + 6}" y="${Y(v) + 4}" class="ax">${ils(v)}</text>`).join("")}
      <path d="${step("av")}" class="avg"/>
      <path d="${step("mn")}" class="min"/>
      <text x="${P.l}" y="${H - 6}" class="ax" text-anchor="start">${histDate(d0)}</text>
      <text x="${W - P.r}" y="${H - 6}" class="ax" text-anchor="end">היום</text>
    </svg>
    <div class="hist-legend"><span class="l-min">המחיר הזול בארץ</span><span class="l-avg">המחיר הממוצע</span></div>`;
}

// ---------- favorites page ----------
function viewFav() {
  const list = Object.values(state.fav);
  app.innerHTML = `
    <div class="res-head fade-up" style="margin-top:24px"><h1>⭐ מוצרים במעקב מחיר</h1><span class="count">${itemsText(list.length)}</span></div>
    ${list.length ? `<p class="muted" style="margin:0 0 14px">המחירים בכרטיסים הם טווח המחירים בכל הארץ. לחצו על מוצר למחירים באזור שלכם.</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px"><button class="btn" id="favAll">🧺 הוספת כולם לסל</button></div>
    <div class="pgrid" id="favGrid">${list.map((p, i) => productCard(p, i).replace("<div class=\"pc-top\">", state.drops[p.id] ? `<div class="pc-top"><span class="drop-badge">${state.drops[p.id].type === "sale" ? "🔥 במבצע" : "⬇ ירד"}: ${ils(state.drops[p.id].now)}</span>` : "<div class=\"pc-top\">")).join("")}</div>`
    : `<div class="card empty"><div class="big">⭐</div><h3>עוד אין מועדפים</h3><p>בדף של מוצר לחצו על "☆ מעקב מחיר". בכל כניסה לאתר נבדוק אם המחיר ירד או שהמוצר נכנס למבצע, ונציג לכם הודעה.</p><a class="btn" href="#/">לחיפוש מוצרים</a></div>`}`;
  $("#favAll")?.addEventListener("click", () => { for (const p of list) if (!state.basket.some((b) => b.id === p.id)) addToBasket(p, 1); toast(`✓ ${list.length} מוצרים בסל`); });
  $("#favGrid")?.addEventListener("click", (e) => {
    const card = e.target.closest("[data-id]"); if (!card) return;
    const p = state.fav[card.dataset.id];
    if (e.target.closest("[data-add]")) return addToBasket(p, 1, e.target.closest("[data-add]"));
    remember(p);
    location.hash = "#/p/" + encodeURIComponent(p.id);
  });
}

// ---------- chains status page ----------
async function viewStatus() {
  app.innerHTML = `<div class="res-head fade-up" style="margin-top:24px"><h1>מצב הרשתות</h1></div><div class="rows" id="stRows">${Array.from({ length: 6 }, () => `<div class="sk" style="height:64px;border-radius:18px"></div>`).join("")}</div>`;
  let st;
  try { st = await api("status"); } catch (e) { $("#stRows").innerHTML = `<div class="card err">${esc(e.message)}</div>`; return; }
  // מציגים רק את התאריך שאליו הנתונים מעודכנים: חלק מהרשתות מתעדכנות כמה פעמים ביום, וחלק פעם ביום
  const day = (iso) => new Date(iso).toLocaleDateString("he-IL", { timeZone: "Asia/Jerusalem", day: "2-digit", month: "2-digit", year: "numeric" }).replace(/\//g, ".");
  const dayKey = (d) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" });
  const age = (c) => (c.last_ok ? Math.round((Date.parse(dayKey(new Date())) - Date.parse(dayKey(new Date(c.last_ok)))) / 864e5) : Infinity);
  // היום או אתמול = מעודכן; לפני יומיים = מסומן; יותר מזה = אזהרה
  const fresh = st.chains.filter((c) => age(c) <= 1).length;
  const late = st.chains.filter((c) => age(c) >= 2).sort((a, b) => age(b) - age(a));
  app.querySelector(".res-head").insertAdjacentHTML("beforeend", `<span class="count">${fresh} מתוך ${st.chains.length} רשתות מעודכנות להיום או לאתמול · ${st.prices.toLocaleString("he-IL")} מחירים · ${(st.products || 0).toLocaleString("he-IL")} מוצרים</span>`);
  const warn = late.length ? `<div class="card" style="padding:14px 16px;margin-bottom:14px;border:2px solid var(--accent);background:var(--accent-soft)">
      <b>⚠️ ${late.length === 1 ? "רשת אחת לא התעדכנה" : `${late.length} רשתות לא התעדכנו`} ביומיים האחרונים</b>
      <div class="muted" style="margin-top:4px">${late.slice(0, 8).map((c) => `${esc(c.name)} (${c.last_ok ? "מעודכנת ל-" + day(c.last_ok) : "אף פעם"})`).join(" · ")}${late.length > 8 ? " · ועוד" : ""}.
      ${late.length === 1 ? "המחירים שלה באתר הם מהעדכון האחרון שהצליח, וייתכן שהשתנו מאז." : "המחירים שלהן באתר הם מהעדכון האחרון שהצליח, וייתכן שהשתנו מאז."}</div>
    </div>` : "";
  $("#stRows").innerHTML = warn + st.chains.map((c, i) => {
    const a = age(c), ok = a <= 1;
    return `<div class="row" style="--i:${Math.min(i, 14)}">
      <div class="rank" style="background:${ok ? "var(--brand-soft)" : "var(--accent-soft)"}" title="${ok ? "מעודכן" : "לא עודכן ביומיים האחרונים"}">${ok ? "✓" : "⚠️"}</div>
      <div class="r-main"><div class="r-chain">${chainTag(c.name)}</div><div class="r-store">${c.stores} סניפים${c.last_error ? ` · ${esc(c.last_error)}` : ""}</div></div>
      <div class="r-price"><div class="r-store">מעודכן ל-</div><div style="font-weight:700">${c.last_ok ? day(c.last_ok) : "—"}</div></div>
    </div>`;
  }).join("") + `<p class="muted" style="text-align:center;margin-top:18px">המקור: הקבצים שכל רשת מחויבת לפרסם לפי חוק שקיפות המחירים (<a href="https://www.gov.il/he/pages/cpfta_prices_regulations" target="_blank" rel="noopener">gov.il</a>). רוב הרשתות מתעדכנות כמה פעמים ביום, וחלקן פעם עד שלוש פעמים ביום.</p>`;
}

// ---------- navigation (bottom bar on phones) ----------
function renderNav() {
  const h = location.hash || "#/";
  const n = Object.keys(state.fav).length, c = state.basket.reduce((s, b) => s + b.qty, 0);
  const set = (sel, v) => { const el = $(sel); if (el) { el.textContent = v || ""; el.classList.toggle("show", !!v); } };
  set("#favCount", Object.keys(state.drops || {}).length ? "🔔" : n); set("#navCartCount", c);
  document.querySelectorAll("[data-nav]").forEach((a) => {
    const k = a.dataset.nav;
    a.classList.toggle("on", k === "home" ? h === "#/" || h === "#" : k === "search" ? h.startsWith("#/s/") || h.startsWith("#/p/") : k === "fav" ? h.startsWith("#/fav") : k === "deals" ? h.startsWith("#/deals") : k === "status" ? h.startsWith("#/status") : k === "basket" ? h.startsWith("#/basket") : false);
  });
}
function setupNav() {
  $("#navSearch")?.addEventListener("click", (e) => {
    e.preventDefault();
    const q = $("#q");
    if (q) { window.scrollTo({ top: 0, behavior: "smooth" }); q.focus(); } else { location.hash = "#/"; setTimeout(() => $("#q")?.focus(), 400); }
  });
  $("#navCart")?.addEventListener("click", () => openDrawer(true));
  $("#navLoc")?.addEventListener("click", () => openLoc());
}

// סל משותף: #/basket?l=ברקוד*כמות,ברקוד*כמות
async function importSharedBasket(param) {
  const items = param.split(",").map((x) => x.split("*")).filter(([id]) => /^\d{4,14}$/.test(id)).slice(0, 100);
  if (!items.length) return;
  let added = 0;
  for (const [id, q] of items) {
    if (state.basket.some((b) => b.id === id)) continue;
    let p = state.meta[id];
    if (!p?.name && window.SAL_STATIC) p = await ask({ op: "lookup", barcode: id }).then((r) => r && fromRow(r)).catch(() => null);
    if (!p) continue;
    // מוצר שקיל ("0.676k"): הכמות היא המשקל בק"ג
    const kg = /k$/.test(q || ""), n = parseFloat(q) || 1;
    state.basket.push({ id, name: p.name, image: p.image, manufacturer: p.manufacturer, qty: kg ? Math.max(0.1, Math.min(30, +n.toFixed(3))) : Math.max(1, Math.min(99, Math.round(n))), ...(kg ? { kg: 1 } : {}) });
    remember(p);
    added++;
  }
  save("basket", state.basket);
  renderCartCount(); renderDrawer(); renderNav();
  if (added) toast(`🧺 נוספו ${added} מוצרים מהסל ששותף`);
}
const basketLink = () => `${location.origin}${location.pathname}#/basket?l=${state.basket.map((b) => `${b.id}*${b.qty}${b.kg ? "k" : ""}`).join(",")}`;

function route() {
  const h = location.hash || "#/";
  window.scrollTo({ top: 0 });
  setTimeout(renderNav);
  app.onclick = null;
  if (wakeLock && !h.startsWith("#/shop")) { wakeLock.release?.().catch(() => {}); wakeLock = null; }
  if (/^#\/\w/.test(h)) delete app.dataset.pre;
  if (h.startsWith("#/lists")) return transition(viewLists);
  if (h.startsWith("#/family") && family) return transition(() => viewFamily(h.split("?j=")[1]));
  if (h.startsWith("#/receipt")) return transition(viewReceipt);
  if (h.startsWith("#/savings")) return transition(viewSavings);
  if (h.startsWith("#/shop")) return transition(viewShop);
  if (h.startsWith("#/access")) return transition(viewAccess);
  if (h.startsWith("#/terms")) return transition(() => viewLegal(TERMS));
  if (h.startsWith("#/privacy")) return transition(() => viewLegal(familyOn ? FAMILY_PRIVACY : PRIVACY));
  if (h.startsWith("#/fav")) return transition(viewFav);
  if (h.startsWith("#/deals")) return transition(viewDeals);
  if (h.startsWith("#/c/")) return transition(() => { viewResults("", +h.slice(4)); });
  if (h.startsWith("#/status")) return transition(viewStatus);
  if (h.startsWith("#/basket?l=")) { const l = h.slice(11); history.replaceState(null, "", "#/basket"); return importSharedBasket(decodeURIComponent(l)).then(route); }
  if (h.startsWith("#/p/")) return transition(() => { viewProduct(decodeURIComponent(h.slice(4))); });
  if (h.startsWith("#/s/")) return transition(() => { viewResults(decodeURIComponent(h.slice(4))); });
  if (h.startsWith("#/basket")) { basketData = null; return viewBasket(); }
  transition(viewHome);
}

window.addEventListener("hashchange", route);
api("status").then((st) => {
  if (!st.lastUpdate) { $(".foot").innerHTML = "⏳ טוען מחירים מהרשתות בפעם הראשונה… זה לוקח כמה דקות."; return; }
  $("#menuWeek").hidden = !st.week;
  const d = new Date(st.lastUpdate);
  const t = (iso) => iso ? new Date(iso).toLocaleDateString("he-IL", { timeZone: "Asia/Jerusalem", day: "2-digit", month: "2-digit", year: "numeric" }).replace(/\//g, ".") : "—";
  $(".foot").innerHTML = `
    <details class="sources">
      <summary>נתונים רשמיים מקבצי שקיפות המחירים של ${st.chains.length} רשתות · ${st.prices.toLocaleString("he-IL")} מחירים · עודכן ${t(st.lastUpdate)} · מתעדכן כמה פעמים ביום ${st.updating ? "· 🔄 מתעדכן עכשיו" : ""}</summary>
      <div class="src-grid">${st.chains.map((c) => `<div class="src ${c.last_error ? "bad" : ""}"><b>${esc(c.name)}</b><span>${c.stores} סניפים · ${c.last_error ? "⚠️ " + esc(c.last_error) : "עודכן " + t(c.last_ok)}</span></div>`).join("")}</div>
    </details>
    <nav class="legal-links" aria-label="מידע משפטי"><a href="#/terms">תקנון ותנאי שימוש</a><a href="#/privacy">מדיניות פרטיות</a><a href="#/access">הצהרת נגישות</a><a href="#/status">מצב הרשתות</a></nav>
    <details hidden><p class="muted">המקור: הקבצים שכל רשת מחויבת לפרסם לפי חוק שקיפות המחירים. רשימת הרשתות: <a href="https://www.gov.il/he/pages/cpfta_prices_regulations" target="_blank" rel="noopener">gov.il</a></p>
    </details>`;
}).catch(() => {});
document.addEventListener("click", (e) => { if (!e.target.closest("#search")) $("#qSuggest")?.classList.remove("open"); }, { capture: true });
setupLoc();
setupDrawer();
setupNav();
setupA11y();
setTimeout(refreshGps, 1500);
// אפליקציה שנשארה פתוחה ברקע: כשחוזרים אליה אחרי חצי שעה ויש נתונים חדשים, היא מתרעננת (ובודקת שוב את המעקב)
let hiddenAt = 0;
document.addEventListener("visibilitychange", async () => {
  if (document.visibilityState === "hidden") { hiddenAt = Date.now(); return; }
  if (!window.SAL_STATIC || !hiddenAt || Date.now() - hiddenAt < 30 * 60e3) return;
  try {
    const m = await fetch("data/meta.json", { cache: "no-store" }).then((r) => r.json());
    if (m.build && m.build !== (await dataV)) location.reload();
  } catch {}
});
renderLoc();
renderCartCount();
renderDrawer();
route();
// במצב סטטי טוענים את אינדקס החיפוש ברקע, כדי שהחיפוש הראשון יהיה מיידי.
// המוצרים הנדירים (קובץ גדול יותר) נטענים אחר כך, ובחיבור איטי או חסכוני רק כשצריך אותם
// בדיקת המעקב מיד (צריכה רק את רשימת המוצרים, לא את אינדקס החיפוש), ובמקביל הכנת החיפוש
if (window.SAL_STATIC) { setTimeout(() => checkDrops().catch(() => {}), 300); setTimeout(() => ask({ op: "warm" }).catch(() => {}), 500);
  const net = navigator.connection;
  if (!net?.saveData && !/2g|3g/.test(net?.effectiveType || "")) setTimeout(() => ask({ op: "warm", all: true }).catch(() => {}), 9000);
}
