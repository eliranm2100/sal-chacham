import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { promoEnd, saleUntil, bestSale } from "../lib/sales.mjs";

// 2027-01-02: בעמוד מבצעי שופרסל הופיעו שני מבצעי וניש "עד 28/12" שנראו פגים,
// והכותרת אמרה "60 מבצעים" מעל 40 כרטיסים. אלה בדיקות הרגרסיה לשני הממצאים.
const TODAY = "2027-01-02";

test("promoEnd: מנרמל את פורמטי התאריך של הרשתות ל-YYYY-MM-DD", () => {
  assert.equal(promoEnd("2027-01-04"), "2027-01-04");
  assert.equal(promoEnd("2027-01-04 23:59:59"), "2027-01-04");
  assert.equal(promoEnd("2027-01-04T23:59:59"), "2027-01-04");
  assert.equal(promoEnd("04/01/2027"), "2027-01-04");
  assert.equal(promoEnd("4-1-2027"), "2027-01-04");
  assert.equal(promoEnd("04.01.27"), "2027-01-04");
  assert.equal(promoEnd("2027/01/04"), "2027-01-04");
  assert.equal(promoEnd(""), "");
  assert.equal(promoEnd(null), "");
  assert.equal(promoEnd("לא תאריך"), "");
  assert.equal(promoEnd("2027-13-40"), "");
  assert.equal(promoEnd("31/02/2027"), "");
});

test("saleUntil: מבצע שפג מסונן בכל פורמט, מבצע בלי תאריך לא נשבר", () => {
  assert.equal(saleUntil("2026-12-28", TODAY), null);
  assert.equal(saleUntil("28/12/2026", TODAY), null);
  assert.equal(saleUntil("28-12-2026 23:59", TODAY), null);
  assert.equal(saleUntil(TODAY, TODAY), TODAY); // מסתיים היום = עדיין תקף היום
  assert.equal(saleUntil("2027-01-04", TODAY), "2027-01-04");
  assert.equal(saleUntil("", TODAY), "");
  assert.equal(saleUntil(undefined, TODAY), "");
  assert.equal(saleUntil("זבל", TODAY), "");
});

test("saleUntil: תאריך סיום רחוק מדי (טעות שנה) לא מוצג כ'עד DD/MM' מטעה", () => {
  // מקרה וניש/שופרסל: סיום 28/12/2027 הוצג "עד 28/12" ונראה פג לפני 5 ימים
  assert.equal(saleUntil("2027-12-28", TODAY), "");
  assert.equal(saleUntil("2099-12-31", TODAY), "");
  assert.equal(saleUntil("2027-04-30", TODAY), "2027-04-30"); // כ-4 חודשים: עדיין מוצג
});

const inDays = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const dmy = (iso) => iso.split("-").reverse().join("/");

test("bestSale: מבצע שפג לא נבחר, גם לא כשהוא הזול ביותר", () => {
  const promos = [
    { description: "מבצע פג", min_qty: 1, discounted_price: 5, ends: dmy(inDays(-5)), club: 0 },
    { description: "מבצע תקף", min_qty: 1, discounted_price: 8, ends: inDays(8), club: 0 },
  ];
  const sale = bestSale(10, promos);
  assert.equal(sale.price, 8);
  assert.equal(sale.until, inDays(8));
  assert.match(sale.desc, new RegExp("בתוקף עד " + dmy(inDays(8)).replaceAll("/", "\\/")));
});

test("bestSale: רק מבצע פג = אין מבצע; מבצע בלי תאריך סיום נשאר", () => {
  assert.equal(bestSale(10, [{ description: "פג", min_qty: 1, discounted_price: 5, ends: "2020-01-01", club: 0 }]), null);
  const noDate = bestSale(10, [{ description: "בלי תאריך", min_qty: 1, discounted_price: 5, ends: "", club: 0 }]);
  assert.equal(noDate.price, 5);
  assert.equal(noDate.until, "");
  assert.doesNotMatch(noDate.desc, /בתוקף עד/);
});

test("bestSale: תאריך סיום רחוק מדי נשאר מבצע פעיל אבל בלי תאריך מוצג", () => {
  const sale = bestSale(19.9, [{ description: "וניש", min_qty: 2, discounted_price: 11, ends: inDays(360), club: 0 }]);
  assert.equal(sale.price, 11);
  assert.equal(sale.until, "");
});

test("עמוד מבצעי רשת: אין תקרת כרטיסים שסותרת את המספר בכותרת וב-FAQ", () => {
  const src = readFileSync(new URL("../lib/seo-pages.mjs", import.meta.url), "utf8");
  const start = src.indexOf("דף מבצעים לכל רשת כשירה");
  const end = src.indexOf("סלים: סל בסיסי", start);
  assert.ok(start > 0 && end > start, "קטע עמוד הרשת נמצא");
  const section = src.slice(start, end);
  // הכותרת/FAQ/גוף משתמשים ב-x.deals.length, אז כל המבצעים חייבים להיות כרטיסים:
  // בלי slice שחותך את הרשימה מתחת למספר המוצהר
  assert.doesNotMatch(section, /(open|club)\.slice\(0,/);
  assert.match(section, /open\.map\(\(d\) => dealCard\(d, 2\)\)/);
  assert.match(section, /club\.map\(\(d\) => dealCard\(d, 2\)\)/);
});
