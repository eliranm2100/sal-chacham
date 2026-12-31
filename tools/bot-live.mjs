// בוט הטלגרם של זול בסל, רץ כל הזמן במכונה בירושלים (שירות zb-bot), כדי לענות מיד:
//   התראות מחיר: הגולש לוחץ "התראה כשהמחיר יורד" בדף מוצר, והבוט מודיע לו כשהמחיר הכי זול בארץ יורד.
//   "סטטוס": דוח מצב, רק לבעל האתר (ADMIN_CHAT_ID).
// המחירים נקראים מקובצי הנתונים של האתר (data/*.json), ונבדקים מחדש בכל פעם שהאתר מתעדכן.
// המנויים נשמרים מוצפנים בקובץ alerts.enc ליד הקוד, כדי שמספרי הצ'אט לא יהיו גלויים.
// הגדרות (בקובץ .env ליד הקוד): TELEGRAM_BOT_TOKEN, ADMIN_CHAT_ID
import { readFileSync, writeFileSync, existsSync, renameSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { createHash, createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const HERE = fileURLToPath(new URL(".", import.meta.url));
for (const l of existsSync(join(HERE, ".env")) ? readFileSync(join(HERE, ".env"), "utf8").split("\n") : []) {
  const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
}
const { TELEGRAM_BOT_TOKEN: TOKEN, ADMIN_CHAT_ID: ADMIN } = process.env;
const SITE = "https://zolbasal.com/";
const CHANNEL = process.env.CHANNEL_URL || "https://t.me/salchacham";
const FILE = join(HERE, "alerts.enc");
const MAX_PER_CHAT = 30, DROP = 0.03, DAY = 864e5, REFRESH = 10 * 60e3;
if (!TOKEN) { console.error("חסר TELEGRAM_BOT_TOKEN"); process.exit(1); }
const log = (...a) => console.log(new Date().toLocaleString("he-IL", { timeZone: "Asia/Jerusalem" }), ...a);

// ---------- שמירה מוצפנת ----------
const key = createHash("sha256").update("alerts:" + TOKEN).digest();
function load() {
  if (!existsSync(FILE)) return { chats: {} };
  const b = readFileSync(FILE), d = createDecipheriv("aes-256-gcm", key, b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString());
}
function save() {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([c.update(JSON.stringify(state)), c.final()]);
  writeFileSync(FILE + ".tmp", Buffer.concat([iv, c.getAuthTag(), body]));
  renameSync(FILE + ".tmp", FILE);
}
const state = load();
const chats = state.chats;

// ---------- המחיר הנוכחי: הזול בארץ במחיר רגיל, או מבצע פתוח לכולם אם הוא זול יותר ----------
let build = "", prods = new Map(), sale = new Map(), chainsOf = [];
async function refresh() {
  const meta = await (await fetch(`${SITE}data/meta.json?t=${Date.now()}`)).json();
  if (meta.build === build) return false;
  const get = async (f) => (await fetch(`${SITE}data/${f}?v=${meta.build}`)).json();
  const [st, deals, products] = await Promise.all([get("stores.json"), get("deals.json"), get("products.json")]);
  const storeOf = new Map(st.stores.map((s) => [s[0], s]));
  const s2 = new Map();
  for (const [bc, sid, , price, qty, club, , cond] of deals.c["*"] || []) {
    if (club || cond || qty > 1) continue;
    const s = storeOf.get(sid);
    if (s && (!s2.has(String(bc)) || price < s2.get(String(bc)).price)) s2.set(String(bc), { price, chain: st.chains[s[1]] });
  }
  prods = new Map(products.p.map((p) => [p[0], p]));
  sale = s2; chainsOf = st.chains; build = meta.build;
  return true;
}
function now(bc) {
  const p = prods.get(bc);
  if (!p) return null;
  const s = sale.get(bc), reg = { price: p[5], chain: chainsOf[p[9]] || "" };
  return { name: p[1], ...(s && s.price < reg.price ? { ...s, sale: true } : reg) };
}
const nis = (n) => `${(+n).toFixed(2)} ₪`;
const esc = (s) => String(s ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const link = (bc, name) => `<a href="${SITE}#/p/${bc}">${esc(name)}</a>`;

// ---------- טלגרם ----------
// החיבור מהמכונה לטלגרם נקטע לפעמים לרגע: מנסים שוב (עד 5 פעמים) כדי שתשובה לגולש לא תלך לאיבוד
const api = async (method, body) => {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(method === "getUpdates" ? 70e3 : 20e3) });
      return await r.json().catch(() => ({ ok: false, error_code: r.status }));
    } catch (e) {
      if (method === "getUpdates" || i >= 4) throw e;
      await new Promise((ok) => setTimeout(ok, 2000 * 2 ** i));
    }
  }
};
const send = (chat, text) => api("sendMessage", { chat_id: chat, text, parse_mode: "HTML", link_preview_options: { is_disabled: true } });

const HELP = `👋 זה הבוט של <b>זול בסל</b>.

🔔 <b>התראות מחיר:</b> בדף של מוצר באתר לוחצים "התראה כשהמחיר יורד", ואני מודיע כאן כשהמחיר הכי זול בארץ יורד (גם כשנפתח מבצע).
אפשר גם לשלוח לי ברקוד של מוצר או קישור לדף מוצר מהאתר.

/list – המוצרים שאני עוקב אחריהם בשבילך
/stop – הפסקת כל ההתראות

🔎 השוואת הסל: ${SITE}
📣 מבצעי היום בערוץ: ${CHANNEL}`;

async function handle(m) {
  if (!m?.text || m.chat?.type !== "private") return;
  const chat = String(m.chat.id), text = m.text.trim(), subs = chats[chat] || {};
  // דוח מצב: רק לבעל האתר. לכל השאר זו הודעה רגילה
  // (\b לא עובד עם אותיות עבריות, ולכן בודקים רווח או סוף הודעה)
  if (ADMIN && chat === String(ADMIN) && /^\/?(סטטוס|status)(\s|$)/i.test(text)) {
    execFile(process.execPath, ["--no-warnings", join(HERE, "status-report.mjs")], { env: { ...process.env } }, (e) => e && log("דוח מצב:", e.message));
    return;
  }
  const bc = (text.match(/(?:\/p\/|start\s+|^)(\d{6,14})\b/) || [])[1];
  if (/^\/stop\b/.test(text)) {
    const one = (text.match(/\d{6,14}/) || [])[0];
    if (one && subs[one]) { delete subs[one]; await send(chat, "✓ ההתראה על המוצר הוסרה."); }
    else { delete chats[chat]; save(); await send(chat, "✓ כל ההתראות הופסקו. אפשר להתחיל מחדש מכל דף מוצר באתר."); return; }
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
  save();
}

// ---------- בדיקת ירידות מחיר, בכל פעם שהאתר מתעדכן ----------
async function drops() {
  let sent = 0;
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
  save();
  log(`נתונים ${build}: ${Object.keys(chats).length} משתמשים, ${sent} התראות נשלחו`);
}

async function refreshLoop() {
  try { if (await refresh()) await drops(); } catch (e) { log("עדכון נתונים:", e.message); }
  setTimeout(refreshLoop, REFRESH);
}

// ---------- קבלת הודעות: חיבור ארוך לטלגרם, תשובה מיד ----------
await refresh().catch((e) => log("טעינה ראשונה:", e.message));
setTimeout(refreshLoop, REFRESH);
log(`הבוט פועל (${Object.keys(chats).length} משתמשים)`);
let offset = 0;
for (;;) {
  try {
    const up = await api("getUpdates", { offset, timeout: 50, allowed_updates: ["message"] });
    if (!up.ok) { log("getUpdates:", up.description || up.error_code); await new Promise((ok) => setTimeout(ok, 5000)); continue; }
    for (const u of up.result) {
      offset = u.update_id + 1;
      try { await handle(u.message); } catch (e) { log("הודעה:", e.message); }
    }
  } catch (e) { log("חיבור:", e.message); await new Promise((ok) => setTimeout(ok, 5000)); }
}
