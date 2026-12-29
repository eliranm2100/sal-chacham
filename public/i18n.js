// שפות: האתר כתוב בעברית, וכאן המסך מתורגם בזמן אמת לפי המילון (tools/i18n.txt → i18n/<שפה>.json).
// שמות מוצרים נשארים בעברית, כמו שהרשתות מפרסמות אותם. ביטוי שאין לו תרגום נשאר בעברית ונאסף ב-window.i18nMissing.
const HEB = /[א-ת]/;
const EDGE = /^[^\p{L}\p{N}{]+|[^\p{L}\p{N}}]+$/gu, HEDGE = /^[^א-ת{]+|[^א-ת}]+$/g;
export const core = (s) => s.replace(/\s+/g, " ").replace(EDGE, "");

// מחזיר פונקציה: טקסט עברי ← טקסט מתורגם, או null אם אין תרגום
export function createTr(dict, lang) {
  const exact = new Map(), tpl = [];
  const rtl = lang === "ar", LETTERS = /\p{L}/u;
  for (const [he, to] of dict) {
    if (!he.includes("{}")) { exact.set(he, to); continue; }
    const lits = he.split("{}");
    // "הכי זול ב{}": גם כשהערך יושב באלמנט נפרד (הכי זול ב<b>שופרסל</b>)
    if (lits.length === 2 && !lits[1] && to.endsWith("{}") && !exact.has(lits[0].trim())) exact.set(lits[0].trim(), to.slice(0, -2));
    tpl.push({
      re: new RegExp("^" + lits.map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("((?:(?! · ).)+?)") + "$"), to: to.split("{}"),
      weight: lits.join("").length,
      strict: lits.join("").replace(/[^א-ת]/g, "").length < 3, // תבנית קצרה כמו "{} ב{}": רק אם כל החלקים מוכרים
    });
  }
  tpl.sort((a, b) => b.weight - a.weight);
  const cache = new Map();
  const punct = (s) => {
    if (rtl) return s.replace(/\?/g, "؟").replace(/,/g, "،");
    return s.replace(/[←→]/g, (c) => (c === "←" ? "→" : "←"));
  };
  const lookup = (s) => {
    if (exact.has(s)) return exact.get(s);
    for (const t of tpl) {
      const m = t.re.exec(s);
      if (!m) continue;
      const parts = m.slice(1).map((x) => (HEB.test(x) ? tr(x) : x));
      if (t.strict && parts.includes(null)) continue;
      return t.to.reduce((a, x, i) => a + (parts[i - 1] ?? m[i]) + x);
    }
    return null;
  };
  const SPLITS = [[" · ", true], [": ", true], [" | ", true], [". ", false], [" (", false], [", ", false], ["/", false]];
  function find(s) {
    for (const re of [EDGE, HEDGE]) {
      const c = s.replace(re, "");
      const v = c && lookup(c);
      if (v == null || v === "") continue;
      const at = s.indexOf(c), pre = s.slice(0, at);
      let post = s.slice(at + c.length);
      if (/^['׳](?!.)/.test(post)) post = ""; // קיצור כמו "יח'"
      const glue = (a, b) => (a && b && LETTERS.test(a.at(-1)) && LETTERS.test(b[0]) ? " " : "");
      return punct(pre) + glue(pre, v) + v + glue(v, post) + punct(post);
    }
    for (const [sep, partial] of SPLITS) {
      if (!s.includes(sep)) continue;
      const parts = s.split(sep), done = parts.map((x) => (HEB.test(x) ? tr(x) : x));
      if (partial ? done.some((x, i) => x !== null && x !== parts[i]) : !done.includes(null)) return done.map((x, i) => x ?? parts[i]).join(rtl && sep === ", " ? "، " : sep);
    }
    return null;
  }
  function tr(raw) {
    const s = raw.replace(/\s+/g, " ");
    if (cache.has(s)) return cache.get(s);
    cache.set(s, null);
    const v = find(s);
    cache.set(s, v);
    return v;
  }
  return tr;
}

// ---------- בדפדפן ----------
const inPage = typeof document !== "undefined";
export const lang = inPage ? document.documentElement.lang || "he" : "he"; // נקבע בסקריפט הקטן שבראש index.html
export const LOCALES = { he: "he-IL", ru: "ru-RU", fr: "fr-FR", ar: "ar-IL", en: "en-US" };
const V = inPage ? new URL(import.meta.url).search : "";
let tr = null;
/** תרגום של טקסט אחד (בעברית: כמו שהוא) */
export const t = (s) => (tr && HEB.test(s) ? tr(s) ?? s : s);
export function setLang(l) {
  try { localStorage.setItem("lang", l); } catch {}
  if (location.search) location.replace(location.pathname + location.hash); else location.reload();
}

const ATTRS = ["placeholder", "aria-label", "title", "alt"];
const seen = new WeakMap(), missing = new Set(); // seen: מה כבר כתבנו, כדי לא לתרגם את התרגום
const skip = (el) => !el || el.closest("[data-he],script,style,textarea");
function text(n) {
  const s = n.nodeValue;
  if (!HEB.test(s) || seen.get(n) === s || skip(n.parentElement)) return;
  let v = tr(s);
  if (v === null) { missing.add(s.trim()); return; }
  if (/[במל]$/.test(s) && n.nextSibling?.nodeType === 1 && /\p{L}$/u.test(v)) v += " "; // "כמה רחוק מ<b>חיפה</b>"
  seen.set(n, v);
  if (v !== s) n.nodeValue = v;
}
function attr(el, a) {
  const s = el.getAttribute(a);
  if (!s || !HEB.test(s) || seen.get(el)?.[a] === s || skip(el)) return;
  const v = tr(s);
  if (v === null) { missing.add(s); return; }
  seen.set(el, { ...seen.get(el), [a]: v });
  if (v !== s) el.setAttribute(a, v);
}
function walk(root) {
  if (root.nodeType === 3) return text(root);
  if (root.nodeType !== 1) return;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) text(w.currentNode);
  for (const el of [root, ...root.querySelectorAll("[placeholder],[aria-label],[title],[alt]")]) for (const a of ATTRS) if (el.hasAttribute(a)) attr(el, a);
}
if (inPage && lang !== "he") {
  window.i18nMissing = missing;
  const show = () => document.documentElement.classList.remove("tr-wait");
  setTimeout(show, 4000);
  fetch(new URL(`i18n/${lang}.json${V}`, import.meta.url)).then((r) => r.json()).then((dict) => {
    tr = createTr(dict, lang);
    walk(document.documentElement);
    new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === "childList") m.addedNodes.forEach(walk);
        else if (m.type === "characterData") text(m.target);
        else attr(m.target, m.attributeName);
      }
    }).observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }).catch(() => {}).finally(show);
}

// ---------- חיפוש בשפות אחרות: "молоко" ← "חלב" ----------
const clean = (s) => s.toLowerCase().normalize("NFC").replace(/ё/g, "е").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/[\u064b-\u0652]/g, "").replace(/œ/g, "oe").trim();
let wordsP = null;
const words = () => (wordsP ||= fetch(new URL(`i18n/words.json${V}`, import.meta.url)).then((r) => r.json()).catch(() => { wordsP = null; return {}; }));
export async function toHebrew(term) {
  // רוסית וערבית מזוהות לפי האותיות; אנגלית וצרפתית רק כשזו שפת האתר (בעברית מקלידים כך שמות מותג)
  const l = /[а-яё]/i.test(term) ? "ru" : /[\u0600-\u06ff]/.test(term) ? "ar" : /[a-zà-ÿœ]/i.test(term) && (lang === "en" || lang === "fr") ? lang : null;
  if (!l) return term;
  const map = new Map((((await words())[l]) || []).map(([w, he]) => [clean(w), he]));
  const w = clean(term).split(/\s+/), out = [];
  for (let i = 0; i < w.length;) {
    let hit = null, n = Math.min(4, w.length - i);
    for (; n > 0; n--) {
      const p = w.slice(i, i + n).join(" ");
      hit = map.get(p) || (l === "ar" && map.get(p.replace(/^ال/, "")));
      // סיומות והקלדה באמצע מילה: "молок", "сметану"
      if (!hit && p.length >= 4) hit = [...map].find(([k]) => k.startsWith(p) || (k.length >= 5 && p.length - k.length <= 2 && p.startsWith(k.slice(0, -1))))?.[1];
      if (hit) break;
    }
    out.push(hit || w[i]);
    i += hit ? n : 1;
  }
  return out.join(" ");
}
