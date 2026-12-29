// מה שהקבצים הסטטיים לא עושים לבד: סרטון בחלקים (Range), דף ראשי של תיקייה, ודף 404.
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const file = (path) => env.ASSETS.fetch(new Request(new URL(path, url), { method: req.method === "HEAD" ? "HEAD" : "GET" }));
    if (url.pathname === "/about.mp4") return ranged(req, await file("/about.mp4"));
    // תיקייה: "/ru/" ← "/ru/index.html"
    if (url.pathname.endsWith("/")) {
      const res = await file(`${url.pathname}index.html`);
      if (res.ok) return res;
    } else if (!/\.\w+$/.test(url.pathname) && (await file(`${url.pathname}/index.html`)).ok) {
      return Response.redirect(`${url.origin}${url.pathname}/${url.search}`, 301);
    }
    const nf = await file("/404.html");
    return new Response(nf.body, { status: 404, headers: nf.headers });
  },
};

async function ranged(req, res) {
  const h = new Headers(res.headers);
  h.set("accept-ranges", "bytes");
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") || "");
  if (!m || (!m[1] && !m[2]) || !res.ok || req.method === "HEAD") return new Response(res.body, { status: res.status, headers: h });
  const buf = await res.arrayBuffer(), size = buf.byteLength;
  const from = m[1] ? +m[1] : Math.max(0, size - +m[2]), to = m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1;
  if (from > to || from >= size) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
  h.set("content-range", `bytes ${from}-${to}/${size}`);
  h.delete("content-length");
  return new Response(buf.slice(from, to + 1), { status: 206, headers: h });
}
