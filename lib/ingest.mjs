// שאיבת המחירים מכל הרשתות אל מסד הנתונים המקומי.
// בכל ריצה: לכל סניף נטען קובץ PriceFull האחרון (אם עוד לא נטען) ואחריו כל קבצי העדכון (Price) החדשים.
// אותו דבר למבצעים. קבצים שכבר נטענו מסומנים בטבלת files ולא יורדים שוב.
import { openDb, tx } from "./db.mjs";
import { SOURCES } from "./sources.mjs";
import { ADAPTERS } from "./adapters.mjs";
import { blocks, leaves, fastBlocks, decodeFile, textChunks } from "./xml.mjs";
import { loadCities, cityName } from "./cities.mjs";
import { promoEnd } from "./sales.mjs";

// במכונה חלשה (Oracle בירושלים, 500MB זיכרון) עובדים על קובץ אחד בכל פעם: INGEST_PARALLEL=1
const PARALLEL_CHAINS = +(process.env.INGEST_PARALLEL || 4);
const PARALLEL_FILES = +(process.env.INGEST_PARALLEL || 4);
const now = () => new Date().toISOString();
const num = (s) => { const n = parseFloat(String(s ?? "").replace(",", ".")); return Number.isFinite(n) ? n : null; };
const code = (s) => String(s || "").trim().replace(/^0+/, "");
const validCode = (c) => /^\d{7,14}$/.test(c);

async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const it = items[i++]; await fn(it); } }));
}

function latestBy(files, kind) {
  const m = new Map();
  for (const f of files) if (f.kind === kind) { const p = m.get(f.storeId); if (!p || f.ts > p.ts) m.set(f.storeId, f); }
  return m;
}

export async function runIngest({ only, log = console.log, cities } = {}) {
  await loadCities();
  const db = openDb();
  const q = {
    seen: db.prepare("SELECT 1 FROM files WHERE name = ?"),
    mark: db.prepare("INSERT OR REPLACE INTO files VALUES (?, ?, ?, ?)"),
    chain: db.prepare(`INSERT INTO chains(chain_id, name, source, last_run) VALUES (?, ?, ?, ?)
      ON CONFLICT(chain_id) DO UPDATE SET name = excluded.name, source = excluded.source, last_run = excluded.last_run`),
    chainOk: db.prepare("UPDATE chains SET last_ok = ?, last_error = NULL WHERE chain_id = ?"),
    chainErr: db.prepare("UPDATE chains SET last_error = ? WHERE chain_id = ?"),
    store: db.prepare(`INSERT INTO stores(chain_id, store_id, name, sub_chain, address, city) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(chain_id, store_id) DO UPDATE SET
      name = excluded.name, sub_chain = excluded.sub_chain, address = excluded.address, city = excluded.city`),
    storeStub: db.prepare("INSERT OR IGNORE INTO stores(chain_id, store_id, name, sub_chain, address, city) VALUES (?, ?, ?, '', '', '')"),
    sid: db.prepare("SELECT sid, city FROM stores WHERE chain_id = ? AND store_id = ?"),
    product: db.prepare("INSERT OR IGNORE INTO products(barcode, name, manufacturer, unit_qty, quantity, unit_measure, weighted) VALUES (?, ?, ?, ?, ?, ?, ?)"),
    productName: db.prepare("INSERT OR IGNORE INTO product_names VALUES (?, ?)"),
    price: db.prepare("INSERT OR REPLACE INTO prices VALUES (?, ?, ?)"),
    clearPrices: db.prepare("DELETE FROM prices WHERE sid = ?"),
    promo: db.prepare("INSERT OR REPLACE INTO promos VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"),
    clearPromos: db.prepare("DELETE FROM promos WHERE sid = ?"),
  };
  const stats = { chains: 0, files: 0, prices: 0, promos: 0, errors: [] };

  const seenNames = new Set();
  const sids = new Map();
  const getSid = (chainId, storeId) => {
    const k = chainId + "|" + storeId;
    if (!sids.has(k)) {
      let r = q.sid.get(chainId, storeId);
      if (!r) { q.storeStub.run(chainId, storeId, `סניף ${storeId}`); r = q.sid.get(chainId, storeId); }
      sids.set(k, r.sid);
    }
    return sids.get(k);
  };
  const wanted = (chainId, storeId) => {
    if (!cities?.length) return true;
    const c = q.sid.get(chainId, storeId)?.city;
    return !c || cities.includes(c);
  };

  function ingestStores(chainId, xml) {
    tx(db, () => {
      for (const b of blocks(xml, "Store")) {
        const s = leaves(b);
        const id = String(parseInt(s.storeid ?? s.storeId, 10));
        if (id === "NaN") continue;
        // "AM-PMדרך השלום" / "Am-pm בן יהודה" → "AM:PM דרך השלום"
        const name = (s.storename || `סניף ${id}`).replace(/^am[-: ]?pm\s*/i, "AM:PM ");
        q.store.run(chainId, id, name, s.subchainname || "", s.address || "", cityName(s.city, s.address, s.storename));
      }
    });
  }

  // ---------- parsing (pure) ----------
  const PRICE_FIELDS = ["ItemCode", "ItemPrice", "ItemType", "ItemName", "ManufacturerName", "ManufactureName", "ManufacturerItemDescription", "UnitQty", "Quantity", "UnitOfMeasure", "bIsWeighted"];
  function parsePrices(xml) {
    const rows = [];
    for (const it of fastBlocks(xml, xml.includes("<Item>") ? "Item" : "Product", PRICE_FIELDS)) {
      const bc = code(it.itemcode);
      const price = num(it.itemprice);
      if (it.itemtype === "0" || !validCode(bc) || !price || price <= 0 || price > 5000) continue;
      rows.push([+bc, price, it.itemname || it.manufactureritemdescription || "", it.manufacturername || it.manufacturename || "",
        it.unitqty || "", num(it.quantity), it.unitofmeasure || "", it.bisweighted === "1" ? 1 : 0]);
    }
    return rows;
  }
  function parsePromos(xml) {
    const today = new Date().toISOString().slice(0, 10);
    const rows = [];
    let k = 0;
    for (const b of blocks(xml, "Promotion")) {
      // הכותרת של המבצע (לפני רשימת הפריטים) + שדות התנאי, בלי לסרוק אלפי פריטים
      const cut = b.search(/<(PromotionItems|Groups)\b/i);
      const p = leaves(cut > 0 ? b.slice(0, cut) + (b.match(/<(MinQty|DiscountedPrice|DiscountedPricePerMido|DiscountedPricePerMida|RewardType|MinPurchaseAmount)>[^<]*<\/\1>/gi) || []).join("") : b);
      const items = [...b.matchAll(/<ItemCode>\s*(\d+)\s*<\/ItemCode>/gi)].map((m) => code(m[1])).filter(validCode);
      if (!items.length || items.length > 150) continue;
      if (p.additionaliscoupon === "1" || num(p.minpurchaseamount) > 0) continue;
      // קופונים, מבצעי ניסיון ומתנות לא נכנסים. סוג התגמול לא אחיד בין הרשתות, אז הסינון נעשה לפי סבירות המחיר (בשלב ההצגה)
      if (/קופון|ניסיון|טסט|בדיקה|מתנה/.test(p.promotiondescription || "")) continue;
      const dp = num(p.discountedprice), per = num(p.discountedpricepermido ?? p.discountedpricepermida);
      if (!(dp > 0) && !(per > 0)) continue;
      // מנרמלים את תאריך הסיום (הפורמט שונה בין רשתות) כדי שסינון הפג־תוקף יעבוד על כולם
      const ends = promoEnd(p.promotionenddate || p.promotionenddatetime || "");
      if (ends && ends < today) continue;
      const club = String(p.clubid ?? p.clubids ?? "0").trim();
      const isClub = club && !/^0\b/.test(club) ? 1 : 0;
      const minQty = Math.max(1, num(p.minqty) || 1);
      const id = p.promotionid || "p" + k++;
      for (const bc of items) rows.push([+bc, id, p.promotiondescription || "", minQty, dp, per, ends, isClub]);
    }
    return rows;
  }

  // ---------- writing ----------
  const count = {
    price: db.prepare("SELECT COUNT(*) n FROM prices WHERE sid = ?"),
    promo: db.prepare("SELECT COUNT(*) n FROM promos WHERE sid = ?"),
  };
  const KINDS = {
    price: {
      parse: parsePrices, close: "</Item>",
      apply(sid, rows, replace) {
        tx(db, () => {
          if (replace) q.clearPrices.run(sid);
          for (const r of rows) {
            q.product.run(r[0], r[2], r[3], r[4], r[5], r[6], r[7]);
            q.price.run(r[0], sid, r[1]);
            // כל שם שונה של המוצר נשמר פעם אחת (הבדיקה בזיכרון חוסכת מיליוני כתיבות כפולות)
            const nk = r[0] + "|" + r[2];
            if (r[2] && !seenNames.has(nk)) { seenNames.add(nk); q.productName.run(r[0], r[2]); }
          }
        });
        stats.prices += rows.length;
      },
    },
    promo: {
      parse: parsePromos, close: "</Promotion>",
      apply(sid, rows, replace) {
        tx(db, () => {
          if (replace) q.clearPromos.run(sid);
          for (const r of rows) q.promo.run(r[0], sid, ...r.slice(1));
        });
        stats.promos += rows.length;
      },
    },
  };

  // קובץ רגיל נקרא כמחרוזת אחת; קובץ ענק נקרא בחתיכות
  function parseFile(K, buf) {
    const rows = [];
    for (const text of textChunks(buf, K.close)) for (const r of K.parse(text)) rows.push(r);
    return rows;
  }

  // יחידת עבודה = סניף אחד + סוג (מחירים/מבצעים): קובץ מלא חדש (אם יש) ואחריו קבצי העדכון.
  // אם קובץ העדכון האחרון הוא בעצם תמונת מצב מלאה (יש רשתות שמפרסמות כך כל שעה), משתמשים רק בו.
  async function doUnit(u) {
    const K = KINDS[u.type];
    const sid = getSid(u.chainId, u.storeId);
    const mark = (f) => { q.mark.run(f.name, f.chainId, f.kind, now()); stats.files++; };
    // פורטלים מסוימים מציגים קבצים שכבר נמחקו מהשרת: מדלגים עליהם
    const gone = (e) => /HTTP 404/.test(e.message);
    let base = null;
    if (u.full) {
      try {
        const rows = parseFile(K, await u.full.fetch());
        K.apply(sid, rows, true);
        base = rows.length;
      } catch (e) { if (!gone(e)) throw e; }
      mark(u.full);
    }
    let incs = u.incs;
    let newest, newestRows;
    while (incs.length) {
      newest = incs[incs.length - 1];
      try { newestRows = parseFile(K, await newest.fetch()); break; } catch (e) {
        if (!gone(e)) throw e;
        mark(newest);
        incs = incs.slice(0, -1);
      }
    }
    if (!newestRows) return;
    base ??= count[u.type].get(sid).n;
    const snapshot = base > 50 && newestRows.length >= base * 0.7;
    if (!snapshot) {
      for (const f of incs.slice(0, -1)) {
        try { K.apply(sid, parseFile(K, await f.fetch()), false); } catch (e) { if (!gone(e)) throw e; }
        mark(f);
      }
    } else {
      for (const f of incs.slice(0, -1)) mark(f);
    }
    K.apply(sid, newestRows, snapshot);
    mark(newest);
  }

  async function doChain(src) {
    const t0 = Date.now();
    let files;
    try { files = await ADAPTERS[src.type](src); } catch (e) {
      stats.errors.push(`${src.name}: ${e.message}`);
      log(`✗ ${src.name}: ${e.message}`);
      return;
    }
    const chainIds = [...new Set(files.map((f) => f.chainId))];
    for (const id of chainIds) q.chain.run(id, src.name, src.type, now());

    // סניפים
    const latestStores = new Map();
    for (const f of files.filter((f) => f.kind === "stores").sort((a, b) => b.ts.localeCompare(a.ts))) if (!latestStores.has(f.chainId)) latestStores.set(f.chainId, f);
    for (const f of latestStores.values()) {
      try { ingestStores(f.chainId, decodeFile(await f.fetch())); } catch (e) { log(`  ! ${src.name} stores: ${e.message}`); }
    }

    // יחידות עבודה לכל סניף
    const units = [];
    for (const [type, fullKind] of [["price", "pricefull"], ["promo", "promofull"]]) {
      const byStore = new Map();
      for (const f of files) {
        if (f.kind !== fullKind && f.kind !== type) continue;
        const k = f.chainId + "|" + f.storeId;
        (byStore.get(k) || byStore.set(k, []).get(k)).push(f);
      }
      for (const list of byStore.values()) {
        const { chainId, storeId } = list[0];
        if (!wanted(chainId, storeId)) continue;
        const full = list.filter((f) => f.kind === fullKind).sort((a, b) => b.ts.localeCompare(a.ts))[0];
        const newFull = full && !q.seen.get(full.name) ? full : null;
        const after = full ? full.ts : "";
        const incs = list.filter((f) => f.kind === type && f.ts > after && !q.seen.get(f.name)).sort((a, b) => a.ts.localeCompare(b.ts));
        if (newFull || incs.length) units.push({ type, chainId, storeId, full: newFull, incs });
      }
    }
    // מחירים לפני מבצעים, כדי שמוצר יופיע באתר כמה שיותר מהר
    units.sort((a, b) => (a.type === b.type ? 0 : a.type === "price" ? -1 : 1));
    let failed = 0, nFiles = 0;
    for (const u of units) nFiles += (u.full ? 1 : 0) + u.incs.length;
    await pool(units, PARALLEL_FILES, async (u) => {
      try { await doUnit(u); } catch (e) { failed++; if (failed <= 3) log(`  ! ${src.name} סניף ${u.storeId}: ${e.message}`); }
    });
    for (const id of chainIds) failed && failed === units.length ? q.chainErr.run(`${failed} סניפים נכשלו`, id) : q.chainOk.run(now(), id);
    stats.chains++;
    log(`✓ ${src.name}: ${units.length - failed}/${units.length} עדכוני סניפים, ${nFiles} קבצים (${((Date.now() - t0) / 1000).toFixed(0)} שנ')`);
  }

  // ISRAEL=only: רק רשתות שחוסמות גישה מחו"ל (המחשב הביתי). ISRAEL=skip: בלעדיהן (השרתים של גיטהאב)
  const israel = process.env.ISRAEL;
  const list = SOURCES
    .filter((s) => israel === "only" ? s.israelOnly : israel === "skip" ? !s.israelOnly : true)
    .filter((s) => !only || only.some((o) => s.name.includes(o) || s.type === o));
  log(`מתחיל שאיבה מ-${list.length} רשתות…`);
  await pool(list, PARALLEL_CHAINS, doChain);
  db.prepare("INSERT OR REPLACE INTO meta VALUES ('last_ingest', ?)").run(now());
  db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  db.close();
  log(`סיום: ${stats.files} קבצים, ${stats.prices.toLocaleString()} מחירים, ${stats.promos.toLocaleString()} מבצעים. שגיאות: ${stats.errors.length}`);
  return stats;
}
