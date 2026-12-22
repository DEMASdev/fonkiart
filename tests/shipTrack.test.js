// Carrier scans move an order on by themselves (api/_lib/shipTrack.js). Andy, 2026-12-21: "Once the label is printed and
// then taken to ups ... Shouldn't it be automatic the ... Shipped status once read by the carrier?", then "303A".
// What is held here:
//  - a label bought here: the carrier's first scan (TRANSIT) makes Paid -> Shipped with Admin's own "shipped" email, the
//    delivery scan (DELIVERED) makes it Delivered with Admin's "delivered" email; anything else moves nothing;
//  - each email goes ONCE: the move is one step from what the order was, and only the step that moved it sends;
//  - what the webhook says is never believed (the status is read again from Shippo) and its caller learns nothing;
//  - a number typed by hand, a pickup, a label not surely bought: never looked at (Shippo charges to follow those);
//  - Shippo is asked at most every 10 minutes by the sweep and every 2 minutes per label by the webhook.
// MADE-UP people and numbers only; no test reaches Shippo, the database or any mail server.
import { test } from "node:test";
import assert from "node:assert/strict";
import { load, quiet, read } from "./parts/screen.js";

const ANA = "ana.collector@example.test";
const order = (id, status, carrier, number, more = {}) => ({ id, status, item_title: `Portrait ${id}`, client_email: ANA, tracking_carrier: carrier, tracking_number: number, tracking_url: null, ...more });
// The label note a buy here leaves (api/_lib/shipping.js shipBuy), for that order's carrier and number.
const label = (o, state = "bought", trackingNumber = o.tracking_number) => [`ship-labels/${o.id}.json`, JSON.stringify({ state, orderId: String(o.id), carrier: o.tracking_carrier, trackingNumber })];

// The shop's database and its private notes, as supabase-js answers them.
function fakeShop({ orders = [], clients = [], files = {} } = {}) {
  const tables = { Orders: orders, Clients: clients };
  const reads = [];
  const from = (table) => {
    const q = { filters: [], patch: null, max: Infinity };
    const run = () => {
      reads.push([table, q.patch ? "update" : "select"]);
      const rows = tables[table].filter((r) => q.filters.every((f) => f(r))).slice(0, q.max);
      if (q.patch) { rows.forEach((r) => Object.assign(r, q.patch)); return { data: rows.map((r) => ({ id: r.id })), error: null }; }
      return { data: rows.map((r) => ({ ...r })), error: null };
    };
    const api = {
      select: () => api,
      update: (patch) => { q.patch = patch; return api; },
      eq: (c, v) => { q.filters.push((r) => String(r[c]) === String(v)); return api; },
      in: (c, vs) => { q.filters.push((r) => vs.map(String).includes(String(r[c]))); return api; },
      ilike: (c, pat) => { const want = pat.replace(/\\(.)/g, "$1").toLowerCase(); q.filters.push((r) => String(r[c] ?? "").toLowerCase() === want); return api; },
      limit: (n) => { q.max = n; return api; },
      then: (ok, no) => Promise.resolve().then(run).then(ok, no),
    };
    return api;
  };
  return {
    tables, reads, files, from,
    storage: {
      async createBucket() { return { data: {}, error: null }; },
      from: () => ({
        async download(p) { return files[p] == null ? { data: null, error: { message: "Object not found", statusCode: "404" } } : { data: new Blob([files[p]]), error: null }; },
        async upload(p, blob) { files[p] = await blob.text(); return { data: { path: p }, error: null }; },
        async list(dir) { return { data: Object.keys(files).filter((f) => f.startsWith(`${dir}/`)).map((f) => ({ name: f.slice(dir.length + 1) })), error: null }; },
      }),
    },
  };
}
// Shippo, answering each tracking number from `said` (an Error: it fails).
function fakeShippo(said = {}, { on = true } = {}) {
  const me = { asked: [], said, connected: () => on, async track(c, n) { me.asked.push(`${c}:${n}`); const s = me.said[n]; if (typeof s === "function") return s(); if (s instanceof Error) throw s; return { carrier: c, tracking_number: n, tracking_status: { status: s ?? "UNKNOWN" } }; } };
  return me;
}
const fakeMail = () => { const me = { sent: [], async send(m) { if (me.fail) throw new Error("mail is down"); me.sent.push(m); } }; return me; };
const T = () => load("api/_lib/shipTrack.js");
const UPS = "1Z999AA10123456784";

test("Shippo's webhook: the label it names is read again from Shippo; Paid -> Shipped with Admin's own email, once", async () => {
  const { opShippoTrack } = await T();
  const orders = [order(41, "paid", "ups", UPS), order(43, "paid", "ups", "1Z999AA10123456799")];
  const db = fakeShop({ orders, clients: [{ name: "Ana María Test", email: "Ana.Collector@example.test" }], files: Object.fromEntries([label(orders[0])]) });
  const shippo = fakeShippo({ [UPS]: "TRANSIT", "1Z999AA10123456799": "DELIVERED" }), mail = fakeMail();
  const now = Date.parse("2026-12-21T20:00:00Z");
  // The body says DELIVERED; Shippo says TRANSIT. Shippo is believed.
  const hook = (data, at = now, body = { event: "track_updated", test: false }) => opShippoTrack(db, { ...body, data }, mail, { shippo, now: at });
  assert.deepEqual(await hook({ carrier: "ups", tracking_number: UPS, tracking_status: { status: "DELIVERED" } }), { ok: true });
  assert.deepEqual([db.tables.Orders[0].status, shippo.asked], ["shipped", [`ups:${UPS}`]]);
  assert.equal(mail.sent.length, 1);
  const [m] = mail.sent;
  assert.deepEqual([m.to, m.subject], [[{ email: ANA }], "Your order has shipped — Portrait 41"]);
  assert.match(m.htmlContent, /Ana/, "greeted as Admin greets them");
  assert.match(m.htmlContent, new RegExp(UPS), "the tracking link goes with it");
  // The same webhook again at once: Shippo isn't asked again. Later: asked, but it is Shipped already: no second email.
  assert.deepEqual(await hook({ carrier: "ups", tracking_number: UPS }), { ok: true });
  assert.equal(shippo.asked.length, 1);
  await hook({ carrier: "ups", tracking_number: UPS }, now + 3 * 60 * 1000);
  assert.deepEqual([shippo.asked.length, mail.sent.length, db.tables.Orders[0].status], [2, 1, "shipped"], "looked at again (a Shipped order waits for DELIVERED), but TRANSIT again moves nothing and sends nothing");
  // A number typed by hand (no label bought here): never looked at, never moved, though Shippo would say DELIVERED.
  await hook({ carrier: "ups", tracking_number: "1Z999AA10123456799" });
  assert.deepEqual([db.tables.Orders[1].status, shippo.asked.length], ["paid", 2]);
  // Nothing to do with a label of ours: told nothing, nothing read from Shippo.
  for (const [body, data] of [
    [{ event: "transaction_updated" }, { carrier: "ups", tracking_number: UPS }],
    [{ event: "track_updated" }, { carrier: "dhl_express", tracking_number: UPS }],
    [{ event: "track_updated" }, { carrier: "ups", tracking_number: "<script>" }],
    [{ event: "track_updated" }, { carrier: "ups", tracking_number: "1Z000000000000NONE" }],
  ]) assert.deepEqual(await hook(data, now + 60 * 60 * 1000, body), { ok: true });
  assert.deepEqual(await opShippoTrack(db, { event: "track_updated", data: { carrier: "ups", tracking_number: UPS } }, mail, { shippo: fakeShippo({}, { on: false }), now }), { ok: true });
  assert.deepEqual(await opShippoTrack(db, null, mail, { shippo, now }), { ok: true });
  assert.deepEqual([shippo.asked.length, mail.sent.length], [2, 1]);
});

test("the sweep: every label bought here still Paid or Shipped, newest first; one failing never stops the rest; every 10 minutes at most", async () => {
  const { trackSweep, SWEEP_GAP_MS } = await T();
  assert.equal(SWEEP_GAP_MS, 10 * 60 * 1000);
  const db = fakeShop({
    orders: [
      order(41, "paid", "ups", UPS),
      order(42, "paid", "usps", "9400100000000000000042", { client_email: null }),
      order(43, "paid", "ups", "1Z999AA10123456799"), // typed by hand
      order(44, "shipped", "fedex", "123456789044"),
      order(45, "paid", "pickup", null),
      order(46, "paid", "usps", "9400100000000000000046"), // its label's buy is unsure
      order(47, "paid", "ups", "1Z999AA10123456747"),
      order(48, "delivered", "ups", "1Z999AA10123456748"),
      order(49, "pending", "ups", "1Z999AA10123456749"),
      order(50, "paid", "ups", "1Z999AA10123456750"),
    ],
  });
  const [o41, o42, , o44, o45, o46, o47, o48, o49, o50] = db.tables.Orders;
  // 50: its label's number was typed over by hand afterwards.
  Object.assign(db.files, Object.fromEntries([label(o41), label(o42), label(o44), label(o45), label(o46, "unsure"), label(o47), label(o48), label(o49), label(o50, "bought", "1Z999AA10123456751")]));
  const shippo = fakeShippo({ [UPS]: "TRANSIT", "9400100000000000000042": "PRE_TRANSIT", "123456789044": "DELIVERED", "1Z999AA10123456747": new Error("Shippo is down"), "1Z999AA10123456748": "DELIVERED", "1Z999AA10123456749": "TRANSIT" });
  const mail = fakeMail(), now = Date.parse("2026-12-21T13:00:05Z");
  const first = await quiet(() => trackSweep(db, { shippo, mail, now }));
  assert.deepEqual(first, { looked: 4, moved: [{ id: 44, status: "delivered", emailed: true }, { id: 41, status: "shipped", emailed: true }] });
  assert.deepEqual(shippo.asked, ["ups:1Z999AA10123456747", "fedex:123456789044", "usps:9400100000000000000042", `ups:${UPS}`]);
  assert.deepEqual(mail.sent.map((m) => m.subject), ["Order delivered — Portrait 44", "Your order has shipped — Portrait 41"]);
  assert.deepEqual(db.tables.Orders.map((o) => o.status), ["shipped", "paid", "paid", "delivered", "paid", "paid", "paid", "delivered", "pending", "paid"]);
  // Again within 10 minutes: nothing asked. After: the ones still waiting, looked at again (41 waits for DELIVERED now).
  assert.deepEqual(await trackSweep(db, { shippo, mail, now: now + 9 * 60 * 1000 }), { looked: 0, moved: [], reason: "looked lately" });
  assert.equal(shippo.asked.length, 4);
  shippo.said[UPS] = "DELIVERED";
  shippo.said["1Z999AA10123456750"] = "DELIVERED"; // never asked: its number isn't the label's
  const later = await quiet(() => trackSweep(db, { shippo, mail, now: now + 11 * 60 * 1000 }));
  assert.deepEqual(later, { looked: 3, moved: [{ id: 41, status: "delivered", emailed: true }] });
  assert.deepEqual(mail.sent.map((m) => m.subject).at(-1), "Order delivered — Portrait 41");
  // No key: nothing read at all.
  const none = fakeShop({ orders: [order(41, "paid", "ups", UPS)], files: Object.fromEntries([label(order(41, "paid", "ups", UPS))]) });
  assert.deepEqual(await trackSweep(none, { shippo: fakeShippo({}, { on: false }), mail, now }), { looked: 0, moved: [], reason: "not connected" });
  assert.deepEqual(none.reads, []);
});

test("one step, one email: an order Admin moves meanwhile isn't moved again; an email that fails never stops the move", async () => {
  const { trackSweep } = await T();
  const db = fakeShop({ orders: [order(41, "paid", "ups", UPS)], files: Object.fromEntries([label(order(41, "paid", "ups", UPS))]) });
  // Admin marks it Shipped while Shippo is being asked: the scan's move finds it Shipped and sends nothing.
  const shippo = fakeShippo({ [UPS]: () => { db.tables.Orders[0].status = "shipped"; return { tracking_status: { status: "TRANSIT" } }; } });
  const mail = fakeMail();
  assert.deepEqual(await trackSweep(db, { shippo, mail }), { looked: 1, moved: [] });
  assert.equal(mail.sent.length, 0);
  // The mail is down: it is Shipped all the same, and said so.
  const two = fakeShop({ orders: [order(41, "paid", "ups", UPS)], files: Object.fromEntries([label(order(41, "paid", "ups", UPS))]) });
  const down = fakeMail();
  down.fail = true;
  assert.deepEqual(await quiet(() => trackSweep(two, { shippo: fakeShippo({ [UPS]: "TRANSIT" }), mail: down })), { looked: 1, moved: [{ id: 41, status: "shipped", emailed: false }] });
  assert.equal(two.tables.Orders[0].status, "shipped");
});

test("Shippo's tracking read: GET /tracks/<carrier>/<number> with the shop's key, nothing sent with it", async () => {
  const { shippo } = await load("api/_lib/shippo.js");
  const seen = [];
  const answer = (body, status = 200) => async (url, how) => { seen.push([url, how]); return { ok: status < 300, status, json: async () => body }; };
  const got = await shippo.track("ups", "1Z 999/AA", { key: "made-up-key", fetchImpl: answer({ tracking_status: { status: "TRANSIT" } }) });
  assert.equal(got.tracking_status.status, "TRANSIT");
  const [[url, how]] = seen;
  assert.equal(url, "https://api.goshippo.com/tracks/ups/1Z%20999%2FAA");
  assert.deepEqual([how.method, how.body, how.headers.Authorization], [undefined, undefined, "ShippoToken made-up-key"]);
  await assert.rejects(shippo.track("ups", "x", { key: "k", fetchImpl: answer({}, 401) }), /refused the shop's key/);
  await assert.rejects(shippo.track("ups", "x", { key: "k", fetchImpl: answer({ detail: "Not found" }, 404) }), /Not found/);
});

test("the ways in: Shippo's own door (webhook + the daily look, never the buyer's door), Admin -> Orders after its sign-in; Privacy's list", async () => {
  const { LABELS_DIR, TRACK_NOTE, sameSecret } = await T();
  assert.match(read("api/_lib/shipping.js"), new RegExp(`const LABELS_DIR = "${LABELS_DIR}";`), "the same folder as the labels bought");
  const door = read("api/ship-track.js");
  assert.match(door, /if \(req\.method === "GET" && secret && !sameSecret\(bearer\(req\), secret\)\) return res\.status\(401\)/, "the daily look needs Vercel's cron secret");
  assert.match(door, /if \(req\.method === "POST"\) return res\.status\(200\)\.json\(await opShippoTrack\(db, req\.body \|\| \{\}, mail, \{ shippo \}\)\)/);
  assert.deepEqual([sameSecret("a-made-up-secret", "a-made-up-secret"), sameSecret("a-made-up-secreT", "a-made-up-secret"), sameSecret("", "x")], [true, false, false]);
  assert.doesNotMatch(read("api/_lib/storeOps.js") + read("api/store.js"), /shipTrack|ship-track|shippo/i, "the buyer's door carries none of it");
  // Three looks a day (Andy, 2026-12-21: "check better 3 times a day and that's it"); Vercel's Hobby plan allows each
  // timer once a day, so it is three timers on the same door: about 9 am, 2 pm and 7 pm in Florida.
  assert.deepEqual(JSON.parse(read("vercel.json")).crons.filter((c) => c.path === "/api/ship-track").map((c) => c.schedule), ["0 14 * * *", "0 19 * * *", "0 0 * * *"]);
  assert.deepEqual(JSON.parse(read("vercel.json")).crons.map((c) => c.path), ["/api/cron/reminders", "/api/ship-track", "/api/ship-track", "/api/ship-track"]);
  const admin = read("api/admin.js");
  assert.ok(admin.indexOf('body.kind === "ship-track"') > admin.indexOf("Admin login required"), "Admin's look is after the sign-in");
  assert.match(read("src/admin/OrdersTab.jsx"), /adminAction\("ship-track"\)\n\s*\.then\(r => \{ if \(live && Array\.isArray\(r\?\.moved\) && r\.moved\.length\) load\(\); \}\)/);
  assert.match(read("src/admin/ShipPanel.jsx"), /It turns Shipped by itself at the carrier's first scan, and the collector is emailed then\./);
  assert.match(read("api/_lib/erasePerson.js"), new RegExp(`"${TRACK_NOTE.replace(".", "\\.")}": "holds no email or name`));
});
