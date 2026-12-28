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
  let cache = null;
  try { cache = await caches.open(CACHE); const hit = await cache.match(req); if (hit) return hit; } catch {}
  const res = await fetch(req);
  if (res.ok && cache) {
    // השמירה ברקע: אם נכשלת (למשל אין מספיק מקום בטלפון), הקובץ פשוט מוגש מהרשת
    const copy = res.clone();
    (async () => {
      try {
        // מוחקים קודם גרסאות ישנות של אותו קובץ, כדי לפנות מקום
        for (const k of await cache.keys()) {
          const u = new URL(k.url);
          if (u.pathname === url.pathname && u.searchParams.get("v") !== url.searchParams.get("v")) await cache.delete(k);
        }
        await cache.put(req, copy);
      } catch {}
    })();
  }
  return res;
}

async function networkFirst(req) {
  try {
    const res = await fetch(req, { cache: "no-store" });
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {}); }
    return res;
  } catch {
    try { const c = await caches.open(CACHE); return (await c.match(req)) || (await c.match("./")) || Response.error(); } catch { return Response.error(); }
  }
}

// לחיצה על התראת מחיר פותחת את רשימת המעקב
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of all) { if ("focus" in c) { c.navigate?.("./#/fav"); return c.focus(); } }
    return self.clients.openWindow("./#/fav");
  })());
});
