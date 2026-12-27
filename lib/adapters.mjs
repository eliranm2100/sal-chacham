// מתאמים לכל סוג פורטל. כל מתאם מחזיר רשימת קבצים אחידה:
// { name, kind: stores|pricefull|price|promofull|promo, chainId, storeId, ts, fetch() → Buffer }
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

async function get(url, opts = {}, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { ...opts, headers: { "User-Agent": UA, ...(opts.headers || {}) }, signal: AbortSignal.timeout(120_000) });
      if (!r.ok) throw new Error(`HTTP ${r.status} ${url}`);
      return r;
    } catch (e) {
      if (i >= tries) throw e;
      await new Promise((res) => setTimeout(res, 1500 * i));
    }
  }
}
const buf = async (r) => Buffer.from(await r.arrayBuffer());

// שם קובץ לפי התקנות: <סוג><מזהה רשת>-<תת רשת>-<סניף>-<תאריך>-<שעה>.gz
// (יש רשתות עם וריאציות: בלי סיומת, תאריך ושעה צמודים, בלי תת-רשת)
export function parseName(name) {
  const m = name.match(/^(PriceFull|Price|PromoFull|Promo|Stores)(\d{13})-(.+?)(?:\.(gz|xml|zip))?$/i);
  if (!m) return null;
  const kind = m[1].toLowerCase();
  const parts = m[3].split("-");
  const di = parts.findIndex((p) => /^20\d{6,12}$/.test(p));
  const date = di >= 0 ? parts[di] : "";
  const after = di >= 0 ? parts[di + 1] || "" : "";
  const ts = (date.slice(0, 8) + (date.length > 8 ? date.slice(8) : after)).padEnd(14, "0").slice(0, 14);
  const storePart = di > 0 ? parts[di - 1] : parts[1];
  const storeId = kind === "stores" ? null : String(parseInt(storePart, 10));
  if (kind !== "stores" && storeId === "NaN") return null;
  return { kind, chainId: m[2], storeId, ts };
}

// פורטלים שמציגים טבלת קבצים בעמודים. עוצרים כשמגיעים לקבצים בני יותר מיומיים.
async function paged(src) {
  const cutoff = new Date(Date.now() - 2 * 86400_000).toISOString().slice(0, 10).replace(/-/g, "");
  const out = new Map();
  for (let page = 1; page <= (src.maxPages || 300); page++) {
    const html = await (await get(src.page(page))).text();
    let fresh = 0, found = 0;
    for (const { name, url } of src.extract(html)) {
      const p = parseName(name);
      if (!p) continue;
      found++;
      if (p.ts.slice(0, 8) >= cutoff) fresh++;
      if (!out.has(name)) out.set(name, { name, ...p, fetch: async () => buf(await get(new URL(url, src.base).href)) });
    }
    if (!found || !fresh || src.single) break;
  }
  return [...out.values()];
}
const linkRe = (re) => (html) => [...html.matchAll(re)].map((m) => ({ name: decodeURIComponent(m[2] || m[1]), url: m[1].replace(/&amp;/g, "&") }));

const PAGED = {
  superpharm: {
    base: "https://prices.super-pharm.co.il/",
    page: (p) => `https://prices.super-pharm.co.il/?page=${p}`,
    extract: linkRe(/href="(\/Download\/([^"?]+)[^"]*)"/g),
  },
  hazihinam: {
    base: "https://shop.hazi-hinam.co.il/",
    page: (p) => `https://shop.hazi-hinam.co.il/Prices?p=${p}&s=&f=&t=&d=`,
    extract: linkRe(/href="(https:\/\/hazihinamprod01\.blob\.core\.windows\.net\/regulatories\/([^"?]+)[^"]*)"/g),
  },
  netivhesed: {
    base: "https://app.netiv-hesed.com/",
    page: () => "https://app.netiv-hesed.com/",
    single: true,
    extract: linkRe(/href="(\/Prices\/Download\?fileName=([^"&]+)[^"]*)"/g),
  },
  citymarket: {
    base: "https://www.citymarket-shops.co.il/",
    page: (p) => `https://www.citymarket-shops.co.il/?p=${p}&s=&f=&t=&d=`,
    // שם הקובץ מופיע בתא נפרד מהקישור, אז מפרקים שורה-שורה
    extract: (html) => [...html.matchAll(/<tr[\s\S]*?<\/tr>/g)].map((r) => {
      const name = (r[0].match(/((?:PriceFull|Price|PromoFull|Promo|Stores)\d{13}-[\d-]+)/) || [])[1];
      const url = (r[0].match(/href="(\/downloadFile\/[^"]+)"/) || [])[1];
      return name && url ? { name, url } : null;
    }).filter(Boolean),
  },
};

// וולט: עמוד לכל תאריך, לוקחים היום ואתמול
async function wolt() {
  const B = "https://wm-gateway.wolt.com/isr-prices/public/v1/";
  const idx = await (await get(B + "index.html")).text();
  const days = [...idx.matchAll(/href="(\d{4}-\d{2}-\d{2})\.html"/g)].map((m) => m[1]).sort().reverse().slice(0, 2);
  const names = new Map();
  for (const d of days) {
    const html = await (await get(`${B}${d}.html`)).text();
    for (const m of html.matchAll(/href="(download\/[^"]+\/([^"/]+))"/g)) names.set(m[2], m[1]);
  }
  return wrap([...names.keys()], async (n) => buf(await get(B + names.get(n))));
}

function wrap(list, fetcher) {
  const out = [];
  for (const name of list) {
    const p = parseName(name);
    if (p) out.push({ name, ...p, fetch: () => fetcher(name) });
  }
  return out;
}

// ---------- שופרסל ----------
// הקישורים של שופרסל חתומים ותקפים כשעה בלבד, ולכן כשקישור פג מרעננים את כל הרשימה
async function shufersal() {
  const urls = new Map();
  const list = async () => {
    for (const cat of [5, 2, 4, 1, 3]) {
      for (let page = 1; page < 200; page++) {
        const html = await (await get(`https://prices.shufersal.co.il/FileObject/UpdateCategory?catID=${cat}&storeId=0&page=${page}`)).text();
        for (const m of html.matchAll(/href="(https:\/\/pricesprodpublic[^"]+)"/g)) {
          const u = m[1].replace(/&amp;/g, "&");
          urls.set(decodeURIComponent(u.split("?")[0].split("/").pop()), u);
        }
        if (!html.includes(`page=${page + 1}`)) break;
      }
    }
  };
  await list();
  let refreshing = null, listedAt = Date.now();
  const fetchFile = async (name) => {
    try { return buf(await get(urls.get(name), {}, 1)); } catch (e) {
      if (!/HTTP 403/.test(e.message)) throw e;
      if (Date.now() - listedAt > 5 * 60_000) { refreshing ??= list().finally(() => { refreshing = null; listedAt = Date.now(); }); }
      await refreshing;
      return buf(await get(urls.get(name)));
    }
  };
  return wrap([...urls.keys()], fetchFile);
}

// ---------- publishedprices (Cerberus) ----------
async function publishedprices(src) {
  const B = "https://url.publishedprices.co.il";
  const jar = {};
  const cookie = () => Object.entries(jar).map(([k, v]) => `${k}=${v}`).join("; ");
  const keep = (r) => { for (const c of r.headers.getSetCookie()) { const kv = c.split(";")[0], i = kv.indexOf("="); jar[kv.slice(0, i)] = kv.slice(i + 1); } };
  const csrfOf = (t) => (t.match(/name="csrftoken"\s+content="([^"]+)"/) || t.match(/id="csrftoken"[^>]*value="([^"]+)"/) || [])[1];

  let r = await get(B + "/login"); keep(r);
  const csrf = csrfOf(await r.text());
  r = await fetch(B + "/login/user", {
    method: "POST", redirect: "manual",
    headers: { "User-Agent": UA, Cookie: cookie(), "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ r: "", username: src.username, password: src.password, Submit: "Sign in", csrftoken: csrf }),
  });
  keep(r);
  if (!String(r.headers.get("location") || "").includes("/file")) throw new Error("התחברות נכשלה");
  r = await get(B + "/file", { headers: { Cookie: cookie() } }); keep(r);
  const csrf2 = csrfOf(await r.text()) || csrf;
  r = await get(B + "/file/json/dir", {
    method: "POST",
    headers: { Cookie: cookie(), "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ sEcho: "1", iDisplayStart: "0", iDisplayLength: "100000", sSearch: "", mDataProp_1: "typeLabel", iSortCol_0: "0", sSortDir_0: "asc", cd: "/", csrftoken: csrf2 }),
  });
  const names = (await r.json()).aaData.filter((x) => x.type === "file").map((x) => x.fname);
  return wrap(names, async (n) => buf(await get(`${B}/file/d/${encodeURIComponent(n)}`, { headers: { Cookie: cookie() } })));
}

// ---------- binaprojects ----------
async function bina(src) {
  const list = async (type) => {
    const r = await get(src.base + "/MainIO_Hok.aspx", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `WStore=0&WDate=&WFileType=${type}` });
    return (await r.json()).map((x) => x.FileNm);
  };
  const names = new Set(await list(0));
  if (![...names].some((n) => /^PriceFull/i.test(n))) (await list(4)).forEach((n) => names.add(n));
  if (![...names].some((n) => /^Stores/i.test(n))) (await list(1)).forEach((n) => names.add(n));
  return wrap([...names], async (n) => {
    const j = await (await get(`${src.base}/Download.aspx?FileNm=${encodeURIComponent(n)}`)).json();
    return buf(await get(j[0].SPath.replace(/\\/g, "/")));
  });
}

// ---------- laibcatalog ----------
async function laib(src) {
  const html = await (await get(`https://laibcatalog.co.il/${src.slug}/index.html`)).text();
  const api = (html.match(/API_BASE_URL\s*=\s*"([^"]+)"/) || [])[1] || "https://laibcatalog.co.il/webapi";
  const edi = (html.match(/DEFAULT_EDI\s*=\s*"(\d+)"/) || [])[1];
  if (!edi) throw new Error("לא נמצא מזהה רשת");
  const files = await (await get(`${api}/api/getfiles?edi=${edi}`)).json();
  return wrap(files.map((f) => f.fileName), async (n) => buf(await get(`${api}/${edi}/${encodeURIComponent(n)}`)));
}

// ---------- קרפור ----------
async function carrefour(src) {
  const html = await (await get(src.base + "/")).text();
  const path = (html.match(/path\s*=\s*'([^']+)'/) || [])[1];
  const files = JSON.parse((html.match(/const files\s*=\s*(\[[\s\S]*?\]);/) || [])[1] || "[]");
  return wrap(files.map((f) => f.name), async (n) => buf(await get(`${src.base}/${path}/${n}`)));
}

export const ADAPTERS = {
  shufersal, publishedprices, bina, laib, carrefour, wolt,
  paged: (src) => paged({ ...PAGED[src.portal], ...src }),
};
