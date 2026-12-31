// צילומי מסך עדכניים מהאתר החי לסרטון: node screens.mjs
// נייד 390x800 ב-DSF 2 (780x1600), כמו הצילומים הקודמים. cmpT/dealsT גבוהים לגלילה בסרטון.
import { spawn, execSync } from "node:child_process";
import { writeFileSync, rmSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const D = dirname(fileURLToPath(import.meta.url));
const CHROME = process.env.CHROME || execSync("find ~/workspace/tools/browsers -name chrome-headless-shell -type f | head -1").toString().trim();
// בסביבה עם פרוקסי שדורש הזדהות כרום לא יודע להזדהות בעצמו: מעביר מקומי שמוסיף את ההזדהות
let proxyArg = [];
if (process.env.https_proxy) {
  const { default: net } = await import("node:net");
  const up = new URL(process.env.https_proxy);
  const auth = "Basic " + Buffer.from(decodeURIComponent(up.username) + ":" + decodeURIComponent(up.password)).toString("base64");
  net.createServer((client) => {
    let buf = Buffer.alloc(0);
    client.on("data", function onData(d) {
      buf = Buffer.concat([buf, d]);
      const end = buf.indexOf("\r\n\r\n"); if (end < 0) return;
      client.removeListener("data", onData);
      const head = buf.slice(0, end).toString(), rest = buf.slice(end + 4);
      const m = head.match(/^CONNECT ([^ ]+) HTTP/);
      const server = net.connect(+up.port, up.hostname, () => {
        if (m) server.write(`CONNECT ${m[1]} HTTP/1.1\r\nHost: ${m[1]}\r\nProxy-Authorization: ${auth}\r\n\r\n`);
        else { const lines = head.split("\r\n"); lines.splice(1, 0, `Proxy-Authorization: ${auth}`); server.write(lines.join("\r\n") + "\r\n\r\n"); if (rest.length) server.write(rest); }
      });
      if (m) { let b2 = Buffer.alloc(0); server.on("data", function onUp(d2) { b2 = Buffer.concat([b2, d2]); const e = b2.indexOf("\r\n\r\n"); if (e < 0) return;
        server.removeListener("data", onUp); client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
        const r = b2.slice(e + 4); if (r.length) client.write(r); if (rest.length) server.write(rest);
        client.pipe(server); server.pipe(client); }); }
      else { client.pipe(server); server.pipe(client); }
      server.on("error", () => client.destroy()); client.on("error", () => server.destroy());
    });
  }).listen(8888, "127.0.0.1");
  proxyArg = ["--proxy-server=http://127.0.0.1:8888"];
}
mkdirSync(join(D, "screens"), { recursive: true });
rmSync(join(D, "prof-screens"), { recursive: true, force: true });
const ch = spawn(CHROME, ["--no-sandbox", "--disable-gpu", "--ignore-certificate-errors", ...proxyArg, "--hide-scrollbars", "--remote-debugging-port=9334",
  "--user-data-dir=" + join(D, "prof-screens"), "--window-size=390,800", "--lang=he-IL", "about:blank"], { stdio: "ignore" });
let list; for (let i = 0; i < 60 && !list; i++) { await new Promise((r) => setTimeout(r, 300)); list = await fetch("http://127.0.0.1:9334/json").then((r) => r.json()).catch(() => null); }
const ws = new WebSocket(list.find((x) => x.type === "page").webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let n = 0; const wait = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); } };
const cmd = (method, params = {}) => new Promise((r) => { wait.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
const ev = async (x) => { const r = await cmd("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || "eval error"); return r.result?.result?.value; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(expr, what, ms = 30000) { const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await ev(`!!(${expr})`).catch(() => false)) return; await sleep(400); }
  throw new Error("timeout: " + what); }
async function shot(name, h = 800) {
  await cmd("Emulation.setDeviceMetricsOverride", { width: 390, height: h, deviceScaleFactor: 2, mobile: true });
  await sleep(700);
  const b = Buffer.from((await cmd("Page.captureScreenshot", { format: "jpeg", quality: 90 })).result.data, "base64");
  writeFileSync(join(D, "screens", name + ".jpg"), b); console.log(name, b.length);
  await cmd("Emulation.setDeviceMetricsOverride", { width: 390, height: 800, deviceScaleFactor: 2, mobile: true });
}
const go = async (hash) => { await ev(`location.hash=${JSON.stringify(hash)}`); await sleep(600); };

await cmd("Page.enable");
await cmd("Emulation.setDeviceMetricsOverride", { width: 390, height: 800, deviceScaleFactor: 2, mobile: true });
await cmd("Page.navigate", { url: "https://zolbasal.com/index.html#/" });
await waitFor(`document.querySelector('#q')`, "home load");
await ev(`localStorage.removeItem('loc2'); localStorage.removeItem('locAsked');
  localStorage.removeItem('basket'); localStorage.removeItem('shopDone')`);
await cmd("Page.reload"); await waitFor(`document.querySelector('#q')`, "home reload"); await sleep(2500);
await shot("home");

// בחירת עיר + רדיוס
await ev(`document.querySelector('#locBtn').click()`);
await waitFor(`document.querySelector('#locModal').open`, "loc modal"); await sleep(500);
await ev(`{const i=document.querySelector('#locInput'); i.value='הרצליה'; i.dispatchEvent(new Event('input',{bubbles:true}))}`);
await waitFor(`document.querySelector('#locSuggest').classList.contains('open') && document.querySelector('#locSuggest').children.length`, "city suggest");
await sleep(600); await shot("city");
await ev(`document.querySelector('#locSuggest').children[0].click()`);
await waitFor(`!document.querySelector('#locStep2').hidden && document.querySelectorAll('#locRadii .rad').length`, "radius step");
await ev(`document.querySelector('#locRadii .rad[data-r="20"]').click()`);
await sleep(800); await shot("radius");
await ev(`document.querySelector('#locOk').click()`); await sleep(1200);

// חיפוש + הוספה לסל
const TERMS = ["חלב 3%", "ביצים L", "לחם אחיד", "קוטג", "אורז", "ספגטי", "קפה נמס", "טחינה גולמית", "נייר טואלט", "שמן קנולה"];
for (let i = 0; i < TERMS.length; i++) {
  await go("#/s/" + encodeURIComponent(TERMS[i]));
  await waitFor(`document.querySelector('#rGrid [data-add]')`, "results " + TERMS[i]);
  await sleep(900);
  if (i === 0) await shot("search");
  await ev(`document.querySelector('#rGrid [data-add]').click()`);
  await sleep(500);
}
console.log("basket:", await ev(`JSON.parse(localStorage.getItem('basket')||'[]').map(b=>b.name).join(' | ')`));

// מגירת הסל
await go("#/"); await sleep(1500);
await ev(`document.querySelector('#navCart').click()`); await sleep(1000);
await shot("drawer");
await ev(`document.querySelector('#drawerClose').click()`); await sleep(500);

// השוואת הסל (גבוה, לגלילה)
await go("#/basket");
await waitFor(`document.body.innerText.includes('הסניף הכי') || document.querySelector('.podium')`, "compare", 60000);
await sleep(2500); await shot("cmpT", 2000); await shot("cmp");

// מבצעים (גבוה)
await go("#/deals");
await waitFor(`document.querySelectorAll('.pcard').length>4`, "deals", 60000);
await sleep(2000); await shot("dealsT", 1800); await shot("deals");

// דף מוצר: טחינה, עם מעקב והיסטוריה
await go("#/p/7290000572819");
await waitFor(`document.body.innerText.includes('השוואה בין הרשתות')`, "product", 60000);
await sleep(2000); await shot("product");

// קבלה
await go("#/receipt"); await sleep(1500); await shot("receipt");

// רשימות + סל קבוע + כמה חסכתי: זורעים נתוני דוגמה מהסל שנבנה
await ev(`{const items=JSON.parse(localStorage.getItem('basket')||'[]');
  localStorage.setItem('lists', JSON.stringify([
    {name:'קנייה שבועית', items, saved:Date.now()-864e5*3, fixed:true},
    {name:'ארוחת שישי', items:items.slice(0,5), saved:Date.now()-864e5*9}]));
  const now=Date.now(), M=30*864e5;
  localStorage.setItem('savings', JSON.stringify([
    {t:now-5*M,chain:'אושר עד',store:'בני ברק',total:231.4,saved:38.2},
    {t:now-4*M,chain:'יוחננוף',store:'אור יהודה',total:244.9,saved:29.6},
    {t:now-3*M,chain:'אושר עד',store:'בני ברק',total:218.7,saved:44.1},
    {t:now-2*M,chain:'רמי לוי',store:'הרצליה',total:252.3,saved:31.8},
    {t:now-M,chain:'יוחננוף',store:'אור יהודה',total:239.5,saved:41.4},
    {t:now-2*864e5,chain:'אושר עד',store:'בני ברק',total:226.1,saved:47.9}]));}`);
await cmd("Page.reload"); await sleep(2500);
await go("#/lists"); await sleep(1200); await shot("lists");
await go("#/savings"); await sleep(1200); await shot("savings");
await go("#/shop"); await sleep(1200);
await ev(`[...document.querySelectorAll('.shop-item')].slice(0,3).forEach(el=>el.click())`); await sleep(700);
await shot("shop");

await cmd("Browser.close"); ws.close(); ch.kill(); process.exit(0);
