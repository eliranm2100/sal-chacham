// דוח מצב לבעל האתר בטלגרם, כל 6 שעות (status.yml): האתר, הרשתות, השרתים והתראות פתוחות.
// נשלח בהודעה פרטית מהבוט אל ADMIN_CHAT_ID (ורק אליו). גם הבוט שולח אותו כשבעל האתר כותב לו "סטטוס". DRY=1: מדפיס במקום לשלוח
const SITE = "https://zolbasal.com/";
const REPO = process.env.GITHUB_REPOSITORY || "eliranm2100/sal-chacham";
const { TELEGRAM_BOT_TOKEN: BOT, ADMIN_CHAT_ID: CHAT, GH_TOKEN, DRY } = process.env;

const esc = (s = "") => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
const dayKey = (d) => new Date(d).toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" });
const date = (d) => new Date(d).toLocaleDateString("he-IL", { timeZone: "Asia/Jerusalem", day: "2-digit", month: "2-digit" }).replace(/\//g, ".");
const time = (d) => new Date(d).toLocaleString("he-IL", { timeZone: "Asia/Jerusalem", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).replace(/\//g, ".");
const ago = (d) => { const h = (Date.now() - Date.parse(d)) / 36e5; return h < 1 ? `לפני ${Math.max(1, Math.round(h * 60))} דק'` : h < 48 ? `לפני ${Math.round(h)} שע'` : `לפני ${Math.round(h / 24)} ימים`; };
const days = (d) => Math.round((Date.parse(dayKey(Date.now())) - Date.parse(dayKey(d))) / 864e5);
// המאגר ציבורי: גם בלי מפתח (מהבוט במכונה בירושלים) אפשר לקרוא את מצב הריצות
const gh = async (path) => { const r = await fetch(`https://api.github.com/repos/${REPO}/${path}`, { headers: { accept: "application/vnd.github+json", "user-agent": "zolbasal-status", ...(GH_TOKEN ? { authorization: `Bearer ${GH_TOKEN}` } : {}) } }); if (!r.ok) throw new Error(`GitHub ${r.status}`); return r.json(); };

const lines = [];
const problems = [];

// ---------- האתר ----------
let meta = null;
try {
  const t0 = Date.now();
  const r = await fetch(SITE, { headers: { "user-agent": "zolbasal-status" } });
  const ms = Date.now() - t0;
  meta = await (await fetch(SITE + "data/meta.json?t=" + Date.now(), { headers: { "user-agent": "zolbasal-status" } })).json();
  if (r.ok) lines.push(`🌐 <b>האתר עולה</b> (${ms} מ"ש)`);
  else { lines.push(`🌐 <b>האתר מחזיר שגיאה ${r.status}</b>`); problems.push("האתר"); }
} catch (e) { lines.push(`🌐 <b>האתר לא מגיב</b>: ${esc(e.message)}`); problems.push("האתר"); }

// ---------- הרשתות ----------
if (meta?.chains) {
  const late = meta.chains.filter((c) => !c.last_ok || days(c.last_ok) >= 2);
  const fresh = meta.chains.length - late.length;
  lines.push(`🛒 <b>${fresh} מתוך ${meta.chains.length} רשתות מעודכנות</b> · ${(meta.prices || 0).toLocaleString("he-IL")} מחירים · ${(meta.products || 0).toLocaleString("he-IL")} מוצרים`);
  if (late.length) {
    lines.push(`⚠️ לא התעדכנו ביומיים האחרונים: ${late.map((c) => `${esc(c.name)} (${c.last_ok ? date(c.last_ok) : "אף פעם"})`).join(", ")}`);
    problems.push(`${late.length} רשתות ישנות`);
  }
  const err = meta.chains.filter((c) => c.last_error);
  if (err.length) lines.push(`❗ שגיאות: ${err.map((c) => `${esc(c.name)}: ${esc(c.last_error)}`).join(" · ")}`);
  lines.push(`🕒 בנייה אחרונה של הנתונים: ${time(meta.lastUpdate)} (${ago(meta.lastUpdate)})`);
}

// ---------- השרתים (התהליכים בגיטהאב והמכונה בירושלים) ----------
const FLOWS = [
  ["update.yml", "עדכון המחירים בענן", 3],
  ["israel.yml", "השרת בירושלים (6 רשתות)", 16],
  ["superpharm.yml", "סופר פארם מהמאגר הפתוח", 30],
  ["deploy.yml", "פרסום קוד", null],
];
{
  lines.push("");
  for (const [file, name, maxH] of FLOWS) {
    try {
      const { workflow_runs: runs } = await gh(`actions/workflows/${file}/runs?per_page=10`);
      const done = runs.find((r) => r.status === "completed");
      const okRun = runs.find((r) => r.conclusion === "success");
      const waiting = runs.find((r) => r.status === "queued" && Date.now() - Date.parse(r.created_at) > 30 * 60e3);
      const running = runs.find((r) => r.status === "in_progress");
      let icon = "✅", note = okRun ? `הצליח ${ago(okRun.updated_at)}` : "אין ריצה מוצלחת";
      if (waiting) { icon = "🔴"; note = `ריצה ממתינה מ-${time(waiting.created_at)}: ${file === "israel.yml" ? "המכונה בירושלים לא מגיבה" : "אין מכונה פנויה"}`; }
      else if (maxH && (!okRun || (Date.now() - Date.parse(okRun.updated_at)) / 36e5 > maxH)) { icon = "🟠"; note += ` (צפוי לפחות כל ${maxH} שע')`; }
      else if (done && done.conclusion !== "success" && done.conclusion !== "cancelled") { icon = "🟠"; note += ` · הריצה האחרונה נכשלה`; }
      if (running && icon === "✅") note += " · רץ עכשיו";
      if (icon !== "✅") problems.push(name);
      lines.push(`${icon} ${name}: ${note}`);
    } catch (e) { lines.push(`❔ ${name}: לא הצלחתי לבדוק (${esc(e.message)})`); }
  }
  try {
    const issues = (await gh("issues?state=open&per_page=10")).filter((i) => !i.pull_request);
    if (issues.length) { lines.push(""); lines.push(`📌 התראות פתוחות: ${issues.map((i) => esc(i.title)).join(" · ")}`); }
  } catch {}
}

const head = problems.length ? `🔴 <b>דוח מצב · זול בסל</b>\nדורש תשומת לב: ${esc(problems.join(", "))}` : `🟢 <b>דוח מצב · זול בסל</b>\nהכל תקין`;
const text = `${head}\n\n${lines.join("\n")}\n\n<a href="${SITE}#/status">מצב הרשתות באתר</a>`;

if (DRY || !BOT || !CHAT) { console.log(text.replace(/<[^>]+>/g, "")); if (!DRY && (!BOT || !CHAT)) console.log("(לא נשלח: חסר TELEGRAM_BOT_TOKEN או ADMIN_CHAT_ID)"); }
else {
  const r = await (await fetch(`https://api.telegram.org/bot${BOT}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: CHAT, text, parse_mode: "HTML", link_preview_options: { is_disabled: true } }) })).json();
  if (!r.ok) throw new Error("טלגרם: " + r.description);
  console.log("נשלח");
}
