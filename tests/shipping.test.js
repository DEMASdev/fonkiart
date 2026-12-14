// Shipping labels from Admin (Andy, 2026-12-08: "also i want the site to be able to create labels automatically for
// UPS , USPS , Fedex , and know the prices beforehand !"; 2026-12-10, through Shippo). What is held here:
//  - a label only for a PAID order, refused by the SERVER on both the prices and the buy (12-02: "if a customer
//    doesn't pay we do not ship period");
//  - no key: 503 "Shipping is not connected yet."; no Ships-from address: 409, and Shippo is never asked;
//  - the prices: USPS, UPS and FedEx only, cheapest first and marked;
//  - an original goes insured for its price and signed for, a print with neither (12-02: "use the highest
//    standarts when shipping art"), each switchable;
//  - a bought label's tracking goes onto the order (12-08: "yes, always tracked !"), its label and cost are kept, and
//    a second buy is refused, even two at once;
//  - the buyer's checkout gains no shipping charge and no shipping words (12-02: "we pay for shipping expenses ... but
//    we don't say anything about it");
//  - Admin's sign-in guards every new op (no token: 401).
// FAKE data only: made-up people at example.test, a made-up Shippo that answers from this file, made-up keys. No
// test reaches Shippo or any other server. Every test fails on d9dbb39, where none of this exists (MEASURED).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, statSync } from "node:fs";
import { component, draw, load, quiet, read, root, settle } from "./parts/screen.js";

const FROM = { name: "Demo Studio", street: "2 Example Ave", city: "Miami", state: "fl", zip: "33102", phone: "305-555-0100", email: "studio@example.test" };
const TO = { ship_name: "Demo Collector", ship_address: "1 Example Way", ship_city: "Miami", ship_state: "FL", ship_zip: "33101", ship_country: "United States", ship_phone: "" };
const NO_TRACK = { tracking_carrier: null, tracking_number: null, tracking_url: null };
const ORIGINAL = { id: 41, status: "paid", item_title: "Portrait I", amount: 1200, client_email: "demo.collector@example.test", ...TO, ...NO_TRACK };
const PRINT = { id: 42, status: "paid", item_title: "Sea print", amount: 90, client_email: "demo.collector@example.test", ...TO, ...NO_TRACK };
const UNPAID = { id: 43, status: "pending", item_title: "Portrait II", amount: 900, client_email: "demo.collector@example.test", ...TO, ...NO_TRACK };
const BY_HAND = { id: 44, status: "paid", item_title: "Portrait III", amount: 700, ...TO, tracking_carrier: "ups", tracking_number: "1Z999AA10123456784", tracking_url: null };
const ARTWORKS = [{ title: "Portrait I", category: "The Ladies" }, { title: "Sea print", category: "Art Prints" }];
const PARCEL = { length: 24, width: 20, height: 5, weight: 12 };

// Shippo's rates for one parcel: with the signature (SIGNED) and without it (PLAIN), DHL and a EUR price among them.
const rate = (object_id, provider, amount, name, token, estimated_days, included_insurance_price = null, currency = "USD") =>
  ({ object_id, provider, amount, currency, servicelevel: { name, token }, estimated_days, included_insurance_price, attributes: [] });
const SIGNED = [
  rate("rate-ups-ground-01", "UPS", "31.40", "Ground", "ups_ground", 3, "9.10"),
  rate("rate-dhl-express-01", "DHL Express", "12.00", "Express Worldwide", "dhl_express", 1),
  rate("rate-usps-priority-01", "USPS", "24.10", "Priority Mail", "usps_priority", 2, "6.25"),
  rate("rate-usps-odd-01", "USPS", "5.00", "Odd", "usps_odd", 9, null, "EUR"),
  rate("rate-fedex-home-01", "FedEx", "29.95", "Home Delivery", "fedex_home_delivery", 4, "8.00"),
];
const PLAIN = [
  rate("rate-ups-ground-02", "UPS", "25.40", "Ground", "ups_ground", 3, "9.10"),
  rate("rate-usps-priority-02", "USPS", "21.30", "Priority Mail", "usps_priority", 2, "6.25"),
  rate("rate-fedex-home-02", "FedEx", "23.95", "Home Delivery", "fedex_home_delivery", 4, "8.00"),
];
const SOLD_LABEL = { status: "SUCCESS", object_id: "txn-fake-01", tracking_number: "9400100000000000000001", label_url: "https://example.test/label-fake.pdf", messages: [] };

// A made-up Shippo: the ONE door the server is handed (api/_lib/shippo.js is the real one).
function fakeShippo({ key = true, buy } = {}) {
  const calls = [];
  return {
    calls,
    connected: () => key,
    async createShipment(body) { calls.push(["shipment", structuredClone(body)]); return { object_id: "shp-fake-01", rates: body.extra?.signature_confirmation ? SIGNED : PLAIN, messages: [] }; },
    async createTransaction(body) { calls.push(["transaction", structuredClone(body)]); await new Promise((r) => setTimeout(r, 5)); return buy ? buy(body) : SOLD_LABEL; },
  };
}
// The shop's database and its private notes, as supabase-js answers them. Storage refuses a second file of one name
// (upload without upsert), as the real one does.
function fakeShop({ orders = [ORIGINAL, PRINT, UNPAID, BY_HAND], from = FROM } = {}) {
  const tables = { Orders: structuredClone(orders), Artworks: structuredClone(ARTWORKS) };
  const files = from ? { "ships-from.json": JSON.stringify(from) } : {};
  const updates = [];
  const db = {
    tables, files, updates,
    from(table) {
      const tests = [];
      let op = "select", payload = null, lim = null, single = false;
      const b = {
        select() { return b; },
        update(v) { op = "update"; payload = v; return b; },
        eq(k, v) { tests.push((r) => String(r[k]) === String(v)); return b; },
        limit(n) { lim = n; return b; },
        maybeSingle() { single = true; return b; },
        then(ok, bad) { return Promise.resolve().then(run).then(ok, bad); },
      };
      function run() {
        const hit = (tables[table] ||= []).filter((r) => tests.every((t) => t(r)));
        if (op === "update") { updates.push([table, payload]); hit.forEach((r) => Object.assign(r, payload)); return { data: null, error: null }; }
        const out = hit.slice(0, lim ?? undefined).map((r) => structuredClone(r));
        return { data: single ? out[0] ?? null : out, error: null };
      }
      return b;
    },
    storage: {
      async createBucket() { return { data: {}, error: null }; },
      from: () => ({
        async download(p) { return files[p] == null ? { data: null, error: { message: "Object not found", statusCode: "404" } } : { data: new Blob([files[p]]), error: null }; },
        upload(p, blob, { upsert } = {}) {
          if (!upsert && files[p] != null) return Promise.resolve({ data: null, error: { message: "The resource already exists", statusCode: "409" } });
          files[p] = "{}";
          return blob.text().then((t) => { files[p] = t; return { data: { path: p }, error: null }; });
        },
        async remove(paths) { for (const p of paths) delete files[p]; return { data: [], error: null }; },
      }),
    },
  };
  return db;
}
const ship = () => load("api/_lib/shipping.js");
const refused = async (promise, status, words) => {
  await assert.rejects(promise, (e) => { assert.equal(e.status, status, e.message); assert.match(e.message, words); return true; });
};

test("an unpaid order: the server refuses BOTH the prices and the buy, and Shippo is never asked", async () => {
  const { shipRates, shipBuy, UNPAID: SAYS } = await ship();
  const db = fakeShop(), shippo = fakeShippo();
  for (const status of ["pending", "invoice sent", "cancelled", "", null]) {
    db.tables.Orders.find((o) => o.id === 43).status = status;
    await refused(shipRates(db, { orderId: 43, parcel: PARCEL }, { shippo }), 409, /^Ships once payment is received\./);
    await refused(shipBuy(db, { orderId: 43, rateId: "rate-usps-priority-01" }, { shippo }), 409, /^Ships once payment is received\./);
  }
  assert.match(SAYS, /only for a paid order/);
  assert.deepEqual(shippo.calls, [], "Shippo never asked");
  assert.deepEqual(db.updates, [], "the order untouched");
  // control: the same order once paid gets its prices
  db.tables.Orders.find((o) => o.id === 43).status = "paid";
  const r = await shipRates(db, { orderId: 43, parcel: PARCEL }, { shippo });
  assert.ok(r.rates.length === 3 && shippo.calls.length > 0);
});

test("no key: 503 'Shipping is not connected yet.' on both, before anything is read; no Ships-from address: 409, and Shippo is never asked", async () => {
  const { shipRates, shipBuy, shipStatus } = await ship();
  const off = fakeShippo({ key: false });
  const db = fakeShop();
  await refused(shipRates(db, { orderId: 41, parcel: PARCEL }, { shippo: off }), 503, /^Shipping is not connected yet\.$/);
  await refused(shipBuy(db, { orderId: 41, rateId: "rate-usps-priority-01" }, { shippo: off }), 503, /^Shipping is not connected yet\.$/);
  assert.deepEqual(await shipStatus(db, { orderId: 41 }, { shippo: off }), { connected: false, shipsFrom: true, label: null });
  const bare = fakeShop({ from: null }), on = fakeShippo();
  await refused(shipRates(bare, { orderId: 41, parcel: PARCEL }, { shippo: on }), 409, /^Add your Ships-from address in Settings first\.$/);
  assert.deepEqual(await shipStatus(bare, { orderId: 41 }, { shippo: on }), { connected: true, shipsFrom: false, label: null });
  // half an address is no address
  const half = fakeShop({ from: { ...FROM, zip: "" } });
  await refused(shipRates(half, { orderId: 41, parcel: PARCEL }, { shippo: on }), 409, /Ships-from/);
  assert.deepEqual([off.calls, on.calls], [[], []]);
  // the collector's own address must be there, and in the United States
  const noAddress = fakeShop({ orders: [{ ...ORIGINAL, ship_address: "" }] });
  await refused(shipRates(noAddress, { orderId: 41, parcel: PARCEL }, { shippo: on }), 409, /collector's shipping address/);
  const abroad = fakeShop({ orders: [{ ...ORIGINAL, ship_country: "France" }] });
  await refused(shipRates(abroad, { orderId: 41, parcel: PARCEL }, { shippo: on }), 409, /United States/);
  await refused(shipRates(fakeShop(), { orderId: 41, parcel: { ...PARCEL, weight: 0 } }, { shippo: on }), 400, /weight/);
  await refused(shipRates(fakeShop(), { orderId: "41;drop", parcel: PARCEL }, { shippo: on }), 400, /Which order/);
  assert.deepEqual(on.calls, [], "none of these reached Shippo");
});

test("the prices: USPS, UPS and FedEx only (no DHL, no other currency), cheapest first and marked, with what insurance and the signature add", async () => {
  const { shipRates } = await ship();
  const db = fakeShop(), shippo = fakeShippo();
  const r = await shipRates(db, { orderId: 41, parcel: PARCEL }, { shippo });
  assert.deepEqual(r.rates.map((x) => [x.carrierName, x.service, x.days, x.amount, x.cheapest]), [
    ["USPS", "Priority Mail", 2, 24.1, true],
    ["FedEx", "Home Delivery", 4, 29.95, false],
    ["UPS", "Ground", 3, 31.4, false],
  ]);
  assert.deepEqual(r.rates.map((x) => [x.id, x.insurance, x.signature]), [["rate-usps-priority-01", 6.25, 2.8], ["rate-fedex-home-01", 8, 6], ["rate-ups-ground-01", 9.1, 6]]);
  // kept for the buy, so a price can't be made up on the way back
  const quote = JSON.parse(db.files["ship-quotes/41.json"]);
  assert.deepEqual(Object.keys(quote.rates).sort(), ["rate-fedex-home-01", "rate-ups-ground-01", "rate-usps-priority-01"]);
  // Shippo given the shop's address, the collector's, the parcel in inches and pounds, and asked to answer at once
  const [, body] = shippo.calls[0];
  assert.deepEqual(body.address_from, { name: "Demo Studio", street1: "2 Example Ave", city: "Miami", state: "FL", zip: "33102", country: "US", phone: "305-555-0100", email: "studio@example.test" });
  assert.deepEqual(body.address_to, { name: "Demo Collector", street1: "1 Example Way", city: "Miami", state: "FL", zip: "33101", country: "US" });
  assert.deepEqual(body.parcels, [{ length: "24", width: "20", height: "5", distance_unit: "in", weight: "12", mass_unit: "lb" }]);
  assert.equal(body.async, false);
  // nothing came back for the three: said so, with Shippo's words
  const none = fakeShippo();
  none.createShipment = async () => ({ rates: [SIGNED[1]], messages: [{ text: "No <b>UPS</b> service to this ZIP." }] });
  const empty = await shipRates(fakeShop(), { orderId: 41, parcel: PARCEL, signature: false }, { shippo: none });
  assert.deepEqual([empty.rates, empty.said], [[], "No UPS service to this ZIP."]);
});

test("an original goes insured for its price and signed for by default; a print with neither; either can be switched on or off", async () => {
  const { shipRates } = await ship();
  const { shipDefaults } = await load("src/lib/shipLabel.js");
  const a = fakeShippo();
  const original = await shipRates(fakeShop(), { orderId: 41, parcel: PARCEL }, { shippo: a });
  assert.deepEqual([original.kind, original.insurance, original.signature, original.insuredFor], ["original", true, true, 1200]);
  assert.deepEqual(a.calls.map(([, b]) => b.extra), [
    { insurance: { amount: "1200.00", currency: "USD", content: "Original artwork" }, signature_confirmation: "STANDARD" },
    { insurance: { amount: "1200.00", currency: "USD", content: "Original artwork" } },
  ], "with the signature, and the same without it (its cost is the difference)");
  const b = fakeShippo();
  const print = await shipRates(fakeShop(), { orderId: 42, parcel: PARCEL }, { shippo: b });
  assert.deepEqual([print.kind, print.insurance, print.signature], ["print", false, false]);
  assert.deepEqual(b.calls.map(([, x]) => "extra" in x), [false], "a print: no insurance, no signature, one ask");
  assert.ok(print.rates.every((r) => r.signature === null));
  // her switches win, both ways
  const c = fakeShippo();
  const off = await shipRates(fakeShop(), { orderId: 41, parcel: PARCEL, insurance: false, signature: false }, { shippo: c });
  assert.deepEqual([off.insurance, off.signature, c.calls.map(([, x]) => x.extra)], [false, false, [undefined]]);
  const d = fakeShippo();
  const on = await shipRates(fakeShop(), { orderId: 42, parcel: PARCEL, insurance: true, signature: true }, { shippo: d });
  assert.deepEqual([on.insurance, on.signature, d.calls[0][1].extra], [true, true, { insurance: { amount: "90.00", currency: "USD", content: "Art print" }, signature_confirmation: "STANDARD" }]);
  // Shippo's cover stops at $10,000: a dearer piece is insured for that much
  const e = fakeShippo();
  await shipRates(fakeShop({ orders: [{ ...ORIGINAL, amount: 18500 }] }), { orderId: 41, parcel: PARCEL }, { shippo: e });
  assert.equal(e.calls[0][1].extra.insurance.amount, "10000.00");
  // the screen's own defaults: the same rule (a piece the shop can't find ships as an original)
  assert.deepEqual([shipDefaults({ category: "Art Prints" }), shipDefaults({ category: "The Ladies" }), shipDefaults(null)].map((x) => [x.kind, x.insurance, x.signature, x.preset]),
    [["print", false, false, "tube"], ["original", true, true, "medium"], ["original", true, true, "medium"]]);
});

test("the buy: tracking onto the order, the label, its cost and when kept; the status and the collector untouched; a second buy refused, even two at once", async () => {
  const { shipRates, shipBuy, shipStatus } = await ship();
  const db = fakeShop(), shippo = fakeShippo();
  await shipRates(db, { orderId: 41, parcel: PARCEL }, { shippo });
  const r = await shipBuy(db, { orderId: 41, rateId: "rate-usps-priority-01" }, { shippo });
  assert.deepEqual(shippo.calls.at(-1), ["transaction", { rate: "rate-usps-priority-01", label_file_type: "PDF", async: false, metadata: "Fonkiart order 41" }]);
  const { boughtAt, ...label } = r.label;
  assert.deepEqual(label, { state: "bought", carrier: "usps", carrierName: "USPS", service: "Priority Mail", trackingNumber: "9400100000000000000001", labelUrl: "https://example.test/label-fake.pdf", amount: 24.1, insured: 1200, signature: true });
  assert.ok(!Number.isNaN(Date.parse(boughtAt)));
  assert.deepEqual(r.tracking, { tracking_carrier: "usps", tracking_number: "9400100000000000000001", tracking_url: null });
  const order = db.tables.Orders.find((o) => o.id === 41);
  assert.deepEqual([order.tracking_carrier, order.tracking_number, order.status], ["usps", "9400100000000000000001", "paid"], "always tracked; Shipped is hers to mark");
  assert.deepEqual(db.updates, [["Orders", { tracking_carrier: "usps", tracking_number: "9400100000000000000001" }]], "one write to the order: its tracking, nothing else");
  const kept = JSON.parse(db.files["ship-labels/41.json"]);
  assert.deepEqual([kept.state, kept.trackingNumber, kept.labelUrl, kept.amount, kept.transaction], ["bought", "9400100000000000000001", "https://example.test/label-fake.pdf", 24.1, "txn-fake-01"]);
  assert.equal((await shipStatus(db, { orderId: 41 }, { shippo })).label.trackingNumber, "9400100000000000000001");
  await refused(shipBuy(db, { orderId: 41, rateId: "rate-usps-priority-01" }, { shippo }), 409, /^A label was already bought for this order\.$/);
  assert.equal(shippo.calls.filter(([k]) => k === "transaction").length, 1, "paid for once");
  // two taps (or two tabs) at once: one label
  const db2 = fakeShop(), two = fakeShippo();
  await shipRates(db2, { orderId: 41, parcel: PARCEL }, { shippo: two });
  const both = await Promise.allSettled([1, 2].map(() => shipBuy(db2, { orderId: 41, rateId: "rate-fedex-home-01" }, { shippo: two })));
  assert.deepEqual(both.map((x) => x.status).sort(), ["fulfilled", "rejected"]);
  assert.equal(two.calls.filter(([k]) => k === "transaction").length, 1);
  // tracking added by hand: no label on top of it
  const db3 = fakeShop(), three = fakeShippo();
  await shipRates(db3, { orderId: 44, parcel: PARCEL }, { shippo: three });
  await refused(shipBuy(db3, { orderId: 44, rateId: "rate-ups-ground-01" }, { shippo: three }), 409, /already has tracking saved/);
  // only a price Shippo gave for this order, and only while fresh
  const db4 = fakeShop(), four = fakeShippo();
  await refused(shipBuy(db4, { orderId: 41, rateId: "rate-usps-priority-01" }, { shippo: four }), 409, /prices have changed/);
  await shipRates(db4, { orderId: 41, parcel: PARCEL }, { shippo: four });
  await refused(shipBuy(db4, { orderId: 41, rateId: "rate-made-up-99" }, { shippo: four }), 409, /prices have changed/);
  await refused(shipBuy(db4, { orderId: 41, rateId: "rate-usps-priority-01" }, { shippo: four, now: Date.now() + 7 * 3600e3 }), 409, /prices have changed/);
  assert.equal(four.calls.filter(([k]) => k === "transaction").length, 0);
  // the server never emails anyone: no mail door in the shipping code
  assert.doesNotMatch(read("api/_lib/shipping.js"), /brevo|sendEmail|emails\.js|statusEmail/i);
});

test("Shippo says no: nothing kept, and she can try again; no clear answer: never bought twice, she is told to look in Shippo first", async () => {
  const { shipRates, shipBuy, shipStatus, UNSURE } = await ship();
  const db = fakeShop();
  let answer = { status: "ERROR", messages: [{ text: "The address could not be verified." }] };
  const shippo = fakeShippo({ buy: () => answer });
  await shipRates(db, { orderId: 41, parcel: PARCEL }, { shippo });
  await quiet(() => refused(shipBuy(db, { orderId: 41, rateId: "rate-usps-priority-01" }, { shippo }), 502, /nothing was bought\. The address could not be verified\./));
  assert.ok(!("ship-labels/41.json" in db.files), "the claim let go");
  assert.equal(db.tables.Orders.find((o) => o.id === 41).tracking_number, null);
  answer = SOLD_LABEL;
  assert.equal((await shipBuy(db, { orderId: 41, rateId: "rate-usps-priority-01" }, { shippo })).label.state, "bought", "and the next try works");
  // no reply in time: unsure, kept as such, and a second buy is refused with what to do
  const { ShippoError } = await load("api/_lib/shippo.js");
  const db2 = fakeShop(), lost = fakeShippo({ buy: () => { throw new ShippoError("Shippo didn't answer in time.", { sure: false }); } });
  await shipRates(db2, { orderId: 41, parcel: PARCEL }, { shippo: lost });
  await quiet(() => refused(shipBuy(db2, { orderId: 41, rateId: "rate-usps-priority-01" }, { shippo: lost }), 502, /Look in your Shippo account under Transactions/));
  await refused(shipBuy(db2, { orderId: 41, rateId: "rate-usps-priority-01" }, { shippo: lost }), 409, /Look in your Shippo account/);
  assert.equal(lost.calls.filter(([k]) => k === "transaction").length, 1);
  assert.deepEqual((await shipStatus(db2, { orderId: 41 }, { shippo: lost })).label, { state: "unsure", text: UNSURE });
});

test("the one Shippo door: its token goes to Shippo only, never into an answer; a refusal is Shippo's words; no reply is 'not sure'", async () => {
  const { shippo, ShippoError, shippoKey } = await load("api/_lib/shippo.js");
  const keep = process.env.SHIPPO_API_KEY;
  try {
    delete process.env.SHIPPO_API_KEY;
    assert.deepEqual([shippo.connected(), shippoKey()], [false, ""]);
    process.env.SHIPPO_API_KEY = "made-up-token-for-tests";
    assert.equal(shippo.connected(), true);
    const seen = [];
    const fetchImpl = async (url, o) => { seen.push([url, o.headers.Authorization, JSON.parse(o.body)]); return new Response(JSON.stringify({ object_id: "shp-fake-01", rates: [] }), { status: 201 }); };
    await shippo.createShipment({ async: false }, { fetchImpl });
    assert.deepEqual(seen, [["https://api.goshippo.com/shipments/", "ShippoToken made-up-token-for-tests", { async: false }]]);
    const said = async (status, body) => {
      try { await shippo.createTransaction({}, { fetchImpl: async () => new Response(JSON.stringify(body), { status }) }); } catch (e) { return e; }
      return null;
    };
    const bad = await said(400, { rate: ["This rate has expired."] });
    assert.ok(bad instanceof ShippoError && bad.sure === true && bad.message === "rate: This rate has expired.");
    const locked = await said(401, { detail: "Invalid token made-up-token-for-tests" });
    assert.equal(locked.message, "Shippo refused the shop's key. Check SHIPPO_API_KEY in Vercel.");
    const down = await said(502, {});
    assert.equal(down.sure, false);
    const gone = await shippo.createTransaction({}, { fetchImpl: async () => { throw new TypeError("fetch failed"); } }).catch((e) => e);
    assert.deepEqual([gone.message, gone.sure], ["Shippo couldn't be reached.", false]);
    for (const e of [bad, locked, down, gone]) assert.doesNotMatch(e.message, /made-up-token/);
  } finally {
    if (keep === undefined) delete process.env.SHIPPO_API_KEY; else process.env.SHIPPO_API_KEY = keep;
  }
});

// ── Through the real Admin door (api/admin.js), on a pretend Supabase.
const ENV = { SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: ["sb", "secret", "madeupfortests"].join("_"), ADMIN_PASSWORD: "env-password-for-tests-only", VITE_SUPABASE_URL: undefined, SHIPPO_API_KEY: undefined };
async function admin(fn) {
  const { hashPassword } = await load("api/_lib/adminSecret.js");
  const row = { id: 1, password_hash: hashPassword("stored-password-for-tests"), token_secret: "stored-signing-secret-for-tests-only" };
  const keepEnv = Object.fromEntries(Object.keys(ENV).map((k) => [k, process.env[k]]));
  const put = (vals) => { for (const [k, v] of Object.entries(vals)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } };
  const keepFetch = globalThis.fetch;
  const reached = [];
  globalThis.fetch = async (url) => {
    const u = new URL(String(url));
    reached.push(u.host);
    const body = u.pathname === "/rest/v1/admin_auth" ? row : [];
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  };
  put(ENV);
  try {
    const call = async (req) => {
      const res = { code: null, body: null, status(c) { res.code = c; return res; }, json(b) { res.body = b; return res; } };
      await (await load("api/admin.js")).default({ method: "POST", headers: {}, query: {}, ...req }, res);
      return res;
    };
    return await quiet(() => fn({ call, reached, secret: row.token_secret }));
  } finally {
    globalThis.fetch = keepFetch;
    put(keepEnv);
  }
}
// And Orders' shipping costs (2026-12-14, tests/shipCost.test.js): the read for the list, and the one typed by hand.
const KINDS = ["ship-status", "ship-rates", "ship-buy", "ships-from", "ships-from-set", "ship-costs", "ship-cost-set", "ship-cr", "ship-cr-set"];

test("Admin's sign-in guards every shipping op: no token, 401 and nothing done; signed in with no key, 503 'Shipping is not connected yet.'", async () => {
  await admin(async ({ call, reached, secret }) => {
    for (const kind of KINDS) {
      const res = await call({ body: { kind, orderId: 41, rateId: "rate-usps-priority-01", parcel: PARCEL, from: FROM, ids: [41], amount: "24.10" } });
      assert.deepEqual([kind, res.code, res.body], [kind, 401, { error: { message: "Admin login required" } }]);
    }
    const { issueAdminToken } = await load("api/_lib/adminToken.js");
    const res = await call({ headers: { authorization: `Bearer ${issueAdminToken(secret)}` }, body: { kind: "ship-rates", orderId: 41, parcel: PARCEL } });
    assert.deepEqual([res.code, res.body], [503, { error: { message: "Shipping is not connected yet." } }]);
    assert.ok(!reached.some((h) => /goshippo/i.test(h)), `never Shippo: ${[...new Set(reached)]}`);
    // Control: signed in, the shipping costs are reached (no key needed: they never ask Shippo). Nothing kept yet,
    // so none; an order that isn't there is said.
    const costs = await call({ headers: { authorization: `Bearer ${issueAdminToken(secret)}` }, body: { kind: "ship-costs", ids: [41] } });
    assert.deepEqual([costs.code, costs.body], [200, { costs: {} }]);
    const typed = await call({ headers: { authorization: `Bearer ${issueAdminToken(secret)}` }, body: { kind: "ship-cost-set", orderId: 41, amount: "24.10" } });
    assert.deepEqual([typed.code, typed.body], [404, { error: { message: "That order isn't there any more." } }]);
  });
  const code = read("api/admin.js");
  const gate = code.indexOf("Admin login required");
  for (const kind of KINDS) assert.ok(code.indexOf(`body.kind === "${kind}"`) > gate, `${kind} after the sign-in check`);
});

test("only Admin reaches shipping: the buyer's checkout gains no shipping charge and no shipping words, and no buyer screen loads any of it", () => {
  const walk = (dir) => readdirSync(new URL(dir, root)).flatMap((n) => {
    const p = `${dir}/${n}`;
    return statSync(new URL(p, root)).isDirectory() ? walk(p) : /\.(js|jsx)$/.test(n) ? [p] : [];
  });
  const all = [...walk("api"), ...walk("src")];
  const using = (re) => all.filter((f) => re.test(read(f))).sort();
  // Admin's router, and Admin -> Privacy's erase (it deletes a typed shipping cost with an order it deletes).
  assert.deepEqual(using(/from "[./]*(_lib\/)?shipping(\.js)?"/), ["api/_lib/erasePerson.js", "api/admin.js"]);
  assert.deepEqual(using(/from "[./]*(_lib\/)?shippo(\.js)?"/), ["api/admin.js"]);
  assert.deepEqual(using(/from "\.\/ShipPanel"/), ["src/admin/OrdersTab.jsx"]);
  assert.deepEqual(using(/from "\.\/ShipsFrom"/), ["src/admin/SettingsForm.jsx"]);
  assert.deepEqual(using(/shipLabel(\.js)?"/), ["api/_lib/shipping.js", "src/admin/ShipCost.jsx", "src/admin/ShipPanel.jsx", "src/admin/ShipsFrom.jsx"]);
  const BUYER = ["src/pages/CartPage.jsx", "src/pages/InvoicePage.jsx", "src/pages/CardReturnPage.jsx", "api/_lib/cartCheckout.js", "api/_lib/stripe.js", "api/store.js", "api/_lib/storeOps.js", "api/_lib/emails.js", "api/_lib/cartEmails.js"];
  for (const f of BUYER) {
    assert.doesNotMatch(read(f), /shippo|postage|label cost|shipping (fee|cost|charge)(?! at checkout)|shipping_options|shipping_rate|ship-rates|ship-buy/i, `${f}: no shipping charge, no shipping words`);
  }
  assert.match(read("src/pages/CartPage.jsx"), /No tax and no shipping charge at checkout/, "control: the scan reads the Cart");
});

// ── The screens: Admin -> Orders -> "Ship this piece", and Settings -> Ships from, on the real server code above.
const SwitchStandIn = ({ on, label, disabled, onClick }) => ({ type: "button", props: { role: "switch", "aria-checked": on, "aria-label": label, disabled, onClick, children: on ? "On" : "Off" } });
async function panel(order, { key = true, from = FROM, art } = {}) {
  const s = await ship();
  const db = fakeShop({ from }), shippo = fakeShippo({ key });
  const asked = [];
  const adminAction = async (kind, payload = {}) => {
    asked.push(kind);
    if (kind === "ship-status") return s.shipStatus(db, payload, { shippo });
    if (kind === "ship-rates") return s.shipRates(db, payload, { shippo });
    if (kind === "ship-buy") return s.shipBuy(db, payload, { shippo });
    throw new Error(`unexpected ${kind}`);
  };
  const Screen = await component("src/admin/ShipPanel.jsx", {
    "../lib/adminDb": { adminAction }, "../lib/orderStatus": await load("src/lib/orderStatus.js"), "../lib/shipAddress": await load("src/lib/shipAddress.js"),
    "../lib/tracking": await load("src/lib/tracking.js"), "../lib/shipLabel": await load("src/lib/shipLabel.js"), "./SeasonsSettings": { Switch: SwitchStandIn },
  });
  const got = { labels: [], marked: 0 };
  const sc = draw(Screen, { order, art, onLabel: (t) => got.labels.push(t), onMarkShipped: () => { got.marked += 1; } });
  await settle();
  return { s: sc, db, shippo, asked, got };
}
// The made-up Shippo takes a few milliseconds to sell a label, as the real one takes a moment.
const rest = async () => { await new Promise((r) => setTimeout(r, 30)); await settle(); };
const switches = (s) => s.find((n) => n.props.role === "switch").map((n) => [n.props["aria-label"], n.props["aria-checked"]]);

test("Admin: an unpaid order shows only 'Ships once payment is received', no buttons and no call; not connected shows three calm steps, no key text", async () => {
  const unpaid = await panel(UNPAID);
  assert.deepEqual(unpaid.s.find((n) => n.type === "h3" || n.type === "p").map((n) => unpaid.s.text(n)), ["Ship this piece", "Ships once payment is received.", "The prices and the label open here as soon as this order is paid."]);
  assert.deepEqual([unpaid.s.buttons(), unpaid.asked], [[], []]);
  unpaid.s.close();
  const off = await panel(ORIGINAL, { key: false });
  assert.match(off.s.text(), /Connect shipping/);
  assert.deepEqual(off.s.find((n) => n.type === "li").map((n) => off.s.text(n)), [
    "Create a Shippo account at goshippo.com and add a card for postage.",
    "In Shippo, open Settings → API and copy the Live API token.",
    "In Vercel, open the fonkiart project → Settings → Environment Variables, add it as SHIPPO_API_KEY, then redeploy.",
  ]);
  assert.deepEqual(off.s.buttons(), []);
  assert.doesNotMatch(off.s.text(), /shippo_(live|test)_|ShippoToken|sk_|[Ee]xample key/);
  off.s.close();
  const noFrom = await panel(ORIGINAL, { from: null });
  assert.match(noFrom.s.text(), /Add your Ships-from address in Settings first\./);
  assert.deepEqual(noFrom.s.buttons(), []);
  noFrom.s.close();
});

test("Admin: an original opens on the Medium parcel, insured and signed for; See prices lists them cheapest first; Buy label asks once, then shows the tracking, Print label and the cost", async () => {
  const { s, shippo, got } = await panel(ORIGINAL, { art: { title: "Portrait I", category: "The Ladies", image: "x.jpg" } });
  assert.match(s.text(), /An original: insured for its price and signed for at the door/);
  assert.deepEqual(s.find((n) => n.props["aria-pressed"] === true).map((n) => s.text(n)), ["Medium"]);
  assert.deepEqual(s.find((n) => n.type === "input" && n.props.type === "number").map((n) => n.props.value), ["24", "20", "5", "12"]);
  assert.deepEqual(switches(s), [["Insure this parcel", true], ["Ask for a signature at the door", true]]);
  assert.match(s.text(), /Insurance for \$1,200 Its cost shows with the prices\./);
  s.press("See prices");
  await settle();
  const radios = s.find((n) => n.type === "input" && n.props.type === "radio");
  assert.deepEqual(radios.map((n) => n.props.checked), [true, false, false], "the cheapest picked");
  const rows = s.find((n) => n.type === "label" && String(n.props.className).startsWith("ship-rate"));
  const bit = (row, cls) => s.find((n) => n.props.className === cls, row).map((n) => s.text(n)).join("");
  assert.deepEqual(rows.map((r) => [bit(r, "ship-carrier"), bit(r, "ship-days"), bit(r, "ship-best"), bit(r, "ship-price")]), [
    ["USPS", "2 days", "Cheapest", "$24.10"], ["FedEx", "4 days", "", "$29.95"], ["UPS", "3 days", "", "$31.40"],
  ]);
  assert.match(s.text(), /Adds \$6\.25 to the USPS price\..*Adds \$2\.80 to the USPS price\./);
  s.press("Buy label – $24.10");
  assert.ok(s.find((n) => n.props.role === "dialog").length === 1, "one confirm, on the page (never the browser's own)");
  assert.match(s.text(), /Buy the USPS Priority Mail label for \$24\.10\? Shippo charges the shop's card\. The tracking is saved on this order; the collector is not emailed\./);
  assert.equal(shippo.calls.filter(([k]) => k === "transaction").length, 0, "nothing bought before the confirm");
  s.press("Buy label – $24.10");
  await rest();
  assert.equal(shippo.calls.filter(([k]) => k === "transaction").length, 1);
  assert.deepEqual(s.find((n) => n.type === "h3").map((n) => s.text(n)), ["Label bought"]);
  assert.deepEqual(s.find((n) => n.type === "dt" || n.type === "dd").map((n) => s.text(n)), [
    "Carrier", "USPS · Priority Mail", "Tracking", "9400100000000000000001", "Label cost", "$24.10", "Insured", "For $1,200", "Signature", "Signed for at the door",
  ]);
  const [print] = s.find((n) => n.type === "a");
  assert.deepEqual([s.text(print), print.props.href, print.props.target], ["Print label ↗", "https://example.test/label-fake.pdf", "_blank"]);
  assert.deepEqual(got.labels, [{ tracking_carrier: "usps", tracking_number: "9400100000000000000001", tracking_url: null }]);
  s.press("Mark shipped…");
  assert.equal(got.marked, 1);
  s.close();
});

test("Admin: a print opens on the Print tube with both switches off; a change after the prices clears them", async () => {
  const { s, asked } = await panel(PRINT, { art: { title: "Sea print", category: "Art Prints", image: "x.jpg" } });
  assert.deepEqual(s.find((n) => n.props["aria-pressed"] === true).map((n) => s.text(n)), ["Print tube"]);
  assert.deepEqual(switches(s), [["Insure this parcel", false], ["Ask for a signature at the door", false]]);
  s.press("See prices");
  await settle();
  assert.equal(s.find((n) => n.type === "input" && n.props.type === "radio").length, 3);
  s.press("Large");
  assert.deepEqual([s.find((n) => n.type === "input" && n.props.type === "radio").length, s.has("Buy label – $21.30")], [0, false]);
  assert.match(s.text(), /Changed\. Tap See prices for fresh ones\./);
  assert.deepEqual(asked, ["ship-status", "ship-rates"]);
  s.close();
});

test("Admin -> Settings -> Ships from: never filled in for her, checked, saved on the server; the look: 16px and up, no popups", async () => {
  const s = await ship();
  const db = fakeShop({ from: null });
  const adminAction = async (kind, payload = {}) => (kind === "ships-from" ? s.shipsFromRead(db) : s.shipsFromSet(db, payload));
  const Screen = await component("src/admin/ShipsFrom.jsx", { "../lib/adminDb": { adminAction }, "../lib/shipLabel": await load("src/lib/shipLabel.js") });
  const sc = draw(Screen, {});
  await settle();
  const inputs = () => sc.find((n) => n.type === "input");
  assert.deepEqual(inputs().map((n) => n.props.value), ["", "", "", "", "", "", ""], "nothing prefilled");
  const submit = () => sc.find((n) => n.type === "form")[0].props.onSubmit({ preventDefault() {} });
  await submit();
  assert.deepEqual([sc.alerts(), db.files["ships-from.json"]], [["Add the name."], undefined]);
  ["Demo Studio", "2 Example Ave", "Miami", "fl", "33102", "305-555-0100", "studio@example.test"].forEach((v, i) => sc.type(inputs()[i], v));
  await submit();
  await settle();
  assert.deepEqual(JSON.parse(db.files["ships-from.json"]), { ...FROM, state: "FL" });
  assert.match(sc.text(), /✓ Saved\. Every new label goes out from this address\./);
  sc.close();
  // a wrong ZIP is said, and not saved
  const { shipsFromOf } = await load("src/lib/shipLabel.js");
  assert.match(shipsFromOf({ ...FROM, zip: "3310" }).problem, /ZIP/);
  assert.match(shipsFromOf({ ...FROM, state: "Florida" }).problem, /two letters/);
  await refused(s.shipsFromSet(db, { from: { ...FROM, email: "nope" } }), 400, /email/);
  // the look
  const css = read("src/admin/shipPanel.css").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.deepEqual([...css.matchAll(/font-size:(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1])).filter((n) => n < 16), []);
  assert.match(css, /#df88b7/);
  assert.match(css, /#b8923f/);
  for (const f of ["src/admin/ShipPanel.jsx", "src/admin/ShipsFrom.jsx"]) assert.doesNotMatch(read(f), /\b(alert|confirm|prompt)\(/, `${f}: no browser pop-ups`);
});
