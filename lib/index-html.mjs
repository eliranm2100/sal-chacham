// מכין את index.html לפרסום: גרסה לכל קובץ קוד (כדי שלא תרוץ גרסה ישנה מהמטמון),
// טעינה מוקדמת של כל הקוד במקביל, ודף הבית מוכן בתוך ה-HTML כדי שיוצג מיד
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { homeHTML, homeMoreHTML } from "../public/home.js";
import { ADS } from "../public/legal.js";

const versioned = (src, V) => src.replace(/from "\.\/([\w-]+\.js)"/g, (m, f) => `from "./${f}?v=${V}"`);

export function stampCode(OUT, V) {
  for (const f of ["app.js", "search-worker.js"]) {
    const p = join(OUT, f);
    writeFileSync(p, versioned(readFileSync(p, "utf8"), V).replace("\"search-worker.js\";", `"search-worker.js?v=${V}";`));
  }
}

export function finishIndex(OUT, V) {
  const mods = [...readFileSync(join(OUT, "app.js"), "utf8").matchAll(/^import .* from "\.\/([^"]+)"/gm)].map((m) => m[1]);
  let home = {};
  try { home = JSON.parse(readFileSync(join(OUT, "data", "home.json"), "utf8")); } catch {}
  const p = join(OUT, "index.html");
  writeFileSync(p, readFileSync(p, "utf8")
    .replace('<script src="app.js"', `<script>window.SAL_STATIC = true</script>
  <script src="app.js?v=${V}"`)
    .replace('href="styles.css"', `href="styles.css?v=${V}"`)
    .replace("</head>", `${[`app.js?v=${V}`, ...mods].map((f) => `  <link rel="modulepreload" href="${f}">
`).join("")}${ADS.client ? `  <meta name="google-adsense-account" content="${ADS.client}">
` : ""}</head>`)
    .replace('<main id="app" tabindex="-1"></main>', () => `<main id="app" tabindex="-1" data-pre>${homeHTML(homeMoreHTML(home).trim())}</main>`));
}
