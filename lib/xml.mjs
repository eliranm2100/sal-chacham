// פרסר XML קליל לקבצי השקיפות: הקבצים שטוחים, אז מספיק לחלץ בלוקים ותגיות עלה.
import zlib from "node:zlib";

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const unescapeOnce = (s) => !s.includes("&") && !s.includes("<!") ? s.trim() :
  s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
   .replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) =>
     e[0] === "#" ? String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e.toLowerCase()] ?? m)
   .trim();

// בחלק מהקבצים הקידוד כפול (&amp;#039;), ולכן מפענחים עוד פעם אם נשאר קוד
export const unescape = (s) => { const t = unescapeOnce(s); return /&(#x?[0-9a-f]+|amp|lt|gt|quot|apos);/i.test(t) ? unescapeOnce(t) : t; };

// כל תגיות העלה בבלוק → אובייקט עם מפתחות באותיות קטנות (הרשתות לא עקביות ב-StoreID/StoreId וכו')
export function leaves(block) {
  const o = {};
  for (const m of block.matchAll(/<([A-Za-z_][\w.-]*)(?:\s[^>]*)?>([^<]*(?:<!\[CDATA\[[\s\S]*?\]\]>[^<]*)?)<\/\1>/g)) {
    const k = m[1].toLowerCase();
    if (!(k in o)) o[k] = unescape(m[2]);
  }
  return o;
}

// מחזיר את כל הבלוקים של תגית מסוימת (לא תלוי רישיות)
export function* blocks(xml, tag) {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "gi");
  for (const m of xml.matchAll(re)) yield m[1];
}

// גרסה מהירה: מחלצת רק את התגיות המבוקשות מכל בלוק בעזרת indexOf (פי כמה מהיר מ-regex).
// אם התגית לא נמצאה כפי שנכתבה, נופלים ל-leaves (לרשתות עם רישיות שונה).
export function* fastBlocks(xml, tag, fields) {
  const open = `<${tag}>`, close = `</${tag}>`;
  let i = xml.indexOf(open);
  if (i < 0) { for (const b of blocks(xml, tag)) yield leaves(b); return; }
  while (i >= 0) {
    const end = xml.indexOf(close, i);
    if (end < 0) break;
    const b = xml.slice(i + open.length, end);
    const o = {};
    let miss = false;
    for (const f of fields) {
      const a = b.indexOf(`<${f}>`);
      if (a < 0) { if (f === fields[0]) miss = true; continue; }
      const z = b.indexOf("</", a);
      o[f.toLowerCase()] = unescape(b.slice(a + f.length + 2, z));
    }
    yield miss ? leaves(b) : o;
    i = xml.indexOf(open, end);
  }
}

const MAX_DECOMPRESSED = 500 * 1024 * 1024;
const checkSize = (b) => { if (b.length > MAX_DECOMPRESSED) throw new Error(`קובץ שקיפות גדול מדי אחרי פירוק: ${b.length} בתים`); return b; };
export function decompress(buf) {
  if (buf[0] === 0x1f && buf[1] === 0x8b) return checkSize(zlib.gunzipSync(buf, { maxOutputLength: MAX_DECOMPRESSED }));
  if (buf[0] === 0x50 && buf[1] === 0x4b) return checkSize(unzipFirst(buf));
  return checkSize(buf);
}

// קבצים גדולים מפורקים לחתיכות קטנות בגבול של תגית סוגרת, כדי לא לתפוס הרבה זיכרון בבת אחת
export function* textChunks(buf, closeTag, size = 25e6) {
  const raw = decompress(buf);
  if (raw.length <= size) { yield decodeFile(raw); return; }
  const close = Buffer.from(closeTag);
  for (let start = 0; start < raw.length;) {
    let end = Math.min(raw.length, start + size);
    if (end < raw.length) { const i = raw.indexOf(close, end); end = i < 0 ? raw.length : i + close.length; }
    yield raw.subarray(start, end).toString("utf8");
    start = end;
  }
}

export function decodeFile(buf) {
  const b = decompress(buf);
  // UTF-16 LE (חלק מהרשתות)
  if (b[0] === 0xff && b[1] === 0xfe) return b.toString("utf16le").replace(/^﻿/, "");
  return b.toString("utf8").replace(/^﻿/, "");
}

// ZIP עם קובץ יחיד (חלק מהפורטלים שולחים zip במקום gz)
function unzipFirst(b) {
  const method = b.readUInt16LE(8), csize = b.readUInt32LE(18), nlen = b.readUInt16LE(26), xlen = b.readUInt16LE(28);
  const start = 30 + nlen + xlen;
  let data = b.subarray(start, csize ? start + csize : undefined);
  return method === 8 ? zlib.inflateRawSync(data, { maxOutputLength: MAX_DECOMPRESSED }) : data;
}
