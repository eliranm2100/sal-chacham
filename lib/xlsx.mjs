// קורא XLSX מינימלי (בלי ספריות): XLSX הוא ZIP של קבצי XML. מחזיר את הגיליון הראשון כמערך של שורות.
import { inflateRawSync } from "node:zlib";
import { unescape } from "./xml.mjs";

function unzip(buf) {
  const files = {};
  // סוף הארכיון: רשומת End Of Central Directory
  let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error("not a zip file");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30), commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(start, start + size);
    files[name] = method === 8 ? inflateRawSync(data) : data;
    p += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

const colIndex = (ref) => { let n = 0; for (const c of ref.replace(/\d+/g, "")) n = n * 26 + c.charCodeAt(0) - 64; return n - 1; };

export function readXlsx(buf) {
  const files = unzip(buf);
  const shared = [];
  const ss = files["xl/sharedStrings.xml"]?.toString("utf8") || "";
  for (const si of ss.matchAll(/<si>([\s\S]*?)<\/si>/g)) shared.push(unescape([...si[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join("")));
  const sheetName = Object.keys(files).filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort()[0];
  const xml = files[sheetName].toString("utf8");
  const rows = [];
  for (const r of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const row = [];
    for (const c of r[1].matchAll(/<c r="([A-Z]+\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const [, ref, attrs, inner = ""] = c;
      const v = inner.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      const t = attrs.match(/t="(\w+)"/)?.[1];
      let val = v ?? "";
      if (t === "s") val = shared[+v] ?? "";
      else if (t === "inlineStr") val = unescape([...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(""));
      else if (v != null && v !== "" && !isNaN(+v)) val = +v;
      else val = unescape(String(val));
      row[colIndex(ref)] = val;
    }
    rows.push(row);
  }
  return rows;
}
