// IndexNow: מודיע לבינג ושותפים על עמודי האתר כדי לזרז גילוי/אינדוקס. חינם, בלי חשבון.
// הרצה ידנית אחרי פרסום עמודים חדשים: node tools/indexnow.mjs
const KEY = "0105448731c77f99f8d02d58e9a9db93";
const HOST = "zolbasal.com";
const sm = await (await fetch(`https://${HOST}/sitemap-pages.xml`)).text();
const urls = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).filter((u) => u.startsWith(`https://${HOST}/`));
if (!urls.length) { console.error("no urls in sitemap-pages.xml"); process.exit(1); }
const res = await fetch("https://api.indexnow.org/indexnow", {
  method: "POST",
  headers: { "Content-Type": "application/json; charset=utf-8" },
  body: JSON.stringify({ host: HOST, key: KEY, keyLocation: `https://${HOST}/${KEY}.txt`, urlList: urls.slice(0, 10000) }),
});
console.log("IndexNow", res.status, urls.length, "urls");
