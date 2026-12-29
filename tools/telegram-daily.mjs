// הודעה יומית לערוץ הטלגרם: המבצעים הכי חזקים היום בכל הארץ, עם קישור לאתר.
// רץ אחרי בניית האתר (קורא את dist/data), פעם ביום מ-8 בבוקר (שעון ישראל).
// צריך שני סודות ב-GitHub: TELEGRAM_BOT_TOKEN ו-TELEGRAM_CHAT_ID (למשל ‎@salchacham). בלעדיהם לא נשלח כלום.
// התאריך של ההודעה האחרונה נשמר ב-data/telegram-last.txt (מועלה לשחרור site-state), כדי לא לשלוח פעמיים.
// הרצה לבדיקה בלי שליחה: DRY=1 node tools/telegram-daily.mjs
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { categoryOf, CATEGORIES } from "../lib/names.mjs";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const SITE = (process.env.SITE_URL || "https://eliranm2100.github.io/sal-chacham/").replace(/\/?$/, "/");
const LAST = join(HERE, "data", "telegram-last.txt");
const { TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_CHAT_ID: CHAT, DRY } = process.env;

const now = new Date();
const today = now.toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" });
const hour = +now.toLocaleString("en-US", { timeZone: "Asia/Jerusalem", hour: "numeric", hour12: false });
const last = existsSync(LAST) ? readFileSync(LAST, "utf8").trim() : "";
if (!DRY) {
  if (!TOKEN || !CHAT) { console.log("אין הגדרות טלגרם: מדלגים"); process.exit(0); }
  if (hour < 8 || hour >= 22) { console.log(`עכשיו ${hour}:00 בישראל: שולחים רק בין 8:00 ל-22:00`); process.exit(0); }
  if (last === today) { console.log("ההודעה של היום כבר נשלחה"); process.exit(0); }
}

const read = (f) => JSON.parse(readFileSync(join(HERE, "dist", "data", f), "utf8"));
const deals = read("deals.json"), st = read("stores.json");
// המחיר הרגיל הזול ביותר בארץ לכל מוצר: "מבצע" שיקר ממנו הוא לא מבצע
const lowest = new Map(read("products.json").p.map((p) => [p[0], p[5]]));
const storeOf = new Map(st.stores.map((s) => [s[0], s]));
const esc = (s) => String(s ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const nis = (n) => `${(+n).toFixed(2)} ₪`;

// מבצעים פתוחים לכולם (בלי מועדון ובלי תנאי) שתקפים בהרבה סניפים, מגוונים: עד 2 לכל רשת ולא אותו מוצר בכמה טעמים
const MIN_STORES = 20;
const picked = [], perChain = new Map(), seen = new Set(), shown = [];
const wordsOf = (name) => new Set(name.replace(/[^א-תa-zA-Z ]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !/^(גרם|ליטר|יחידות|מארז)$/.test(w)));
for (const d of deals.c["*"] || []) {
  const [bc, sid, price, sale, qty, club, until, cond, n = 1] = d;
  if (club || cond || n < MIN_STORES) continue;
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
  picked.push(`• <a href="${url}">${esc(p[0])}</a>\n   <b>${nis(sale)}</b> במקום ${nis(price)} (−${Math.round((1 - sale / price) * 100)}%)${qty > 1 ? ` בקניית ${qty}` : ""} · ${esc(chain)}, ב-${n} סניפים${until ? ` · עד ${until}` : ""}`);
  if (picked.length >= 10) break;
}
if (!picked.length) { console.log("אין מבצעים להיום"); process.exit(0); }

const [y, m, dd] = today.split("-");
const text = `🔥 <b>המבצעים הכי חזקים היום</b> · ${dd}/${m}\n\n${picked.join("\n\n")}\n\n` +
  `📍 <a href="${SITE}prices/deals.html">כל המבצעים, ולפי עיר</a>\n🧺 <a href="${SITE}">איפה הסל שלכם הכי זול</a>`;
if (DRY) { console.log(text); process.exit(0); }

const r = await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ chat_id: CHAT, text, parse_mode: "HTML", link_preview_options: { is_disabled: true } }),
});
const j = await r.json().catch(() => ({}));
if (!j.ok) { console.error("השליחה לטלגרם נכשלה:", j.description || r.status); process.exit(1); }
writeFileSync(LAST, today);
console.log(`נשלח לטלגרם: ${picked.length} מבצעים`);
