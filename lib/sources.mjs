// רשימת הרשתות ופורטלי הפרסום, לפי האתר הרשמי של הרשות להגנת הצרכן:
// https://www.gov.il/he/pages/cpfta_prices_regulations
// פרטי הכניסה לפורטל publishedprices מפורסמים שם בפומבי, כנדרש בחוק.

const bina = (name, host) => ({ name, type: "bina", base: `https://${host}.binaprojects.com` });
const pp = (name, username, password = "") => ({ name, type: "publishedprices", username, password });
// israelOnly: פורטלים שחוסמים גישה מחוץ לישראל (השרתים של גיטהאב). נשאבים מהמחשב הביתי (local-helper)
const laib = (name, slug) => ({ name, type: "laib", slug, israelOnly: true });

// שמות רשתות ששונו: ההיסטוריה שנשמרה לפי השם הישן עוברת לשם החדש (lib/history.mjs)
export const RENAMED = { "דור אלון": "דור אלון / AM:PM" };

export const SOURCES = [
  { name: "שופרסל", type: "shufersal" },
  pp("רמי לוי", "RamiLevi"),
  pp("יוחננוף", "yohananof"),
  pp("אושר עד", "osherad"),
  pp("טיב טעם", "TivTaam"),
  pp("קשת טעמים", "Keshet"),
  // דור אלון מפעילה גם את סניפי AM:PM (רוב הסניפים שלה בקבצים)
  pp("דור אלון / AM:PM", "doralon"),
  pp("סטופ מרקט", "Stop_Market", "^KQ7Ir8"),
  pp("פוליצר", "politzer"),
  pp("סאלח דבאח", "SalachD", "12345"),
  pp("יילו (פז)", "Paz", "lfpQ5@b"),
  pp("פז - יודה", "yuda_ho", "QBC49ut"),
  pp("פרשמרקט", "freshmarket", "0nhzR8e"),
  laib("ויקטורי", "victory"),
  laib("מחסני השוק", "mshuk"),
  laib("ח. כהן", "hcohen"),
  { name: "קרפור", type: "carrefour", base: "https://prices.carrefour.co.il", israelOnly: true },
  bina("קינג סטור", "kingstore"),
  bina("מעיין אלפיים", "maayan2000"),
  bina("גוד פארם", "goodpharm"),
  bina("זול ובגדול", "zolvebegadol"),
  bina("סופר ספיר", "supersapir"),
  bina("סיטי מרקט", "citymarketkiryatgat"),
  bina("עוף והודו ברקת", "superbareket"),
  bina("משנת יוסף", "ktshivuk"),
  bina("שוק העיר", "shuk-hayir"),
  bina("שפע ברכת השם", "shefabirkathashem"),
  { name: "וולט מרקט", type: "wolt" },
  { name: "סופר פארם", type: "paged", portal: "superpharm", israelOnly: true },
  { name: "חצי חינם", type: "paged", portal: "hazihinam", israelOnly: true },
  { name: "נתיב החסד / ברכל", type: "paged", portal: "netivhesed", israelOnly: true },
  { name: "סיטי מרקט (ראשי)", type: "paged", portal: "citymarket" },
];
