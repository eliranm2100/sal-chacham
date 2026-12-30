// התראות מחיר בבוט הטלגרם (@SalChachamBot): הגולש לוחץ "התראה כשהמחיר יורד" בדף מוצר, והבוט מודיע לו כשהמחיר הכי זול בארץ יורד.
// רץ בכל עדכון מחירים (אחרי בניית האתר): קורא הודעות חדשות לבוט, ואז בודק את המחירים של כל המנויים.
// המנויים נשמרים מוצפנים ב-data/alerts.enc (מועלה לשחרור site-state), כדי שמספרי הצ'אט לא יהיו גלויים.
// הרצה לבדיקה בלי שליחה: DRY=1 node tools/price-alerts.mjs
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash, createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const SITE = (process.env.SITE_URL || "https://zolbasal.com/").replace(/\/?$/, "/");
const FILE = join(HERE, "data", "alerts.enc");
const { TELEGRAM_BOT_TOKEN: TOKEN, DRY } = process.env;
const MAX_PER_CHAT = 30, DROP = 0.03, DAY = 864e5;
if (!TOKEN) { console.log("אין מפתח לבוט: מדלגים"); process.exit(0); }

// ---------- שמירה מוצפנת ----------
const key = createHash("sha256").update("alerts:" + TOKEN).digest();
function load() {
  if (!existsSync(FILE)) return { offset: 0, chats: {} };
  const b = readFileSync(FILE), d = createDecipheriv("aes-256-gcm", key, b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString());
}
function save(st) {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([c.update(JSON.stringify(st)), c.final()]);
  writeFileSync(FILE, Buffer.concat([iv, c.getAuthTag(), body]));
}

// ---------- המחיר הנוכחי: הזול בארץ במחיר רגיל, או מבצע פתוח לכולם אם הוא זול יותר ----------
const read = (f) => JSON.parse(readFileSync(join(HERE, "dist", "data", f), "utf8"));
const st = read("stores.json"), deals = read("deals.json");
const prods = new Map(read("products.json").p.map((p) => [p[0], p]));
const storeOf = new Map(st.stores.map((s) => [s[0], s]));
const sale = new Map();
for (const [bc, sid, , price, qty, club, , cond] of deals.c["*"] || []) {
  if (club || cond || qty > 1) continue;
  const s = storeOf.get(sid);
  if (s && (!sale.has(String(bc)) || price < sale.get(String(bc)).price)) sale.set(String(bc), { price, chain: st.chains[s[1]] });
}
function now(bc) {
  const p = prods.get(bc);
  if (!p) return null;
  const s = sale.get(bc), reg = { price: p[5], chain: st.chains[p[9]] || "" };
  return { name: p[1], ...(s && s.price < reg.price ? { ...s, sale: true } : reg) };
}
const nis = (n) => `${(+n).toFixed(2)} ₪`;
const esc = (s) => String(s ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const link = (bc, name) => `<a href="${existsSync(join(HERE, "dist", "prices", "p", `${bc}.html`)) ? `${SITE}prices/p/${bc}.html` : `${SITE}#/p/${bc}`}">${esc(name)}</a>`;

// ---------- טלגרם ----------
const api = async (method, body) => {
  if (DRY && method === "sendMessage") { console.log("[לא נשלח]", body.chat_id, body.text.slice(0, 120)); return { ok: true }; }
  const r = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return r.json().catch(() => ({ ok: false, error_code: r.status }));
};
const send = (chat, text) => api("sendMessage", { chat_id: chat, text, parse_mode: "HTML", link_preview_options: { is_disabled: true } });

const HELP = `👋 זה הבוט של <b>זול בסל</b>.

🔔 <b>התראות מחיר:</b> בדף של מוצר באתר לוחצים "התראה כשהמחיר יורד", ואני מודיע כאן כשהמחיר הכי זול בארץ יורד (גם כשנפתח מבצע).
אפשר גם לשלוח לי ברקוד של מוצר או קישור לדף מוצר מהאתר.

/list – המוצרים שאני עוקב אחריהם בשבילך
/stop – הפסקת כל ההתראות

🔎 השוואת הסל: ${SITE}
📣 מבצעי היום בערוץ: https://t.me/salchacham`;

const st0 = load();
const chats = st0.chats;
let sent = 0;

// ---------- הודעות חדשות לבוט ----------
const up = await api("getUpdates", { offset: st0.offset, timeout: 0, allowed_updates: ["message"] });
for (const u of up.ok ? up.result : []) {
  st0.offset = u.update_id + 1;
  const m = u.message;
  if (!m?.text || m.chat?.type !== "private") continue;
  const chat = String(m.chat.id), text = m.text.trim(), subs = chats[chat] || {};
  const bc = (text.match(/(?:\/p\/|start\s+|^)(\d{6,14})\b/) || [])[1];
  if (/^\/stop\b/.test(text)) {
    const one = (text.match(/\d{6,14}/) || [])[0];
    if (one && subs[one]) { delete subs[one]; await send(chat, "✓ ההתראה על המוצר הוסרה."); }
    else { delete chats[chat]; await send(chat, "✓ כל ההתראות הופסקו. אפשר להתחיל מחדש מכל דף מוצר באתר."); continue; }
  } else if (/^\/list\b/.test(text)) {
    const l = Object.keys(subs).map((b) => { const n = now(b); return n ? `• ${link(b, n.name)}: עכשיו ${nis(n.price)}${n.chain ? ` ב${esc(n.chain)}` : ""} (להסרה: /stop_${b})` : ""; }).filter(Boolean);
    await send(chat, l.length ? `🔔 <b>ההתראות שלך:</b>\n\n${l.join("\n")}` : "אין לך עדיין התראות. בדף של מוצר באתר לוחצים \"התראה כשהמחיר יורד\".");
  } else if (/^\/stop_(\d+)/.test(text)) {
    delete subs[text.match(/^\/stop_(\d+)/)[1]]; await send(chat, "✓ ההתראה על המוצר הוסרה.");
  } else if (bc) {
    const n = now(bc);
    if (!n) await send(chat, "המוצר הזה עדיין לא נמכר במספיק סניפים כדי לעקוב אחרי המחיר שלו. אפשר לנסות מוצר אחר.");
    else if (!subs[bc] && Object.keys(subs).length >= MAX_PER_CHAT) await send(chat, `אפשר לעקוב אחרי עד ${MAX_PER_CHAT} מוצרים. להסרת מוצר: /list`);
    else {
      subs[bc] = { p: n.price, t: 0 };
      await send(chat, `🔔 מעכשיו אני עוקב אחרי ${link(bc, n.name)}.\nהמחיר הכי זול בארץ עכשיו: <b>${nis(n.price)}</b>${n.chain ? ` ב${esc(n.chain)}` : ""}${n.sale ? " (במבצע)" : ""}.\nאודיע לך כאן כשהוא יורד.\n\n/list – כל ההתראות שלך`);
    }
  } else await send(chat, HELP);
  if (Object.keys(subs).length) chats[chat] = subs; else delete chats[chat];
}

// ---------- בדיקת ירידות מחיר ----------
for (const [chat, subs] of Object.entries(chats)) {
  for (const [bc, s] of Object.entries(subs)) {
    const n = now(bc);
    if (!n) continue;
    if (n.price <= s.p * (1 - DROP) && s.p - n.price >= 0.3 && Date.now() - s.t > DAY) {
      const r = await send(chat, `📉 <b>המחיר ירד!</b>\n${link(bc, n.name)}\n<b>${nis(n.price)}</b> במקום ${nis(s.p)}${n.chain ? ` ב${esc(n.chain)}` : ""}${n.sale ? " (מבצע)" : ""}.\n\nלהפסקת ההתראה על המוצר: /stop_${bc}`);
      if (r.error_code === 403) { delete chats[chat]; break; } // המשתמש חסם את הבוט
      s.t = Date.now(); sent++;
      await new Promise((ok) => setTimeout(ok, 60)); // טלגרם: עד 30 הודעות בשנייה
    }
    s.p = n.price; // ההשוואה הבאה מול המחיר האחרון שראינו
  }
}

if (!DRY) save(st0);
console.log(`התראות מחיר: ${Object.keys(chats).length} משתמשים, ${Object.values(chats).reduce((a, s) => a + Object.keys(s).length, 0)} מוצרים במעקב, ${sent} התראות נשלחו`);
