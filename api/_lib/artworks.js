import { validateChain, runQuery } from "./adminOps.js";
import { sellPrice } from "../../src/lib/salePrice.js";
import { tryTwice, tellShop } from "./shopTrouble.js";
import { invoiceNumber } from "./invoiceNumber.js";
import { cartRef } from "../../src/lib/orderRow.js";
import { readNote, writeNote } from "./systemNote.js";

// The artwork an order is for. An order keeps only the item's TITLE (item_title; there is no
// artwork id on it), so the piece is found by its title. Used twice (Andy, 2026-11-17):
//  - the picture on Stripe's card page: "please also see if in stripe when going into their
//    payment CC page they can show the picture of the art that is being sold";
//  - SOLD once paid: "also when an item is sold / paid for it should be marked as SOLD thx".
// Only an EXACT title counts (same letters, same capitals, same spaces), and only when exactly
// one artwork has it: two pieces with one title can't be told apart, so neither is used.
// (The invoice page's picture matches more loosely: src/lib/invoiceView.js findArtwork.)
// Since 2026-12-10 a Cart order also knows each piece by its ARTWORK ID (two pieces titled "Key lime
// pie" were both for sale, and neither could be paid by card or marked Sold): the cart sends each
// piece's id, the server prices that exact piece (findPricedArtworkById: its title must be the line's
// own), and the order keeps which piece each of its rows is in a private note (noteOrderArts), which
// SOLD, the bank hold and its release read (pieceOf). No id (an older cart or order): the title rule above.

const SITE = "https://fonkiart.com";

// Money has arrived: Paid, and everything after it. Server copy of PAID_STATUSES in storeOps.js
// and of isPaid in src/lib/orderStatus.js; tests/card-picture-sold.test.js keeps them equal.
export const PAID_STATUSES = new Set(["paid", "shipped", "delivered"]);

const usable = (title) => typeof title === "string" && title.trim() !== "";

// Up to two artworks with exactly this title: enough to tell "none", "one" and "more than one".
async function titled(db, title) {
  const { data, error } = await db.from("Artworks").select("id,title,image,isSold,category").eq("title", title).limit(2);
  if (error) throw new Error(`Artworks read: ${error.message}`);
  return Array.isArray(data) ? data : [];
}

// The one artwork with exactly this title, or null (none, or more than one).
export async function findArtworkByTitle(db, title) {
  if (!usable(title)) return null;
  const rows = await titled(db, title);
  return rows.length === 1 ? rows[0] : null;
}

// ── the price, for the Cart's card payment ──────────────────────
// The Cart charges the shop's own price, never one the browser sends (cartCheckout.js). Same
// rule as above: exactly one artwork with exactly this title, or null. Its own read, so the
// lookups above keep asking for no more than they need. isCollectorsOnly: a Private Collectors Room
// piece, sold only to a signed-in collector (storeOps.js, cartCheckout.js).
const PRICED = "id,title,image,isSold,category,price,salePrice,isCollectorsOnly";
export async function findPricedArtwork(db, title) {
  if (!usable(title)) return null;
  const { data, error } = await db.from("Artworks").select(PRICED).eq("title", title).limit(2);
  if (error) throw new Error(`Artworks read: ${error.message}`);
  return Array.isArray(data) && data.length === 1 ? data[0] : null;
}

// ── the exact piece, by its id ──────────────────────────────────
// An artwork id as the shop keeps them (digits), as a string; null for anything else.
export const artId = (v) => ((typeof v === "number" && Number.isSafeInteger(v) && v > 0) || (typeof v === "string" && /^\d{1,20}$/.test(v)) ? String(v) : null);

// The piece a cart line or an order row names: the artwork with this id, and ONLY if its title is
// exactly the line's own, so an id sent by a browser can never price, hold or sell another piece
// (null: refused). No id, or an id the shop has no artwork for: the title rule (findPricedArtwork).
export async function findPricedArtworkById(db, id, title) {
  const key = artId(id);
  if (!key) return findPricedArtwork(db, title);
  if (!usable(title)) return null;
  const { data, error } = await db.from("Artworks").select(PRICED).eq("id", key).limit(1);
  if (error) throw new Error(`Artworks read: ${error.message}`);
  const art = Array.isArray(data) ? data[0] : null;
  if (!art) return findPricedArtwork(db, title);
  return art.title === title ? art : null;
}

// ── which piece each row of a Cart order is ─────────────────────
// A private note per Cart order (systemNote.js), order-arts/<its FA- reference>.json:
// { lines: [{ row: <Orders id>, title, art: <Artworks id> }] }. Ids and titles only, nobody's details.
// Written once the order is saved (storeOps.js opOrder), for the lines whose piece the cart named by id.
const ARTS_DIR = "order-arts";
const artsNote = (ref) => `${ARTS_DIR}/${ref}.json`;

// lines: [{ row, title, art }]. Answers true when kept (or nothing to keep), false when it couldn't be.
export async function noteOrderArts(db, ref, lines) {
  const keep = (lines || []).filter(l => Number.isSafeInteger(l?.row) && usable(l?.title) && artId(l?.art)).map(l => ({ row: l.row, title: l.title, art: artId(l.art) }));
  if (!keep.length || !/^FA-\d{1,9}$/.test(String(ref))) return true;
  const { error } = await tryTwice(() => writeNote(db, artsNote(ref), { lines: keep }, "order pieces note"));
  if (error) console.error(`artworks: order ${ref}'s pieces could not be noted by id:`, error.message || error);
  return !error;
}

// The artwork id an order row's note names for it, or null (no note, another title now, not a Cart order).
async function notedArt(db, order) {
  const ref = cartRef(order);
  if (!ref || !usable(order?.item_title)) return null;
  let note = {};
  try { note = await readNote(db, artsNote(ref)); } catch (e) {
    console.warn(`artworks: order ${ref}'s pieces note couldn't be read; by title instead:`, e?.message || e);
  }
  const line = (Array.isArray(note.lines) ? note.lines : []).find(l => Number(l?.row) === Number(order.id));
  return line && line.title === order.item_title ? artId(line.art) : null;
}

// An order row's piece with its prices: the one its note names (findPricedArtworkById), else by title.
export async function pricedForOrder(db, order) {
  return findPricedArtworkById(db, await notedArt(db, order), order?.item_title);
}

// Like titled() for an order row: [its piece] when the note names one (and its title is still the
// row's), else every artwork with exactly its title (up to two), as before.
async function pieceOf(db, order) {
  const title = order?.item_title;
  const id = usable(title) ? await notedArt(db, order) : null;
  if (!id) return usable(title) ? titled(db, title) : [];
  const art = await findPricedArtworkById(db, id, title);
  return art ? [art] : [];
}

// What the shop sells a piece for: its sale price when that counts (above zero AND lower than the
// price), else its price. null when neither is an amount above zero ("Price on request"). The rule
// is src/lib/salePrice.js, the same one the cart, the checkout and the Admin form use.
export const artPrice = sellPrice;

// ── the picture on Stripe's card page ───────────────────────────
// The originals are full-size photos (up to 24 MB), so Stripe gets a 640px copy from Vercel's
// image service: the same width and quality as the shop's cards, so it is usually made already.
// The service answers JPEG to anyone who doesn't say they take WebP. MEASURED 2026-11-17 on a
// real artwork: Accept */*, image/jpeg or none -> image/jpeg, 640x653, 69 KB; an Accept that
// lists image/webp -> image/webp, 53 KB. So whatever Stripe's fetcher sends, it gets a picture
// it can show. Only pictures in the shop's own bucket: vercel.json "images" lets the service
// fetch nothing else (a test keeps this pattern equal to vercel.json).
const BUCKET = /^https:\/\/aynesillxtejdvxucxdr\.supabase\.co\/storage\/v1\/object\/public\//;
export const cardImage = (url) => typeof url === "string" && BUCKET.test(url)
  ? `${SITE}/_vercel/image?url=${encodeURIComponent(url)}&w=640&q=75`
  : null;

const LATE = Symbol("late");

// The picture for an order's card page, or null. Never throws, and never holds the page up
// for long: a page without a picture is fine, a payment that doesn't happen is not.
export async function cardPicture(db, title, { waitMs = 2500 } = {}) {
  let timer;
  try {
    const late = new Promise((resolve) => { timer = setTimeout(resolve, waitMs, LATE); });
    const art = await Promise.race([findArtworkByTitle(db, title), late]);
    if (art === LATE) {
      console.warn("artworks: the picture took too long; card page without it");
      return null;
    }
    return art ? cardImage(art.image) : null;
  } catch (e) {
    console.warn("artworks: card page without a picture:", e?.message || e);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// ── SOLD once paid ──────────────────────────────────────────────
// A print is not one of a kind: a piece in a print category (the shop's "Art Prints" page) is
// never marked Sold by itself, so one print sale can't take the rest off the shop.
export const isPrint = (art) => /\bprints?\b/i.test(String(art?.category || ""));

// An order is paid: mark its artwork Sold, so the shop shows "Sold Out" and stops selling it.
//  - only for a paid status, and only the one artwork with exactly the order's title;
//  - no artwork or two with that title: nothing, and a line in the log;
//  - already Sold: no write. The write itself only changes a piece that isn't Sold yet, so two
//    at the same moment (the client coming back and Stripe's message) still change it once;
//  - never the other way: nothing here un-marks a piece. If an order goes back to unpaid,
//    Andy unticks "Mark as Sold" on the artwork by hand.
// Never throws: the order is already paid when this runs, and that must stand.
export async function markSoldForOrder(db, order) {
  if (!PAID_STATUSES.has(order?.status)) return { marked: false, why: "not paid" };
  const title = order.item_title;
  const ref = `order ${order.id ?? "(new)"}`;
  if (!usable(title)) {
    console.warn(`artworks: ${ref} is paid but has no title; nothing marked Sold`);
    return { marked: false, why: "no title" };
  }
  try {
    const rows = await pieceOf(db, order);
    if (rows.length !== 1) {
      console.warn(`artworks: ${ref} is paid, but ${rows.length ? "more than one artwork has" : "no artwork has"} the title "${title}"; nothing marked Sold`);
      return { marked: false, why: rows.length ? "more than one" : "none" };
    }
    const [art] = rows;
    if (art.isSold === true) return { marked: false, why: "already sold" };
    if (isPrint(art)) {
      console.warn(`artworks: ${ref} is paid; "${title}" is a print (${art.category}), so it stays for sale`);
      return { marked: false, why: "print" };
    }
    const { data, error } = await db.from("Artworks").update({ isSold: true }).eq("id", art.id).not("isSold", "is", true).select("id");
    if (error) throw new Error(`Artworks write: ${error.message}`);
    if (!data?.length) return { marked: false, why: "already sold" }; // marked a moment ago by the other path
    console.log(`artworks: "${title}" marked Sold (${ref} is paid)`);
    return { marked: true, id: art.id };
  } catch (e) {
    console.error(`artworks: ${ref} is paid, but "${title}" could not be marked Sold:`, e?.message || e);
    return { marked: false, why: "error" };
  }
}

// ── HELD while a bank payment clears ────────────────────────────
// A bank payment (ACH: stripe.js bankClearing) takes days to clear. Meanwhile its piece is held
// for that buyer: marked Sold like a paid one, so nobody else can buy it. The order keeps what was
// done, in two columns (db/2026-11-21-bank-hold.sql): art_held (THIS hold marked the piece Sold)
// and bank_page (the payment page whose bank payment is clearing). So if that payment fails, only
// a hold it made is undone, and a page that failed long ago can never undo a newer one's
// (otherPageClearing). The same rules as markSoldForOrder: exactly one artwork with exactly the
// order's title, never a print. Never throws: the order's own status is what counts.
const keepsHold = (order) => Object.hasOwn(order || {}, "art_held") && Object.hasOwn(order || {}, "bank_page");
const HOLD_SQL = "db/2026-11-21-bank-hold.sql";

// order: the order as read before (select "*"), now Payment processing. page: the payment page.
// fresh: the order has just turned Payment processing (not a message sent again), so what it kept
// from an earlier bank payment is replaced. Returns { held } (this call marked the piece Sold).
export async function holdArtForOrder(db, order, { page, fresh = false, mail = null } = {}) {
  const title = order?.item_title;
  const ref = `order ${order?.id ?? "(new)"}`;
  let held = false;
  try {
    const rows = await pieceOf(db, order);
    const [art] = rows;
    if (rows.length !== 1) console.warn(`artworks: ${ref}'s bank payment is clearing, but ${rows.length ? "more than one artwork has" : "no artwork has"} the title "${title}"; nothing held`);
    else if (art.isSold !== true && !isPrint(art)) {
      const { data, error } = await db.from("Artworks").update({ isSold: true }).eq("id", art.id).not("isSold", "is", true).select("id");
      if (error) throw new Error(`Artworks write: ${error.message}`);
      held = !!data?.length;
      if (held) console.log(`artworks: "${title}" held (marked Sold) while ${ref}'s bank payment clears`);
    }
  } catch (e) {
    console.error(`artworks: ${ref}'s bank payment is clearing, but "${title}" could not be held:`, e?.message || e);
  }
  if (!keepsHold(order)) {
    console.warn(`artworks: ${ref} can't keep its bank payment's hold until ${HOLD_SQL} is run`);
    return { held };
  }
  const note = { bank_page: page, ...(fresh || held ? { art_held: held } : {}) };
  const { error } = await tryTwice(() => db.from("Orders").update(note).eq("id", order.id));
  if (error) {
    console.error(`artworks: ${ref} could not keep its bank payment's hold:`, error.message || error);
    // Without this note, a failed payment would never put the piece back on sale. The shop is told.
    if (mail && held) await tellShop(mail, { what: `“${title}” may stay Sold if the bank payment fails`,
      lose: `The website marked “${title}” Sold while the bank payment for order ${orderNumber(order)} clears, but could not note that this order is the one holding it. If that payment fails, the piece will not go back on sale by itself.`,
      fix: `If the bank payment for order ${orderNumber(order)} fails, set “${title}” back to Available in Admin → Artworks.`, pieces: [title] });
  }
  return { held };
}

// Is another payment page's bank payment the one clearing for this order now? Then this page is
// an old one, and its failure changes nothing.
export const otherPageClearing = (order, page) => typeof order?.bank_page === "string" && order.bank_page !== "" && order.bank_page !== page;

// The bank payment failed and the order is unpaid again: its piece goes back on sale, if THIS
// order's hold marked it Sold and no other order has paid for it since. Another order's bank
// payment still clearing for the same piece: the hold passes to that order instead.
// "released": back on sale. "kept": stays as it is (not held by this order, or another order's
// now). "check": a person must look: the piece is Sold and the website can't tell whether this
// order's hold did it (HOLD_SQL not run), the title no longer names exactly one artwork, or the
// database failed. "stuck": the piece is dealt with, but the order still says it is holding one (its note
// could not be cleared, even tried twice): the caller tells the shop (heldStuck).
export async function releaseArtForOrder(db, order) {
  const title = order?.item_title;
  const ref = `order ${order?.id ?? "(new)"}`;
  const known = keepsHold(order);
  if (known && order.art_held !== true) return "kept";
  try {
    const { data, error: readErr } = await db.from("Orders").select("id,status").eq("item_title", title)
      .in("status", [...PAID_STATUSES, "processing"]).neq("id", order.id);
    if (readErr) throw new Error(`Orders read: ${readErr.message}`);
    const others = data || [];
    const waiting = others.filter(o => o.status === "processing").map(o => o.id);
    if (others.length) {
      // Paid for by another order (Sold for good), or held for another bank payment.
      if (known && waiting.length && !others.some(o => PAID_STATUSES.has(o.status))) {
        const { error } = await db.from("Orders").update({ art_held: true }).in("id", waiting);
        if (error) throw new Error(`Orders write: ${error.message}`);
      }
    } else {
      const rows = await pieceOf(db, order);
      if (!known) {
        if (rows.length !== 1 || rows[0].isSold !== true || isPrint(rows[0])) return "kept";
        console.warn(`artworks: ${ref}'s bank payment failed; whether "${title}" was held for it is unknown until ${HOLD_SQL} is run, so it stays Sold`);
        return "check";
      }
      if (rows.length !== 1) {
        console.warn(`artworks: ${ref}'s bank payment failed, but ${rows.length ? "more than one artwork has" : "no artwork has"} the title "${title}" now; nothing put back on sale`);
        return "check";
      }
      const { error } = await db.from("Artworks").update({ isSold: false }).eq("id", rows[0].id).eq("isSold", true);
      if (error) throw new Error(`Artworks write: ${error.message}`);
      console.log(`artworks: "${title}" is for sale again (${ref}'s bank payment failed)`);
    }
    if (known) {
      const { error } = await tryTwice(() => db.from("Orders").update({ art_held: false }).eq("id", order.id));
      if (error) {
        console.error(`artworks: ${ref} could not note that its hold is over:`, error.message || error);
        return "stuck";
      }
    }
    return others.length ? "kept" : "released";
  } catch (e) {
    console.error(`artworks: ${ref}'s bank payment failed, but "${title}" could not be put back on sale:`, e?.message || e);
    return "check";
  }
}

// The admin's query (api/admin.js), plus SOLD for the orders it turns paid: Admin -> Orders
// "✓ Mark paid", a Status menu, or "+ Add Order" saved as Paid, Shipped or Delivered. Marked
// only once the database has saved the write. A change between paid statuses (Paid -> Shipped)
// marks nothing: that order didn't just get paid, and Andy may have unticked Sold on purpose.
const FILTERS = new Set(["eq", "neq", "gt", "gte", "lt", "lte", "in", "is", "like", "ilike"]);
const CUTS = new Set(["limit", "range"]); // a write cut short: it may reach fewer orders than a read finds
const NEW_ROWS = new Set(["insert", "upsert"]);

export async function queryMarkingSold(db, table, chain) {
  validateChain(table, chain);
  let turning = [];
  if (table === "Orders") {
    const [first, ...rest] = chain;
    const change = first.a?.[0];
    if (first.m === "update" && PAID_STATUSES.has(change?.status) && rest.some(({ m }) => CUTS.has(m))) {
      // Which orders a write cut short reaches can't be told beforehand, so none is marked; Andy
      // ticks Sold by hand. The admin pages never send one.
      console.warn("artworks: an Orders write with a limit turns orders paid; nothing marked Sold");
    } else if (first.m === "update" && PAID_STATUSES.has(change?.status)) {
      // Which orders this write is about, and whether they were paid already, BEFORE it runs.
      try {
        let q = db.from("Orders").select("id,item_title,status,notes"); // notes: its reference, for the pieces note
        for (const { m, a = [] } of rest) if (FILTERS.has(m)) q = q[m](...a);
        const { data, error } = await q;
        if (error) throw new Error(error.message);
        turning = (data || []).filter(o => !PAID_STATUSES.has(o.status)).map(o => ({ ...o, ...change }));
      } catch (e) {
        console.error("artworks: could not read the orders before they turn paid; nothing will be marked Sold:", e?.message || e);
      }
    } else if (NEW_ROWS.has(first.m)) {
      turning = [].concat(change ?? []).filter(o => o && typeof o === "object" && PAID_STATUSES.has(o.status));
    }
  }
  const result = await runQuery(db, table, chain);
  if (!result.error) for (const order of turning) await markSoldForOrder(db, order);
  return result;
}

// The shop's email for a "stuck" release (see releaseArtForOrder): the order keeps "holding a piece", and
// Admin -> Privacy refuses to erase an order that does (erasePerson.js). It names the order the way Privacy
// does (erasePerson.js orderNumber, the same rule: not imported, since that file imports this one).
const orderNumber = (o) => (o?.invoice_token ? invoiceNumber(o) : cartRef(o) || `#${o?.id}`);
export const heldStuck = (mail, order) => tellShop(mail, { what: `Order ${orderNumber(order)} still says it is holding a piece`,
  lose: `The bank payment for “${order?.item_title}” (order ${orderNumber(order)}) failed and the piece is dealt with, but the website could not clear the order's hold note. Until it is cleared, that order cannot be erased in Admin → Privacy.`,
  fix: `Tell Andy the order number, ${orderNumber(order)}, so he can clear it. Nothing else is needed: the piece itself is correct.`, pieces: [order?.item_title].filter(Boolean) });
