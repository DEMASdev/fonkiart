// Admin -> Privacy, "Find a person" and erase them (Andy, 2026-12-02: "build it yes ... but dig deeper
// first"). The Privacy page promises: "We'll show you what we keep about you, fix it or erase it. We may
// have to keep the record of a sale for our taxes."
//  1. It finds one person in every place the shop keeps something, and nobody else.
//  2. Erasing: a sale stays, without their name and contact; everything else of theirs goes.
//  3. "Said no to coupons" survives, so no coupon can reach them again.
//  4. A step that fails is said, by name, never "erased"; running it again finishes it and repeats nothing.
//  5. An order still under way, or a change since Admin looked: nothing is done.
//  6. Only behind the admin login.
//  7. Every table and note the code uses is accounted for here, so a new one can't be missed.
//  8. The screen: the panel is in the page (no browser pop-up), 16px and up, no cream.
// FAKE data only: every person, email, order and key is made up; the database, Storage and sign-ins are
// stand-ins, and nothing is sent anywhere.
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { component, draw, settle } from "./parts/screen.js";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const load = async (p) => { assert.ok(existsSync(new URL(p, root)), `${p} is there`); return import(new URL(p, root).href); };
const erase = () => load("api/_lib/erasePerson.js");
const walk = (dir) => readdirSync(new URL(`${dir}/`, root), { withFileTypes: true })
  .flatMap((d) => (d.isDirectory() ? walk(`${dir}/${d.name}`) : /\.jsx?$/.test(d.name) ? [`${dir}/${d.name}`] : []));
async function quiet(fn) {
  const keep = { log: console.log, warn: console.warn, error: console.error };
  for (const k of Object.keys(keep)) console[k] = () => {};
  try { return await fn(); } finally { Object.assign(console, keep); }
}

const NOW = new Date("2026-12-02T15:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const ago = (days) => new Date(NOW.getTime() - days * DAY).toISOString();
const ANA = "ana_t@example.com";           // the person asked about ("_" must not be a wild card)
const LOOKALIKE = "anaxt@example.com";     // matches "ana_t" if "_" were one
const BOB = "bob@example.com";
const fp = (prefix, email) => crypto.createHash("sha256").update(`${prefix}:${email}`).digest("hex");
const UNSUB = (email) => `unsub/${fp("fonkiart-unsubscribe", email)}.json`;
const ONLY = (kind, email) => `${kind}/${fp(`fonkiart-${kind}`, email)}.json`;
const JOINED = (email) => `newart-joined/${fp("fonkiart-newart-joined", email)}.json`;
const TOKEN = "11111111-2222-4333-8444-555555555555";

// ── stand-ins ───────────────────────────────────────────────────

// PostgREST's "ilike": % any run, _ any one letter, a backslash makes the next one plain; any capitals.
function likeRe(pattern) {
  let re = "";
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === "\\") re += pattern[++i].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    else if (c === "%") re += ".*";
    else if (c === "_") re += ".";
    else re += c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`, "i");
}

// supabase-js as the server uses it: tables, Storage's private notes, and sign-ins. fail: "Table.op" ->
// that call answers an error. missing: tables that aren't there. log: every call, in order.
function fakeDb(tables = {}, { notes = {}, users = [], fail = {}, missing = [] } = {}) {
  const db = { tables: structuredClone(tables), files: { ...notes }, users: structuredClone(users), log: [], fail };
  db.from = (table) => {
    let op = "select", payload = null, returning = false, lim = null;
    const tests = [];
    const q = {
      select() { if (op !== "select") returning = true; return q; },
      update(v) { op = "update"; payload = v; return q; },
      delete() { op = "delete"; return q; },
      insert(v) { op = "insert"; payload = v; return q; },
      eq(k, v) { tests.push((r) => String(r[k]) === String(v)); return q; },
      in(k, vs) { tests.push((r) => vs.map(String).includes(String(r[k]))); return q; },
      ilike(k, p) { const re = likeRe(p); tests.push((r) => re.test(String(r[k] ?? ""))); return q; },
      limit(n) { lim = n; return q; },
      then(ok, bad) { return Promise.resolve().then(run).then(ok, bad); },
    };
    function run() {
      db.log.push([op, table, payload]);
      if (missing.includes(table)) return { data: null, error: { code: "PGRST205", message: `Could not find the table 'public.${table}' in the schema cache` } };
      if (db.fail[`${table}.${op}`]) return { data: null, error: { message: db.fail[`${table}.${op}`] } };
      const list = (db.tables[table] ||= []);
      const hits = list.filter((r) => tests.every((t) => t(r)));
      if (op === "select") return { data: structuredClone(lim ? hits.slice(0, lim) : hits), error: null };
      if (op === "update") { hits.forEach((r) => Object.assign(r, structuredClone(payload))); return { data: returning ? hits.map((r) => ({ id: r.id })) : null, error: null }; }
      if (op === "delete") { db.tables[table] = list.filter((r) => !hits.includes(r)); return { data: returning ? hits.map((r) => ({ id: r.id })) : null, error: null }; }
      return { data: null, error: { message: "not in this stand-in" } };
    }
    return q;
  };
  const gone = { data: null, error: { statusCode: "404", message: "Object not found" } };
  db.storage = {
    from: () => ({
      async download(file) {
        db.log.push(["download", "storage", file]);
        if (db.fail["storage.download"]) return { data: null, error: { statusCode: "500", message: db.fail["storage.download"] } };
        return file in db.files ? { data: { text: async () => db.files[file] }, error: null } : gone;
      },
      async upload(file, blob) { db.log.push(["upload", "storage", file]); db.files[file] = await blob.text(); return { data: { path: file }, error: null }; },
      async remove(files) {
        db.log.push(["remove", "storage", files]);
        if (db.fail["storage.remove"]) return { data: null, error: { statusCode: "500", message: db.fail["storage.remove"] } };
        files.forEach((f) => delete db.files[f]); return { data: files.map((name) => ({ name })), error: null };
      },
      async list(dir) { return { data: Object.keys(db.files).filter((f) => f.startsWith(`${dir}/`)).map((f) => ({ name: f.slice(dir.length + 1) })), error: null }; },
    }),
    createBucket: async () => ({ error: null }),
  };
  db.auth = { admin: {
    async listUsers({ page }) { return { data: { users: page === 1 ? structuredClone(db.users) : [] }, error: null }; },
    async deleteUser(id) {
      db.log.push(["delete", "auth", id]);
      if (db.fail["auth.delete"]) return { data: null, error: { message: db.fail["auth.delete"] } };
      db.users = db.users.filter((u) => u.id !== id); return { data: {}, error: null };
    },
  } };
  return db;
}

// One shop: Ana (the person asked about, her email typed with capitals in places), Bob, and a lookalike.
const CHECKOUT_NOTES = `Order Ref: FA-1201 · Ana Test · +1 305 555 0100 · 1 Palm Way, Miami, FL, 33101, USA · 10% coupon applied · Paying by card`;
function shop(more = {}) {
  const tables = {
    Orders: [
      { id: 1201, client_email: ANA, client_name: null, item_title: "Test Sunset", amount: 1200, status: "delivered", paid_method: "card",
        notes: CHECKOUT_NOTES, ship_name: "Ana Test", ship_phone: "+1 305 555 0100", ship_address: "1 Palm Way", ship_city: "Miami",
        ship_state: "FL", ship_zip: "33101", ship_country: "USA", tracking_carrier: "usps", tracking_number: "9400 1000 0000 0000 0001",
        invoice_token: null, created_at: ago(20) },
      { id: 1202, client_email: "Ana_T@Example.com", client_name: "Ana Test", item_title: "Test Lilies", amount: 800, status: "shipped", paid_method: "zelle",
        notes: "Call her before 5pm · gate code 1234", ship_name: "Ana Test", ship_phone: "+1 305 555 0100", ship_address: "1 Palm Way", ship_city: "Miami",
        ship_state: "FL", ship_zip: "33101", ship_country: "USA", invoice_token: TOKEN, invoice_approved: true, created_at: ago(15) },
      { id: 1203, client_email: ANA, item_title: "Test Mango", amount: 300, status: "pending", notes: "Order Ref: FA-1203 · Ana Test", created_at: ago(9) },
      { id: 1204, client_email: ANA, item_title: "Test Print", amount: 90, status: "pending", notes: "Order Ref: FA-1204 · Ana Test · Paying by card", created_at: ago(3) },
      { id: 1300, client_email: BOB, item_title: "Test Manatee", amount: 500, status: "delivered", notes: "Order Ref: FA-1300 · Bob Test", ship_name: "Bob Test", created_at: ago(5) },
      { id: 1301, client_email: LOOKALIKE, item_title: "Test Heron", amount: 400, status: "pending", notes: "", created_at: ago(5) },
    ],
    Requests: [
      { id: 71, name: "Ana Test", email: "Ana_T@Example.com", message: "Do you ship to Spain?", status: "in_progress", thread_token: "a".repeat(40), created_at: ago(30) },
      { id: 72, name: "Bob Test", email: BOB, message: "Hello", status: "new", created_at: ago(2) },
    ],
    RequestMessages: [
      { id: 1, request_id: 71, direction: "out", body: "Yes we do", created_at: ago(29) },
      { id: 2, request_id: 71, direction: "in", body: "Great, thanks", created_at: ago(28) },
      { id: 3, request_id: 72, direction: "in", body: "Hi", created_at: ago(2) },
    ],
    Leads: [
      { id: 11, email: ANA, source: "welcome-popup", coupon_code: "WELCOME-TEST1", coupon_used: true, cart: [{ id: 5, title: "Test Heron" }], cart_at: ago(4), created_at: ago(40) },
      { id: 12, email: BOB, source: "welcome-popup", coupon_code: "WELCOME-TEST2", coupon_used: false, created_at: ago(10) },
      { id: 13, email: LOOKALIKE, source: "collectors-section", created_at: ago(10) },
    ],
    Clients: [
      { id: 21, name: "Ana Test", email: "ANA_T@example.com", phone: "+1 305 555 0100", address: "1 Palm Way", city: "Miami", state: "FL", zip: "33101", country: "USA", notes: "Loves blue", password: "scrypt$madeup$madeup" },
      { id: 22, name: "Bob Test", email: BOB },
    ],
    customer_resets: [
      { email: ANA, token_hash: null, expires_at: null, requested_at: ago(6) },
      { email: BOB, token_hash: null, expires_at: null, requested_at: ago(6) },
    ],
    Artworks: [{ id: 5, title: "Test Heron", isSold: false }],
    Settings: [{ id: 1, couponDiscount: 10 }],
  };
  const notes = {
    "coupons-sent.json": JSON.stringify({ "FA-1204": { at: ago(2), to: ANA, said: "10% off" }, [ANA]: { at: ago(3), to: ANA, said: "$50 off" }, "FA-1300": { at: ago(4), to: BOB, said: "10% off" } }),
    "reminders.json": JSON.stringify({ lastRunAt: ago(1), named: { [`cart:${ANA}`]: ago(3), [`cart:${BOB}`]: ago(3), "FA-1204": ago(2) } }),
    [ONLY("welcome-again", ANA)]: JSON.stringify({ at: ago(7) }),
    [ONLY("track", ANA)]: JSON.stringify({ at: ago(1) }),
    [ONLY("track", BOB)]: JSON.stringify({ at: ago(1) }),
    [UNSUB(ANA)]: JSON.stringify({ at: ago(8) }),
    [UNSUB(BOB)]: JSON.stringify({ at: ago(8) }),
    [JOINED(ANA)]: JSON.stringify({ email: ANA, doors: { "first-look": ago(6) }, likes: ["Seascapes"] }),
    [JOINED(BOB)]: JSON.stringify({ email: BOB, doors: { "first-look": ago(6) }, likes: [] }),
    "newart-sent/5.json": JSON.stringify({ started: ago(2), at: ago(2), to: 3, sent: 3, failed: 0, choice: { groups: ["club"], likes: false } }),
  };
  const users = [
    { id: "u-ana", email: ANA, created_at: ago(40), last_sign_in_at: ago(2), user_metadata: { role: "buyer" } },
    { id: "u-bob", email: BOB, created_at: ago(10), user_metadata: { role: "buyer" } },
  ];
  return fakeDb(tables, { notes, users, ...more });
}
const counts = (found) => Object.fromEntries(found.places.map((p) => [p.key, p.count]));
const ids = (db, table) => (db.tables[table] || []).map((r) => r.id ?? r.email).sort();
const stepOf = (out, key) => out.steps.find((s) => s.key === key);
async function findAndErase(m, db, email = "  Ana_T@Example.COM ") {
  const found = await m.personFind(db, { email }, { now: NOW });
  return { found, out: await quiet(() => m.personErase(db, { email, plan: found.plan }, { now: NOW })) };
}

// ── 1. finding ──────────────────────────────────────────────────

test("it finds the person in every place the shop keeps something, any capitals, and nobody else", async () => {
  const m = await erase();
  const db = shop();
  const found = await m.personFind(db, { email: "  Ana_T@Example.COM " }, { now: NOW });
  assert.equal(found.email, ANA);
  assert.deepEqual(counts(found), { sales: 2, orders: 2, requests: 1, leads: 1, clients: 1, resets: 1, signin: 1, notes: 5, saidNo: 1 });
  assert.match(found.places.find((p) => p.key === "notes").items.map((i) => i.line).join("\n"), /On the new-art email list, asked for a first look at: Seascapes/);
  assert.deepEqual(found.waits, [], "nothing under way");
  assert.deepEqual(found.unreadable, []);
  const all = JSON.stringify(found);
  for (const other of [BOB, LOOKALIKE, "Bob Test", "Test Manatee", "Test Heron\"", "u-bob"]) assert.ok(!all.includes(other), `${other} is not in Ana's answer`);
  const lines = (key) => found.places.find((p) => p.key === key).items.map((i) => i.line).join("\n");
  assert.match(lines("sales"), /Test Sunset.*\$1,200.*Delivered.*FA-1201/);
  assert.match(lines("sales"), /Test Lilies.*\$800.*Shipped.*FA-\d{15}/, "an invoice's own number");
  assert.match(lines("requests"), /Do you ship to Spain\?.*2 replies/);
  assert.match(lines("leads"), /coupon WELCOME-TEST1 \(used\).*1 piece in their saved cart/);
  assert.match(lines("clients"), /Ana Test.*Miami.*Collectors Room password.*Loves blue/);
  assert.match(lines("notes"), /coupon emailed.*FA-1204.*for their cart/);
  assert.match(lines("notes"), /daily email/);
  assert.match(lines("notes"), /Track My Order/);
  assert.match(lines("notes"), /welcome code/);
  assert.equal(db.log.filter(([op]) => op !== "select" && op !== "download").length, 0, "finding writes nothing");
});

test("a typed email that isn't one, or the shop's own, is refused before anything is read", async () => {
  const m = await erase();
  for (const email of ["", "not an email", "a@b", "x".repeat(250) + "@example.com", "FONKIART@gmail.com", " Support@Fonkiart.com"]) {
    const db = shop();
    await assert.rejects(m.personFind(db, { email }, { now: NOW }), (e) => e.status === 400, JSON.stringify(email));
    assert.equal(db.log.length, 0);
  }
});

test("a place that can't be read is said, and the rest is still found", async () => {
  const m = await erase();
  const found = await m.personFind(shop({ fail: { "Clients.select": "timeout" } }), { email: ANA }, { now: NOW });
  assert.deepEqual(found.unreadable.map((u) => u.key), ["clients"]);
  assert.equal(found.places.find((p) => p.key === "clients").count, null);
  assert.equal(found.places.find((p) => p.key === "leads").count, 1);
  const missing = await m.personFind(shop({ missing: ["customer_resets", "RequestMessages"] }), { email: ANA }, { now: NOW });
  assert.deepEqual(missing.unreadable, [], "a table never set up keeps nothing: not an error");
  assert.equal(missing.places.find((p) => p.key === "resets").count, 0);
});

// ── 2. erasing ──────────────────────────────────────────────────

test("erased: a sale stays without their name and contact; everything else of theirs goes; nobody else is touched", async () => {
  const m = await erase();
  const db = shop();
  const before = structuredClone(db.tables);
  const { out } = await findAndErase(m, db);
  assert.equal(out.complete, true, JSON.stringify(out.steps));
  assert.deepEqual(out.steps.map((s) => [s.key, s.ok]), [["sales", true], ["orders", true], ["requests", true], ["leads", true], ["clients", true], ["resets", true], ["signin", true], ["notes", true], ["saidNo", true]]);

  // The two sales: still there, the money record whole, the person gone.
  const sale = (id) => db.tables.Orders.find((o) => o.id === id);
  const was = (id) => before.Orders.find((o) => o.id === id);
  for (const id of [1201, 1202]) {
    for (const k of ["item_title", "amount", "status", "paid_method", "created_at", "ship_state", "ship_zip", "ship_country", "tracking_carrier", "tracking_number"]) {
      assert.deepEqual(sale(id)[k], was(id)[k], `order ${id} keeps ${k}`);
    }
    assert.equal(sale(id).client_email, "");
    for (const k of ["ship_name", "ship_phone", "ship_address", "ship_city"]) assert.equal(sale(id)[k], null, `order ${id}: ${k} erased`);
    assert.doesNotMatch(JSON.stringify(sale(id)), /Ana|555 0100|Palm Way|Miami|gate code|ana_t/i, `order ${id}: nothing of hers left`);
  }
  assert.equal(sale(1201).notes, "Order Ref: FA-1201 · 10% coupon applied · Paying by card · Personal details erased on request 2026-12-02");
  assert.equal(sale(1202).notes, "Personal details erased on request 2026-12-02", "words typed by hand go");
  assert.equal(sale(1202).client_name, null);
  assert.notEqual(sale(1202).invoice_token, TOKEN, "the invoice link she was emailed stops opening");
  assert.match(sale(1202).invoice_token, /^[A-Za-z0-9-]{8,100}$/, "a new one, as the invoice page reads them");
  assert.equal(m.orderNumber(sale(1202)), m.orderNumber(was(1202)), "the invoice NUMBER never changes");
  assert.equal(Object.hasOwn(sale(1201), "client_name"), true, "a column only blanked where the row has it");
  assert.equal(Object.hasOwn(sale(1201), "invoice_approved"), false, "no column added");

  // The rest of hers: gone. Bob's and the lookalike's: exactly as before.
  assert.deepEqual(ids(db, "Orders"), [1201, 1202, 1300, 1301]);
  assert.deepEqual(ids(db, "Requests"), [72]);
  assert.deepEqual(ids(db, "RequestMessages"), [3]);
  assert.deepEqual(ids(db, "Leads"), [12, 13]);
  assert.deepEqual(ids(db, "Clients"), [22]);
  assert.deepEqual(ids(db, "customer_resets"), [BOB]);
  assert.deepEqual(db.users.map((u) => u.id), ["u-bob"]);
  for (const t of ["Orders", "Requests", "RequestMessages", "Leads", "Clients", "customer_resets", "Artworks", "Settings"]) {
    for (const row of before[t].filter((r) => ![1201, 1202].includes(r.id))) {
      const now = db.tables[t].find((r) => (r.id ?? r.email) === (row.id ?? row.email));
      if (now) assert.deepEqual(now, row, `${t} ${row.id ?? row.email} untouched`);
    }
  }
  // Her notes: gone, entry by entry; Bob's stay.
  const coupons = JSON.parse(db.files["coupons-sent.json"]);
  assert.deepEqual(Object.keys(coupons), ["FA-1300"]);
  const reminders = JSON.parse(db.files["reminders.json"]);
  assert.deepEqual(Object.keys(reminders.named).sort(), ["FA-1204", `cart:${BOB}`]);
  assert.equal(reminders.lastRunAt, ago(1), "the rest of the note as it was");
  assert.equal(ONLY("track", ANA) in db.files, false);
  assert.equal(ONLY("welcome-again", ANA) in db.files, false);
  assert.equal(ONLY("track", BOB) in db.files, true);
  assert.equal(JOINED(ANA) in db.files, false, "off the new-art list");
  assert.equal(JOINED(BOB) in db.files, true);
  assert.equal("newart-sent/5.json" in db.files, true, "a piece's sent note holds nobody: kept");
  // Nothing of hers can be found any more, except the sales as planned.
  const again = await m.personFind(db, { email: ANA }, { now: NOW });
  assert.deepEqual(counts(again), { sales: 0, orders: 0, requests: 0, leads: 0, clients: 0, resets: 0, signin: 0, notes: 0, saidNo: 1 });
  assert.doesNotMatch(JSON.stringify({ t: db.tables, f: Object.entries(db.files).filter(([k]) => !k.startsWith("unsub/")) }), /ana_t@example\.com|Ana Test/i);
});

test("a kept sale's notes: only the order number, the coupon, how it was paid and the shop's own warnings", async () => {
  const { cutNotes } = await erase();
  assert.equal(cutNotes(CHECKOUT_NOTES, NOW), "Order Ref: FA-1201 · 10% coupon applied · Paying by card · Personal details erased on request 2026-12-02");
  assert.equal(cutNotes("Order Ref: FA-9 · Ana Test · 1 Palm Way · $300 coupon applied · ⚠ Their screen said $1,000 · ⚠ “Test Heron” was sold already", NOW),
    "Order Ref: FA-9 · $300 coupon applied · ⚠ Their screen said $1,000 · ⚠ “Test Heron” was sold already · Personal details erased on request 2026-12-02");
  assert.equal(cutNotes(null, NOW), "Personal details erased on request 2026-12-02");
  assert.equal(cutNotes(cutNotes("Order Ref: FA-9 · x", NOW), new Date("2027-01-01")), "Order Ref: FA-9 · Personal details erased on request 2026-12-02", "the first date stays");
});

// ── 3. the "said no" list ───────────────────────────────────────

test("'said no to coupons' survives the erase, so no coupon can reach them again", async () => {
  const m = await erase();
  const db = shop();
  const { out } = await findAndErase(m, db);
  assert.equal(out.complete, true);
  assert.equal(db.files[UNSUB(ANA)], JSON.stringify({ at: ago(8) }), "her note, exactly as it was");
  assert.ok(!db.log.some(([op, , what]) => op === "remove" && [].concat(what).some((f) => String(f).startsWith("unsub/"))), "never asked to remove one");
  assert.deepEqual(stepOf(out, "saidNo"), { key: "saidNo", title: "Said no to coupons", ok: true, kept: true, did: "Kept, on purpose" });
  const { isUnsubscribed, whyNoCoupon } = await load("api/_lib/unsubscribe.js");
  assert.equal(await isUnsubscribed(db, ANA), true);
  assert.equal(await whyNoCoupon(db, "Ana_T@example.com"), "out", "a coupon to her is still refused");
});

// ── 4. a step that fails ────────────────────────────────────────

test("a part that fails is said by name, never 'erased'; running it again finishes it and repeats nothing", async () => {
  const m = await erase();
  const db = shop({ fail: { "Leads.delete": "permission denied", "auth.delete": "Auth is down" } });
  const { out } = await findAndErase(m, db);
  assert.equal(out.complete, false);
  assert.deepEqual(out.steps.filter((s) => !s.ok).map((s) => s.key), ["leads", "signin"]);
  assert.match(stepOf(out, "leads").error, /permission denied/);
  assert.equal(stepOf(out, "leads").did, "Not done");
  assert.match(stepOf(out, "signin").error, /Auth is down/);
  assert.ok(stepOf(out, "clients").ok && stepOf(out, "sales").ok && stepOf(out, "notes").ok, "the other parts were done");
  assert.deepEqual(ids(db, "Leads"), [11, 12, 13], "her lead is still there");
  assert.deepEqual(ids(db, "Clients"), [22]);
  const firstNotes = structuredClone(db.tables.Orders.filter((o) => [1201, 1202].includes(o.id)));

  // Fixed, and run again: only what was left is found, and done.
  db.fail = {};
  const left = await m.personFind(db, { email: ANA }, { now: new Date("2026-12-05T10:00:00Z") });
  assert.deepEqual(Object.entries(counts(left)).filter(([, n]) => n), [["leads", 1], ["signin", 1], ["saidNo", 1]]);
  const writesBefore = db.log.length;
  const out2 = await quiet(() => m.personErase(db, { email: ANA, plan: left.plan }, { now: new Date("2026-12-05T10:00:00Z") }));
  assert.equal(out2.complete, true, JSON.stringify(out2.steps));
  assert.deepEqual(out2.steps.filter((s) => s.did !== "Nothing there").map((s) => s.key), ["leads", "signin", "saidNo"]);
  assert.deepEqual(ids(db, "Leads"), [12, 13]);
  assert.deepEqual(db.users.map((u) => u.id), ["u-bob"]);
  assert.deepEqual(db.tables.Orders.filter((o) => [1201, 1202].includes(o.id)), firstNotes, "the sales were not changed a second time");
  assert.deepEqual(db.log.slice(writesBefore).filter(([op]) => op === "update" || op === "upload" || op === "remove").length, 0, "nothing rewritten twice");
});

test("a sale that can't be cleared, or a note that can't be rewritten: said, and the count is exact", async () => {
  const m = await erase();
  const db = shop({ fail: { "Orders.update": "row locked", "storage.remove": "Storage is down" } });
  const { out } = await findAndErase(m, db);
  assert.equal(out.complete, false);
  assert.equal(stepOf(out, "sales").ok, false);
  assert.equal(stepOf(out, "sales").did, "0 of 2 sales cleared");
  assert.equal(stepOf(out, "notes").ok, false);
  assert.match(stepOf(out, "notes").error, /Storage is down/);
  assert.equal(stepOf(out, "orders").did, "2 orders deleted");
});

// A shipping cost typed in Admin -> Orders (ship-costs/<order>.json, tests/shipCost.test.js): it goes with an order
// the erase deletes; a kept sale keeps it, as it keeps its label (ship-labels/); nobody else's is touched.
test("a typed shipping cost: deleted with an order the erase deletes, kept with a kept sale; one that can't be deleted keeps its order", async () => {
  const m = await erase();
  const cost = (id) => JSON.stringify({ orderId: String(id), amount: 21.3, currency: "USD", at: ago(1) });
  const costs = { "ship-costs/1203.json": cost(1203), "ship-costs/1201.json": cost(1201), "ship-costs/1300.json": cost(1300) };
  const db = shop();
  Object.assign(db.files, costs);
  const { out } = await findAndErase(m, db);
  assert.equal(out.complete, true, JSON.stringify(out.steps));
  assert.equal(stepOf(out, "orders").did, "2 orders deleted");
  assert.deepEqual(Object.keys(db.files).filter((f) => f.startsWith("ship-costs/")).sort(), ["ship-costs/1201.json", "ship-costs/1300.json"]);
  assert.equal(db.files["ship-costs/1201.json"], costs["ship-costs/1201.json"], "the kept sale's cost, exactly as it was");
  // Storage refuses: the order stays (so the erase can be run again), and it is said by name.
  const stuck = shop({ fail: { "storage.remove": "Storage is down" } });
  Object.assign(stuck.files, costs);
  const again = await findAndErase(m, stuck);
  assert.deepEqual([stepOf(again.out, "orders").ok, stepOf(again.out, "orders").did], [false, "Not done"]);
  assert.match(stepOf(again.out, "orders").error, /shipping cost: .*Storage is down/);
  assert.deepEqual(ids(stuck, "Orders"), [1201, 1202, 1203, 1204, 1300, 1301], "no order deleted while its cost stays");
  // Control: with no cost typed, an order never touches Storage (the test above: storage down, orders still deleted).
  const plain = shop();
  await findAndErase(m, plain);
  assert.equal(plain.log.some(([op, where, files]) => op === "remove" && where === "storage" && String(files).includes("ship-costs/")), false);
});

test("a From Costa Rica note: deleted with an order the erase deletes, kept with a kept sale; one that can't be deleted keeps its order", async () => {
  const m = await erase();
  const note = (id) => JSON.stringify({ orderId: String(id), box: { key: "medium" }, estimate: { economy: 185, priority: 217.9 }, quote: { carrier: "dhl", amount: 96.4 }, keptAt: ago(1), keptWhen: "saved" });
  const crs = { "ship-cr/1203.json": note(1203), "ship-cr/1201.json": note(1201), "ship-cr/1300.json": note(1300) };
  const db = shop();
  Object.assign(db.files, crs);
  const { out } = await findAndErase(m, db);
  assert.equal(out.complete, true, JSON.stringify(out.steps));
  assert.equal(stepOf(out, "orders").did, "2 orders deleted");
  assert.deepEqual(Object.keys(db.files).filter((f) => f.startsWith("ship-cr/")).sort(), ["ship-cr/1201.json", "ship-cr/1300.json"]);
  assert.equal(db.files["ship-cr/1201.json"], crs["ship-cr/1201.json"], "the kept sale's note, exactly as it was");
  const stuck = shop({ fail: { "storage.remove": "Storage is down" } });
  Object.assign(stuck.files, crs);
  const again = await findAndErase(m, stuck);
  assert.deepEqual([stepOf(again.out, "orders").ok, stepOf(again.out, "orders").did], [false, "Not done"]);
  assert.match(stepOf(again.out, "orders").error, /Storage is down/);
  assert.deepEqual(ids(stuck, "Orders"), [1201, 1202, 1203, 1204, 1300, 1301], "no order deleted while its note stays");
});

// The shop's own copy of a shipping label (ship-label-pdfs/<order>.pdf, 2026-12-15, tests/shipping.test.js): it shows
// the collector's NAME and ADDRESS, so it is DELETED with a kept sale and a deleted order alike, before either is
// touched. The label's note (ship-labels/) stays with the sale, marked so the copy is never fetched from Shippo again.
test("the shop's copy of a shipping label: deleted with a kept sale (its note marked, never fetched again) and with a deleted order; one that can't be deleted keeps its sale", async () => {
  const m = await erase();
  const label = (id) => JSON.stringify({ state: "bought", orderId: String(id), carrier: "usps", service: "Priority Mail", trackingNumber: "9400100000000000000001", labelUrl: `https://example.test/label-${id}.pdf`, amount: 24.1, boughtAt: ago(14), copy: "kept", copyAt: ago(14) });
  const files = {
    "ship-labels/1202.json": label(1202), "ship-label-pdfs/1202.pdf": "%PDF-1.4 Ana Test, 1 Palm Way, Miami",
    "ship-labels/1203.json": label(1203), "ship-label-pdfs/1203.pdf": "%PDF-1.4 Ana Test, 1 Palm Way, Miami",
    "ship-labels/1300.json": label(1300), "ship-label-pdfs/1300.pdf": "%PDF-1.4 Bob Test",
  };
  const db = shop();
  Object.assign(db.files, files);
  const { out } = await findAndErase(m, db);
  assert.equal(out.complete, true, JSON.stringify(out.steps));
  assert.deepEqual(Object.keys(db.files).filter((f) => f.startsWith("ship-label-pdfs/")), ["ship-label-pdfs/1300.pdf"], "only Bob's copy is left");
  const { copy, ...rest } = JSON.parse(db.files["ship-labels/1202.json"]);
  const { copy: was, ...before } = JSON.parse(files["ship-labels/1202.json"]);
  assert.deepEqual([was, copy, rest], ["kept", "erased", before], "the sale keeps its label's note, marked erased, nothing else changed");
  assert.equal(db.files["ship-labels/1300.json"], files["ship-labels/1300.json"], "nobody else's note touched");
  assert.equal(db.tables.Orders.find((o) => o.id === 1202).ship_name, null, "the sale cleared after its copy went");
  // Opened again afterwards (Admin -> Orders -> Ship): the copy is never fetched from Shippo again.
  const { shipStatus, shipLabelLink } = await load("api/_lib/shipping.js");
  const fetched = [];
  const shippo = { connected: () => true, labelPdf: async (u) => { fetched.push(u); return new TextEncoder().encode("%PDF-1.4"); } };
  const seen = await shipStatus(db, { orderId: 1202 }, { shippo });
  assert.deepEqual([seen.label.state, seen.label.kept, fetched, db.files["ship-label-pdfs/1202.pdf"]], ["bought", false, [], undefined]);
  assert.deepEqual(await shipLabelLink(db, { orderId: 1202 }), { url: "https://example.test/label-1202.pdf", ours: false });

  // Storage refuses: the sale is NOT cleared (so it is found and erased again), and it is said.
  const stuck = shop({ fail: { "storage.remove": "Storage is down" } });
  Object.assign(stuck.files, files);
  const again = await findAndErase(m, stuck);
  assert.deepEqual([stepOf(again.out, "sales").ok, stepOf(again.out, "sales").did], [false, "Not done"]);
  assert.match(stepOf(again.out, "sales").error, /label copy: .*Storage is down/);
  assert.equal(stuck.tables.Orders.find((o) => o.id === 1202).ship_name, "Ana Test", "not cleared while its copy stays");
  assert.ok(stuck.files["ship-label-pdfs/1202.pdf"]);
  assert.equal(JSON.parse(stuck.files["ship-labels/1202.json"]).copy, "erased", "never fetched again meanwhile");
});

test("a Telegram draft waiting in Admin: found by the email typed or read from its picture, and erased picture and all; Bob's stays", async () => {
  const m = await erase();
  const draft = (over) => JSON.stringify({ at: ago(1), from: "Andy", kind: "text", text: "", piece: null, price: null, picture: null, found: {}, ...over });
  const db = shop();
  Object.assign(db.files, {
    "telegram.json": JSON.stringify({ bot: "fonkiart_test_bot", chats: [{ id: "5550001", name: "Andy", at: ago(3) }], code: null }),
    "intake/5550001-10.json": draft({ text: "Ana\nTest\n1 Palm Way, Miami, FL 33101\nANA_T@example.com", found: { first: "Ana", email: ANA } }),
    "intake/5550001-11.json": draft({ kind: "picture", picture: "intake/5550001-11.jpg", read: { first: "Ana", email: "Ana_T@Example.com" } }),
    "intake/5550001-11.jpg": "a picture of Ana's details",
    "intake/5550001-12.json": draft({ text: `Bob\nTest\n${BOB}`, found: { first: "Bob", email: BOB } }),
  });
  const { found, out } = await findAndErase(m, db);
  const lines = found.places.find((p) => p.key === "notes").items.map((i) => i.line).join("\n");
  assert.match(lines, /Sent to the shop's Telegram on 2026-12-01, waiting in Admin to be checked\n/);
  assert.match(lines, /waiting in Admin to be checked \(with a picture of their details\)/);
  assert.equal(out.complete, true, JSON.stringify(out.steps));
  assert.deepEqual(Object.keys(db.files).filter((f) => f.startsWith("intake/")), ["intake/5550001-12.json"], "only Bob's draft is left");
  assert.ok(db.files["telegram.json"], "the shop's own pairing note holds no collector and stays");
});

// ── 5. refusing, with nothing done ──────────────────────────────

test("an order still under way stops it: nothing is erased, and Admin is told why", async () => {
  const m = await erase();
  const cases = [
    [{ status: "paid" }, /Paid but not sent yet/],
    [{ status: "processing" }, /bank payment is still clearing/],
    [{ status: "pending", art_held: true }, /holding a piece/],
    [{ status: "pending", notes: "Order Ref: FA-1 · Paying by card", created_at: new Date(NOW.getTime() - 3600_000).toISOString() }, /less than a day ago/],
    [{ status: "refunded" }, /status is “refunded”/],
  ];
  for (const [row, why] of cases) {
    const db = shop();
    db.tables.Orders.push({ id: 1400, client_email: ANA, item_title: "Test Wave", amount: 100, created_at: ago(2), ...row });
    const before = structuredClone({ t: db.tables, f: db.files, u: db.users });
    const found = await m.personFind(db, { email: ANA }, { now: NOW });
    assert.equal(found.waits.length, 1);
    assert.match(found.waits[0].why, why);
    await assert.rejects(quiet(() => m.personErase(db, { email: ANA, plan: found.plan }, { now: NOW })), (e) => e.status === 409 && /Nothing was erased/.test(e.message) && why.test(e.message));
    assert.deepEqual({ t: db.tables, f: db.files, u: db.users }, before, `${JSON.stringify(row)}: nothing changed`);
  }
});

test("anything new since Admin looked (or no plan at all): nothing is erased, look again", async () => {
  const m = await erase();
  const db = shop();
  const found = await m.personFind(db, { email: ANA }, { now: NOW });
  db.tables.Requests.push({ id: 73, email: ANA, message: "One more question", created_at: ago(0) });
  const before = structuredClone({ t: db.tables, f: db.files, u: db.users });
  await assert.rejects(m.personErase(db, { email: ANA, plan: found.plan }, { now: NOW }), (e) => e.status === 409 && /changed since you looked/.test(e.message));
  await assert.rejects(m.personErase(db, { email: ANA }, { now: NOW }), (e) => e.status === 409);
  await assert.rejects(m.personErase(db, { email: BOB, plan: found.plan }, { now: NOW }), (e) => e.status === 409, "one person's plan never erases another");
  assert.deepEqual({ t: db.tables, f: db.files, u: db.users }, before);
});

// ── 6. admin only ───────────────────────────────────────────────

test("api/admin.js: without the admin login it is refused, and no person's table is read", async () => {
  const { issueAdminToken } = await load("api/_lib/adminToken.js");
  const handler = (await load("api/admin.js")).default;
  const env = { SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: ["sb", "secret", "madeupfortests"].join("_"), ADMIN_PASSWORD: "test-only-admin-password", VITE_SUPABASE_URL: undefined };
  const keepEnv = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
  const put = (vals) => { for (const [k, v] of Object.entries(vals)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } };
  const keepFetch = globalThis.fetch;
  const asked = [];
  globalThis.fetch = async (url) => {
    asked.push(new URL(String(url)).pathname);
    return new Response(JSON.stringify({ code: "PGRST205", message: "Could not find the table 'public.admin_auth' in the schema cache" }), { status: 404, headers: { "content-type": "application/json" } });
  };
  put(env);
  try {
    const call = async (authorization, body) => {
      const res = { code: null, body: null, status(c) { res.code = c; return res; }, json(b) { res.body = b; return res; } };
      await handler({ method: "POST", headers: authorization ? { authorization } : {}, body }, res);
      return res;
    };
    for (const kind of ["person-find", "person-erase"]) {
      for (const auth of [null, "Bearer nope", `Bearer ${issueAdminToken("some other password")}`]) {
        const res = await call(auth, { kind, email: ANA, plan: "x" });
        assert.equal(res.code, 401, `${kind} with ${auth}`);
        assert.deepEqual(res.body, { error: { message: "Admin login required" } });
      }
    }
    assert.ok(asked.length > 0 && asked.every((p) => p === "/rest/v1/admin_auth"), `only the admin login was read: ${asked.join(", ")}`);
    // The control: with the login, the same door reaches the person's search (and checks the email).
    const ok = await call(`Bearer ${issueAdminToken(env.ADMIN_PASSWORD)}`, { kind: "person-find", email: "not an email" });
    assert.deepEqual([ok.code, ok.body], [400, { error: { message: "Type the person's email address." } }]);
  } finally {
    globalThis.fetch = keepFetch;
    put(keepEnv);
  }
});

// ── 7. nothing missed ───────────────────────────────────────────

test("every table the code uses is accounted for, so a new one can't be missed", async () => {
  const { TABLES } = await erase();
  const used = new Set();
  for (const f of [...walk("api"), ...walk("src")]) {
    for (const line of read(f).split("\n")) {
      if (/storage\s*\.from|\.from\(BUCKET\)/.test(line)) continue;
      for (const [, t] of line.matchAll(/\.from\(\s*["'`]([A-Za-z_]+)["'`]\s*\)/g)) used.add(t);
    }
  }
  assert.ok(used.has("Orders") && used.has("Leads") && used.size >= 8, `the scan reads the code: ${[...used]}`);
  assert.deepEqual([...used].filter((t) => !(t in TABLES)), [], "tables the erase doesn't know");
});

test("every private note the server keeps is accounted for, and every kind of 'sent to their email' note", async () => {
  const { NOTES } = await erase();
  const { EMAIL_ONLY_KINDS } = await load("api/_lib/emailOnly.js");
  const named = new Set();
  for (const f of walk("api").filter((f) => /systemNote\.js"/.test(read(f)))) {
    const code = read(f);
    for (const [, n] of code.matchAll(/=\s*"([\w/-]+\.json)"/g)) named.add(n);
    for (const [, d] of code.matchAll(/const [A-Z_]*DIR = "([\w-]+)"/g)) named.add(`${d}/`);
  }
  assert.ok(named.has("reminders.json") && named.has("unsub/") && named.has("newart-joined/") && named.has("newart-sent/"), `the scan reads the code: ${[...named]}`);
  assert.deepEqual([...named].filter((n) => !(n in NOTES)), [], "notes the erase doesn't know");
  const kinds = new Set();
  for (const f of walk("api")) for (const [, k] of read(f).matchAll(/(?:mayEmailAgain|markEmailed)\(db,\s*"([\w-]+)"/g)) kinds.add(k);
  assert.ok(kinds.has("track"), `the scan reads the code: ${[...kinds]}`);
  assert.deepEqual([...kinds].filter((k) => !EMAIL_ONLY_KINDS.includes(k)), []);
});

test("no new Serverless Function: still 12 or fewer files in api/", () => {
  const files = readdirSync(new URL("api/", root), { withFileTypes: true }).filter((d) => d.isFile() && /\.js$/.test(d.name));
  assert.ok(files.length <= 12, `${files.length} functions`);
  assert.ok(!files.some((d) => /erase|person|privacy/i.test(d.name)), "the erase lives in api/_lib");
});

// ── 8. the screen ───────────────────────────────────────────────

test("Admin -> Privacy: find, see it place by place, erase from a panel in the page, and a partial result says so", async () => {
  const personFind = await load("src/lib/personFind.js");
  const PrivacyTab = await component("src/admin/PrivacyTab.jsx", {
    "../lib/adminDb": { adminAction: () => { throw new Error("the real door, not in a test"); } },
    "../lib/useOnce": { useOnce: () => (work) => work() },
    "../lib/personFind": personFind,
  });
  const m = await erase();
  const db = shop({ fail: { "Clients.delete": "permission denied" } });
  const asked = [], answers = [];
  const act = async (kind, body) => {
    asked.push([kind, body]);
    const run = kind === "person-find" ? m.personFind : m.personErase;
    const answer = await quiet(() => run(db, body, { now: NOW }));
    answers.push(answer);
    return answer;
  };
  const s = draw(PrivacyTab, { act });
  const [input] = s.find((n) => n.type === "input");
  s.type(input, "Ana_T@example.com");
  const [form] = s.find((n) => n.type === "form");
  form.props.onSubmit({ preventDefault() {} });
  await settle();
  const page = s.text();
  assert.match(page, /What the shop keeps for ana_t@example\.com/);
  assert.match(page, /Sales \(paid and sent\)\s*2\s*Kept, without name and contact/);
  assert.match(page, /Orders never paid\s*2\s*Will be erased/);
  assert.match(page, /Said no to coupons\s*1\s*Kept on purpose/);
  assert.ok(s.has("Copy what we keep"));
  s.press("Erase this person…");
  const panel = s.text();
  assert.match(panel, /Erase ana_t@example\.com\?/);
  assert.match(panel, /Erased now.*Orders never paid: 2/);
  assert.match(panel, /Kept, and why.*US tax law asks the shop to keep the record of a sale.*never emails them a coupon again/);
  assert.match(panel, /can't be undone/);
  s.press("Yes, erase it");
  await settle();
  assert.deepEqual(asked.map(([k]) => k), ["person-find", "person-erase"]);
  assert.deepEqual(asked[1][1], { email: ANA, plan: answers[0].plan }, "it erases exactly the plan it was shown");
  const done = s.text();
  assert.match(done, /NOT fully erased: ana_t@example\.com/);
  assert.match(done, /✗ Client card: Not done \(Clients: permission denied\)/);
  assert.match(done, /✓ Messages to the shop: 1 message deleted, with 2 replies/);
  assert.match(done, /By hand, outside the shop.*Gmail.*Brevo.*Stripe/);
  assert.doesNotMatch(done, /Erased: ana/, "never 'Erased' on a partial");
  // Look again, erase again: done.
  db.fail = {};
  s.press("Look again");
  await settle();
  s.press("Erase this person…");
  s.press("Yes, erase it");
  await settle();
  assert.match(s.text(), /^.*Erased: ana_t@example\.com/);
  assert.doesNotMatch(s.text(), /NOT fully/);
  s.close();
});

test("Admin -> Privacy: an order under way leaves the Erase button off; nothing found says so", async () => {
  const personFind = await load("src/lib/personFind.js");
  const PrivacyTab = await component("src/admin/PrivacyTab.jsx", {
    "../lib/adminDb": { adminAction: () => {} }, "../lib/useOnce": { useOnce: () => (work) => work() }, "../lib/personFind": personFind,
  });
  const m = await erase();
  const db = shop();
  db.tables.Orders.push({ id: 1400, client_email: ANA, item_title: "Test Wave", amount: 100, status: "paid", created_at: ago(2) });
  const s = draw(PrivacyTab, { act: (kind, body) => m.personFind(db, body, { now: NOW }) });
  s.type(s.find((n) => n.type === "input")[0], ANA);
  s.find((n) => n.type === "form")[0].props.onSubmit({ preventDefault() {} });
  await settle();
  assert.match(s.alerts().join(" "), /Can't erase yet.*Test Wave.*Paid but not sent yet/);
  assert.equal(s.button("Erase this person…").props.disabled, true);
  s.type(s.find((n) => n.type === "input")[0], "nobody@example.com");
  s.find((n) => n.type === "form")[0].props.onSubmit({ preventDefault() {} });
  await settle();
  assert.match(s.text(), /The shop keeps nothing for this email/);
  assert.equal(s.has("Erase this person…"), false);
  s.close();
});

test("Admin -> Privacy: something new since she looked: the panel says nothing was erased, and Look again shows it", async () => {
  const personFind = await load("src/lib/personFind.js");
  const PrivacyTab = await component("src/admin/PrivacyTab.jsx", {
    "../lib/adminDb": { adminAction: () => {} }, "../lib/useOnce": { useOnce: () => (work) => work() }, "../lib/personFind": personFind,
  });
  const m = await erase();
  const db = shop();
  const s = draw(PrivacyTab, { act: (kind, body) => (kind === "person-find" ? m.personFind : m.personErase)(db, body, { now: NOW }) });
  s.type(s.find((n) => n.type === "input")[0], ANA);
  s.find((n) => n.type === "form")[0].props.onSubmit({ preventDefault() {} });
  await settle();
  s.press("Erase this person…");
  db.tables.Requests.push({ id: 73, email: ANA, message: "One more question", created_at: ago(0) });
  const before = structuredClone(db.tables);
  s.press("Yes, erase it");
  await settle();
  assert.match(s.alerts().join(" "), /Nothing was erased: what the shop keeps for this person changed since you looked/);
  assert.deepEqual(db.tables, before, "nothing changed");
  s.press("Look again");
  await settle();
  assert.match(s.text(), /Messages to the shop\s*2/);
  assert.equal(s.has("Yes, erase it"), false, "the panel closed: she sees the new list first");
  s.close();
});

test("the copy for the person: what the shop keeps, in plain text", async () => {
  const { personText } = await load("src/lib/personFind.js");
  const m = await erase();
  const text = personText(await m.personFind(shop(), { email: ANA }, { now: NOW }), NOW);
  assert.match(text, /^What Fonkiart keeps about ana_t@example\.com \(2026-12-02\):/);
  assert.match(text, /Sales \(paid and sent\) \(2\):\n- .*Test Sunset/);
  assert.match(text, /Client card \(1\):\n- Ana Test/);
  assert.doesNotMatch(text, /bob@example|u-ana|token/i);
});

test("the screen's own rules: no browser pop-up, nothing under 16px, no cream or sand", () => {
  const jsx = read("src/admin/PrivacyTab.jsx");
  assert.doesNotMatch(jsx, /\b(?:window\.)?(?:alert|confirm|prompt)\s*\(/, "no native dialog");
  assert.deepEqual([...jsx.matchAll(/fontSize:\s*"?(\d+)/g)].map((x) => Number(x[1])).filter((n) => n < 16), []);
  const css = read("src/admin/privacy.css");
  const sizes = [...css.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)].map((x) => Number(x[1]));
  assert.ok(sizes.length > 5, "the scan reads the sizes");
  assert.deepEqual(sizes.filter((n) => n < 16), []);
  assert.doesNotMatch(css, /var\(--fs-(?:xs|sm|base)\)/, "not the small type scale");
  const warm = [...css.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)].map(([, h]) => (h.length === 3 ? [...h].map((c) => c + c).join("") : h))
    .filter((h) => { const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); return r >= 0xd8 && g >= 0xd8 && b >= 0xd8 && r >= g && g >= b && r - b >= 4; });
  assert.deepEqual(warm, [], "no cream: a warm off-white");
  assert.doesNotMatch(css, /var\(--cream\)/);
});
