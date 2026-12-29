// מכין את קובצי השפות לאתר מתוך tools/i18n.txt ו-tools/i18n-words.txt. רץ גם בכל בנייה (build-static.mjs).
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { core } from "../public/i18n.js";
export const LANGS = ["en", "ru", "fr", "ar"];
const read = (f) => readFileSync(new URL(f, import.meta.url), "utf8").split(/\r?\n/).filter((l) => l && !l.startsWith("#")).map((l) => {
  const c = l.split("|").map((x) => x.trim());
  if (c.length !== 5 || c.some((x) => !x)) throw new Error(`שורה לא תקינה ב-${f}: ${l}`);
  return c;
});
const rows = read("./i18n.txt"), words = read("./i18n-words.txt");
const holes = (s) => s.split("{}").length;
for (const r of rows) for (const x of r) if (holes(x) !== holes(r[0])) throw new Error(`מספר שונה של {}: ${r.join("|")}`);
export const dictOf = (l) => rows.map((r) => [core(r[0]), r[1 + LANGS.indexOf(l)].replace(/\.$/, "")]);
const out = new URL("../public/i18n/", import.meta.url);
mkdirSync(out, { recursive: true });
for (const l of LANGS) writeFileSync(new URL(`${l}.json`, out), JSON.stringify(dictOf(l)));
writeFileSync(new URL("words.json", out), JSON.stringify(Object.fromEntries(LANGS.map((l, i) => [l, words.flatMap((r) => r[1 + i].split(",").map((w) => [w.trim(), r[0]]))]))));
