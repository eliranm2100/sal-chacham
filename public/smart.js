// חיפוש חכם בשפה חופשית, רץ כולו בדפדפן (ובשרת המקומי). בלי מודל AI, אבל מבין:
//  • שמות שונים של אותו מוצר בכל רשת (האינדקס כולל את כל השמות)
//  • כתיב מלא/חסר וטעויות קטנות: סימילאק = סימילק = סמילק
//  • אנגלית ותעתיק: similac → סימילאק
//  • תיאור כללי: "תחליף חלב לתינוק" ימצא סימילאק/מטרנה/נוטרילון
//  • יחידות וצורות כתיבה: 900ג = 900 גרם, שלב2 = שלב 2, 1.5 ל = 1.5 ליטר
//  • משפט ארוך שרק חלק מהמילים בו מופיעות בשם המוצר (דירוג לפי מילים נדירות)

const FINALS = { "ך": "כ", "ם": "מ", "ן": "נ", "ף": "פ", "ץ": "צ" };

// תעתיק ושמות מותגים באנגלית
const TRANSLIT = {
  similac: "סימילאק", materna: "מטרנה", nutrilon: "נוטרילון", aptamil: "אפטמיל", nestle: "נסטלה", nescafe: "נסקפה",
  pampers: "פמפרס", huggies: "האגיס", bamba: "במבה", bissli: "ביסלי", cola: "קולה", coca: "קוקה", pepsi: "פפסי",
  nutella: "נוטלה", tnuva: "תנובה", tara: "טרה", strauss: "שטראוס", elite: "עלית", osem: "אסם", sugat: "סוגת",
  telma: "תלמה", kellogg: "קלוגס", kelloggs: "קלוגס", milka: "מילקה", oreo: "אוראו", heinz: "היינץ", knorr: "קנור",
  colgate: "קולגייט", fairy: "פיירי", ariel: "אריאל", persil: "פרסיל", sano: "סנו", danone: "דנונה", yoplait: "יופלה",
  philadelphia: "פילדלפיה", tuborg: "טובורג", heineken: "הייניקן", carlsberg: "קרלסברג", lipton: "ליפטון", wissotzky: "ויסוצקי",
  red: "רד", bull: "בול", sprite: "ספרייט", fanta: "פאנטה", schweppes: "שוופס", neviot: "נביעות", eden: "עדן",
  coffee: "קפה", milk: "חלב", bread: "לחם", eggs: "ביצים", rice: "אורז", pasta: "פסטה", oil: "שמן", sugar: "סוכר",
  water: "מים", cheese: "גבינה", chocolate: "שוקולד", shampoo: "שמפו", diapers: "חיתולים", tuna: "טונה", butter: "חמאה",
};

// מושגים: מילים כלליות שמרחיבות את החיפוש למילים שמופיעות בשמות המוצרים בפועל
const CONCEPTS = [
  { when: ["תחליף חלב", "תרכובת", "פורמולה", "מזון תינוק", "מזון לתינוק", "מזון לתינוקות", "תמ\"ל", "תמל"], add: ["סימילאק", "מטרנה", "נוטרילון", "אפטמיל", "תרכובת", "תחליף", "גולד"] },
  { when: ["חיתול", "טיטול", "טיטולים", "חיתולים"], add: ["חיתולים", "טיטולים", "האגיס", "פמפרס", "בייבי"] },
  { when: ["נייר טואלט", "נייר טואלאט"], add: ["טואלט", "לילי", "סנו"] },
  { when: ["משקה קל", "שתיה קלה", "שתייה קלה", "גזוז"], add: ["קולה", "ספרייט", "פאנטה", "סודה", "פפסי"] },
  { when: ["קפה שחור", "קפה טורקי"], add: ["טורקי", "שחור"] },
  { when: ["נס קפה", "נסקפה", "קפה נמס"], add: ["נמס", "נסקפה", "טייסטרס"] },
  { when: ["חטיף"], add: ["חטיף", "במבה", "ביסלי", "צ'יפס"] },
  { when: ["אבקת כביסה", "ג'ל כביסה", "נוזל כביסה"], add: ["כביסה", "אריאל", "פרסיל", "סנו"] },
  { when: ["נוזל כלים", "סבון כלים"], add: ["כלים", "פיירי", "פלמוליב"] },
  { when: ["משחת שיניים"], add: ["משחת", "קולגייט", "סנסודיין"] },
];

// היחידות אחרי נרמול (בלי מרכאות ובלי אותיות סופיות)
const UNITS = [
  [/^(ג|גר|גרמ|gr|g)$/, "גרמ"], [/^(קג|קילו|kg)$/, "קג"], [/^(ל|ליטר|lt|l)$/, "ליטר"],
  [/^(מל|ml)$/, "מל"], [/^(יח|יחידות|יחידה)$/, "יח"],
];
const STOP = new Set(["של", "עם", "על", "בסיס", "את", "מוצר", "מחיר", "או", "גם", "כמה", "עולה", "איפה", "הכי", "זול", "רוצה", "לקנות", "בשביל", "לי", "יש", "סוג"]);

export function norm(s) {
  return String(s || "").toLowerCase()
    .replace(/[֑-ׇ]/g, "")                  // ניקוד וטעמים
    .replace(/[ךםןףץ]/g, (c) => FINALS[c])
    .replace(/(\d)([א-ת])/g, "$1 $2").replace(/([א-ת])(\d)/g, "$1 $2") // שלב2 → שלב 2, 900ג → 900 ג
    .replace(/["'״׳`]/g, "")
    .replace(/[^\p{L}\p{N}.]+/gu, " ")
    .replace(/\s+/g, " ").trim();
}

// שלד: בלי אמות קריאה (א, ו, י) באמצע המילה, כדי שכתיב מלא וחסר ייחשבו אותו דבר
// (רק למילים של 4 אותיות ומעלה, אחרת "סימי" ו"ס"מ" נחשבות זהות)
export const skel = (w) => w[0] + w.slice(1).replace(/[אוי]/g, "");
const skelOk = (w) => w.length >= 4 && /[א-ת]/.test(w) && skel(w).length >= 3;

function unit(w) { for (const [re, u] of UNITS) if (re.test(w)) return u; return w; }

export function tokenize(text) {
  return norm(text).split(" ").filter(Boolean).map((w) => TRANSLIT[w] ? norm(TRANSLIT[w]) : unit(w));
}

// מילה עברית יכולה להופיע עם תחילית (ה/ו/ב/ל/מ/ש/כ): "למהדרין" → "מהדרין"
const stems = (w) => /^[והבלמשכ][א-ת]{3,}$/.test(w) ? [w, w.slice(1)] : [w];

// textOf = השם הראשי + יצרן; aliasOf = שמות שרשתות אחרות נותנות למוצר.
// מילה שמופיעה רק בשם חלופי מסומנת ב-^ ומקבלת משקל נמוך יותר (כדי ש"שלב 2" לא יעדיף שלב 3 בגלל שם של רשת אחרת)
export function buildIndex(items, textOf, aliasOf = null) {
  const df = new Map();
  const add = (words, w, mark = "") => { for (const s of stems(w)) { words.add(mark + s); if (skelOk(s)) words.add(mark + "~" + skel(s)); } };
  const docs = items.map((item) => {
    const words = new Set();
    // textOf מחזיר [שם, יצרן] (או מחרוזת אחת)
    const [name, ...rest] = [].concat(textOf(item));
    const toks = tokenize(name);
    for (const w of toks.concat(tokenize(rest.join(" ")))) add(words, w);
    if (aliasOf) for (const w of tokenize(aliasOf(item))) if (!words.has(w)) add(words, w, "^");
    for (const w of words) df.set(w, (df.get(w) || 0) + 1);
    // שתי המילים הראשונות בשם הן בדרך כלל סוג המוצר ("חלב 3%" מול "שוקולד חלב")
    const head = new Map();
    for (const s of stems(toks[1] || "")) head.set(s, 0.2);
    for (const s of stems(toks[0] || "")) head.set(s, 1);
    return { item, words, head, len: toks.filter((w) => !/^\d/.test(w)).length };
  });
  const vocab = [...df.keys()].filter((w) => w[0] !== "~" && w[0] !== "^").sort();
  return { docs, df, n: items.length, vocab };
}

function expandConcepts(q) {
  const nq = " " + norm(q) + " ";
  const extra = [];
  for (const c of CONCEPTS) if (c.when.some((w) => nq.includes(" " + norm(w) + " ") || nq.includes(" " + norm(w)))) extra.push(...c.add.map(norm));
  return extra;
}

// מחזיר פריטים מדורגים. popularity(item) שובר שוויון (מוצר שנמכר ביותר רשתות קודם)
export function search(index, query, popularity = () => 0, limit = 200) {
  const { docs, df, n, vocab } = index;
  const idf = (w) => Math.log(1 + n / (1 + (df.get(w) || 0)));
  const raw = tokenize(query).filter((w) => !STOP.has(w));
  if (!raw.length) return [];
  // התאמה לתחילת מילה (בזמן הקלדה: "סימילא" → "סימילאק"): כל מילות האוצר שמתחילות כך, מראש
  const prefixSet = (w) => {
    if (/^\d/.test(w) || w.length < 3) return null;
    let lo = 0, hi = vocab.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (vocab[m] < w) lo = m + 1; else hi = m; }
    const set = new Set();
    for (let i = lo; i < vocab.length && vocab[i].startsWith(w) && set.size < 3000; i++) set.add(vocab[i]);
    return set.size ? set : null;
  };
  // כל מילה בשאילתה = קבוצת חלופות (עם/בלי תחילית, שלד, תחילת מילה)
  const terms = raw.map((w) => ({ w, alts: stems(w), sk: stems(w).filter(skelOk).map((s) => "~" + skel(s)), pre: prefixSet(w) }));
  const known = terms.filter((t) => t.alts.some((a) => df.has(a)) || t.sk.some((s) => df.has(s)) || t.pre);
  if (!known.length) return [];
  const concepts = expandConcepts(query);
  // מילה נדירה (מותג, שם מוצר) שווה הרבה יותר ממילה נפוצה ("מזון", "על", "גרם")
  const weight = (t) => idf(t.alts.find((a) => df.has(a)) || t.alts[0]) ** 2;
  const totalW = known.reduce((s, t) => s + weight(t), 0) || 1;
  const rareDf = Math.max(50, n * 0.0003);
  const rare = known.length < 4 ? [] : known.filter((t) => !/^\d/.test(t.w) && t.alts.some((a) => df.get(a) <= rareDf));
  const out = [];
  for (const d of docs) {
    let score = 0, hits = 0, headHits = 0;
    for (const t of known) {
      let m = 0;
      if (t.alts.some((a) => d.words.has(a))) { m = 1; headHits += Math.max(0, ...t.alts.map((a) => d.head.get(a) || 0)); }
      if (!m && t.pre) { for (const x of d.words) if (t.pre.has(x)) { m = 0.9; break; } }
      if (!m && t.sk.some((s) => d.words.has(s))) m = 0.75;
      // התאמות בשמות החלופיים בלבד
      if (!m && t.alts.some((a) => d.words.has("^" + a))) m = 0.55;
      if (!m && t.sk.some((s) => d.words.has("^" + s))) m = 0.45;
      if (m) { score += m * weight(t); hits++; }
    }
    let bonus = 0;
    for (const c of concepts) if (d.words.has(c) || d.words.has("^" + c)) { bonus = 0.35; break; }
    const rel = score / totalW + bonus;
    // שאילתה קצרה: כל המילים חייבות להופיע. שאילתה ארוכה (משפט חופשי): מספיק חלק מהמילים החשובות
    const need = known.length <= 2 ? known.length : Math.ceil(known.length * 0.4);
    if ((hits >= need && rel >= (known.length <= 2 ? 0.6 : 0.35)) || (bonus && hits >= Math.min(1, known.length))) {
      // עדיפות לשם שמתחיל במילים שחיפשו, לשם קצר וממוקד, ולמוצר נפוץ
      const fit = (known.length <= 3 ? (known.length <= 2 ? 0.3 : 0.15) * (headHits / known.length) : 0) + 0.1 * Math.min(1, hits / Math.max(1, d.len));
      // במשפט ארוך: מילים נדירות (בדרך כלל מותג, למשל "סימילאק") צריכות להופיע, אחרת המוצר יורד
      let miss = 1;
      for (const t of rare) if (!t.alts.some((a) => d.words.has(a) || d.words.has("^" + a))) miss *= 0.8;
      out.push({ item: d.item, rel: rel * miss + fit, pop: popularity(d.item) });
    }
  }
  const maxPop = out.reduce((m, x) => Math.max(m, x.pop), 0) || 1;
  for (const x of out) x.rel += 0.35 * Math.sqrt(x.pop / maxPop);
  out.sort((a, b) => b.rel - a.rel || b.pop - a.pop);
  return out.slice(0, limit).map((x) => x.item);
}
