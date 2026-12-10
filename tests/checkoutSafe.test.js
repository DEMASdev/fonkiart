// A safe checkout (the owner, 2026-12-10): one piece, one collector; a Private Collectors Room piece only
// for a signed-in collector; Venmo offered exactly when the shop's Venmo name is in Admin -> Settings.
//  1. ONE PIECE, ONE BUYER (api/_lib/pieceHold.js): before anyone is told how to send money for an
//     original (Zelle, Venmo, Cash App: op "cart-check" with holdFor) or a card form opens for it
//     ("cart-card"), the server holds it for them. Two at the same moment: exactly one goes on, and the
//     other hears src/lib/spokenFor.js's line BEFORE any money moves. A hold that never becomes a paid
//     order lets go by itself.
//  2. THE ROOM'S PIECES STAY IN THE ROOM: the server refuses a collectors-only piece to anyone who isn't
//     signed in as a collector, whatever the browser says.
//  3. VENMO (src/lib/payWays.js): shown when its name is filled in, hidden when it is empty.
// Before 2026-12-10 the shop let both through: the first two parts FAIL on the server as it was then.
// Everything here is FAKE: the database, Storage, Stripe and the mailbox are stand-ins; nothing is sent.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { STORE_OPS } from "../api/_lib/storeOps.js";
import { holdPieces, HOLD_MS } from "../api/_lib/pieceHold.js";
import { FOUND_LINE, foundLine, roomLine, isSpokenFor } from "../src/lib/spokenFor.js";
import { cartWays, payRows } from "../src/lib/payWays.js";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const MINUTE = 60 * 1000;

// ── stand-ins ───────────────────────────────────────────────────

// The shop's tables, its sign-ins and its private Storage notes, the way supabase-js uses them. A note
// written with upsert false where one is already: refused (409), as Storage keeps one file per name; the
// check and the write happen at once. storageDown: every Storage call fails. log: what was asked, in order.
function fakeDb(tables, { users = {} } = {}) {
  const files = {}, log = [], writes = [];
  let nextId = 1000;
  const db = { tables, files, log, writes, storageDown: false };
  db.from = (table) => {
    const rows = (tables[table] ||= []);
    const tests = [];
    let op = "select", payload = null, returning = false, single = false, lim = null, sort = null;
    const q = {
      select: () => { if (op !== "select") returning = true; return q; },
      insert: (v) => { op = "insert"; payload = v; return q; },
      update: (v) => { op = "update"; payload = v; return q; },
      delete: () => { op = "delete"; return q; },
      eq: (k, v) => { tests.push(r => String(r[k]) === String(v)); return q; },
      ilike: (k, v) => { tests.push(r => String(r[k] ?? "").toLowerCase() === v.replace(/\\(.)/g, "$1").toLowerCase()); return q; },
      in: (k, list) => { tests.push(r => list.map(String).includes(String(r[k]))); return q; },
      not: (k, o, v) => { tests.push(r => (v === null ? r[k] != null : r[k] !== v)); return q; },
      order: (k, { ascending = true } = {}) => { sort = { k, ascending }; return q; },
      limit: (n) => { lim = n; return q; },
      maybeSingle: () => { single = true; return q; },
      then: (ok, bad) => Promise.resolve().then(() => {
        let hit = rows.filter(r => tests.every(t => t(r)));
        if (op === "select") {
          if (sort) hit = [...hit].sort((a, b) => (a[sort.k] - b[sort.k]) * (sort.ascending ? 1 : -1));
          hit = hit.slice(0, lim ?? undefined).map(r => ({ ...r }));
          return { data: single ? (hit[0] ?? null) : hit, error: null };
        }
        if (op === "update") {
          hit.forEach(r => Object.assign(r, payload));
          writes.push({ table, op, payload });
          return { data: returning ? hit.map(r => ({ id: r.id })) : null, error: null };
        }
        if (op === "delete") { tables[table] = rows.filter(r => !hit.includes(r)); return { data: null, error: null }; }
        const added = [].concat(payload).map(r => ({ id: nextId++, ...r }));
        rows.push(...added);
        writes.push({ table, op, payload });
        return { data: returning ? added.map(r => ({ id: r.id })) : null, error: null };
      }).then(ok, bad),
    };
    return q;
  };
  const down = () => ({ data: null, error: { message: "Storage is down", statusCode: "500" } });
  db.storage = {
    async createBucket() { return { data: {}, error: null }; },
    from: () => ({
      async download(path) {
        if (db.storageDown) return down();
        return files[path] == null ? { data: null, error: { message: "Object not found", statusCode: "404" } } : { data: new Blob([files[path]]), error: null };
      },
      async list(dir, { limit = 100, offset = 0 } = {}) {
        log.push(`list ${dir}`);
        if (db.storageDown) return down();
        const names = Object.keys(files).filter(f => f.startsWith(`${dir}/`) && !f.slice(dir.length + 1).includes("/")).map(f => ({ name: f.slice(dir.length + 1) })).sort((a, c) => (a.name < c.name ? -1 : 1));
        return { data: names.slice(offset, offset + limit), error: null };
      },
      async upload(path, blob, { upsert } = {}) {
        const text = await blob.text();
        log.push(`upload ${path}`);
        if (db.storageDown) return down();
        if (!upsert && files[path] != null) return { data: null, error: { message: "The resource already exists", statusCode: "409" } };
        files[path] = text;
        return { data: { path }, error: null };
      },
      async remove() { return { data: null, error: null }; },
    }),
  };
  // A sign-in token -> its account, as Supabase's auth.getUser answers it.
  db.auth = { async getUser(token) { const user = users[token]; return user ? { data: { user }, error: null } : { data: { user: null }, error: { message: "invalid token" } }; } };
  return db;
}

// Stripe: makes embedded card pages and remembers what was asked. Nothing real is called.
function fakeStripe() {
  const pages = [];
  globalThis.fetch = async (url, init = {}) => {
    const path = String(url).replace("https://api.stripe.com/v1", "");
    const body = init.body ? new URLSearchParams(init.body) : null;
    const reply = (status, json) => ({ ok: status < 400, status, json: async () => json });
    if (init.method === "POST" && path === "/checkout/sessions") {
      const id = `cs_test_safe${String(pages.length + 1).padStart(14, "0")}`;
      const page = { id, object: "checkout.session", status: "open", payment_status: "unpaid", client_secret: `${id}_secret_FAKE`, body };
      pages.push(page);
      return reply(200, page);
    }
    const one = /^\/checkout\/sessions\/([^/?]+)$/.exec(path);
    if (init.method === "GET" && one) { const p = pages.find(x => x.id === one[1]); return p ? reply(200, p) : reply(404, { error: { code: "resource_missing" } }); }
    throw new Error(`unexpected Stripe call: ${init.method} ${url}`);
  };
  return pages;
}

const mailbox = () => { const sent = []; return { sender: "shop@fonkiart.test", sent, send: async (m) => { sent.push(m); } }; };

const realFetch = globalThis.fetch;
const realConsole = { log: console.log, warn: console.warn, error: console.error };
let said;
beforeEach(() => {
  // The card side's keys, as Vercel holds them, built from pieces (no key-shaped text in the repo).
  process.env.STRIPE_SECRET_KEY = ["rk", "test", "SAFEFAKE"].join("_");
  process.env.STRIPE_PUBLISHABLE_KEY = ["pk", "test", "SAFEFAKE"].join("_");
  said = [];
  for (const k of Object.keys(realConsole)) console[k] = (...a) => said.push(a.map(String).join(" "));
});
afterEach(() => {
  Object.assign(console, realConsole);
  globalThis.fetch = realFetch;
  delete process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_PUBLISHABLE_KEY;
});

// ── the shop (made up) ──────────────────────────────────────────

const art = (over) => ({ id: "11", title: "Sea Glass Morning", image: "https://img.example.test/sea.jpg", isSold: false, category: "Ocean life", price: 900, salePrice: null, isCollectorsOnly: false, ...over });
const shop = () => fakeDb({
  Settings: [{ id: 1, couponDiscount: 15 }],
  Leads: [],
  Clients: [],
  Orders: [],
  Artworks: [
    art({}),
    art({ id: "12", title: "Coral Evening", price: 700 }),
    art({ id: "13", title: "Mini Florecita Print", category: "Art Prints", price: 45 }),
    art({ id: "14", title: "The Room Piece", price: 2400, isCollectorsOnly: true }),
  ],
}, {
  users: {
    "token-collector": { email: "member@collector.test", email_confirmed_at: "2026-11-01T10:00:00Z", user_metadata: { role: "collector" } },
    "token-buyer": { email: "guest@buyer.test", email_confirmed_at: "2026-11-01T10:00:00Z", user_metadata: { role: "buyer" } },
    "token-unconfirmed": { email: "new@collector.test", email_confirmed_at: null, user_metadata: {} },
  },
});
const person = (email) => ({ firstName: "Test", lastName: "Collector", email, phone: "", address: "1 Gallery Way", city: "IslaMorada", state: "FL", zip: "33036", country: "USA" });
const req = (body, token) => ({ body, headers: token ? { authorization: `Bearer ${token}` } : {} });
const cartCheck = (db, titles, email, token) => STORE_OPS["cart-check"](db, req({ items: titles.map(title => ({ title })), ...(email ? { holdFor: [email] } : {}) }, token));
const order = (db, titles, email, token, mail = mailbox()) => STORE_OPS.order(db, req({ customer: person(email), orderRef: "FA-3001", couponCode: "", items: titles.map(title => ({ title, amount: 1 })), total: titles.length }, token), mail);
const cartCard = (db, titles, email, token) => STORE_OPS["cart-card"](db, req({ customer: person(email), orderRef: "FA-3002", couponCode: "", items: titles.map(title => ({ title, amount: 1 })), total: titles.length, embedded: true }, token), mailbox());
const orderRows = (db) => db.tables.Orders;
const ONE = ["Sea Glass Morning"];

// ── 1. one piece, one buyer ─────────────────────────────────────

test("two collectors ask for the same piece at the same moment, before Zelle, Venmo or Cash App: exactly one is told how to send money; the other hears the line first", async () => {
  const db = shop();
  const [a, b] = await Promise.all([cartCheck(db, ONE, "ana@collector.test"), cartCheck(db, ONE, "ben@collector.test")]);
  const told = [a, b].filter(r => r.sold.length === 0);
  const refused = [a, b].filter(r => r.sold.length > 0);
  assert.equal(told.length, 1, "exactly one goes on to the steps to send money");
  assert.equal(refused.length, 1);
  assert.deepEqual(refused[0].sold, [{ title: "Sea Glass Morning", line: FOUND_LINE }]);
  // The instrument: both really raced (each looked before either wrote), so this was the hard case.
  const firstWrite = db.log.findIndex(l => l.startsWith("upload holds/"));
  assert.equal(db.log.slice(0, firstWrite).filter(l => l === "list holds/11").length, 2, `both looked before either wrote: ${db.log}`);
  assert.equal(FOUND_LINE, "This piece has just found its collector. Explore the collection for another favourite.");
});

test("ten collectors at once: still exactly one", async () => {
  const db = shop();
  const all = await Promise.all(Array.from({ length: 10 }, (_, n) => cartCheck(db, ONE, `c${n}@collector.test`)));
  assert.equal(all.filter(r => r.sold.length === 0).length, 1);
  assert.ok(all.filter(r => r.sold.length).every(r => r.sold[0].line === FOUND_LINE));
});

test("two collectors at once by card: one card form opens; the other is refused with the line, nothing saved for them and Stripe never asked", async () => {
  const db = shop();
  const pages = fakeStripe();
  const got = await Promise.allSettled([cartCard(db, ONE, "ana@collector.test"), cartCard(db, ONE, "ben@collector.test")]);
  const ok = got.filter(g => g.status === "fulfilled");
  const no = got.filter(g => g.status === "rejected");
  assert.equal(ok.length, 1, `exactly one card form: ${got.map(g => g.reason?.message)}`);
  assert.equal(no[0].reason.status, 409);
  assert.equal(no[0].reason.message, FOUND_LINE);
  assert.ok(isSpokenFor(no[0].reason.message), "the checkout knows it, and shows it calmly on the ways to pay");
  assert.equal(pages.length, 1, "one Stripe page");
  assert.equal(orderRows(db).length, 1, "one order saved");
});

test("a card page closes after 40 minutes, inside the 45 a card hold lasts: a page can never take the money once its hold lets go", async () => {
  const db = shop();
  const pages = fakeStripe();
  const before = Math.floor(Date.now() / 1000);
  await cartCard(db, ONE, "ana@collector.test");
  const closes = Number(pages[0].body.get("expires_at"));
  assert.ok(closes >= before + 40 * 60 && closes <= before + 40 * 60 + 5, `the page closes in 40 minutes: ${closes - before}s`);
  assert.equal(HOLD_MS.card, 45 * MINUTE);
  assert.ok(HOLD_MS.card > 40 * MINUTE);
});

test("the same collector twice (Continue again, another tab): still theirs, nothing refused", async () => {
  const db = shop();
  const [a, b] = await Promise.all([cartCheck(db, ONE, "ana@collector.test"), cartCheck(db, ONE, "Ana@Collector.test ")]);
  assert.deepEqual([a.sold, b.sold], [[], []]);
  const card = await (fakeStripe(), cartCard(db, ONE, "ana@collector.test"));
  assert.ok(card.ref, "then paying by card: still theirs");
});

test("a hold lets go by itself: 30 minutes for the steps to send money, then the piece is free again", async () => {
  const db = shop();
  const piece = [{ title: "Sea Glass Morning", art: art({}) }];
  const t0 = Date.parse("2026-12-10T15:00:00Z");
  assert.deepEqual(await holdPieces(db, piece, { emails: ["ana@collector.test"], why: "look" }, t0), { taken: [] });
  assert.deepEqual(await holdPieces(db, piece, { emails: ["ben@collector.test"], why: "look" }, t0 + 29 * MINUTE), { taken: ["Sea Glass Morning"] });
  assert.deepEqual(await holdPieces(db, piece, { emails: ["ben@collector.test"], why: "look" }, t0 + 31 * MINUTE), { taken: [] });
  assert.deepEqual(await holdPieces(db, piece, { emails: ["ana@collector.test"], why: "look" }, t0 + 32 * MINUTE), { taken: ["Sea Glass Morning"] }, "now it is the second collector's");
});

test("a cart that can't go ahead keeps nothing from anyone: the other pieces it held are let go at once", async () => {
  const db = shop();
  assert.deepEqual((await cartCheck(db, ["Coral Evening"], "ben@collector.test")).sold, []);
  const a = await cartCheck(db, ["Sea Glass Morning", "Coral Evening"], "ana@collector.test");
  assert.deepEqual(a.sold, [{ title: "Coral Evening", line: foundLine("Coral Evening", false) }]);
  assert.match(a.sold[0].line, /^“Coral Evening” has just found its collector\./);
  assert.deepEqual((await cartCheck(db, ONE, "cleo@collector.test")).sold, [], "Sea Glass Morning was let go");
});

test("'I've Sent the Payment': the piece stays held 48 hours while the shop looks for the money; the order deleted in Admin, it is free at once", async () => {
  const db = shop();
  await cartCheck(db, ONE, "ana@collector.test");
  await order(db, ONE, "ana@collector.test");
  assert.equal(HOLD_MS.sent, 48 * 60 * MINUTE);
  assert.equal((await cartCheck(db, ONE, "ben@collector.test")).sold[0].line, FOUND_LINE);
  db.tables.Orders = [];
  assert.deepEqual((await cartCheck(db, ONE, "ben@collector.test")).sold, [], "no order: the hold lets go");
});

test("an order by Zelle, Venmo or Cash App is never refused for a hold (the money may have moved): the shop's email says to check both", async () => {
  const db = shop();
  await cartCheck(db, ONE, "ana@collector.test");
  const mail = mailbox();
  const out = await order(db, ONE, "ben@collector.test", undefined, mail);
  assert.ok(out.ref);
  const shopMail = mail.sent.find(m => m.to === mail.sender);
  assert.match(shopMail.htmlContent, /held for another collector&#39;s order|held for another collector's order/);
});

test("prints are never held (there are several copies): two at once both go on, and no note is written", async () => {
  const db = shop();
  const both = await Promise.all([cartCheck(db, ["Mini Florecita Print"], "ana@collector.test"), cartCheck(db, ["Mini Florecita Print"], "ben@collector.test")]);
  assert.deepEqual(both.map(r => r.sold), [[], []]);
  assert.deepEqual(Object.keys(db.files), []);
});

test("a hold never keeps the email itself, only a fingerprint", async () => {
  const db = shop();
  await cartCheck(db, ONE, "ana@collector.test");
  await order(db, ONE, "ana@collector.test");
  const notes = Object.values(db.files).join("\n");
  assert.ok(notes.length > 0);
  assert.ok(!/@/.test(notes), `no email in a hold: ${notes}`);
});

test("Storage out of reach: the checkout goes on as before holds existed, and the log says so", async () => {
  const db = shop();
  db.storageDown = true;
  assert.deepEqual((await cartCheck(db, ONE, "ana@collector.test")).sold, []);
  assert.ok(said.some(l => /couldn't hold the pieces, going on without a hold/.test(l)), said.join("\n"));
});

// ── 2. the Room's pieces stay in the Room ───────────────────────

const ROOM = ["The Room Piece"];
test("a collectors-only piece: a guest is told it is the Collectors Room's, and the server refuses their order and their card form", async () => {
  const db = shop();
  assert.deepEqual((await cartCheck(db, ROOM, "guest@buyer.test")).sold, [{ title: "The Room Piece", line: roomLine("The Room Piece") }]);
  const mail = mailbox();
  await assert.rejects(order(db, ROOM, "guest@buyer.test", undefined, mail), (e) => e.status === 409 && e.message === roomLine("The Room Piece"));
  assert.equal(orderRows(db).length, 0, "nothing saved");
  assert.equal(mail.sent.length, 0, "no email");
  const pages = fakeStripe();
  await assert.rejects(cartCard(db, ROOM, "guest@buyer.test"), (e) => e.status === 409 && isSpokenFor(e.message));
  assert.equal(pages.length, 0, "Stripe never asked");
  assert.equal(orderRows(db).length, 0);
});

test("a collectors-only piece: refused to a buyer's account and to an email not confirmed yet; a signed-in collector buys it", async () => {
  const db = shop();
  for (const token of ["token-buyer", "token-unconfirmed", "token-nobody"]) {
    await assert.rejects(order(db, ROOM, "guest@buyer.test", token), (e) => e.status === 409, token);
  }
  assert.equal(orderRows(db).length, 0);
  assert.deepEqual((await cartCheck(db, ROOM, "member@collector.test", "token-collector")).sold, []);
  const out = await order(db, ROOM, "member@collector.test", "token-collector");
  assert.ok(out.ref, "the collector's order is saved");
  fakeStripe();
  const db2 = shop();
  const card = await cartCard(db2, ROOM, "member@collector.test", "token-collector");
  assert.ok(card.ref, "and by card");
});

// ── 3. Venmo ────────────────────────────────────────────────────

const venmo = (settings) => payRows({ ...cartWays(settings), ways: ["card"] }).some(r => r.id === "venmo");
test("Venmo at checkout: hidden while its name in Admin -> Settings is empty, shown once it is filled in", () => {
  assert.equal(venmo({}), false, "no settings");
  assert.equal(venmo({ venmoHandle: "" }), false, "empty");
  assert.equal(venmo({ venmoHandle: "   " }), false, "spaces only");
  assert.equal(venmo({ venmoHandle: "@Shop-Venmo-Test" }), true, "filled in");
  const form = read("src/admin/SettingsForm.jsx");
  assert.match(form, /value=\{s\.venmoHandle\|\|""\}/, "Admin -> Settings has the Venmo name");
  assert.match(form, /Leave blank to hide Venmo/);
});
