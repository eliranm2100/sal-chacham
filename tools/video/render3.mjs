// מצלם את film3.html פריים-פריים עם כרום ומחבר לסרטון. SHOTS="1.5,4" node render.mjs → תמונות בדיקה בלבד
import { spawn, execSync } from "node:child_process";
import { readFileSync, writeFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const D = dirname(fileURLToPath(import.meta.url)), FPS = +(process.env.FPS || 24);
const tl = JSON.parse(readFileSync(join(D, "timeline3.json"), "utf8"));
const srv = createServer((q, r) => { const f = q.url === "/" ? "film3.html" : q.url.slice(1); const p = f === "icon.png" ? join(D, "../../public/icon-512.png") : join(D, f); if (!/^(film3.html|icon.png|screens\/\w+\.jpg)$/.test(f)) { r.statusCode = 404; return r.end(); } r.setHeader("Content-Type", { html: "text/html; charset=utf-8", png: "image/png", jpg: "image/jpeg" }[f.split(".").pop()]); r.setHeader("Cache-Control", "max-age=9999"); r.end(readFileSync(p)); }).listen(8123, "127.0.0.1");
rmSync(join(D, "prof"), { recursive: true, force: true });
const CHROME = process.env.CHROME || (process.platform === "win32" ? "C:/Program Files/Google/Chrome/Application/chrome.exe" : execSync("find ~/workspace/tools/browsers -name chrome-headless-shell -type f | head -1").toString().trim());
const ch = spawn(CHROME, ["--headless=new", "--no-sandbox", "--disable-gpu", "--ignore-certificate-errors", "--remote-debugging-port=9333", "--user-data-dir=" + join(D, "prof"), "--hide-scrollbars", "--window-size=1080,1350", "--no-first-run", "about:blank"], { stdio: "ignore" });
let list; for (let i = 0; i < 60 && !list; i++) { await new Promise((r) => setTimeout(r, 300)); list = await fetch("http://127.0.0.1:9333/json").then((r) => r.json()).catch(() => null); }
const ws = new WebSocket(list.find((x) => x.type === "page").webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let n = 0; const wait = new Map(); ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { wait.get(m.id)(m); wait.delete(m.id); } };
const cmd = (method, params = {}) => new Promise((r) => { wait.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
const ev = async (x) => { const r = await cmd("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails.exception?.description)); return r.result.result.value; };
await cmd("Emulation.setDeviceMetricsOverride", { width: 1080, height: 1350, deviceScaleFactor: 1, mobile: false });
await cmd("Page.navigate", { url: "http://127.0.0.1:8123/" }); await new Promise((r) => setTimeout(r, 2500));
console.log("גופן:", await ev(`init(${JSON.stringify(tl)})`));
const shot = async (t) => { await ev(`seek(${t})`); return Buffer.from((await cmd("Page.captureScreenshot", { format: "jpeg", quality: 93 })).result.data, "base64"); };
if (process.env.SHOTS) { let i = 0; for (const t of process.env.SHOTS.split(",")) writeFileSync(join(D, `s${String(i++).padStart(2, "0")}.jpg`), await shot(+t)); }
else {
  // פריימים לדיסק ואז קידוד: צינור ישיר ל-ffmpeg נתקע בסביבה הזו
  const { mkdirSync } = await import("node:fs");
  rmSync(join(D, "frames"), { recursive: true, force: true }); mkdirSync(join(D, "frames"));
  const N = Math.floor(tl.total * FPS);
  for (let i = 0; i < N; i++) { writeFileSync(join(D, "frames", String(i).padStart(5, "0") + ".jpg"), await shot(i / FPS));
    if (i % 200 === 0) console.log(i, "/", N); }
  console.log("frames done", N);
  const ff = spawn("ffmpeg", ["-y", "-v", "error", "-framerate", String(FPS), "-i", "frames/%05d.jpg", "-i", "audio3.wav",
    "-c:v", "libx264", "-preset", "medium", "-crf", "22", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k",
    "-movflags", "+faststart", "-shortest", "video3.mp4"], { cwd: D, stdio: "inherit" });
  await new Promise((r) => ff.on("close", r));
}
await cmd("Browser.close"); ws.close(); ch.kill(); srv.close(); process.exit(0);
