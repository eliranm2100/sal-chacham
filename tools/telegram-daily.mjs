// הודעה יומית לערוץ הטלגרם: המבצעים הכי חזקים היום בכל הארץ, עם קישור לאתר.
// רץ אחרי בניית האתר (קורא את dist/data), פעם ביום מ-8 בבוקר (שעון ישראל).
// צריך שני סודות ב-GitHub: TELEGRAM_BOT_TOKEN ו-TELEGRAM_CHAT_ID (למשל ‎@salchacham). בלעדיהם לא נשלח כלום.
// פעם ביום בבוקר (מ-8:00). התאריך של ההודעה האחרונה נשמר ב-data/telegram-last.txt (מועלה לשחרור site-state), כדי לא לשלוח פעמיים.
// הרצה לבדיקה בלי שליחה: DRY=1 node tools/telegram-daily.mjs
import { readFileSync, writeFileSync, existsSync, mkdtempSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { categoryOf, CATEGORIES } from "../lib/names.mjs";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const SITE = (process.env.SITE_URL || "https://zolbasal.com/").replace(/\/?$/, "/");
const LAST = join(HERE, "data", "telegram-last.txt");
const { TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_CHAT_ID: CHAT, DRY } = process.env;

const now = new Date();
const today = now.toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" });
const hour = +now.toLocaleString("en-US", { timeZone: "Asia/Jerusalem", hour: "numeric", hour12: false });
const lastRaw = existsSync(LAST) ? readFileSync(LAST, "utf8").trim() : "";
const [last = "", lastDeals = ""] = lastRaw.split("\n");
const yesterday = new Map(lastDeals.split(",").filter(Boolean).map((x) => x.split(":")));
// דף השיתוף לוואטסאפ (dist/share) נבנה בכל ריצה. לטלגרם שולחים רק פעם ביום
// פעם ביום בבוקר: מ-8:00 (אם משהו התעכב, עד 12:00 ולא אחר כך). אם לא ידוע מתי נשלחה ההודעה האחרונה, לא שולחים
const skip = DRY ? "" : !TOKEN || !CHAT ? "אין הגדרות טלגרם" : hour < 8 || hour >= 12 ? `עכשיו ${hour}:00 בישראל: שולחים רק בבוקר, בין 8:00 ל-12:00`
  : !existsSync(join(HERE, "data", ".state-ok")) ? "לא ידוע אם ההודעה של היום כבר נשלחה: לא שולחים"
  : last === today ? "ההודעה של היום כבר נשלחה" : "";

const read = (f) => JSON.parse(readFileSync(join(HERE, "dist", "data", f), "utf8"));
const deals = read("deals.json"), st = read("stores.json");
// המחיר הרגיל הזול ביותר בארץ לכל מוצר: "מבצע" שיקר ממנו הוא לא מבצע
const prods = read("products.json").p;
const lowest = new Map(prods.map((p) => [p[0], p[5]]));
const lowestImg = new Map(prods.map((p) => [p[0], p[8]]));
const imgUrl = (bc, u) => (!u ? "" : u === "rl" ? `https://img.rami-levy.co.il/product/${bc}/small.jpg` : u.startsWith("http") ? u : "https://images.openfoodfacts.org/images/products/" + u);
const storeOf = new Map(st.stores.map((s) => [s[0], s]));
const esc = (s) => String(s ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const nis = (n) => `${(+n).toFixed(2)} ₪`;

// מבצעים פתוחים לכולם (בלי מועדון ובלי תנאי) שתקפים בהרבה סניפים, מגוונים: עד 2 לכל רשת ולא אותו מוצר בכמה טעמים
const MIN_STORES = 20;
function pick(skipYesterday) {
const picked = [], cards = [], wa = [], chosen = [], perChain = new Map(), seen = new Set(), shown = [];
const wordsOf = (name) => new Set(name.replace(/[^א-תa-zA-Z ]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !/^(גרם|ליטר|יחידות|מארז)$/.test(w)));
for (const d of deals.c["*"] || []) {
  const [bc, sid, price, sale, qty, club, until, cond, n = 1] = d;
  if (club || cond || n < MIN_STORES) continue;
  if (skipYesterday && yesterday.get(String(bc)) === String(sale)) continue;
  if (CATEGORIES[categoryOf(deals.p[bc]?.[0])]?.[0] === "יין ואלכוהול") continue; // לא מפרסמים אלכוהול בערוץ
  if (sale > (lowest.get(String(bc)) ?? price) * 0.9) continue;
  const p = deals.p[bc], s = storeOf.get(sid);
  if (!p || !s) continue;
  const chain = st.chains[s[1]], key = p[0].split(" ").slice(0, 2).join(" ");
  if (seen.has(key) || (perChain.get(chain) || 0) >= 2) continue;
  // כמעט אותו מוצר (אותו מחיר ומילה משותפת, למשל כמה ריחות של דאודורנט) מופיע פעם אחת
  const ws = wordsOf(p[0]);
  if (shown.some((x) => x.sale === sale && [...ws].some((w) => x.ws.has(w)))) continue;
  shown.push({ sale, ws });
  seen.add(key); perChain.set(chain, (perChain.get(chain) || 0) + 1);
  const url = existsSync(join(HERE, "dist", "prices", "p", `${bc}.html`)) ? `${SITE}prices/p/${bc}.html` : `${SITE}#/p/${bc}`;
  const save = price - sale, pct = Math.round((1 - sale / price) * 100);
  chosen.push({ bc: String(bc), name: p[0], url, sale, price, save, pct, qty, chain, n, until, img: imgUrl(bc, lowestImg.get(String(bc))), score: save * (0.6 + pct / 100) * Math.log2(2 + n) });
  if (chosen.length >= 30) break;
}
chosen.sort((a, b) => b.score - a.score);
const top = chosen.slice(0, 8), medal = ["🥇", "🥈", "🥉"];
top.forEach((c, i) => {
  const rank = medal[i] || "•";
  picked.push(`${rank} <a href="${c.url}">${esc(c.name)}</a>\n   <b>${nis(c.sale)}</b> במקום ${nis(c.price)} · חוסכים ${nis(c.save)} (−${c.pct}%)${c.qty > 1 ? ` בקניית ${c.qty}` : ""} · ${esc(c.chain)}, ב-${c.n} סניפים${c.until ? ` · עד ${c.until}` : ""}`);
  wa.push(`${rank} ${c.name}\n   *${nis(c.sale)}* במקום ${nis(c.price)} · חוסכים ${nis(c.save)} (−${c.pct}%)${c.qty > 1 ? ` בקניית ${c.qty}` : ""} · ${c.chain}${c.until ? ` · עד ${c.until}` : ""}`);
  cards.push(c);
});
return { picked, cards, wa, top };
}
let { picked, cards, wa, top } = pick(true);
if (picked.length < 5) ({ picked, cards, wa, top } = pick(false));
if (!picked.length) { console.log("אין מבצעים להיום"); process.exit(0); }

const [, m, dd] = today.split("-");
const links = `👉 <a href="${SITE}#/deals?mode=swipe">למציאות באזור שלכם, בהחלקה</a>\n📍 <a href="${SITE}prices/deals.html">כל המבצעים, ולפי עיר</a>\n🧺 <a href="${SITE}">איפה הסל שלכם הכי זול</a>`;
const bestSave = top.length ? Math.max(...top.map((c) => c.save)) : 0;
const message = (l) => `🔥 <b>המבצעים הכי שווים היום</b> · ${dd}/${m}\nחיסכון של עד ${nis(bestSave)} למוצר אחד, בלי מועדון ובלי תנאים:\n\n${l.join("\n\n")}\n\n${links}`;
const text = message(picked);
// כיתוב של תמונה בטלגרם מוגבל ל-1024 תווים (בלי התגיות): כמה מבצעים שנכנסים
const visible = (t) => t.replace(/<[^>]+>/g, "").replace(/&(amp|lt|gt);/g, "x").length;
let k = picked.length; while (k > 1 && visible(message(picked.slice(0, k))) > 1000) k--;
const caption = message(picked.slice(0, k));

// תמונה ממותגת עם 6 המבצעים הראשונים, מצוירת בכרום בלי ממשק (קיים בשרתים של גיטהאב)
function card() {
  const chrome = [process.env.CHROME, "/usr/bin/google-chrome", "/usr/bin/chromium", "C:/Program Files/Google/Chrome/Application/chrome.exe"].find((x) => x && existsSync(x));
  if (!chrome) { console.log("אין כרום: שולחים בלי תמונה"); return null; }
  const pub = (f) => pathToFileURL(join(HERE, "public", f)).href;
  const items = cards.slice(0, 6).map((c) => `<div class="c">
  <div class="pic">${c.img ? `<img src="${esc(c.img)}" referrerpolicy="no-referrer">` : ""}<span class="off">−${Math.round((1 - c.sale / c.price) * 100)}%</span></div>
  <div class="nm">${esc(c.name)}</div>
  <div class="pr"><b>${(+c.sale).toFixed(2)}<small> ₪</small></b><s>${(+c.price).toFixed(2)} ₪</s></div>
  <div class="ch">${esc(c.chain)}${c.qty > 1 ? ` · בקניית ${c.qty}` : ""}</div></div>`).join("");
  const html = `<!doctype html><html lang="he" dir="rtl"><meta charset="utf-8"><style>
@font-face{font-family:Rubik;font-weight:300 900;src:url(${pub("fonts/rubik-he.woff2")})}
@font-face{font-family:RubikL;font-weight:300 900;src:url(${pub("fonts/rubik-la.woff2")})}
@font-face{font-family:Secular;src:url(${pub("fonts/secular-he.woff2")})}
*{box-sizing:border-box;margin:0}
body{width:1080px;height:1350px;background:#123b2c;font-family:Rubik,RubikL,sans-serif;color:#123228;padding:48px 44px;display:flex;flex-direction:column;overflow:hidden}
header{display:flex;align-items:center;gap:22px;color:#fff}
header img{width:96px;height:96px;border-radius:24px}
.brand{font-family:Secular,Rubik;font-size:58px;line-height:1}
.sub{font-size:30px;color:#def78a;margin-top:8px;font-weight:600}
.date{margin-inline-start:auto;background:#def78a;color:#123b2c;font-weight:800;font-size:34px;padding:12px 26px;border-radius:999px}
.g{flex:1;display:grid;grid-template-columns:1fr 1fr 1fr;grid-template-rows:1fr 1fr;gap:22px;margin:40px 0 32px}
.c{background:#fbfaf5;border-radius:28px;padding:20px;display:flex;flex-direction:column;min-height:0}
.pic{position:relative;height:230px;background:#fff;border-radius:20px;display:grid;place-items:center;font-size:90px}
.pic img{max-width:88%;max-height:88%;object-fit:contain}
.off{direction:ltr;position:absolute;top:12px;right:12px;background:#e5484d;color:#fff;font-weight:800;font-size:30px;padding:6px 14px;border-radius:14px}
.nm{font-size:27px;font-weight:600;line-height:1.25;margin-top:16px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;min-height:68px}
.pr{margin-top:auto;padding-top:10px;display:flex;align-items:baseline;gap:12px;white-space:nowrap}
.pr b{font-size:48px;font-weight:900;color:#0e7a52}.pr small{font-size:30px}
.pr s{font-size:25px;color:#5b6a62}
.ch{font-size:23px;color:#5b6a62;margin-top:4px}
footer{display:flex;justify-content:space-between;align-items:center;color:#fff;font-size:32px;font-weight:600}
footer b{color:#def78a;font-size:38px;font-weight:800;direction:ltr}
</style><body>
<header><img src="${pub("icon-192.png")}"><div><div class="brand">זול בסל</div><div class="sub">המבצעים הכי חזקים היום</div></div><div class="date">${dd}/${m}</div></header>
<div class="g">${items}</div>
<footer><span>השוואת מחירים בכל רשתות הסופר</span><b>zolbasal.com</b></footer></body></html>`;
  try {
    const dir = mkdtempSync(join(tmpdir(), "card-")), page = join(dir, "card.html"), png = join(dir, "card.png");
    writeFileSync(page, html);
    execFileSync(chrome, ["--headless=new", "--disable-gpu", "--no-sandbox", "--hide-scrollbars", `--user-data-dir=${join(dir, "prof")}`,
      "--window-size=1080,1350", "--virtual-time-budget=15000", `--screenshot=${png}`, pathToFileURL(page).href], { stdio: "ignore", timeout: 60000 });
    // בווינדוס כרום חוזר לפני שהקובץ נכתב: מחכים לו עד חצי דקה
    for (let i = 0; i < 60 && !existsSync(png); i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500);
    return existsSync(png) ? readFileSync(png) : null;
  } catch (e) { console.log("התמונה נכשלה:", e.message); return null; }
}

const png = card();

// דף שיתוף לערוץ הוואטסאפ: נפתח בטלפון, וכפתור אחד משתף את התמונה עם הטקסט (וואטסאפ לא מאפשרת שליחה אוטומטית לערוצים)
const waText = `🔥 *המבצעים הכי שווים היום* · ${dd}/${m}\nחיסכון של עד ${nis(bestSave)} למוצר אחד, בלי מועדון ובלי תנאים:\n\n${wa.join("\n\n")}\n\n👉 למציאות באזור שלכם: ${SITE}#/deals?mode=swipe\n📍 כל המבצעים ולפי עיר: ${SITE}prices/deals.html\n🧺 איפה הסל שלכם הכי זול: ${SITE}`;

if (existsSync(join(HERE, "dist"))) {
  const out = join(HERE, "dist", "share");
  mkdirSync(out, { recursive: true });
  if (png) writeFileSync(join(out, "deals.png"), png);
  writeFileSync(join(out, "index.html"), `<!doctype html><html lang="he" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>שיתוף מבצעי היום</title><style>body{margin:0;padding:16px;font-family:system-ui,sans-serif;background:#fbfaf5;color:#123228;max-width:560px;margin-inline:auto}img{width:100%;border-radius:14px}button{display:block;width:100%;margin:10px 0;padding:14px;font-size:18px;font-weight:700;border:0;border-radius:12px;background:#0e7a52;color:#fff}button.alt{background:#123b2c}pre{white-space:pre-wrap;font:15px/1.5 system-ui;background:#fff;border:1px solid #e7e3d8;border-radius:12px;padding:12px}#ok{text-align:center;color:#0e7a52;min-height:1.4em}</style>
<h1 style="font-size:22px">מבצעי היום לוואטסאפ · ${dd}/${m}</h1>
${png ? `<img src="deals.png?v=${today}" alt="">` : ""}
<button id="share">📤 שיתוף התמונה עם הטקסט</button>
<button class="alt" id="copy">📋 העתקת הטקסט בלבד</button>
<p id="ok"></p><pre id="t"></pre>
<script>const T=${JSON.stringify(waText).replace(/</g, "\u003c")};t.textContent=T;
const ok=(m)=>{document.getElementById("ok").textContent=m};
copy.onclick=()=>navigator.clipboard.writeText(T).then(()=>ok("הטקסט הועתק ✓"),()=>ok("לא הצליח להעתיק"));
share.onclick=async()=>{try{const b=await (await fetch("deals.png?v=${today}")).blob();const f=new File([b],"deals.png",{type:"image/png"});
if(navigator.canShare&&navigator.canShare({files:[f]})){await navigator.clipboard.writeText(T).catch(()=>{});await navigator.share({files:[f],text:T});}else{await navigator.share({text:T});}}catch(e){if(e.name!=="AbortError")ok("השיתוף לא נתמך כאן: העתיקו את הטקסט ושמרו את התמונה")}};</script></html>`);
  console.log("דף השיתוף לוואטסאפ נבנה: share/");
}
if (skip) { console.log(skip); process.exit(0); }
if (DRY) { console.log(text); if (png) { writeFileSync(join(HERE, "data", "telegram-card.png"), png); console.log("התמונה נשמרה ב-data/telegram-card.png"); } process.exit(0); }

const api = (method, body) => fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, { method: "POST", body }).then((r) => r.json().catch(() => ({ description: r.status })));
let j = { ok: false };
if (png) {
  const fd = new FormData();
  fd.append("chat_id", CHAT); fd.append("caption", caption); fd.append("parse_mode", "HTML");
  fd.append("photo", new Blob([png], { type: "image/png" }), "deals.png");
  j = await api("sendPhoto", fd);
  if (!j.ok) console.log("שליחת התמונה נכשלה, שולחים טקסט:", j.description);
}
if (!j.ok) j = await api("sendMessage", new Blob([JSON.stringify({ chat_id: CHAT, text, parse_mode: "HTML", link_preview_options: { is_disabled: true } })], { type: "application/json" }));
if (!j.ok) { console.error("השליחה לטלגרם נכשלה:", j.description); process.exit(1); }
writeFileSync(LAST, `${today}\n${top.map((c) => `${c.bc}:${c.sale}`).join(",")}`);
console.log(`נשלח לטלגרם: ${png ? `תמונה ו-${k}` : picked.length} מבצעים`);
