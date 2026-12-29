// רשימת קניות משותפת לכל המשפחה: כולם מוסיפים ומסמנים באותו סל, מכל טלפון.
// נשמרת ב-Firebase Realtime Database (המסלול החינמי) דרך REST, בלי הרשמה: מי שיש לו הקישור נמצא ברשימה.
// כל עוד FAMILY_DB ריק, הפיצ'ר כבוי ולא מופיע בשום מקום. חוקי הגישה: tools/firebase-rules.json
const FAMILY_DB = "";

const local = ["localhost", "127.0.0.1"].includes(location.hostname);
let testDb = "";
try { testDb = local ? localStorage.getItem("famTestDb") || "" : ""; } catch {}
const DB = (testDb || FAMILY_DB).replace(/\/$/, "");
export const familyOn = !!DB;

const ID = /^[A-Za-z0-9]{22}$/;
const newId = () => { const A = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789"; return Array.from(crypto.getRandomValues(new Uint32Array(22)), (n) => A[n % A.length]).join(""); };
const text = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");
// צורה קבועה לכל פריט, כדי שאפשר יהיה להשוות (וגם ניקוי של מה שמגיע מהרשת)
function clean(o) {
  const q = +o?.q;
  if (!o || !text(o.n, 150) || !(q > 0 && q <= 999)) return null;
  const i = text(o.i, 300), m = text(o.m, 80);
  return { n: text(o.n, 150), q, ...(/^https:\/\//.test(i) ? { i } : {}), ...(m ? { m } : {}), ...(o.k ? { k: 1 } : {}), ...(o.d ? { d: 1 } : {}) };
}
const same = (a, b) => JSON.stringify(a || null) === JSON.stringify(b || null);
const toMap = (raw) => { const m = {}; for (const [k, v] of Object.entries(raw || {})) if (/^b[\w-]{1,30}$/.test(k)) { const c = clean(v); if (c) m[k] = c; } return m; };

// getLocal() → { basket, done }, setLocal(basket, done) כותב בלי להפעיל סנכרון, onChange(membership) מרענן את המסך
export function createFamily({ load, save, getLocal, setLocal, onChange, isActive }) {
  let id = load("famId", ""), busy = false, again = false, timer = 0, soon = 0, error = false;
  if (!ID.test(id)) id = "";
  const url = () => `${DB}/lists/${id}/items.json`;
  const req = async (opt) => {
    const r = await fetch(url(), { ...opt, cache: "no-store", signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error("status " + r.status);
    return r.json();
  };

  function localMap() {
    const { basket, done } = getLocal(), m = {};
    for (const b of basket) { const k = "b" + b.id, c = clean({ n: b.name, i: b.image, m: b.manufacturer, q: b.qty, k: b.kg, d: done[b.id] }); if (c && /^b[\w-]{1,30}$/.test(k)) m[k] = c; }
    return m;
  }

  // מיזוג לכל פריט: מה שהשתנה כאן מאז הסנכרון האחרון נשלח, וכל השאר נלקח מהרשת
  async function sync() {
    if (!id) return;
    if (busy) { again = true; return; }
    busy = true;
    const forId = id;
    try {
      const remote = toMap(await req());
      if (id !== forId) return;
      const mine = localMap(), base = load("famBase", {}), merged = {}, patch = {};
      for (const k of new Set([...Object.keys(mine), ...Object.keys(remote), ...Object.keys(base)])) {
        const changedHere = !same(mine[k], base[k]), v = changedHere ? mine[k] : remote[k];
        if (v) merged[k] = v;
        if (changedHere && !same(v, remote[k])) patch[k] = v || null;
      }
      const differs = Object.keys({ ...merged, ...mine }).some((k) => !same(merged[k], mine[k]));
      if (differs) {
        const { basket } = getLocal(), order = basket.map((b) => "b" + b.id), out = [], done = {};
        for (const k of [...order.filter((k) => merged[k]), ...Object.keys(merged).filter((k) => !order.includes(k))]) {
          const v = merged[k], bid = k.slice(1);
          out.push({ id: bid, name: v.n, image: v.i || "", manufacturer: v.m || "", qty: v.q, ...(v.k ? { kg: 1 } : {}) });
          if (v.d) done[bid] = true;
        }
        setLocal(out, done);
      }
      if (Object.keys(patch).length) {
        // עד שהשליחה מצליחה, הבסיס של הפריטים שנשלחים נשאר ישן, ולכן ננסה שוב בפעם הבאה
        const wait = { ...merged };
        for (const k in patch) { if (base[k]) wait[k] = base[k]; else delete wait[k]; }
        save("famBase", wait);
        if (differs) onChange();
        await req({ method: "PATCH", body: JSON.stringify(patch) });
        if (id === forId) save("famBase", merged);
      } else { save("famBase", merged); if (differs) onChange(); }
      if (error) { error = false; onChange(); }
    } catch { if (!error) { error = true; onChange(); } }
    finally { busy = false; if (again) { again = false; touch(); } }
  }

  const touch = () => { if (id) { clearTimeout(soon); soon = setTimeout(sync, 500); } };
  // בודקים שינויים כל 5 שניות כשהסל או הרשימה פתוחים, וכל חצי דקה בשאר הזמן. ברקע לא בודקים
  const loop = () => { clearTimeout(timer); if (id) timer = setTimeout(async () => { if (document.visibilityState === "visible") await sync(); loop(); }, isActive() ? 5000 : 30000); };
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") sync(); });
  addEventListener("hashchange", () => { if (id) { if (isActive()) sync(); loop(); } });

  const start = (newer) => { id = newer; save("famId", id); save("famBase", {}); error = false; loop(); return sync(); };
  if (id) { setTimeout(sync, 1200); loop(); }
  return {
    get id() { return id; },
    get error() { return error; },
    valid: (x) => ID.test(x),
    touch,
    create: () => start(newId()),
    join: (x) => { setLocal([], {}); return start(x); },
    leave() { id = ""; save("famId", ""); save("famBase", {}); clearTimeout(timer); clearTimeout(soon); error = false; },
    async destroy() { await req({ method: "DELETE" }); this.leave(); },
  };
}
