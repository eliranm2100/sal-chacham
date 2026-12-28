// מיקום של כל יישוב, מקובץ היישובים הרשמי של הלמ"ס (data.gov.il), כדי לחשב מרחק בין ערים ("עד 10 ק"מ ממני").
// הקואורדינטות ברשת ישראל (ITM) במטרים, כך שמרחק = פיתגורס פשוט.
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { readXlsx } from "./xlsx.mjs";

const FILE = join(fileURLToPath(new URL("..", import.meta.url)), "data", "geo.json");
const URL_CBS = "https://data.gov.il/dataset/d9b1e04c-426f-4e32-ba40-a1ad9d8748a7/resource/d47a54ff-87f0-44b3-b33a-f284c0c38e5a/download/bycode2023.xlsx";
const UA = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130 Safari/537.36", Accept: "*/*" };

// מחזיר { סמל יישוב: [מזרח, צפון] } בקילומטרים
export async function loadGeo() {
  try { return JSON.parse(await readFile(FILE, "utf8")); } catch {}
  try {
    const r = await fetch(URL_CBS, { headers: UA });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const rows = readXlsx(Buffer.from(await r.arrayBuffer()));
    const head = rows[0], iCode = head.indexOf("סמל יישוב"), iXY = head.indexOf("קואורדינטות");
    const out = {};
    for (const row of rows.slice(1)) {
      // 12 ספרות: 6 של מזרח + 6 של צפון (ITM, מטרים)
      const xy = String(row[iXY] || "");
      if (!/^\d{12}$/.test(xy)) continue;
      out[String(row[iCode])] = [+(+xy.slice(0, 6) / 1000).toFixed(2), +(+xy.slice(6) / 1000).toFixed(2)];
    }
    await writeFile(FILE, JSON.stringify(out));
    return out;
  } catch (e) {
    console.warn("לא נטענו מיקומי יישובים:", e.message);
    return {};
  }
}
