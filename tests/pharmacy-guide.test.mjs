import { test } from "node:test";
import assert from "node:assert/strict";
import { isPharmProduct } from "../lib/guides.mjs";
import { categoryOf } from "../lib/names.mjs";

// המדריך "פארם בזול" הציג דוגמאות לא-פארם כי הסתמך רק על קטגוריה 3,
// שנתפסה על המילה הגנרית "ספריי" (גם בתוך "ספרייט"). אלה המקרים שנמצאו חי.
const NOT_PHARM = [
  "ספרייט LIME שישיות 1.5 ליטר פיקדון",
  "הגרטי ספריי להברקת כלי כסף",
  "אושן ספריי חמוציות 1 ליטר",
  "מרכך כביסה בדין",
  "סבון כלים פיירי",
  "קרם קרמל",
  "ספריי לניקוי תנור",
  "משקה אנרגיה",
  "טבליות שוקולד",
];
const PHARM = [
  "שמפו הד אנד שולדרס 400 מל",
  "מרכך לשיער פנטן",
  "משחת שיניים קולגייט",
  "מברשת שיניים אורל בי",
  "מי פה ליסטרין",
  "דאודורנט רקסונה ספריי",
  "סבון דאב",
  "תחליב רחצה ניוואה",
  "קרם פנים ניוואה",
  "קרם הגנה SPF50",
  "סכיני גילוח ג'ילט",
  "בושם או דה טואלט",
  "תחבושות קוטקס",
  "פלסטרים",
  "חלב גוף ניוואה 400 מל",
];

test("isPharmProduct: משקאות, מזון וניקיון בית לא נכנסים למדריך הפארם", () => {
  for (const name of NOT_PHARM) assert.equal(isPharmProduct(name), false, name);
});

test("isPharmProduct: מוצרי טיפוח ופארם אמיתיים כן נכנסים", () => {
  for (const name of PHARM) assert.equal(isPharmProduct(name), true, name);
});

test("categoryOf: ספרייט הוא משקה וספריי כלי כסף הוא ניקיון, לא טיפוח", () => {
  assert.equal(categoryOf("ספרייט LIME שישיות 1.5 ליטר פיקדון"), 6);
  assert.equal(categoryOf("הגרטי ספריי להברקת כלי כסף"), 2);
  assert.equal(categoryOf("שמפו הד אנד שולדרס"), 3);
});
