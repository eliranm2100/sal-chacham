// מצלם את film.html פריים-פריים עם כרום ומחבר לסרטון. SHOTS="1.5,4" node render.mjs → תמונות בדיקה בלבד
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const D = dirname(fileURLToPath(import.meta.url)), FPS = 25;
const tl = JSON.parse(readFileSync(join(D, "timeline.json"), "utf8"));
const srv = createServer((q, r) => { const f = q.url === "/" ? "film.html" : "icon-512.png"; r.setHeader("Content-Type", f.endsWith("html") ? "text/html; charset=utf-8" : "image/png"); r.end(readFileSync(f.endsWith("html") ? join(D, f) : join(D, "../../public", f))); }).listen(8123, "127.0.0.1");
const ch = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", "--remote-debugging-port=9333", "--user-data-dir=" + join(D, "prof"), "--hide-scrollbars", "--window-size=1080,1080", "--no-first-run", "about:blank"], { stdio: "ignore" });
let list; for (let i = 0; i < 60 && !list; i++) { await new Promise((r) => setTimeout(r, 300)); list = await fetch("http://127.0.0.1:9333/json").then((r) => r.json()).catch(() => null); }
const ws = new WebSocket(list.find((x) => x.type === "page").webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let n = 0; const wait = new Map(); ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { wait.get(m.id)(m); wait.delete(m.id); } };
const cmd = (method, params = {}) => new Promise((r) => { wait.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
const ev = async (x) => { const r = await cmd("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails.exception?.description)); return r.result.result.value; };
await cmd("Emulation.setDeviceMetricsOverride", { width: 1080, height: 1080, deviceScaleFactor: 1, mobile: false });
await cmd("Page.navigate", { url: "http://127.0.0.1:8123/" }); await new Promise((r) => setTimeout(r, 2500));
console.log("גופן:", await ev(`init(${JSON.stringify(tl)})`));
const shot = async (t) => { await ev(`seek(${t})`); return Buffer.from((await cmd("Page.captureScreenshot", { format: "jpeg", quality: 93 })).result.data, "base64"); };
if (process.env.SHOTS) { let i = 0; for (const t of process.env.SHOTS.split(",")) writeFileSync(join(D, `s${String(i++).padStart(2, "0")}.jpg`), await shot(+t)); }
else {
  const ff = spawn("ffmpeg", ["-y", "-v", "error", "-f", "image2pipe", "-c:v", "mjpeg", "-r", String(FPS), "-i", "-", "-i", "audio.wav", "-c:v", "libx264", "-preset", "slow", "-crf", "24", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "112k", "-movflags", "+faststart", "-shortest", "video.mp4"], { cwd: D, stdio: ["pipe", "inherit", "inherit"] });
  const N = Math.floor(tl.total * FPS);
  for (let i = 0; i < N; i++) { const b = await shot(i / FPS); if (!ff.stdin.write(b)) await new Promise((r) => ff.stdin.once("drain", r)); if (i % 300 === 0) console.log(i, "/", N); }
  ff.stdin.end(); await new Promise((r) => ff.on("close", r));
}
ws.close(); ch.kill(); srv.close(); process.exit(0);
