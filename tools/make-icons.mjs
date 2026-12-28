// מייצר את אייקון האפליקציה (סל קניות לבן על ריבוע ירוק מעוגל) כ-PNG, בלי ספריות.
// הרצה: node tools/make-icons.mjs  → public/icon-192.png, public/icon-512.png, public/icon-maskable.png
import { deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function png(w, h, rgba) {
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4); }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

// הצורה בקואורדינטות 0..1: מחזיר [r,g,b,a] לנקודה
function shade(x, y, { full }) {
  const inRound = (x, y, r) => { const dx = Math.max(r - x, 0, x - (1 - r)), dy = Math.max(r - y, 0, y - (1 - r)); return dx * dx + dy * dy <= r * r; };
  if (!full && !inRound(x, y, 0.22)) return [0, 0, 0, 0];
  // רקע: מעבר ירוק
  const t = (x + y) / 2;
  let c = [15 + (18 - 15) * t, 157 + (196 - 157) * t, 107 + (138 - 107) * t, 255];
  const s = full ? 0.78 : 1; // באייקון "maskable" הציור קטן יותר (אזור בטוח)
  const X = 0.5 + (x - 0.5) / s, Y = 0.5 + (y - 0.5) / s;
  const white = [255, 255, 255, 255];
  // ידית: קשת
  const hx = X - 0.5, hy = Y - 0.42, rr = Math.hypot(hx, hy);
  if (Y < 0.43 && rr > 0.17 && rr < 0.215) return white;
  // גוף הסל: טרפז
  if (Y > 0.44 && Y < 0.76) {
    const k = (Y - 0.44) / 0.32, half = 0.31 - 0.07 * k;
    if (Math.abs(X - 0.5) < half) {
      // חריצים
      const inner = Y > 0.5 && Y < 0.7 && Math.abs(X - 0.5) < half - 0.06;
      if (inner) for (const sx of [-0.12, 0, 0.12]) if (Math.abs(X - 0.5 - sx * (1 - 0.2 * k)) < 0.022) return c;
      return white;
    }
  }
  // שפת הסל
  if (Y > 0.4 && Y < 0.46 && Math.abs(X - 0.5) < 0.35) return white;
  return c;
}

function draw(size, opts) {
  const ss = 4, buf = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) {
      const p = shade((x + (i + 0.5) / ss) / size, (y + (j + 0.5) / ss) / size, opts);
      r += p[0] * p[3]; g += p[1] * p[3]; b += p[2] * p[3]; a += p[3];
    }
    const o = (y * size + x) * 4;
    buf[o] = a ? r / a : 0; buf[o + 1] = a ? g / a : 0; buf[o + 2] = a ? b / a : 0; buf[o + 3] = a / (ss * ss);
  }
  return png(size, size, buf);
}

writeFileSync(new URL("../public/icon-192.png", import.meta.url), draw(192, { full: false }));
writeFileSync(new URL("../public/icon-512.png", import.meta.url), draw(512, { full: false }));
writeFileSync(new URL("../public/icon-maskable.png", import.meta.url), draw(512, { full: true }));
writeFileSync(new URL("../public/apple-touch-icon.png", import.meta.url), draw(180, { full: true }));
console.log("icons ok");
