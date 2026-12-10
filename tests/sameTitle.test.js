// Two pieces with ONE title (2026-12-10: two pieces titled "Key lime pie" were both for sale). The shop
// found a piece by its title alone, so neither could be paid by card ("We couldn't find ..."), and a paid
// order marked neither Sold, so the same piece could be sold twice. Now the cart carries each piece's
// artwork id, the server prices that exact piece (its title must be the line's own), and the order keeps
// which piece each row is (order-arts/<ref>.json), so SOLD, the bank hold and its release touch that piece
// only. An order with no id (older carts) keeps the title rule. Stripe and the database are fakes.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { STORE_OPS } from "../api/_lib/storeOps.js";
import { holdArtForOrder, markSoldForOrder, queryMarkingSold, releaseArtForOrder } from "../api/_lib/artworks.js";

const realFetch = globalThis.fetch;
const realConsole = { log: console.log, warn: console.warn, error: console.error };
// Built from pieces: GitHub refuses a push holding anything shaped like a real Stripe key.
const PK = ["pk", "test", "FAKEPUBLISHABLE"].join("_");
const RK = ["rk", "test", "FAKEKEYFORTESTS"].join("_");
beforeEach(() => {
  process.env.STRIPE_SECRET_KEY = RK;
  process.env.STRIPE_PUBLISHABLE_KEY = PK;
  for (const k of Object.keys(realConsole)) console[k] = () => {};
});
afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_PUBLISHABLE_KEY;
  Object.assign(console, realConsole);
});

// ── fakes ───────────────────────────────────────────────────────

// Stripe: makes embedded payment pages, tells about one, and can be told one was paid.
function fakeStripe() {
  const sessions = new Map(), calls = [];
  const reply = (status, json) => ({ ok: status < 400, status, json: async () => json });
  globalThis.fetch = async (url, init = {}) => {
    const body = init.body ? new URLSearchParams(init.body) : null;
    calls.push({ url: String(url), method: init.method, body });
    const path = String(url).replace("https://api.stripe.com/v1", "");
    if (init.method === "POST" && path === "/checkout/sessions") {
      const id = `cs_test_same${String(sessions.size + 1).padStart(14, "0")}`;
      let total = 0;
      for (let i = 0; body.has(`line_items[${i}][quantity]`); i++) total += Number(body.get(`line_items[${i}][price_data][unit_amount]`));
      const metadata = {};
      for (const [k, v] of body) { const m = /^metadata\[(.+)\]$/.exec(k); if (m) metadata[m[1]] = v; }
      const s = { id, object: "checkout.session", status: "open", payment_status: "unpaid", amount_total: total, currency: "usd", metadata, client_secret: `${id}_secret_FAKE` };
      sessions.set(id, s);
      return reply(200, s);
    }
    const one = /^\/checkout\/sessions\/([^/?]+)$/.exec(path);
    if (init.method === "GET" && one) {
      const s = sessions.get(one[1]);
      return s ? reply(200, { ...s }) : reply(404, { error: { code: "resource_missing", message: "No such checkout.session" } });
    }
    throw new Error(`unexpected Stripe call: ${init.method} ${url}`);
  };
  const last = () => [...sessions.values()].at(-1);
  return { calls, last, pay: (id = last().id) => Object.assign(sessions.get(id), { status: "complete", payment_status: "paid" }) };
}

// The shop's tables and its private Storage notes, the way supabase-js uses them.
function fakeDb(tables) {
  const files = {}, writes = [];
  let nextId = 1000;
  const db = { tables, files, writes };
  db.from = (table) => {
    const rows = (tables[table] ||= []);
    const tests = [];
    let op = "select", payload = null, returning = false, single = false, lim = null;
    const q = {
      select: () => { if (op !== "select") returning = true; return q; },
      insert: (v) => { op = "insert"; payload = v; return q; },
      update: (v) => { op = "update"; payload = v; return q; },
      eq: (k, v) => { tests.push(r => String(r[k]) === String(v)); return q; },
      neq: (k, v) => { tests.push(r => String(r[k]) !== String(v)); return q; },
      ilike: (k, v) => { tests.push(r => String(r[k] ?? "").toLowerCase() === v.replace(/\\(.)/g, "$1").toLowerCase()); return q; },
      in: (k, list) => { tests.push(r => list.map(String).includes(String(r[k]))); return q; },
      not: (k, o, v) => { tests.push(r => (v === null ? r[k] != null : r[k] !== v)); return q; },
      order: () => q,
      limit: (n) => { lim = n; return q; },
      maybeSingle: () => { single = true; return q; },
      then: (ok, bad) => Promise.resolve().then(() => {
        let hit = rows.filter(r => tests.every(t => t(r)));
        if (op === "select") {
          hit = hit.slice(0, lim ?? undefined).map(r => ({ ...r }));
          return { data: single ? (hit[0] ?? null) : hit, error: null };
        }
        if (op === "update") {
          hit.forEach(r => Object.assign(r, payload));
          writes.push({ table, op, payload, ids: hit.map(r => r.id) });
          return { data: returning ? hit.map(r => ({ id: r.id })) : null, error: null };
        }
        const added = [].concat(payload).map(r => ({ id: nextId++, ...r }));
        rows.push(...added);
        writes.push({ table, op, payload });
        return { data: returning ? added.map(r => ({ id: r.id })) : null, error: null };
      }).then(ok, bad),
    };
    return q;
  };
  db.storage = {
    async createBucket() { return { data: {}, error: null }; },
    from: () => ({
      async download(path) {
        return files[path] == null ? { data: null, error: { message: "Object not found", statusCode: "404" } } : { data: new Blob([files[path]]), error: null };
      },
      async list(dir) {
        const names = Object.keys(files).filter(f => f.startsWith(`${dir}/`)).map(f => f.slice(dir.length + 1)).filter(n => !n.includes("/")).sort();
        return { data: names.map(name => ({ name })), error: null };
      },
      async upload(path, blob, { upsert }) {
        if (!upsert && files[path] != null) return { data: null, error: { message: "The resource already exists", statusCode: "409" } };
        files[path] = await blob.text();
        return { data: { path }, error: null };
      },
    }),
  };
  return db;
}

const mailbox = () => { const sent = []; return { sender: "shop@fonkiart.com", sent, send: async (m) => { sent.push(m); } }; };

// ── the shop: two pieces titled "Key lime pie", at different prices ──

const PIE = "Key lime pie";
const SMALL = 1796775554386, LARGE = 1796778853078; // the ids as the live catalogue has them
const art = (over) => ({ title: PIE, image: null, isSold: false, category: "Food", salePrice: null, isCollectorsOnly: false, ...over });
const shop = () => fakeDb({
  Settings: [{ id: 1, couponDiscount: 15 }],
  Leads: [],
  Clients: [],
  Orders: [],
  Artworks: [
    art({ id: SMALL, price: 300 }),
    art({ id: LARGE, price: 500 }),
    art({ id: 42, title: "Madame Mango", price: 250 }),
  ],
});
const piece = (db, id) => db.tables.Artworks.find(a => a.id === id);
const customer = { firstName: "Jane", lastName: "Test", email: "jane@example.test", phone: "", address: "1 Main", city: "Miami", state: "FL", zip: "33101", country: "USA" };
const checkout = (items) => ({ customer, orderRef: "FA-2710", couponCode: "", items, total: 1, embedded: true });
const cartCard = (db, items, mail = mailbox()) => STORE_OPS["cart-card"](db, { body: checkout(items) }, mail);
const zelle = (db, items, mail = mailbox()) => STORE_OPS.order(db, { body: { ...checkout(items), method: "zelle" } }, mail);
const webhook = (db, id) => STORE_OPS["stripe-event"](db, { body: { type: "checkout.session.completed", data: { object: { id } } } }, mailbox());
const unit = (stripe, n) => stripe.last() && stripe.calls.at(-1).body.get(`line_items[${n}][price_data][unit_amount]`);
const noteOf = (db, ref) => JSON.parse(db.files[`order-arts/${ref}.json`] ?? "null");
const refused = (status) => (e) => e.status === status;

// ── 1. card: each piece priced by its own id ────────────────────

test("card checkout prices EACH same-titled piece by its own id", async () => {
  for (const [id, cents] of [[SMALL, "30000"], [LARGE, "50000"]]) {
    const stripe = fakeStripe();
    const db = shop();
    const out = await cartCard(db, [{ title: PIE, amount: 1, id }]);
    assert.ok(out.session, `a card form opened for ${id}`);
    assert.equal(unit(stripe, 0), cents, `${id}: its own price`);
    assert.deepEqual(db.tables.Orders.map(r => [r.item_title, r.amount]), [[PIE, Number(cents) / 100]]);
    // The order keeps which piece its row is: ids and titles only, nobody's details.
    const note = noteOf(db, out.ref);
    assert.deepEqual(note, { lines: [{ row: out.ids[0], title: PIE, art: String(id) }] });
    assert.doesNotMatch(JSON.stringify(note), /@|Jane|Miami/);
  }
  // Both in one cart: two lines, each at its own price; the id may also come as a string.
  const stripe = fakeStripe();
  const db = shop();
  const out = await cartCard(db, [{ title: PIE, amount: 1, id: String(LARGE) }, { title: PIE, amount: 1, id: SMALL }]);
  assert.deepEqual([unit(stripe, 0), unit(stripe, 1)], ["50000", "30000"]);
  assert.deepEqual(noteOf(db, out.ref).lines.map(l => l.art), [String(LARGE), String(SMALL)]);
});

test("paying the same order again (cart-again) re-prices each row by the piece its order noted", async () => {
  fakeStripe();
  const db = shop();
  const out = await cartCard(db, [{ title: PIE, amount: 1, id: LARGE }]);
  // No page to vouch (it is not named), so today's Artworks price must match the row: the $500 piece's.
  const again = await STORE_OPS["cart-again"](db, { body: { ref: out.ref, ids: out.ids, email: customer.email, titles: [PIE], embedded: true } }, mailbox());
  assert.ok(again.session, "a new card form for the same order");
  assert.equal(again.total, 500);
});

// ── 2. SOLD: only the bought piece ──────────────────────────────

test("paid by card: ONLY the bought id is marked Sold, never its twin", async () => {
  const stripe = fakeStripe();
  const db = shop();
  await cartCard(db, [{ title: PIE, amount: 1, id: LARGE }]);
  stripe.pay();
  assert.deepEqual(await webhook(db, stripe.last().id), { received: true, paid: true });
  assert.equal(db.tables.Orders[0].status, "paid");
  assert.deepEqual([piece(db, LARGE).isSold, piece(db, SMALL).isSold], [true, false]);
});

test("a Zelle order marked paid in Admin: ONLY its id is marked Sold, and the piece was held for that buyer only", async () => {
  fakeStripe();
  const db = shop();
  await zelle(db, [{ title: PIE, amount: 300, id: SMALL }]);
  const row = db.tables.Orders[0];
  assert.equal(row.amount, 300, "the $300 piece's own price");
  assert.deepEqual(Object.keys(db.files).filter(f => f.startsWith("holds/")).map(f => f.split("/")[1]), [String(SMALL)], "held: that piece only");
  const { error } = await queryMarkingSold(db, "Orders", [{ m: "update", a: [{ status: "paid" }] }, { m: "eq", a: ["id", row.id] }]);
  assert.equal(error ?? null, null);
  assert.deepEqual([piece(db, SMALL).isSold, piece(db, LARGE).isSold], [true, false]);
});

// ── 3. the bank hold and its release: only that piece ───────────

test("a bank payment's hold, and its release when it fails, touch ONLY that id", async () => {
  fakeStripe();
  const db = shop();
  const out = await cartCard(db, [{ title: PIE, amount: 1, id: SMALL }]);
  const row = Object.assign(db.tables.Orders[0], { status: "processing", art_held: null, bank_page: null });
  assert.deepEqual(await holdArtForOrder(db, { ...row }, { page: "cs_test_bank", fresh: true }), { held: true });
  assert.deepEqual([piece(db, SMALL).isSold, piece(db, LARGE).isSold], [true, false], "held: that piece only");
  assert.equal(row.art_held, true);
  piece(db, LARGE).isSold = true; // its twin sold meanwhile to someone else: the release must leave it
  Object.assign(row, { status: "pending" });
  assert.equal(await releaseArtForOrder(db, { ...row }), "released");
  assert.deepEqual([piece(db, SMALL).isSold, piece(db, LARGE).isSold], [false, true], "released: that piece only");
  assert.ok(out.ref);
});

// ── 4. an id that is not the line's piece: refused ──────────────

test("an id whose title isn't the line's own is refused (409): nothing saved, nothing charged", async () => {
  for (const items of [
    [{ title: PIE, amount: 1, id: 42 }],              // the id of "Madame Mango" ($250), named as a Key lime pie
    [{ title: "Madame Mango", amount: 1, id: LARGE }], // the $500 piece's id under a cheaper title
  ]) {
    const stripe = fakeStripe();
    const db = shop();
    await assert.rejects(cartCard(db, items), refused(409));
    assert.equal(db.tables.Orders.length, 0, "nothing saved");
    assert.equal(stripe.calls.length, 0, "no card page");
  }
});

// ── 5. and 6. orders with no id: the title rule, as before ──────

test("no id and a unique title: works as before", async () => {
  const stripe = fakeStripe();
  const db = shop();
  const out = await cartCard(db, [{ title: "Madame Mango", amount: 1 }]);
  assert.equal(unit(stripe, 0), "25000");
  assert.equal(noteOf(db, out.ref), null, "no note: nothing named by id");
  // An old order (no note): Sold by its unique title.
  const old = { id: 7, item_title: "Madame Mango", status: "paid", notes: "Order Ref: FA-1717 · Ana" };
  assert.deepEqual(await markSoldForOrder(db, old), { marked: true, id: 42 });
});

test("no id and a shared title: card refused as before (never a guess at the price), and Sold marks neither", async () => {
  const stripe = fakeStripe();
  const db = shop();
  await assert.rejects(cartCard(db, [{ title: PIE, amount: 1 }]), (e) => e.status === 409 && /couldn't find “Key lime pie”/.test(e.message));
  assert.equal(stripe.calls.length, 0);
  assert.equal(db.tables.Orders.length, 0);
  const old = { id: 8, item_title: PIE, status: "paid", notes: "Order Ref: FA-1718 · Ana" };
  assert.deepEqual(await markSoldForOrder(db, old), { marked: false, why: "more than one" });
  assert.deepEqual([piece(db, SMALL).isSold, piece(db, LARGE).isSold], [false, false]);
  // A note that names another title for its row (the piece was renamed since) is not trusted either.
  db.files["order-arts/FA-1718.json"] = JSON.stringify({ lines: [{ row: 8, title: "Lemon tart", art: String(LARGE) }] });
  assert.equal((await markSoldForOrder(db, old)).marked, false);
  assert.equal(piece(db, LARGE).isSold, false);
});
