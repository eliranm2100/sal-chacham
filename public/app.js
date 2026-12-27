import { buildIndex, search } from "./smart.js";

// ---------- helpers ----------
const $ = (s, el = document) => el.querySelector(s);
const app = $("#app");
const esc = (s = "") => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ils = (n) => (n == null ? "—" : "₪" + n.toLocaleString("he-IL", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const EMOJI = [[/חלב|שמנת|יוגורט|לבן|מעדן|גבינ|קוטג|חמאה/, "🥛"], [/לחם|פית|לחמני|חלה|באגט/, "🍞"], [/ביצ/, "🥚"], [/קפה|נס |אספרסו/, "☕"], [/תה /, "🍵"], [/שוקולד|ופל|במבה|ביסלי|חטיף|עוגי|ממתק|סוכרי/, "🍫"], [/שמן/, "🫒"], [/פסטה|ספגטי|אטריות/, "🍝"], [/אורז/, "🍚"], [/עוף|שניצל|בשר|נקניק|קבב|המבורגר/, "🍗"], [/דג|טונה|סלמון/, "🐟"], [/מיץ|משקה|קולה|מים|סודה|בירה|יין/, "🥤"], [/נייר|טואלט|מגבות/, "🧻"], [/סבון|שמפו|מרכך|ניקוי|אקונומיקה|כביסה|כלים/, "🧴"], [/תפוח|בננ|ירק|פרי|עגבני|מלפפון/, "🍎"], [/דגני|קורנפלקס|גרנולה/, "🥣"], [/גלידה|ארטיק/, "🍦"], [/רוטב|קטשופ|מיונז|חומוס|טחינה/, "🥫"]];
const emojiFor = (name = "") => (EMOJI.find(([re]) => re.test(name)) || [, "🛍️"])[1];
// תמונה אמיתית אם יש; אם אין או שנכשלה בטעינה, איור לפי קטגוריה
const img = (src, cls = "s-img", name = "") => src
  ? `<img class="${cls}" src="${esc(src)}" alt="" loading="lazy" referrerpolicy="no-referrer" data-ph="${emojiFor(name)}" onerror="this.outerHTML='<div class=&quot;'+this.className+' ph&quot;>'+this.dataset.ph+'</div>'">`
  : `<div class="${cls} ph">${emojiFor(name)}</div>`;

async function api(path, params = {}) {
  if (window.SAL_STATIC) return staticApi[path](params);
  const r = await fetch(`api/${path}?` + new URLSearchParams(params));
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || "שגיאה");
  return data;
}

// ---------- מצב סטטי (GitHub Pages): אותן תשובות, מתוך קבצי JSON שנבנים כל שעה ----------
const fileCache = new Map();
const getJSON = (name) => {
  if (!fileCache.has(name)) {
    const p = fetch(`data/${name}`).then((r) => { if (!r.ok) throw new Error("שגיאה בטעינת הנתונים"); return r.json(); });
    p.catch(() => fileCache.delete(name));
    fileCache.set(name, p);
  }
  return fileCache.get(name);
};
const IMG_BASE = "https://images.openfoodfacts.org/images/products/";
// [ברקוד, שם, יצרן, סניפים, רשתות, מינ', מקס', שמות נוספים, תמונה]
const unpack = (j) => j.p.map((r) => [r[0], r[1], j.m[r[2]], r[3], r[4], r[5], r[6], r[7] || "", r[8] ? (r[8].startsWith("http") ? r[8] : IMG_BASE + r[8]) : ""]);
const textOf = (p) => `${p[1]} ${p[2]} ${p[7]}`;
// מוצרים נפוצים נטענים ראשונים; השאר (מוצרים שנמכרים ב-1–5 סניפים) נטענים ברקע ומצטרפים לאינדקס כשמוכנים
let mainList = null, fullList = null, mainIdx = null, fullIdx = null, restReady = false;
async function products({ all = false } = {}) {
  mainList ??= getJSON("products.json").then(unpack);
  fullList ??= Promise.all([mainList, getJSON("products-rest.json").then(unpack)]).then(([a, b]) => a.concat(b));
  return all ? fullList : mainList;
}
async function smartIndex({ all = false } = {}) {
  mainIdx ??= products().then((l) => buildIndex(l, textOf));
  fullIdx ??= products({ all: true }).then((l) => buildIndex(l, textOf)).then((ix) => { restReady = true; return ix; });
  if (all || restReady) return fullIdx;
  return mainIdx;
}
async function storesById() {
  const s = await getJSON("stores.json");
  if (!s.byId) s.byId = new Map(s.stores.map((x) => [x[0], x]));
  return s;
}
const staticApi = {
  status: () => getJSON("meta.json"),
  async cities() { return (await getJSON("cities.json")).map(([city, stores, chains]) => ({ city, stores, chains })); },
  async search({ term = "", from = 0 }) {
    term = term.trim();
    if (!term) return { items: [] };
    let hits;
    if (/^\d{5,14}$/.test(term)) {
      const bc = term.replace(/^0+/, "");
      hits = (await products({ all: true })).filter((p) => p[0] === bc);
    } else {
      // חיפוש חכם: שפה חופשית, כתיב שונה, אנגלית, כל השמות של המוצר בכל הרשתות
      hits = search(await smartIndex(), term, (p) => p[4] * 10000 + p[3]);
      if (hits.length < 20 && !restReady) hits = search(await smartIndex({ all: true }), term, (p) => p[4] * 10000 + p[3]);
    }
    from = +from;
    return {
      items: hits.slice(from, from + 20).map((p) => ({ id: p[0], barcode: p[0], name: p[1], manufacturer: p[2], image: p[8], stores: p[3], chains: p[4], priceMin: p[5], priceMax: p[6] })),
      nextFrom: hits.length > from + 20 ? from + 20 : null,
    };
  },
  async prices({ id, city }) {
    const [buckets, st] = await Promise.all([getJSON("buckets.json"), storesById()]);
    const bc = +id;
    let lo = 0, hi = buckets.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (+buckets[mid] <= bc) lo = mid; else hi = mid - 1; }
    const b = await getJSON(`p/${lo}.json`);
    const meta = (await products({ all: true })).find((p) => p[0] === String(bc));
    const stores = [];
    for (const [sid, price, si] of b.items[bc] || []) {
      const s = st.byId.get(sid);
      if (!s || (city && s[4] !== city)) continue;
      const sale = si != null ? b.sales[si] : null;
      stores.push({
        key: String(sid), chain: st.chains[s[1]], store: s[2], address: [s[3], s[4]].filter(Boolean).join(", "),
        price, online: !!s[5],
        sale: sale ? { price: sale[0], minQty: sale[1], desc: sale[2], club: !!sale[3] } : null,
      });
    }
    return { id: String(bc), name: meta?.[1] || "", manufacturer: meta?.[2] || "", image: meta?.[8] || "", stores };
  },
};
const locParams = () => state.loc ? { city: state.loc.city } : {};

function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove("show"), 2400);
}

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
  if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) document.startViewTransition(fn);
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
  const key = id + "|" + (state.loc?.label || "");
  if (!prices.has(key)) {
    const p = api("prices", { id, name: state.meta[id]?.name || "", ...locParams() });
    p.catch(() => prices.delete(key));
    prices.set(key, p);
  }
  return prices.get(key);
}

function remember(p) {
  state.meta[p.id] = { id: p.id, name: p.name, image: p.image, manufacturer: p.manufacturer, barcode: p.barcode, priceMin: p.priceMin, priceMax: p.priceMax };
  const keys = Object.keys(state.meta);
  if (keys.length > 300) delete state.meta[keys[0]];
  save("meta", state.meta);
}

// effective unit price at a given quantity (bundle sales need the minimum quantity)
const unitPrice = (s, qty = 1) => (s.sale && qty >= s.sale.minQty ? s.sale.price : s.price);

// ---------- location ----------
function renderLoc() {
  $("#locLabel").textContent = state.loc ? state.loc.label : "בחרו עיר";
  $("#locBtn").classList.toggle("pulse", !state.loc);
}

function openLoc() {
  const m = $("#locModal");
  m.showModal();
  const inp = $("#locInput");
  inp.value = "";
  $("#locSuggest").classList.remove("open");
  setTimeout(() => inp.focus(), 50);
}

function setupLoc() {
  const inp = $("#locInput"), box = $("#locSuggest");
  let items = [], active = -1;
  const pick = (it) => {
    state.loc = it;
    save("loc2", it);
    renderLoc();
    $("#locModal").close();
    toast(`📍 מציג מחירים ב${it.label}`);
    route();
  };
  let all = null;
  const draw = () => {
    box.innerHTML = items.length
      ? items.map((it, i) => `<button type="button" class="loc-item ${i === active ? "active" : ""}" data-i="${i}" style="--i:${Math.min(i, 12)}"><b>${esc(it.label)}</b> <span class="muted" style="font-size:13px">· ${it.stores} סניפים · ${it.chains} רשתות</span></button>`).join("")
      : `<div class="s-empty">לא מצאנו סניפים בעיר הזו. נסו עיר אחרת.</div>`;
    box.classList.add("open");
  };
  const norm = (s) => s.replace(/[-'"״׳s]/g, "").replace(/קרית/g, "קריית");
  const filter = async () => {
    try { all = all || (await api("cities")).map((c) => ({ label: c.city, city: c.city, stores: c.stores, chains: c.chains })); } catch (e) { return toast(e.message); }
    const t = norm(inp.value.trim());
    items = (t ? all.filter((c) => norm(c.city).includes(t)).sort((a, b) => norm(b.city).startsWith(t) - norm(a.city).startsWith(t)) : all).slice(0, 40);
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
  $("#locBtn").addEventListener("click", openLoc);
  $("#locModal").addEventListener("click", (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });
}

// ---------- basket ----------
function addToBasket(p, qty = 1, fromEl) {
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
  const a = fromEl.getBoundingClientRect(), b = $("#cartBtn").getBoundingClientRect();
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

function bumpCart() {
  const c = $("#cartBtn");
  c.classList.remove("bump"); void c.offsetWidth; c.classList.add("bump");
}

function renderCartCount() {
  const n = state.basket.reduce((s, b) => s + b.qty, 0);
  const el = $("#cartCount");
  el.textContent = n;
  el.classList.toggle("show", n > 0);
}

function setQty(id, qty) {
  const it = state.basket.find((b) => b.id === id);
  if (!it) return;
  it.qty = Math.max(1, qty);
  save("basket", state.basket);
  renderCartCount();
  renderDrawer();
  if (location.hash.startsWith("#/basket")) renderBasketResults();
}

function removeItem(id, el) {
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
  $("#drawer").classList.toggle("open", open);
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
      ${img(b.image, "s-img", b.name)}
      <div><div class="b-name">${esc(b.name)}</div><div class="s-sub">${esc(b.manufacturer || "")}</div></div>
      <div class="b-ctrl">
        <div class="stepper sm"><button data-act="inc">＋</button><span>${b.qty}</span><button data-act="dec">−</button></div>
        <button class="b-del" data-act="del">הסרה</button>
      </div>
    </div>`).join("");
  const n = state.basket.length;
  foot.innerHTML = `<button class="btn block" id="compareBtn">🏆 איפה הכי זול לקנות את הסל? (${n} מוצרים)</button>
    <button class="ghost-btn" id="clearBtn" style="width:100%;margin-top:6px">ריקון הסל</button>`;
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
      if (b.dataset.act === "inc") setQty(id, it.qty + 1);
      if (b.dataset.act === "dec") it.qty > 1 ? setQty(id, it.qty - 1) : removeItem(id, row);
      if (b.dataset.act === "del") removeItem(id, row);
    }
    if (e.target.closest("#compareBtn")) { openDrawer(false); location.hash = "#/basket"; }
    if (e.target.closest("#clearBtn")) { state.basket = []; save("basket", []); renderCartCount(); renderDrawer(); if (location.hash.startsWith("#/basket")) route(); }
  });
}

// ---------- search component ----------
const QUICK = ["חלב 3%", "לחם אחיד", "ביצים L", "במבה", "קוטג'", "קפה נמס", "שמן קנולה", "פסטה", "אורז", "נייר טואלט"];

function searchHTML(big) {
  return `
  <div class="search" id="search">
    <div class="search-box">
      <svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M10 2a8 8 0 0 1 6.32 12.9l5.39 5.4-1.41 1.4-5.4-5.38A8 8 0 1 1 10 2Zm0 2a6 6 0 1 0 0 12 6 6 0 0 0 0-12Z"/></svg>
      <input id="q" type="search" autocomplete="off" placeholder="${big ? "מה קונים היום? למשל: חלב, במבה, קפה…" : "חיפוש מוצר נוסף…"}" aria-label="חיפוש מוצר">
      <button class="search-go" id="qGo">חיפוש</button>
    </div>
    <div class="suggest" id="qSuggest"></div>
  </div>`;
}

function setupSearch() {
  const inp = $("#q"), box = $("#qSuggest");
  if (!inp) return;
  let items = [], active = -1, nextFrom = null, term = "", seq = 0;

  const draw = () => {
    if (!items.length) { box.innerHTML = `<div class="s-empty">לא מצאנו מוצרים עבור "${esc(term)}" 🤔</div>`; box.classList.add("open"); return; }
    box.innerHTML = items.map((p, i) => `
      <div class="s-item ${i === active ? "active" : ""}" data-i="${i}" style="--i:${i % 12}" role="button" tabindex="-1">
        ${img(p.image, "s-img", p.name)}
        <div class="s-main"><div class="s-name">${esc(p.name)}</div><div class="s-sub">${esc([p.manufacturer, p.chains ? `${p.chains} רשתות · ${p.stores} סניפים` : p.barcode].filter(Boolean).join(" · "))}</div></div>
        <div class="s-price">${p.priceMin != null ? (p.priceMin === p.priceMax ? ils(p.priceMin) : `${ils(p.priceMin)}<small>עד ${ils(p.priceMax)}</small>`) : ""}</div>
        <button class="s-add" data-add="${i}" title="הוספה לסל" aria-label="הוספה לסל">＋</button>
      </div>`).join("") + (nextFrom != null ? `<button class="s-more" id="sMore">עוד תוצאות ↓</button>` : "");
    box.classList.add("open");
  };

  const run = async (more = false) => {
    term = inp.value.trim();
    if (term.length < 2) { box.classList.remove("open"); return; }
    const my = ++seq;
    if (!more) { box.innerHTML = Array.from({ length: 4 }, () => `<div class="s-item"><div class="s-img sk"></div><div class="s-main"><div class="sk" style="height:14px;width:70%"></div><div class="sk" style="height:10px;width:40%;margin-top:8px"></div></div></div>`).join(""); box.classList.add("open"); }
    try {
      const r = await api("search", { term, from: more ? nextFrom : 0, ...locParams() });
      if (my !== seq) return;
      items = more ? items.concat(r.items) : r.items;
      nextFrom = r.nextFrom;
      active = more ? active : (items.length ? 0 : -1);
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
    if (!items.length) { if (e.key === "Enter") run(); return; }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      active = (active + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
      draw();
      box.querySelector(".s-item.active")?.scrollIntoView({ block: "nearest" });
    }
    if (e.key === "Enter") { e.preventDefault(); if (items[active]) open(items[active]); }
    if (e.key === "Escape") box.classList.remove("open");
  });
  $("#qGo").addEventListener("click", () => run());
  box.addEventListener("click", (e) => {
    if (e.target.closest("#sMore")) { e.stopPropagation(); return run(true); }
    const add = e.target.closest("[data-add]");
    if (add) { e.stopPropagation(); return addToBasket(items[+add.dataset.add], 1, add); }
    const it = e.target.closest("[data-i]");
    if (it) open(items[+it.dataset.i]);
  });

  document.querySelectorAll("[data-quick]").forEach((b) => b.addEventListener("click", () => { inp.value = b.dataset.quick; inp.focus(); run(); }));
}

// ---------- views ----------
function viewHome() {
  app.innerHTML = `
    <section class="hero">
      <h1 class="fade-up">איפה הכי <span class="grad">זול</span> היום?</h1>
      <p class="fade-up" style="--i:1">חפשו מוצר, בנו סל, ונראה לכם באיזה סופר תשלמו הכי פחות. בלי בלגן.</p>
      ${searchHTML(true)}
      <div class="quick">${QUICK.map((q, i) => `<button class="chip" data-quick="${esc(q)}" style="--i:${i}">${esc(q)}</button>`).join("")}</div>
    </section>
    <section class="how">
      <div class="how-card" style="--i:0"><div class="n">📍</div><h3>בוחרים אזור</h3><p>עיר או רחוב, ומקבלים את כל הסניפים באזור.</p></div>
      <div class="how-card" style="--i:1"><div class="n">🔎</div><h3>מחפשים מוצר</h3><p>רואים מיד את הסניף הכי זול, כולל מבצעים.</p></div>
      <div class="how-card" style="--i:2"><div class="n">🧺</div><h3>בונים סל</h3><p>מוסיפים מוצרים ומשנים כמויות בלחיצה.</p></div>
      <div class="how-card" style="--i:3"><div class="n">🏆</div><h3>יודעים לאן ללכת</h3><p>דירוג של הסופרים לפי מחיר הסל כולו.</p></div>
    </section>`;
  setupSearch();
  if (!state.loc) setTimeout(openLoc, 600);
}

function needLoc() {
  app.innerHTML = `<div class="empty fade-up"><div class="big">📍</div><h2>קודם נבחר אזור</h2><p>כדי להשוות מחירים צריך לדעת איפה אתם קונים.</p><button class="btn" id="pickLoc">בחירת עיר</button></div>`;
  $("#pickLoc").addEventListener("click", openLoc);
}

async function viewProduct(id) {
  if (!state.loc) return needLoc();
  const m = state.meta[id] || { id, name: "" };
  let qty = 1, chain = "", showAll = false;
  app.innerHTML = `
    <a class="back" href="#/">→ חזרה לחיפוש</a>
    <div style="margin-bottom:18px">${searchHTML(false)}</div>
    <div class="card p-head fade-up">
      ${img(m.image, "p-img", m.name)}
      <div>
        <h1 class="p-title">${esc(m.name) || `<span class="sk" style="display:inline-block;width:60%;height:28px"></span>`}</h1>
        <div class="p-meta">${esc([m.manufacturer, m.barcode && "ברקוד " + m.barcode].filter(Boolean).join(" · "))}</div>
        <div class="p-actions">
          <div class="stepper" id="pQty"><button data-d="1">＋</button><span>1</span><button data-d="-1">−</button></div>
          <button class="btn" id="pAdd">＋ הוספה לסל</button>
        </div>
      </div>
    </div>
    <div class="stats" id="pStats">${Array.from({ length: 4 }, () => `<div class="stat sk" style="height:84px"></div>`).join("")}</div>
    <h2 class="section-title">איפה הכי זול <span class="count" id="pCount"></span></h2>
    <div class="filters" id="pFilters"></div>
    <div class="rows" id="pRows">${Array.from({ length: 6 }, () => `<div class="sk" style="height:72px;border-radius:18px"></div>`).join("")}</div>`;
  setupSearch();

  let data;
  try { data = await getPrices(id); } catch (e) { $("#pRows").innerHTML = `<div class="card err">${esc(e.message)}</div>`; return; }
  if (!location.hash.includes(encodeURIComponent(id))) return;
  const prod = { ...m, id, name: m.name || data.name, image: m.image || data.image };
  if (!m.name && data.name) { $(".p-title").textContent = data.name; }
  if (!m.name && data.name) $(".p-head .p-img").outerHTML = img(data.image, "p-img", data.name);
  if (data.manufacturer && !m.manufacturer) $(".p-meta").textContent = [data.manufacturer, "ברקוד " + id].join(" · ");
  remember(prod);

  $("#pAdd").addEventListener("click", (e) => addToBasket(prod, qty, e.currentTarget));
  $("#pQty").addEventListener("click", (e) => {
    const b = e.target.closest("[data-d]"); if (!b) return;
    qty = Math.max(1, qty + +b.dataset.d);
    $("#pQty span").textContent = qty;
    draw(false);
  });

  if (!data.stores.length) {
    $("#pStats").innerHTML = "";
    $("#pRows").innerHTML = `<div class="card empty"><div class="big">🔍</div><h3>לא נמצאו מחירים למוצר הזה ב${esc(state.loc.label)}</h3><p>ייתכן שהמוצר לא נמכר בסניפים בעיר הזו. נסו עיר סמוכה או מוצר דומה.</p></div>`;
    return;
  }

  const chains = [...new Set(data.stores.map((s) => s.chain))];
  $("#pFilters").innerHTML = [`<button class="chip on" data-c="">כל הרשתות</button>`, ...chains.map((c) => `<button class="chip" data-c="${esc(c)}">${esc(c)}</button>`)].join("");
  $("#pFilters").addEventListener("click", (e) => {
    const b = e.target.closest("[data-c]"); if (!b) return;
    chain = b.dataset.c; showAll = false;
    $("#pFilters").querySelectorAll(".chip").forEach((x) => x.classList.toggle("on", x === b));
    draw(true);
  });

  const draw = (animate) => {
    const list = data.stores.filter((s) => !chain || s.chain === chain).map((s) => ({ ...s, unit: unitPrice(s, qty) })).sort((a, b) => a.unit - b.unit);
    const all = data.stores.map((s) => unitPrice(s, qty));
    const min = Math.min(...all), max = Math.max(...all), avg = all.reduce((a, b) => a + b, 0) / all.length;
    $("#pStats").innerHTML = `
      <div class="stat best fade-up"><div class="k">הכי זול${qty > 1 ? ` (×${qty})` : ""}</div><div class="v" data-n="${min * qty}"></div></div>
      <div class="stat fade-up" style="--i:1"><div class="k">ממוצע</div><div class="v" data-n="${avg * qty}"></div></div>
      <div class="stat fade-up" style="--i:2"><div class="k">הכי יקר</div><div class="v" data-n="${max * qty}"></div></div>
      <div class="stat save fade-up" style="--i:3"><div class="k">חיסכון אפשרי</div><div class="v" data-n="${(max - min) * qty}"></div></div>`;
    $("#pStats").querySelectorAll("[data-n]").forEach((el) => countUp(el, +el.dataset.n, animate ? 900 : 300));
    $("#pCount").textContent = `· ${list.length} סניפים`;
    const shown = showAll ? list : list.slice(0, 25);
    $("#pRows").innerHTML = shown.map((s, i) => `
      <div class="row ${i === 0 && s.unit === min ? "top" : ""}" style="--i:${animate ? i : 0}">
        <div class="rank">${i === 0 && s.unit === min ? "👑" : i + 1}</div>
        <div>
          <div class="r-chain">${esc(s.chain)} ${s.online ? `<span class="badge gray">אונליין</span>` : ""}</div>
          <div class="r-store">${esc(s.store)} · ${esc(s.address)}</div>
          ${s.sale ? `<span class="badge" data-sale="${i}" style="margin-top:6px">🔥 מבצע${s.sale.minQty > 1 ? ` · ${s.sale.minQty} יח'` : ""}${s.sale.club ? " · מועדון" : ""}</span>` : ""}
        </div>
        <div class="r-price">
          <div class="now">${ils(s.unit * qty)}</div>
          ${s.unit < s.price ? `<div class="was">${ils(s.price * qty)}</div>` : s.sale ? `<div class="was" style="text-decoration:none">במבצע: ${ils(s.sale.price)}</div>` : ""}
          ${qty > 1 ? `<div class="r-store">${ils(s.unit)} ליח'</div>` : ""}
        </div>
      </div>`).join("") + (list.length > shown.length ? `<button class="ghost-btn show-more" id="pMore">הצגת כל ${list.length} הסניפים</button>` : "");
    $("#pRows").onclick = (e) => {
      if (e.target.closest("#pMore")) { showAll = true; return draw(false); }
      const b = e.target.closest("[data-sale]"); if (!b) return;
      const row = b.closest(".row"), ex = row.querySelector(".sale-desc");
      if (ex) return ex.remove();
      row.insertAdjacentHTML("beforeend", `<div class="sale-desc">${esc(shown[+b.dataset.sale].sale.desc)}</div>`);
    };
  };
  draw(true);
}

// ---------- basket comparison ----------
let basketData = null; // {id -> prices}
const bOpts = { complete: true, online: true, perChain: false };

async function viewBasket() {
  if (!state.loc) return needLoc();
  if (!state.basket.length) {
    app.innerHTML = `<a class="back" href="#/">→ חזרה</a><div class="empty fade-up"><div class="big">🧺</div><h2>הסל עדיין ריק</h2><p>הוסיפו מוצרים ונמצא לכם את הסופר הכי משתלם.</p><a class="btn" href="#/">לחיפוש מוצרים</a></div>`;
    return;
  }
  app.innerHTML = `
    <a class="back" href="#/">→ חזרה לחיפוש</a>
    <div class="card fade-up" style="padding:24px;text-align:center">
      <div style="font-size:44px" class="empty"><span class="big" style="font-size:44px">🛒</span></div>
      <h2 style="margin:0">משווים ${state.basket.length} מוצרים בכל הסופרים ב${esc(state.loc.label)}…</h2>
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
  basketData = Object.fromEntries(results.map((r) => [r.id, r]));
  await new Promise((r) => setTimeout(r, 250));
  transition(() => renderBasketResults(true));
}

function computeStores() {
  const stores = new Map();
  for (const item of state.basket) {
    const d = basketData?.[item.id];
    if (!d) continue;
    for (const s of d.stores) {
      if (!bOpts.online && s.online) continue;
      if (!stores.has(s.key)) stores.set(s.key, { ...s, total: 0, lines: {}, have: 0 });
      const st = stores.get(s.key);
      const u = unitPrice(s, item.qty);
      st.lines[item.id] = { unit: u, total: u * item.qty, sale: s.sale && u < s.price };
      st.total += u * item.qty;
      st.have++;
    }
  }
  const n = state.basket.length;
  let list = [...stores.values()].map((s) => ({ ...s, missing: n - s.have }));
  list.sort((a, b) => a.missing - b.missing || a.total - b.total);
  if (bOpts.complete && list.some((s) => s.missing === 0)) list = list.filter((s) => s.missing === 0);
  if (bOpts.perChain) { const seen = new Set(); list = list.filter((s) => !seen.has(s.chain) && seen.add(s.chain)); }
  return list;
}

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
  app.innerHTML = `
    <a class="back" href="#/">→ חזרה לחיפוש</a>
    <h1 class="p-title fade-up" style="margin:4px 0 6px">איפה הכי משתלם לקנות את הסל</h1>
    <div class="muted fade-up" style="--i:1">${n} מוצרים · ${esc(state.loc.label)} · <button class="badge green" id="editBasket">עריכת הסל</button></div>
    <div class="toggles">
      <button class="chip ${bOpts.complete ? "on" : ""}" data-opt="complete">✓ רק סניפים עם כל המוצרים</button>
      <button class="chip ${bOpts.perChain ? "on" : ""}" data-opt="perChain">סניף אחד לכל רשת</button>
      <button class="chip ${bOpts.online ? "on" : ""}" data-opt="online">כולל אונליין</button>
    </div>
    ${list.length ? `
    <div class="podium" style="margin-top:22px">
      ${list.slice(0, 3).map((s, i) => `
        <div class="pod ${cls[i]}" data-jump="${i}" style="${anim}">
          <div class="medal">${medals[i]}</div>
          <div class="ch">${esc(s.chain)}</div>
          <div class="st">${esc(s.store)}</div>
          <div class="tot" data-n="${s.total}">${ils(s.total)}</div>
          <div class="miss">${s.missing ? `חסרים ${s.missing} מוצרים` : "כל המוצרים במלאי ✓"}</div>
        </div>`).join("")}
    </div>
    ${worst && worst.total - best.total > 0.5 ? `
      <div class="save-banner" style="${anim}"><div class="big">💸</div><div>בסופר הכי משתלם תחסכו <b>${ils(worst.total - best.total)}</b> לעומת היקר ביותר (${esc(worst.chain)}).
      ${splitOk && split < best.total - 0.5 ? `<br><span class="muted">ואם תפצלו בין כמה סופרים, הסל יעלה ${ils(split)}.</span>` : ""}</div></div>` : ""}
    <h2 class="section-title">כל הסניפים <span class="count">· ${list.length}</span></h2>
    <div class="rows" id="bRows">
      ${list.slice(0, 40).map((s, i) => `
        <div class="row ${i === 0 ? "top" : ""}" data-row="${i}" style="--i:${animate ? i : 0};cursor:pointer;${anim}">
          <div class="rank">${i < 3 ? medals[i] : i + 1}</div>
          <div>
            <div class="r-chain">${esc(s.chain)} ${s.online ? `<span class="badge gray">אונליין</span>` : ""} ${s.missing ? `<span class="badge">חסרים ${s.missing}</span>` : `<span class="badge green">הכל במלאי</span>`}</div>
            <div class="r-store">${esc(s.store)} · ${esc(s.address)}</div>
          </div>
          <div class="r-price"><div class="now">${ils(s.total)}</div>${i > 0 && !s.missing && !best.missing ? `<div class="r-store">+${ils(s.total - best.total)}</div>` : ""}</div>
        </div>`).join("")}
    </div>` : `<div class="card empty" style="margin-top:20px"><div class="big">🤷</div><h3>לא נמצאו סניפים שמוכרים את המוצרים האלה</h3><p>נסו לבטל את הסינון או לבחור אזור רחב יותר.</p></div>`}`;

  if (animate) app.querySelectorAll(".pod [data-n]").forEach((el) => countUp(el, +el.dataset.n, 1200));
  $("#editBasket").addEventListener("click", () => openDrawer(true));
  app.querySelector(".toggles").addEventListener("click", (e) => {
    const b = e.target.closest("[data-opt]"); if (!b) return;
    bOpts[b.dataset.opt] = !bOpts[b.dataset.opt];
    renderBasketResults(false);
  });
  const toggleBreak = (i) => {
    const row = app.querySelector(`[data-row="${i}"]`); if (!row) return;
    const ex = row.querySelector(".store-break");
    if (ex) return ex.remove();
    const s = list[i];
    row.insertAdjacentHTML("beforeend", `<div class="store-break">${state.basket.map((b) => {
      const l = s.lines[b.id];
      return l ? `<div class="sb-line"><span>${esc(b.name)} ×${b.qty} ${l.sale ? "🔥" : ""}</span><b>${ils(l.total)}</b></div>`
               : `<div class="sb-line miss"><span>${esc(b.name)}</span><span>לא נמכר בסניף</span></div>`;
    }).join("")}</div>`);
  };
  $("#bRows")?.addEventListener("click", (e) => { const r = e.target.closest("[data-row]"); if (r) toggleBreak(+r.dataset.row); });
  app.querySelectorAll("[data-jump]").forEach((p) => p.addEventListener("click", () => {
    const i = +p.dataset.jump, row = app.querySelector(`[data-row="${i}"]`);
    row?.scrollIntoView({ behavior: "smooth", block: "center" });
    if (row && !row.querySelector(".store-break")) toggleBreak(i);
  }));
}

// ---------- router ----------
function route() {
  const h = location.hash || "#/";
  window.scrollTo({ top: 0 });
  if (h.startsWith("#/p/")) return transition(() => { viewProduct(decodeURIComponent(h.slice(4))); });
  if (h.startsWith("#/basket")) { basketData = null; return viewBasket(); }
  transition(viewHome);
}

window.addEventListener("hashchange", route);
api("status").then((st) => {
  if (!st.lastUpdate) { $(".foot").innerHTML = "⏳ טוען מחירים מהרשתות בפעם הראשונה… זה לוקח כמה דקות."; return; }
  const d = new Date(st.lastUpdate);
  const t = (iso) => iso ? new Date(iso).toLocaleString("he-IL", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—";
  $(".foot").innerHTML = `
    <details class="sources">
      <summary>נתונים רשמיים מקבצי שקיפות המחירים של ${st.chains.length} רשתות · ${st.prices.toLocaleString("he-IL")} מחירים · עודכן ${t(st.lastUpdate)} · מתעדכן כל שעה ${st.updating ? "· 🔄 מתעדכן עכשיו" : ""}</summary>
      <div class="src-grid">${st.chains.map((c) => `<div class="src ${c.last_error ? "bad" : ""}"><b>${esc(c.name)}</b><span>${c.stores} סניפים · ${c.last_error ? "⚠️ " + esc(c.last_error) : "עודכן " + t(c.last_ok)}</span></div>`).join("")}</div>
      <p class="muted">המקור: הקבצים שכל רשת מחויבת לפרסם לפי חוק שקיפות המחירים. רשימת הרשתות: <a href="https://www.gov.il/he/pages/cpfta_prices_regulations" target="_blank" rel="noopener">gov.il</a></p>
    </details>`;
}).catch(() => {});
document.addEventListener("click", (e) => { if (!e.target.closest("#search")) $("#qSuggest")?.classList.remove("open"); }, { capture: true });
setupLoc();
setupDrawer();
renderLoc();
renderCartCount();
renderDrawer();
route();
// במצב סטטי טוענים את אינדקס החיפוש ברקע, כדי שהחיפוש הראשון יהיה מיידי
if (window.SAL_STATIC) setTimeout(() => smartIndex().then(() => smartIndex({ all: true })).catch(() => {}), 800);
