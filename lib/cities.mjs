// נרמול שמות ערים: חלק מהרשתות שולחות סמל יישוב של הלמ"ס וחלק שם חופשי.
// רשימת היישובים הרשמית: data.gov.il
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const FILE = join(fileURLToPath(new URL("..", import.meta.url)), "data", "settlements.json");
const URL_GOV = "https://data.gov.il/api/3/action/datastore_search?resource_id=5c78e9fa-c2e2-4771-93ff-7f400a12f7ba&limit=5000";

const key = (s) => String(s || "")
  .replace(/קרית/g, "קריית").replace(/תקוה/g, "תקווה").replace(/[-–־'"`״׳()\s.]/g, "");

const ALIASES = { "תא": "תל אביב - יפו", "תלאביב": "תל אביב - יפו", "תלאביביפו": "תל אביב - יפו", "תלאביביפה": "תל אביב - יפו", "יפו": "תל אביב - יפו", "ראשלצ": "ראשון לציון", "פת": "פתח תקווה", "בש": "באר שבע", "נתניה": "נתניה", "טבעון": "קרית טבעון", "טירתהכרמל": "טירת כרמל", "יקנעם": "יקנעם עילית", "מודיעין": "מודיעין-מכבים-רעות", "עפולהעילית": "עפולה", "תלאביתיפה": "תל אביב - יפו", "מיתרים": "מיתר", "נהרייה": "נהריה", "קסטינה": "באר טוביה", "אזורתעשייהעדהלום": "אשדוד" };

// שם מקום (שכונה, קיצור, כתיב אחר) שמופיע בשם הסניף ← היישוב
const PLACE = {
  "תל אביב - יפו": ["ת א", "יפו", "יד אליהו", "אפקה"], "חיפה": ["קרית חיים", "קרית אליעזר", "חורב", "חוצות המפרץ"], "ירושלים": ["גבעת רם"], "נתניה": ["פולג"],
  "קרית מוצקין": ["מוצקין"], "סח'נין": ["סכנין"], "כפר קאסם": ["קאסם"], "דייר חנא": ["דיר חנא"], "קרית עקרון": ["עקרון", "בילו"], "מעלה אדומים": ["מישור אדומים"],
  "פרדס חנה-כרכור": ["פרדס חנה", "כרכור"], "רמת גן": ["רמת אפעל"], "מודיעין עילית": ["קרית ספר", "ק ספר", "ברכפלד"], "נוף הגליל": ["הר יונה"], "עמנואל": ["עימנואל"], "יהוד-מונוסון": ["יהוד"],
  "קרית יערים": ["טלזסטון"], "ראשון לציון": ["ראשל צ"], "מעלות-תרשיחא": ["מעלות"], "קדימה-צורן": ["קדימה"], "טירת כרמל": ["טירת הכרמל"], "קרית גת": ["כרמי גת"],
  "בנימינה-גבעת עדה": ["גבעת עדה"], "כוכב יאיר-צור יגאל": ["צור יגאל"],
};
// סניפים שהרשת פרסמה עם עיר שגויה: [שם הסניף, העיר הנכונה]
const WRONG = [[/יצהר\*/, ""], [/^סופר יודה רמת השרון/, "רמת השרון"], [/קניון גבעתיים/, "גבעתיים"], [/^רחובות מדר 27/, "רחובות"], [/^וולט מרקט \| אשקלון/, "אשקלון"], [/^וולט מרקט \| נס ציונה/, "נס ציונה"], [/^וולט מרקט \| נתניה/, "נתניה"]];
const WORD_ALIASES = { "תל אביב": "תל אביב - יפו", "מודיעין": "מודיעין-מכבים-רעות", "יוקנעם": "יקנעם עילית", "יקנעם": "יקנעם עילית", "נצרת עילית": "נוף הגליל", "ראשלצ": "ראשון לציון", "פתח תקווה": "פתח תקווה" };
let byCode = null, byKey = null, longest = [];

// מוצא שם יישוב שמופיע בתוך טקסט חופשי (שם סניף/כתובת), הארוך ביותר קודם
const words = (s) => " " + String(s || "").replace(/קרית/g, "קריית").replace(/תקוה/g, "תקווה")
  .replace(/[-–־'"`״׳().,|/*]/g, " ").replace(/\s+/g, " ").trim() + " ";
function fromText(text) {
  const t = words(text);
  if (t.trim() === "") return "";
  for (const [w, name] of longest) if (t.includes(w)) return name;
  return "";
}

export async function loadCities() {
  let rows;
  try { rows = JSON.parse(await readFile(FILE, "utf8")); } catch {
    const j = await (await fetch(URL_GOV)).json();
    rows = j.result.records.map((r) => ({ code: String(parseInt(r["סמל_ישוב"], 10)), name: r["שם_ישוב"].trim().replace(/\s+/g, " ") }));
    await writeFile(FILE, JSON.stringify(rows));
  }
  byCode = new Map(rows.map((r) => [r.code, r.name]));
  byKey = new Map(rows.map((r) => [key(r.name), r.name]));
  for (const [k, v] of Object.entries(ALIASES)) byKey.set(k, v);
  // התאמה לפי מילים שלמות בלבד ("גבעת רם" לא יתפרש כ"גבע")
  const names = new Map(rows.map((r) => [words(r.name), r.name]));
  for (const [alias, name] of Object.entries(WORD_ALIASES)) names.set(words(alias), name);
  for (const [name, list] of Object.entries(PLACE)) for (const p of list) names.set(words(p), name);
  longest = [...names].filter(([w]) => w.trim().length >= 3).sort((a, b) => b[0].length - a[0].length);
}

export function cityName(raw, address = "", storeName = "") {
  const fix = WRONG.find(([re]) => re.test(String(storeName).trim()));
  if (fix) return fix[1];
  const s = String(raw || "").trim();
  if (/^\d+$/.test(s)) { const n = byCode.get(String(parseInt(s, 10))); if (n) return n; }
  if (s && !/^\d+$/.test(s)) return byKey.get(key(s)) || s.replace(/\s+/g, " ");
  // אין עיר: מנסים מהחלק האחרון של הכתובת
  const tail = String(address).split(",").pop();
  // שמות רחובות הם לרוב שמות ערים (רח' תל אביב בחיפה), לכן מחפשים רק בשם הסניף
  return byKey.get(key(tail)) || fromText(storeName);
}
