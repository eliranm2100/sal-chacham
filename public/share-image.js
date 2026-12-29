// תמונה מרובעת של מבצע, לשיתוף בוואטסאפ. מצוירת במכשיר (canvas), בלי שרת.
const W = 1080;
const nis = (n) => `${(+n).toFixed(2)} ₪`;

const loadPic = (src) => new Promise((ok) => {
  if (!src) return ok(null);
  const im = new Image(), t = setTimeout(() => ok(null), 2500);
  im.crossOrigin = "anonymous"; im.referrerPolicy = "no-referrer";
  im.onload = () => { clearTimeout(t); ok(im); };
  im.onerror = () => { clearTimeout(t); ok(null); };
  im.src = src;
});

function wrap(g, text, max, lines) {
  const out = []; let cur = "";
  for (const w of String(text).split(/\s+/)) {
    if (cur && g.measureText(`${cur} ${w}`).width > max) { out.push(cur); cur = w; } else cur = cur ? `${cur} ${w}` : w;
  }
  out.push(cur);
  if (out.length > lines) { out.length = lines; out[lines - 1] += "…"; }
  return out;
}

// d: { name, img, sale, reg, pct, chain, where, qty, until, note }
async function draw(d) {
  const [pic] = await Promise.all([loadPic(d.img), document.fonts?.load?.("800 60px Rubik", "שלום ₪12").catch(() => {})]);
  const c = document.createElement("canvas"); c.width = c.height = W;
  const g = c.getContext("2d");
  const font = (px, w = 500) => { g.font = `${w} ${px}px Rubik, Arial, sans-serif`; };
  const put = (t, y, px, w, color) => { font(px, w); g.fillStyle = color; while (g.measureText(t).width > 940 && px > 26) font(--px, w); g.fillText(t, W / 2, y); };
  g.direction = "rtl"; g.textAlign = "center"; g.textBaseline = "alphabetic";
  const bg = g.createLinearGradient(0, 0, W, W); bg.addColorStop(0, "#123b2c"); bg.addColorStop(1, "#0e7a52");
  g.fillStyle = bg; g.fillRect(0, 0, W, W);
  g.fillStyle = "#fff"; g.beginPath(); g.roundRect(40, 40, W - 80, 910, 48); g.fill();
  if (pic) {
    const k = Math.min(620 / pic.width, 360 / pic.height), w = pic.width * k, h = pic.height * k;
    g.drawImage(pic, (W - w) / 2, 75 + (360 - h) / 2, w, h);
  } else { font(220); g.fillStyle = "#000"; g.fillText("🛒", W / 2, 330); }
  g.fillStyle = "#e5383b"; g.beginPath(); g.arc(W - 160, 165, 92, 0, 7); g.fill();
  g.fillStyle = "#fff"; font(60, 800); g.direction = "ltr"; g.fillText(`-${Math.round(d.pct * 100)}%`, W - 160, 187); g.direction = "rtl";
  font(46, 700); g.fillStyle = "#14231d";
  const lines = wrap(g, d.name, 900, 2);
  lines.forEach((l, i) => g.fillText(l, W / 2, 505 + i * 56));
  const y = 505 + (lines.length - 1) * 56;
  put(nis(d.sale), y + 140, 130, 800, "#0e7a52");
  put(`במקום ${nis(d.reg)}${d.qty > 1 ? ` · ליחידה, בקניית ${d.qty}` : ""}`, y + 200, 38, 500, "#66756e");
  put(d.chain, y + 268, 50, 700, "#14231d");
  put([d.where, d.until ? `עד ${d.until}` : "", d.note].filter(Boolean).join(" · "), y + 318, 32, 500, "#66756e");
  put("זול בסל · השוואת מחירים בסופר", 1023, 42, 700, "#fff");
  return new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.9));
}

// מחזיר "shared" / "saved" (אין שיתוף קבצים במכשיר, למשל במחשב) / "" (המשתמש ביטל)
export async function shareDeal(d, url) {
  const file = new File([await draw(d)], "mivtza.jpg", { type: "image/jpeg" });
  const text = `🔥 ${d.name}\n${nis(d.sale)} במקום ${nis(d.reg)} ב${d.chain}\n${url}`;
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], text }); return "shared"; } catch (e) { if (e?.name === "AbortError") return ""; }
  }
  const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return "saved";
}
