// An order paid by hand (Zelle, Venmo, Cash App): its amounts are the shop's own, its number is its own,
// and its buyer finds it whatever capitals they typed. Also the question the checkout asks first
// (op "cart-check"), and the cart that shows today's prices (src/lib/liveCart.js).
// FAKE data only: the database and the email sender are stand-ins, and nothing is sent anywhere.
import { test } from "node:test";
import assert from "node:assert/strict";
import { load, read, quiet } from "./parts/screen.js";

const store = () => load("api/_lib/storeOps.js");
// The shop's tables the way supabase-js reads and writes them. fail: { "Orders.update": "why" }.
function fakeDb(tables = {}, { fail = {}, nextId = 1000 } = {}) {
  const writes = [], asked = [];
  let id = nextId;
  // As Postgres does it: "%" any letters, "_" any one, a backslash makes the next one itself; no capitals.
  const like = (v) => new RegExp(`^${String(v).replace(/\\[\s\S]|[%_]|[^\w]/g, (c) => (c === "%" ? "[\\s\\S]*" : c === "_" ? "[\\s\\S]" : `\\${c.at(-1)}`))}$`, "i");
  const from = (table) => {
    const tests = [];
    let op = "select", payload = null, returning = false, single = false, lim = null;
    const q = {
      select: () => { if (op !== "select") returning = true; return q; },
      insert: (v) => { op = "insert"; payload = v; return q; },
      update: (v) => { op = "update"; payload = v; return q; },
      eq: (k, v) => { asked.push([table, "eq", k, v]); tests.push((r) => String(r[k]) === String(v)); return q; },
      ilike: (k, v) => { asked.push([table, "ilike", k, v]); const re = like(v); tests.push((r) => re.test(String(r[k] ?? ""))); return q; },
      in: (k, list) => { tests.push((r) => list.map(String).includes(String(r[k]))); return q; },
      order: () => q,
      limit: (n) => { lim = n; return q; },
      single: () => { single = true; return q; },
      maybeSingle: () => { single = true; return q; },
      then: (ok, bad) => Promise.resolve().then(() => {
        const no = fail[`${table}.${op}`];
        if (no) return { data: null, error: { message: no } };
        const rows = (tables[table] ||= []);
        if (op === "insert") { const added = [].concat(payload).map((r) => ({ id: id++, ...r })); rows.push(...added); writes.push({ table, op, payload }); return { data: returning ? added.map((r) => ({ id: r.id })) : null, error: null }; }
        const hit = rows.filter((r) => tests.every((t) => t(r)));
        if (op === "update") { hit.forEach((r) => Object.assign(r, payload)); writes.push({ table, op, payload }); return { data: returning ? hit.map((r) => ({ id: r.id })) : null, error: null }; }
        const out = hit.slice(0, lim ?? undefined).map((r) => ({ ...r }));
        return { data: single ? out[0] ?? null : out, error: null };
      }).then(ok, bad),
    };
    return q;
  };
  return { from, tables, writes, asked, auth: { getUser: async (t) => ({ data: { user: tables.signedIn?.[t] || null }, error: null }) } };
}
// The server's small private notes (systemNote.js), none written yet: Track My Order and the welcome
// gift note when they last emailed someone (api/_lib/emailOnly.js).
const noNotes = () => { const files = {}; return { files, from: () => ({
  download: async (f) => (f in files ? { data: { text: async () => files[f] }, error: null } : { data: null, error: { statusCode: "404", message: "not found" } }),
  upload: async (f, blob) => { files[f] = await blob.text(); return { error: null }; },
}) }; };
const mailbox = () => { const sent = []; return { sender: "shop@fonkiart.com", sent, send: async (m) => { sent.push(m); } }; };
const ART = [
  { id: 1, title: "Ocean", price: 950, salePrice: null, isSold: false }, { id: 2, title: "Palms", price: "350", salePrice: "300", isSold: false },
  { id: 3, title: "Gone", price: 500, isSold: true }, { id: 4, title: "Ask me", price: null, isSold: false },
];
const shop = (over = {}, opts) => fakeDb({ Settings: [{ id: 1, couponDiscount: 15 }], Leads: [{ id: 7, email: "ana@example.com", coupon_code: "FK-AAAA-BBBB", coupon_used: false }], Orders: [], Clients: [], Artworks: structuredClone(ART), ...over }, opts);
const buy = (titles, over = {}) => ({
  customer: { firstName: "Ana", lastName: "Test", email: "ana@example.com", phone: "", address: "1 Main", city: "Miami", state: "FL", zip: "33101", country: "USA" },
  items: titles.map((title) => ({ title, amount: 1 })), total: titles.length, couponCode: "", ...over,
});
const orders = (db) => db.tables.Orders.filter((o) => o.id >= 1000);

test("by hand: the amounts are the shop's own, the order's and both emails', never the browser's $1; the shop is told what the screen said", async () => {
  const { opOrder } = await store();
  const db = shop(), mail = mailbox();
  await opOrder(db, buy(["Ocean", "Palms"]), mail);
  assert.deepEqual(orders(db).map((o) => o.amount), [950, 300], "the sale price where there is one");
  assert.ok(orders(db).every((o) => o.notes.endsWith(" · ⚠ Their screen said $2")), orders(db)[0].notes);
  const [buyer, shopMail] = mail.sent.map((m) => m.htmlContent);
  for (const html of [buyer, shopMail]) assert.match(html, /\$1,250/);
  assert.doesNotMatch(buyer, /screen said/, "the buyer's own email says nothing of it");
  assert.match(shopMail, /⚠ Their screen said \$2\. Please check before you confirm it\./);
});
test("by hand, with a coupon: the same sums as the checkout's, so nothing is flagged when the screen was right", async () => {
  const { opOrder } = await store();
  const db = shop(), mail = mailbox();
  await opOrder(db, buy(["Ocean", "Palms"], { couponCode: "fk-aaaa-bbbb", total: 1063 }), mail);
  assert.deepEqual(orders(db).map((o) => o.amount), [808, 255]);
  assert.ok(orders(db).every((o) => o.notes.endsWith(" · 15% coupon applied")), orders(db)[0].notes);
  assert.equal(db.tables.Leads[0].coupon_used, true);
  for (const m of mail.sent) assert.doesNotMatch(m.htmlContent, /⚠/);
});
test("by hand: never refused, whatever is wrong, for the money may be on its way: sold, no price, or prices that can't be read are SAID", async () => {
  const { opOrder } = await store();
  for (const [titles, opts, amounts, flags] of [
    [["Gone"], {}, [500], ["Their screen said $77", "“Gone” was sold already"]],
    [["Ocean", "Ask me"], {}, [77, 77], ["Prices not checked by the website"]],
    [["Nothing by this name"], {}, [77], ["Prices not checked by the website"]],
    [["Ocean"], { fail: { "Artworks.select": "down" } }, [77], ["Prices not checked by the website"]],
  ]) {
    const db = shop({}, opts), mail = mailbox();
    const out = await quiet(() => opOrder(db, buy(titles, { items: titles.map((title) => ({ title, amount: 77 })), total: 77 * titles.length }), mail));
    assert.equal(out.saved, true, titles.join());
    assert.deepEqual(orders(db).map((o) => o.amount), amounts, titles.join());
    assert.ok(orders(db)[0].notes.endsWith(flags.map((f) => ` · ⚠ ${f}`).join("")), orders(db)[0].notes);
    for (const f of flags) assert.ok(mail.sent[1].htmlContent.includes(`⚠ ${f}`), f);
  }
  // A card order is priced the same way as before, and refused: no money has moved.
  const { STORE_OPS } = await store();
  process.env.STRIPE_SECRET_KEY = ["rk", "test", "FAKE"].join("_"); process.env.STRIPE_PUBLISHABLE_KEY = ["pk", "test", "FAKE"].join("_");
  try {
    const db = shop();
    await assert.rejects(STORE_OPS["cart-card"](db, { body: buy(["Gone"], { embedded: true }) }, mailbox()), (e) => e.status === 409 && e.message === "“Gone” has already been sold. Please remove it from your cart.");
    assert.deepEqual(orders(db), []);
  } finally { delete process.env.STRIPE_SECRET_KEY; delete process.env.STRIPE_PUBLISHABLE_KEY; }
});

test("cart-check: the prices now, what is sold, and what a coupon still gives; nothing is saved or sent", async () => {
  const { STORE_OPS, GET_OPS } = await store();
  assert.equal(typeof STORE_OPS["cart-check"], "function", "the op is there");
  assert.equal(GET_OPS.has("cart-check"), false, "POST only");
  const ask = async (titles, more = {}, db = shop(), mail = mailbox()) => {
    const out = await STORE_OPS["cart-check"](db, { body: { items: titles.map((title) => ({ title })), ...more } }, mail);
    assert.deepEqual([db.writes, mail.sent], [[], []], "only asked");
    return out;
  };
  assert.deepEqual(await ask(["Ocean", "Palms"]), { prices: [950, 300], sold: [] });
  assert.deepEqual(await ask(["Ocean", "Gone"]), { prices: [950, 500], sold: [{ title: "Gone", line: "“Gone” has already been sold. Please remove it from your cart." }] });
  assert.deepEqual(await ask(["Ocean", "Ask me"]), { prices: null, sold: [] }, "one without a price: none is said");
  assert.deepEqual(await quiet(() => ask(["Ocean"], {}, shop({}, { fail: { "Artworks.select": "down" } }))), { prices: null, sold: [] });
  const coupon = { couponCode: "FK-AAAA-BBBB", email: "Ana@Example.com" };
  assert.deepEqual((await ask(["Ocean"], coupon)).sizes, [{ percent: 15 }]);
  assert.equal((await ask(["Ocean"], coupon, shop({ Leads: [{ id: 7, email: "ana@example.com", coupon_code: "FK-AAAA-BBBB", coupon_used: true }] }))).sizes, null, "used since");
  assert.equal((await ask(["Ocean"], { ...coupon, email: "someone@example.com" })).sizes, null, "not theirs");
  assert.equal("sizes" in (await ask(["Ocean"])), false, "no code sent: nothing about one");
  for (const body of [{}, { items: [] }, { items: Array(26).fill({ title: "Ocean" }) }, { items: [{ title: "" }] }]) await assert.rejects(STORE_OPS["cart-check"](shop(), { body }, mailbox()), (e) => e.status === 400);
});

test("the order's number is its own: two people ordering at the same moment never get the same one", async () => {
  const { opOrder, formatOrderRef } = await store();
  const db = shop({ Orders: [{ id: 999, item_title: "Old", client_email: "old@x.co" }] }, { nextId: 1000 });
  // Both asked for the next number before either was saved, as the checkout used to.
  const guess = formatOrderRef(1000);
  const [a, b] = await Promise.all([opOrder(db, buy(["Ocean", "Palms"], { orderRef: guess }), mailbox()), opOrder(db, buy(["Ocean"], { orderRef: guess }), mailbox())]);
  assert.notEqual(a.ref, b.ref);
  for (const [out, count] of [[a, 2], [b, 1]]) {
    const mine = orders(db).filter((o) => o.notes.startsWith(`Order Ref: ${out.ref} ·`));
    assert.equal(mine.length, count, `${out.ref}: its own rows, all of them`);
    assert.equal(out.ref, formatOrderRef(Math.min(...mine.map((o) => o.id))), "its first row's number");
  }
});
test("the order's number: the emails say the one the rows have; a number that can't be written leaves the one that is", async () => {
  const { opOrder } = await store();
  const db = shop(), mail = mailbox();
  const out = await opOrder(db, buy(["Ocean"], { orderRef: "FA-5" }), mail);
  assert.equal(out.ref, "FA-2710");
  for (const m of mail.sent) { assert.ok(m.htmlContent.includes("FA-2710")); assert.ok(!m.htmlContent.includes("FA-5<") && !/FA-5\b/.test(m.htmlContent)); }
  const stuck = shop({}, { fail: { "Orders.update": "no" } }), later = mailbox();
  const kept = await quiet(() => opOrder(stuck, buy(["Ocean"], { orderRef: "FA-5" }), later));
  assert.equal(kept.ref, "FA-5");
  assert.ok(orders(stuck)[0].notes.startsWith("Order Ref: FA-5 ·"));
  for (const m of later.sent) assert.match(m.htmlContent, /FA-5\b/);
});

test("an email is the same email in any capitals: the order keeps it as a sign-in has it, and every older one is found", async () => {
  const s = await store();
  const db = shop();
  await s.opOrder(db, buy(["Ocean"], { customer: { ...buy([]).customer, email: "Ana@Example.COM" } }), mailbox());
  assert.equal(orders(db)[0].client_email, "ana@example.com");
  const old = shop({
    Orders: [{ id: 1, client_email: "Ana@Example.com", item_title: "Mine" }, { id: 2, client_email: "ana@example.com", item_title: "Mine too" }, { id: 3, client_email: "anaXexample.com", item_title: "Not mine" }, { id: 4, client_email: "x@y.co", item_title: "Not mine" }],
    Clients: [{ id: 9, email: "Ana@example.com", name: "Ana", password: s.sha256hex("pw") }],
    signedIn: { jwt: { email: "Ana@Example.com", email_confirmed_at: "2026-01-01" } },
  });
  old.storage = noNotes();
  const told = mailbox();
  assert.deepEqual(await s.opTrack(old, { email: "ANA@example.com" }, told), { sent: true }, "Track My Order: nothing about them on the screen (Andy, 2026-12-01)");
  assert.deepEqual(told.sent.map((m) => m.to), ["ana@example.com"], "her orders go to her inbox");
  const html = told.sent[0].htmlContent;
  assert.ok(html.includes(">Mine<") && html.includes(">Mine too<") && !html.includes("Not mine"), "both of hers, whatever the capitals, and nobody else's");
  assert.deepEqual((await s.opBuyer(old, { headers: { authorization: "Bearer jwt" } })).orders.map((o) => o.id), [1, 2], "My Account");
  assert.deepEqual(await s.opLegacyLogin(old, { email: "ana@EXAMPLE.com", password: "pw" }), { ok: true, client: { id: 9, name: "Ana", email: "Ana@example.com" } });
  await s.clientOnce(old, { email: "ana@example.com", fullName: "Ana" });
  assert.equal(old.tables.Clients.length, 1, "no second card for the same person");
});
test("...and nothing but that email: letters a search reads as wild cards find nobody else", async () => {
  const s = await store();
  const people = ["a_b@x.co", "aXb@x.co", "a%@x.co", "anyone@x.co", "a*c@x.co", "aQQc@x.co", "aQc@x.co"];
  for (const email of ["a_b@x.co", "a%@x.co", "a*c@x.co"]) {
    const db = shop({ Orders: people.map((e, n) => ({ id: n + 1, client_email: e.toUpperCase(), item_title: e })) });
    db.storage = noNotes();
    const told = mailbox();
    assert.deepEqual(await s.opTrack(db, { email }, told), { sent: true });
    const html = told.sent[0].htmlContent;
    assert.deepEqual(people.filter((p) => html.includes(`>${p}<`)), [email], email);
    const asked = db.asked.find(([t]) => t === "Orders");
    assert.doesNotMatch(asked[3].replace(/\\./g, ""), /%|\*/, `${email}: neither goes to the database as a wild card for any number of letters (${asked[3]})`);
  }
});
test("orders that can't be read are an error, never 'you bought nothing'", async () => {
  const s = await store();
  const signedIn = { jwt: { email: "ana@example.com", email_confirmed_at: "2026-01-01" } };
  await assert.rejects(s.opBuyer(shop({ signedIn }, { fail: { "Orders.select": "down" } }), { headers: { authorization: "Bearer jwt" } }), (e) => e.message === "down");
  const down = shop({}, { fail: { "Orders.select": "down" } });
  down.storage = noNotes();
  await assert.rejects(s.opTrack(down, { email: "ana@example.com" }, mailbox()), (e) => e.message === "down");
});

test("Track My Order: one answer for every email; the orders go only to their own inbox, at most once in 10 minutes; a note that can't be read says so for every email alike", async () => {
  // Andy, 2026-12-01 ("fix yes of course !"): anyone could type anyone's email and read their orders.
  const s = await store();
  const db = shop({ Orders: [
    { id: 1, client_email: "ana@example.com", item_title: "Ocean", status: "paid", amount: 950, created_at: "2026-11-20T15:00:00Z" },
    { id: 2, client_email: "bo@example.com", item_title: "Palms", status: "shipped", amount: 300, created_at: "2026-11-21T15:00:00Z" },
  ] });
  db.storage = noNotes();
  const mail = mailbox();
  const at = (min) => new Date(Date.parse("2026-12-01T15:00:00Z") + min * 60000);
  for (const email of ["ana@example.com", "nobody@example.com"]) assert.deepEqual(await s.opTrack(db, { email }, mail, at(0)), { sent: true }, email);
  assert.deepEqual(mail.sent.map((m) => [m.to, m.subject]), [["ana@example.com", "Your Fonkiart orders"]], "control: hers to her inbox; nothing to an email with none");
  const html = mail.sent[0].htmlContent;
  assert.ok(html.includes(">Ocean<") && !html.includes("Palms"), "her order, and nobody else's");
  assert.match(html, /\$950/);
  assert.match(html, /November 20, 2026/);
  for (const min of [1, 9.9]) assert.deepEqual(await s.opTrack(db, { email: " ANA@example.com" }, mail, at(min)), { sent: true }, `${min} minutes later`);
  assert.equal(mail.sent.length, 1, "pressed again inside 10 minutes: the same answer, and no second email");
  await s.opTrack(db, { email: "ana@example.com" }, mail, at(10));
  assert.equal(mail.sent.length, 2, "control: 10 minutes on, once more");
  assert.ok(Object.keys(db.storage.files).every((f) => !/ana|example/.test(f)), "the notes are named by a fingerprint, never the email");
  // The notes can't be read: nothing goes, and every email gets the same "couldn't send", orders or not.
  const blind = shop({ Orders: db.tables.Orders });
  blind.storage = { from: () => ({ download: async () => ({ data: null, error: { statusCode: "500", message: "Storage is down" } }) }) };
  const warn = console.warn; const said = [];
  console.warn = (...a) => said.push(a.join(" "));
  try {
    for (const email of ["ana@example.com", "nobody@example.com"]) {
      await assert.rejects(s.opTrack(blind, { email }, mail, at(30)), (e) => e.status === 503 && e.message === "We couldn't send that just now. Please try again.", email);
    }
  } finally { console.warn = warn; }
  assert.equal(mail.sent.length, 2);
  assert.equal(said.length, 2, "the log says why, once each");
  assert.ok(said.every((l) => !/ana@|nobody@/.test(l)), "and never the email");
});

test("a cart shows today's price, title and picture; one that changed nothing is the very same cart", async () => {
  const { liveCart } = await load("src/lib/liveCart.js");
  const cart = [{ id: 1, title: "Ocean", price: 700 }, { id: 3, title: "Gone from the shop", price: 5 }, { id: 2, title: "Palms", price: 350 }];
  const now = [{ id: 1, title: "Ocean", price: 950 }, { id: 2, title: "Palms", price: 350 }];
  const live = liveCart(cart, now);
  assert.deepEqual(live, [now[0], cart[1], cart[2]], "today's; one the shop no longer shows stays, for the checkout to say so");
  assert.equal(cart[0].price, 700, "the cart handed in isn't changed");
  assert.equal(liveCart(live, now), live, "nothing changed: the same one, so nothing is saved again");
  for (const none of [null, undefined, []]) assert.equal(liveCart(cart, none), cart);
  assert.match(read("src/App.jsx"), /if \(rows\) setCart\(prev => liveCart\(prev, rows\)\);/);
});
