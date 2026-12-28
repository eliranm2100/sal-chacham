// Service worker: האתר נטען מיד גם בביקור חוזר ועובד גם בלי רשת (עם הנתונים האחרונים שנשמרו).
// קבצים עם ?v= (קוד ונתונים של גרסה מסוימת) לא משתנים לעולם, ולכן נשמרים ומוגשים מהמטמון.
// הדף עצמו ו-meta.json (שאומר מה הגרסה העדכנית) תמיד מהרשת קודם.
const CACHE = "sal-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.searchParams.has("v")) e.respondWith(cacheFirst(req, url));
  else if (req.mode === "navigate" || url.pathname.endsWith("/") || url.pathname.endsWith(".html") || url.pathname.endsWith("meta.json")) e.respondWith(networkFirst(req));
});

async function cacheFirst(req, url) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) {
    await cache.put(req, res.clone());
    // מוחקים גרסאות ישנות של אותו קובץ
    for (const k of await cache.keys()) {
      const u = new URL(k.url);
      if (u.pathname === url.pathname && u.searchParams.get("v") !== url.searchParams.get("v")) cache.delete(k);
    }
  }
  return res;
}

async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req, { cache: "no-store" });
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch {
    return (await cache.match(req)) || (await cache.match("./")) || Response.error();
  }
}
