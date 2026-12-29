// "נחשו את המחיר": המוצרים של היום מגיעים מ-data/game.json (lib/game.mjs)
const box = document.getElementById("game");
const KEY = "sal_game";
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const nis = (n) => `${(+n).toFixed(2)} ₪`;
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const store = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {} };
// טעות של עד 3% = 20 נקודות, ומשם יורד בהדרגה עד 0
const points = (guess, price) => Math.max(0, Math.round(20 * (1 - Math.max(0, Math.abs(guess - price) / price - 0.03) / 0.6)));
const square = (p) => (p >= 15 ? "🟩" : p >= 7 ? "🟨" : "🟥");

let game, me;

function start() {
  const s = load();
  me = s.n === game.n && Array.isArray(s.guesses) ? s : { ...s, n: game.n, guesses: [] };
  me.guesses.length < game.items.length ? ask() : finish();
}

function ask() {
  const i = me.guesses.length, p = game.items[i], half = p.max / 2;
  const sofar = me.guesses.map((g, k) => square(points(g, game.items[k].price))).join("");
  box.innerHTML = `<div class="g-card"><p class="muted">מוצר ${i + 1} מתוך ${game.items.length} ${sofar}</p>
<img class="g-img" src="${esc(p.img)}" alt="" width="180" height="180">
<h2 id="gName" tabindex="-1">${esc(p.name)}</h2>${p.size ? `<p class="muted">${esc(p.size)}</p>` : ""}
<output class="g-price" id="gOut" for="gRange">${nis(half)}</output>
<div class="g-row"><button type="button" id="gMinus" aria-label="פחות 10 אגורות">−</button><input id="gRange" type="range" min="0.5" max="${p.max}" step="0.1" value="${half}" aria-label="כמה זה עולה?"><button type="button" id="gPlus" aria-label="עוד 10 אגורות">+</button></div>
<button class="btn g-go" type="button" id="gGo">זה המחיר!</button></div>`;
  const r = document.getElementById("gRange"), out = document.getElementById("gOut");
  const show = () => { out.textContent = nis(r.value); r.setAttribute("aria-valuetext", nis(r.value)); };
  box.querySelector(".g-img").onerror = (e) => e.target.remove();
  r.oninput = show;
  show();
  document.getElementById("gPlus").onclick = () => { r.stepUp(); show(); };
  document.getElementById("gMinus").onclick = () => { r.stepDown(); show(); };
  document.getElementById("gGo").onclick = () => { me.guesses.push(+r.value); store(me); reveal(i); };
  if (i) document.getElementById("gName").focus({ preventScroll: true });
}

function reveal(i) {
  const p = game.items[i], g = me.guesses[i], pt = points(g, p.price), last = i + 1 === game.items.length;
  box.innerHTML = `<div class="g-card"><div role="status"><p class="g-face">${pt >= 15 ? "🎯" : pt >= 7 ? "👍" : "😅"}</p>
<h2>${esc(p.name)}</h2>
<p class="g-price">${nis(p.price)}</p>
<p>ניחשתם ${nis(g)}: <b class="${pt >= 7 ? "down" : "up"}">${pt} נקודות</b></p>
<p class="muted">${p.hi - p.lo >= 0.5 ? `תלוי ברשת: בין ${nis(p.lo)} ל-${nis(p.hi)}.` : "כמעט אותו מחיר בכל הרשתות."}</p></div>
<button class="btn g-go" type="button" id="gNext">${last ? "לתוצאה שלי" : "למוצר הבא"}</button></div>`;
  const b = document.getElementById("gNext");
  b.onclick = last ? finish : ask;
  b.focus({ preventScroll: true });
}

function finish() {
  const pts = me.guesses.map((g, i) => points(g, game.items[i].price)), sum = pts.reduce((a, b) => a + b, 0);
  if (me.done !== game.n) {
    me.streak = me.done === game.n - 1 ? (me.streak || 0) + 1 : 1;
    me.best = Math.max(me.best || 0, sum);
    me.done = game.n;
    store(me);
  }
  const url = location.origin + location.pathname;
  const text = `🎮 נחשו את המחיר, משחק ${game.n}\n${sum} מתוך 100 נקודות\n${pts.map(square).join("")}\nתצליחו יותר?\n${url}`;
  box.innerHTML = `<div class="g-card"><p class="g-face">${sum >= 80 ? "🏆" : sum >= 50 ? "👏" : "🛒"}</p>
<p class="g-price">${sum} מתוך 100</p>
<p class="g-sq" aria-hidden="true">${pts.map(square).join("")}</p>
<p>${sum >= 80 ? "אתם מכירים את המחירים מצוין!" : sum >= 50 ? "לא רע בכלל!" : "המחירים בסופר מבלבלים את כולם."}</p>
<p class="muted">${me.streak > 1 ? `${me.streak} ימים ברצף · ` : ""}השיא שלכם: ${me.best}</p>
<p><a class="btn" href="https://wa.me/?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">שיתוף בוואטסאפ</a> <button class="btn g-alt" type="button" id="gCopy">העתקה</button></p>
<p class="muted">משחק חדש בכל יום.</p></div>
<h2>איפה הכי זול לקנות אותם</h2>
<ul class="list">${game.items.map((p, i) => `<li>${square(pts[i])} <a href="index.html#/p/${esc(p.bc)}">${esc(p.name)}</a> <span>${nis(p.price)}</span></li>`).join("")}</ul>`;
  document.getElementById("gCopy").onclick = async (e) => {
    try { await navigator.clipboard.writeText(text); e.target.textContent = "הועתק ✓"; } catch { e.target.textContent = "ההעתקה לא הצליחה"; }
  };
}

try {
  const r = await fetch("data/game.json", { cache: "no-store" });
  if (!r.ok) throw new Error(r.status);
  game = await r.json();
  start();
} catch { box.innerHTML = "<p>המשחק לא נטען. בדקו את החיבור לאינטרנט ונסו לרענן את הדף.</p>"; }
