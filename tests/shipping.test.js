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
import { addressBits } from "./parts/adminScreens.js";
import { PDFDocument } from "pdf-lib";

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
function fakeShippo({ key = true, buy, pdf } = {}) {
  const calls = [];
  const me = {
    calls,
    // The label PDFs fetched for the shop's own copy (its link each time), apart from the calls above. pdf: how
    // Shippo's PDF answers (a function; it may throw), changeable later; none, a small made-up PDF.
    pdfs: [], pdf,
    connected: () => key,
    async createShipment(body) { calls.push(["shipment", structuredClone(body)]); return { object_id: "shp-fake-01", rates: body.extra?.signature_confirmation ? SIGNED : PLAIN, messages: [] }; },
    async createTransaction(body) { calls.push(["transaction", structuredClone(body)]); await new Promise((r) => setTimeout(r, 5)); return buy ? buy(body) : SOLD_LABEL; },
    async labelPdf(url, how) { me.pdfs.push(url); return me.pdf ? me.pdf(url, how) : new TextEncoder().encode(`%PDF-1.4 made-up label from ${url}`); },
  };
  return me;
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
        async list(dir, { limit = 100, offset = 0 } = {}) {
          const names = Object.keys(files).filter((f) => f.startsWith(`${dir}/`)).map((f) => f.slice(dir.length + 1)).sort();
          return { data: names.slice(offset, offset + limit).map((name) => ({ name })), error: null };
        },
        async createSignedUrl(p, seconds) {
          return files[p] == null ? { data: null, error: { message: "Object not found", statusCode: "404" } }
            : { data: { signedUrl: `https://store.example.test/object/sign/system/${p}?token=made-up-for-tests&for=${seconds}` }, error: null };
        },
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
  assert.deepEqual(body.address_from, { name: "Demo Studio", company: "FONKIART", street1: "2 Example Ave", city: "Miami", state: "FL", zip: "33102", country: "US", phone: "305-555-0100", email: "studio@example.test" });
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

// The Ship dialog's extras (Andy, 2026-12-14: "let the admin decide that and have the correct info on whats going to be
// the cost"): a made-up Shippo that prices each extra per carrier, its own rate ids per combination, and FedEx with no
// price at all once insurance is asked (so "Not offered by FedEx" is Shippo's answer, never a guess).
const BASE = [["USPS", "Priority Mail", "usps_priority", 2, 21.3], ["UPS", "Ground", "ups_ground", 3, 25.4], ["FedEx", "Home Delivery", "fedex_home_delivery", 4, 23.95]];
const ADDS = { USPS: { sig: 3.95, ins: 6.25 }, UPS: { sig: 7.7, ins: 9.1 }, FedEx: { sig: 7.6, ins: null } };
function extrasShippo() {
  const calls = [];
  return {
    calls, connected: () => true,
    async createShipment(body) {
      calls.push(["shipment", structuredClone(body)]);
      const ins = !!body.extra?.insurance, sig = !!body.extra?.signature_confirmation, key = `${ins ? "i" : ""}${sig ? "s" : ""}` || "none";
      const rates = BASE.filter(([p]) => !(ins && ADDS[p].ins === null)).map(([p, name, token, days, amount]) =>
        rate(`rate-${token}-${key}`, p, (amount + (sig ? ADDS[p].sig : 0) + (ins ? ADDS[p].ins : 0)).toFixed(2), name, token, days, ins ? ADDS[p].ins.toFixed(2) : null));
      return { object_id: `shp-${key}`, rates, messages: [] };
    },
    async createTransaction(body) { calls.push(["transaction", structuredClone(body)]); return SOLD_LABEL; },
  };
}

test("the Ship dialog's extras: one ask per combination, each extra's exact cost per carrier from the with-and-without prices, and the label bought at the price shown", async () => {
  const { shipRates, shipBuy } = await ship();
  const { ratesFor, extraCosts, extraWords } = await load("src/lib/shipLabel.js");
  const db = fakeShop(), shippo = extrasShippo();
  const r = await shipRates(db, { orderId: 41, parcel: PARCEL, every: true }, { shippo });
  // Four asks of the same parcel: none, signature, insurance, both.
  assert.deepEqual(shippo.calls.map(([, b]) => [!!b.extra?.insurance, !!b.extra?.signature_confirmation]), [[false, false], [false, true], [true, false], [true, true]]);
  assert.deepEqual(Object.keys(r.options).sort(), ["", "i", "is", "s"]);
  // An original opens insured and signed for: the list shown is that combination's own.
  assert.deepEqual([r.insurance, r.signature], [true, true]);
  assert.deepEqual(r.rates.map((x) => [x.id, x.amount, x.cheapest]), [["rate-usps_priority-is", 31.5, true], ["rate-ups_ground-is", 42.2, false]]);
  assert.deepEqual(ratesFor(r.options, false, false).map((x) => [x.carrierName, x.amount]), [["USPS", 21.3], ["FedEx", 23.95], ["UPS", 25.4]]);
  // The arithmetic, to the cent: with minus without, the other switch as it is.
  const adds = (which, sw) => extraCosts(r.options, which, sw).map((c) => [c.carrierName, c.adds]);
  assert.deepEqual(adds("signature", { insurance: false, signature: false }), [["USPS", 3.95], ["UPS", 7.7], ["FedEx", 7.6]]);
  assert.deepEqual(adds("signature", { insurance: true, signature: false }), [["USPS", 3.95], ["UPS", 7.7], ["FedEx", null]]);
  assert.deepEqual(adds("insurance", { insurance: false, signature: true }), [["USPS", 6.25], ["UPS", 9.1], ["FedEx", null]]);
  assert.equal(extraWords(extraCosts(r.options, "signature", { insurance: false, signature: true })), "USPS +$3.95 · UPS +$7.70 · FedEx +$7.60");
  assert.equal(extraWords(extraCosts(r.options, "insurance", { insurance: true, signature: false })), "USPS +$6.25 · UPS +$9.10 · Not offered by FedEx");
  assert.equal(extraWords([{ carrierName: "USPS", adds: 2.5 }, { carrierName: "UPS", adds: 2.5 }, { carrierName: "FedEx", adds: 2.5 }]), "USPS +$2.50 · UPS +$2.50 · FedEx +$2.50", "carrier by carrier, even when they agree");
  assert.equal(extraWords([{ carrierName: "USPS", adds: null }, { carrierName: "UPS", adds: null }, { carrierName: "FedEx", adds: null }]), "Not offered by USPS, UPS or FedEx for this parcel.");
  // Switched to signature only: that list's own USPS rate is bought, at exactly its price, with exactly its extras.
  const shown = ratesFor(r.options, false, true)[0];
  assert.deepEqual([shown.id, shown.amount], ["rate-usps_priority-s", 25.25]);
  const sold = await shipBuy(db, { orderId: 41, rateId: shown.id }, { shippo });
  assert.deepEqual([sold.label.amount, sold.label.insured, sold.label.signature], [25.25, null, true]);
  // An order with no price to insure: two asks (no insurance list at all).
  const none = extrasShippo();
  const bare = await shipRates(fakeShop({ orders: [{ ...ORIGINAL, amount: 0 }] }), { orderId: 41, parcel: PARCEL, every: true }, { shippo: none });
  assert.deepEqual([none.calls.length, Object.keys(bare.options).sort(), bare.insurance], [2, ["", "s"], false]);
  // Without every, nothing changes: the two asks of before.
  const old = fakeShippo();
  await shipRates(fakeShop(), { orderId: 41, parcel: PARCEL }, { shippo: old });
  assert.equal(old.calls.length, 2);
});

test("the buy: tracking onto the order, the label, its cost and when kept; the status and the collector untouched; a second buy refused, even two at once", async () => {
  const { shipRates, shipBuy, shipStatus } = await ship();
  const db = fakeShop(), shippo = fakeShippo();
  await shipRates(db, { orderId: 41, parcel: PARCEL }, { shippo });
  const r = await shipBuy(db, { orderId: 41, rateId: "rate-usps-priority-01" }, { shippo });
  assert.deepEqual(shippo.calls.at(-1), ["transaction", { rate: "rate-usps-priority-01", label_file_type: "PDF", async: false, metadata: "Fonkiart order 41" }]);
  const { boughtAt, ...label } = r.label;
  assert.deepEqual(label, { state: "bought", carrier: "usps", carrierName: "USPS", service: "Priority Mail", trackingNumber: "9400100000000000000001", labelUrl: "https://example.test/label-fake.pdf", amount: 24.1, insured: 1200, signature: true, kept: true });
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
// And "Print label"'s link to the shop's own copy of the label (2026-12-15), and to the label 20% smaller (2026-12-21).
const KINDS = ["ship-status", "ship-rates", "ship-buy", "ships-from", "ships-from-set", "ship-costs", "ship-cost-set", "ship-cr", "ship-cr-set", "ship-label-link", "ship-label-print"];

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
  // Admin's router, and Shippo's own door for carrier scans (api/ship-track.js, 303A): never a buyer's.
  assert.deepEqual(using(/from "[./]*(_lib\/)?shippo(\.js)?"/), ["api/admin.js", "api/ship-track.js"]);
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
async function panel(order, { key = true, from = FROM, art, extras = false, buy, files = {} } = {}) {
  const s = await ship();
  const db = fakeShop({ from }), shippo = extras ? extrasShippo() : fakeShippo({ key, buy });
  Object.assign(db.files, files);
  const asked = [];
  const adminAction = async (kind, payload = {}) => {
    asked.push(kind);
    if (kind === "ship-status") return s.shipStatus(db, payload, { shippo });
    if (kind === "ship-rates") return s.shipRates(db, payload, { shippo });
    if (kind === "ship-buy") return s.shipBuy(db, payload, { shippo });
    if (kind === "ship-label-link") return s.shipLabelLink(db, payload);
    if (kind === "ship-label-print") return s.shipLabelPrint(db, payload, { shippo });
    throw new Error(`unexpected ${kind}`);
  };
  const Screen = await component("src/admin/ShipPanel.jsx", {
    "../lib/adminDb": { adminAction }, "../lib/orderStatus": await load("src/lib/orderStatus.js"), "../lib/shipAddress": await load("src/lib/shipAddress.js"),
    "../lib/tracking": await load("src/lib/tracking.js"), "../lib/shipLabel": await load("src/lib/shipLabel.js"), "./SeasonsSettings": { Switch: SwitchStandIn }, "./InfoTip": { default: () => null },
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

test("Admin: an original opens on the Medium parcel, insured and signed for, its prices already there with each extra's exact cost per carrier; a switch reprices at once with no new ask; Buy label asks once and buys the price shown", async () => {
  const { s, shippo, got, asked } = await panel(ORIGINAL, { art: { title: "Portrait I", category: "The Ladies", image: "x.jpg" }, extras: true });
  assert.match(s.text(), /An original: insured for its price and signed for at the door/);
  assert.deepEqual(s.find((n) => n.props["aria-pressed"] === true).map((n) => s.text(n)), ["Medium"]);
  assert.deepEqual(s.find((n) => n.type === "input" && n.props.type === "number").map((n) => n.props.value), ["24", "20", "5", "12"]);
  assert.deepEqual(switches(s), [["Insure this parcel", true], ["Ask for a signature at the door", true]]);
  // No "See prices" tap: asked once, as it opened, for every combination of the extras.
  assert.deepEqual(asked, ["ship-status", "ship-rates"]);
  assert.equal(shippo.calls.filter(([k]) => k === "shipment").length, 4);
  const extras = () => s.find((n) => n.props.className === "ship-how ship-extra").map((n) => s.text(n));
  assert.deepEqual(extras(), ["USPS +$6.25 · UPS +$9.10 · Not offered by FedEx", "USPS +$3.95 · UPS +$7.70 · Not offered by FedEx"]);
  const rows = () => s.find((n) => n.type === "label" && String(n.props.className).startsWith("ship-rate"));
  const bit = (row, cls) => s.find((n) => n.props.className === cls, row).map((n) => s.text(n)).join("");
  const prices = () => rows().map((r) => [bit(r, "ship-carrier"), bit(r, "ship-best"), bit(r, "ship-price")]);
  assert.deepEqual(prices(), [["USPS", "Cheapest", "$31.50"], ["UPS", "", "$42.20"]]);
  assert.deepEqual(s.find((n) => n.type === "input" && n.props.type === "radio").map((n) => n.props.checked), [true, false], "the cheapest picked");
  // Insurance off: every price moves at once, FedEx comes back, the signature's cost is now FedEx's too. No new ask.
  s.find((n) => n.props["aria-label"] === "Insure this parcel")[0].props.onClick();
  assert.deepEqual(prices(), [["USPS", "Cheapest", "$25.25"], ["FedEx", "", "$31.55"], ["UPS", "", "$33.10"]]);
  assert.deepEqual(extras(), ["USPS +$6.25 · UPS +$9.10 · Not offered by FedEx", "USPS +$3.95 · UPS +$7.70 · FedEx +$7.60"]);
  assert.deepEqual(asked, ["ship-status", "ship-rates"], "no new request");
  // UPS picked, then the signature off: still UPS, at its own price without it.
  s.find((n) => n.type === "input" && n.props.type === "radio")[2].props.onChange();
  s.find((n) => n.props["aria-label"] === "Ask for a signature at the door")[0].props.onClick();
  assert.deepEqual(prices(), [["USPS", "Cheapest", "$21.30"], ["FedEx", "", "$23.95"], ["UPS", "", "$25.40"]]);
  assert.deepEqual(s.find((n) => n.type === "input" && n.props.type === "radio").map((n) => n.props.checked), [false, false, true]);
  s.press("Buy label – $25.40");
  assert.ok(s.find((n) => n.props.role === "dialog").length === 1, "one confirm, on the page (never the browser's own)");
  assert.match(s.text(), /Buy the UPS Ground label for \$25\.40\? Shippo charges the shop's card\. The tracking is saved on this order; the collector is not emailed\./);
  assert.equal(shippo.calls.filter(([k]) => k === "transaction").length, 0, "nothing bought before the confirm");
  s.press("Buy label – $25.40");
  await rest();
  assert.deepEqual(shippo.calls.filter(([k]) => k === "transaction").map(([, b]) => b.rate), ["rate-ups_ground-none"], "the rate of the prices shown");
  assert.deepEqual(s.find((n) => n.type === "h3").map((n) => s.text(n)), ["Label bought"]);
  assert.deepEqual(s.find((n) => n.type === "dt" || n.type === "dd").map((n) => s.text(n)), [
    "Carrier", "UPS · Ground", "Tracking", "9400100000000000000001", "Label cost", "$25.40", "Insured", "No", "Signature", "Not asked for",
  ]);
  const [print] = s.find((n) => n.type === "a");
  assert.deepEqual([s.text(print), print.props.href, print.props.target], ["Print label ↗", "https://example.test/label-fake.pdf", "_blank"]);
  assert.deepEqual(got.labels, [{ tracking_carrier: "ups", tracking_number: "9400100000000000000001", tracking_url: null }]);
  s.press("Mark shipped…");
  assert.equal(got.marked, 1);
  s.close();
});

test("Admin: a print opens on the Print tube with both switches off, its prices already there; a new size clears them and See prices again asks once more", async () => {
  const { s, asked } = await panel(PRINT, { art: { title: "Sea print", category: "Art Prints", image: "x.jpg" } });
  assert.deepEqual(s.find((n) => n.props["aria-pressed"] === true).map((n) => s.text(n)), ["Print tube"]);
  assert.deepEqual(switches(s), [["Insure this parcel", false], ["Ask for a signature at the door", false]]);
  assert.equal(s.find((n) => n.type === "input" && n.props.type === "radio").length, 3);
  s.press("Large");
  assert.deepEqual([s.find((n) => n.type === "input" && n.props.type === "radio").length, s.has("Buy label – $21.30")], [0, false]);
  assert.match(s.text(), /New size\. Tap See prices again for fresh ones\./);
  assert.deepEqual(asked, ["ship-status", "ship-rates"]);
  s.press("See prices again");
  await settle();
  assert.deepEqual([asked, s.find((n) => n.type === "input" && n.props.type === "radio").length], [["ship-status", "ship-rates", "ship-rates"], 3]);
  s.close();
});

test("FONKIART on the sender line of every label (Andy, 2026-12-15, 288a): missing or empty is FONKIART, her own is kept, over 100 is said; Shippo is sent it as the company, never twice", async () => {
  const { shipsFromOf, SHOP_NAME } = await load("src/lib/shipLabel.js");
  assert.equal(SHOP_NAME, "FONKIART");
  // the address saved before the field existed (no company at all), an empty one and a blank one: all FONKIART
  assert.equal(shipsFromOf(FROM).from.company, "FONKIART");
  assert.equal(shipsFromOf({ ...FROM, company: "" }).from.company, "FONKIART");
  assert.equal(shipsFromOf({ ...FROM, company: "   " }).from.company, "FONKIART");
  assert.equal(shipsFromOf({ ...FROM, company: null }).from.company, "FONKIART");
  // her own, trimmed and kept as typed
  assert.equal(shipsFromOf({ ...FROM, company: "  Fonkiart Studio IslaMorada " }).from.company, "Fonkiart Studio IslaMorada");
  // 100 is fine, 101 is said in plain words and nothing is kept
  assert.equal(shipsFromOf({ ...FROM, company: "F".repeat(100) }).from.company.length, 100);
  assert.deepEqual(shipsFromOf({ ...FROM, company: "F".repeat(101) }), { problem: "The shop name is too long." });
  // the server: the old saved address (no company) reads back with FONKIART; a too-long one is refused, never saved
  const s = await ship();
  const db = fakeShop();
  assert.deepEqual(await s.shipsFromRead(db), { from: { ...FROM, company: "FONKIART", state: "FL" } });
  await refused(s.shipsFromSet(db, { from: { ...FROM, company: "F".repeat(101) } }), 400, /^The shop name is too long\.$/);
  assert.deepEqual(JSON.parse(db.files["ships-from.json"]), FROM, "the saved address untouched");
  // Shippo is sent it as the address's company: FONKIART for the old address, her own when she typed one
  const sentFrom = async (from) => {
    const shippo = fakeShippo();
    await s.shipRates(fakeShop({ from }), { orderId: 41, parcel: PARCEL, signature: false }, { shippo });
    return shippo.calls.map(([, b]) => b.address_from);
  };
  assert.deepEqual((await sentFrom(FROM)).map((f) => [f.name, f.company]), [["Demo Studio", "FONKIART"]]);
  assert.deepEqual((await sentFrom({ ...FROM, company: "Fonkiart Studio" })).map((f) => [f.name, f.company]), [["Demo Studio", "Fonkiart Studio"]]);
  // every price list of the Ship dialog (every: true) carries it too
  const every = fakeShippo();
  await s.shipRates(fakeShop(), { orderId: 41, parcel: PARCEL, every: true }, { shippo: every });
  assert.deepEqual([every.calls.length, every.calls.every(([, b]) => b.address_from.company === "FONKIART")], [4, true]);
  // her name already IS the shop's name: printed once, not twice
  assert.deepEqual((await sentFrom({ ...FROM, name: "Fonkiart" })).map((f) => [f.name, "company" in f]), [["Fonkiart", false]]);
});

test("Admin -> Settings -> Ships from: never filled in for her but the shop's name (FONKIART), checked, saved on the server; the look: 16px and up, no popups", async () => {
  const s = await ship();
  const db = fakeShop({ from: null });
  const adminAction = async (kind, payload = {}) => (kind === "ships-from" ? s.shipsFromRead(db) : s.shipsFromSet(db, payload));
  const Screen = await component("src/admin/ShipsFrom.jsx", { ...(await addressBits()), "../lib/adminDb": { adminAction }, "../lib/shipLabel": await load("src/lib/shipLabel.js") });
  const sc = draw(Screen, {});
  await settle();
  const inputs = () => sc.find((n) => n.type === "input");
  assert.deepEqual(inputs().map((n) => n.props.value), ["", "FONKIART", "", "", "", "", "", ""], "nothing prefilled but the shop's name");
  assert.deepEqual(inputs().slice(0, 2).map((n) => n.props.autoComplete), ["name", "organization"]);
  assert.match(sc.text(), /Shop name\s*Printed on every label beside your name\./);
  const submit = () => sc.find((n) => n.type === "form")[0].props.onSubmit({ preventDefault() {} });
  await submit();
  assert.deepEqual([sc.alerts(), db.files["ships-from.json"]], [["Add the name."], undefined]);
  ["Demo Studio", "FONKIART", "2 Example Ave", "Miami", "fl", "33102", "305-555-0100", "studio@example.test"].forEach((v, i) => sc.type(inputs()[i], v));
  await submit();
  await settle();
  assert.deepEqual(JSON.parse(db.files["ships-from.json"]), { ...FROM, company: "FONKIART", state: "FL" });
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

test("the Ship dialog's extras with several services per carrier: the least and the most each carrier adds, and what the prices hold", async () => {
  const { extraCosts, extraWords, pricesHold } = await load("src/lib/shipLabel.js");
  const rate = (carrier, service, amount) => ({ id: `${carrier}-${service}-${amount}`, carrier, carrierName: { usps: "USPS", ups: "UPS", fedex: "FedEx" }[carrier], service, amount });
  // As a live Miami quote came back: UPS three ways, USPS two, no FedEx.
  const options = {
    "": [rate("ups", "Ground", 17.86), rate("usps", "Ground Advantage", 21.05), rate("ups", "3 Day Select", 26.67), rate("usps", "Priority", 29.14), rate("ups", "2nd Day Air", 30.08)],
    s: [rate("ups", "Ground", 24.19), rate("usps", "Ground Advantage", 24.0), rate("ups", "3 Day Select", 33.0), rate("usps", "Priority", 32.09), rate("ups", "2nd Day Air", 37.78)],
  };
  const c = extraCosts(options, "signature", { insurance: false, signature: true });
  assert.deepEqual(c.map((x) => [x.carrierName, x.adds, x.most]), [["USPS", 2.95, 2.95], ["UPS", 6.33, 7.7], ["FedEx", null, null]]);
  assert.equal(extraWords(c), "USPS +$2.95 · UPS +$6.33 to $7.70 · Not offered by FedEx");
  // A service priced only one way is left out, never guessed from another.
  const half = { "": options[""], s: options.s.filter((r) => r.service !== "2nd Day Air") };
  assert.deepEqual(extraCosts(half, "signature", { insurance: false, signature: true }).map((x) => [x.carrierName, x.adds, x.most]), [["USPS", 2.95, 2.95], ["UPS", 6.33, 6.33], ["FedEx", null, null]]);
  assert.equal(pricesHold(true, true), "Each price below includes the insurance and the signature.");
  assert.equal(pricesHold(true, false), "Each price below includes the insurance; no signature.");
  assert.equal(pricesHold(false, true), "Each price below includes the signature; no insurance.");
  assert.equal(pricesHold(false, false), "Postage only: no insurance, no signature.");
});

// 2026-12-15, live, on a real paid order: Andy pressed Buy for UPS Ground and Shippo refused it with these words, because
// UPS was not yet switched on in the shop's Shippo account (Shippo prices a carrier before it is switched on).
const UPS_NOT_ON = 'The UPS account is not yet registered. Please register via webapp at https://apps.goshippo.com/settings/carriers by clicking on "Activate Account" for UPS. If problem persists, please contact support@goshippo.com';
const UPS_PLAIN = "UPS isn't switched on in your Shippo account yet, so nothing was bought. Switch it on in Shippo → Settings → Carriers (Activate Account), or choose another carrier above.";

test("a carrier not switched on in Shippo: said in plain words, never Shippo's raw text, nothing kept; every other refusal keeps the old words", async () => {
  const { shipRates, shipBuy } = await ship();
  const { ShippoError } = await load("api/_lib/shippo.js");
  // Shippo answers the buy with status ERROR and its message (the way Andy met it)
  let answer = { status: "ERROR", messages: [{ source: "UPS", code: "", text: UPS_NOT_ON }] };
  const db = fakeShop(), shippo = fakeShippo({ buy: () => answer });
  await shipRates(db, { orderId: 41, parcel: PARCEL }, { shippo });
  await quiet(() => assert.rejects(shipBuy(db, { orderId: 41, rateId: "rate-ups-ground-01" }, { shippo }), (e) => {
    assert.equal(e.status, 502);
    assert.equal(e.message, UPS_PLAIN);
    assert.doesNotMatch(e.message, /registered|goshippo|support@|webapp|https?:/, "none of Shippo's raw text");
    return true;
  }));
  assert.ok(!("ship-labels/41.json" in db.files), "nothing kept: the claim let go");
  assert.equal(db.tables.Orders.find((o) => o.id === 41).tracking_number, null, "no tracking saved");
  answer = SOLD_LABEL;
  assert.equal((await shipBuy(db, { orderId: 41, rateId: "rate-usps-priority-01" }, { shippo })).label.carrier, "usps", "another carrier can be bought right after");
  // Shippo refuses the request itself (a 400 with the same words): the same plain words
  const db2 = fakeShop(), refusing = fakeShippo({ buy: () => { throw new ShippoError(UPS_NOT_ON, { status: 400, sure: true }); } });
  await shipRates(db2, { orderId: 41, parcel: PARCEL }, { shippo: refusing });
  await quiet(() => refused(shipBuy(db2, { orderId: 41, rateId: "rate-ups-ground-01" }, { shippo: refusing }), 502, /^UPS isn't switched on in your Shippo account yet, so nothing was bought\. Switch it on in Shippo → Settings → Carriers \(Activate Account\), or choose another carrier above\.$/));
  assert.ok(!("ship-labels/41.json" in db2.files));
  // Every other refusal: the old words, exactly as before
  const db3 = fakeShop(), other = fakeShippo({ buy: () => ({ status: "ERROR", messages: [{ text: "The address could not be verified." }] }) });
  await shipRates(db3, { orderId: 41, parcel: PARCEL }, { shippo: other });
  await quiet(() => refused(shipBuy(db3, { orderId: 41, rateId: "rate-ups-ground-01" }, { shippo: other }), 502, /^Shippo couldn't make this label, so nothing was bought\. The address could not be verified\.$/));
  const db4 = fakeShop(), thrown = fakeShippo({ buy: () => { throw new ShippoError("Rate expired.", { status: 400, sure: true }); } });
  await shipRates(db4, { orderId: 41, parcel: PARCEL }, { shippo: thrown });
  await quiet(() => refused(shipBuy(db4, { orderId: 41, rateId: "rate-ups-ground-01" }, { shippo: thrown }), 502, /^Shippo couldn't make this label, so nothing was bought\. Rate expired\.$/));
  // the words both ways, on their own
  const { carrierNotOn, carrierOffWords, carrierOffIn, CARRIERS_LINK, SHIPPO_CARRIERS_URL } = await load("src/lib/shipLabel.js");
  assert.deepEqual([UPS_NOT_ON, "The FedEx account is not registered.", "The address could not be verified.", "Rate expired.", "", undefined].map(carrierNotOn), [true, true, false, false, false, false]);
  assert.deepEqual([carrierOffIn(carrierOffWords("UPS")), carrierOffIn(carrierOffWords("FedEx")), carrierOffIn("Shippo couldn't make this label, so nothing was bought. Rate expired."), carrierOffIn(undefined)], ["UPS", "FedEx", null, null]);
  assert.deepEqual([CARRIERS_LINK, SHIPPO_CARRIERS_URL], ["Shippo → Settings → Carriers", "https://apps.goshippo.com/settings/carriers"]);
});

test("prices from a carrier not switched on: still in the list, marked, never 'Cheapest' and never picked for her", async () => {
  const { ratesFor } = await load("src/lib/shipLabel.js");
  const options = { "": [
    { id: "r-fedex", carrier: "fedex", amount: 23.95, days: 4 },
    { id: "r-ups", carrier: "ups", amount: 18.4, days: 3 },
    { id: "r-usps", carrier: "usps", amount: 21.3, days: 2 },
  ] };
  const plain = ratesFor(options, false, false);
  assert.deepEqual(plain.map((r) => [r.id, r.cheapest, r.off]), [["r-ups", true, undefined], ["r-usps", false, undefined], ["r-fedex", false, undefined]], "as before when every carrier is on");
  const marked = ratesFor(options, false, false, ["ups"]);
  assert.deepEqual(marked.map((r) => [r.id, r.cheapest, r.off]), [["r-ups", false, true], ["r-usps", true, undefined], ["r-fedex", false, undefined]]);
  assert.deepEqual(ratesFor(options, false, false, ["ups", "usps", "fedex"]).map((r) => r.cheapest), [false, false, false]);
});

test("Admin: UPS not switched on in Shippo: the Ship window stays open, says it plainly with Shippo's Carriers page as a link, marks UPS and moves the pick; another carrier buys", async () => {
  let answer = { status: "ERROR", messages: [{ text: UPS_NOT_ON }] };
  const { s, shippo, got } = await panel(PRINT, { art: { title: "Sea print", category: "Art Prints", image: "x.jpg" }, buy: () => answer });
  const radios = () => s.find((n) => n.type === "input" && n.props.type === "radio");
  const rows = () => s.find((n) => n.type === "label" && String(n.props.className).startsWith("ship-rate"));
  const bit = (row, cls) => s.find((n) => n.props.className === cls, row).map((n) => s.text(n)).join("");
  const seen = () => rows().map((r) => [bit(r, "ship-carrier"), bit(r, "ship-best") || bit(r, "ship-off"), bit(r, "ship-price")]);
  assert.deepEqual(seen(), [["USPS", "Cheapest", "$21.30"], ["FedEx", "", "$23.95"], ["UPS", "", "$25.40"]]);
  radios()[2].props.onChange(); // UPS
  s.press("Buy label – $25.40");
  s.press("Buy label – $25.40");
  await rest();
  // the plain words, the link to Shippo's Carriers page in a new tab, none of Shippo's raw text
  const [line] = s.find((n) => n.props.role === "alert");
  assert.equal(s.text(line), UPS_PLAIN);
  assert.equal(line.props.className, "ship-warn ship-carrier-off", "calm, not the red of a fault");
  const [link] = s.find((n) => n.type === "a", line);
  assert.deepEqual([s.text(link), link.props.href, link.props.target, link.props.rel], ["Shippo → Settings → Carriers", "https://apps.goshippo.com/settings/carriers", "_blank", "noopener noreferrer"]);
  assert.doesNotMatch(s.text(), /not yet registered|support@goshippo|webapp/);
  // still open: every price there, UPS marked and not picked, the cheapest one that can be bought picked instead
  assert.deepEqual(seen(), [["USPS", "Cheapest", "$21.30"], ["FedEx", "", "$23.95"], ["UPS", "Not switched on in Shippo yet", "$25.40"]]);
  assert.deepEqual(radios().map((n) => [n.props.checked, n.props.disabled]), [[true, false], [false, false], [false, false]]);
  assert.ok(String(rows()[2].props.className).includes("is-off"));
  assert.deepEqual([s.has("Buy label – $21.30"), got.labels, s.find((n) => n.type === "h3").map((n) => s.text(n))], [true, [], ["Ship this piece"]], "nothing bought");
  // a new size, priced again: UPS stays marked and is never the one picked for her
  s.press("Large");
  s.press("See prices again");
  await settle();
  assert.deepEqual(radios().map((n) => n.props.checked), [true, false, false]);
  assert.equal(bit(rows()[2], "ship-off"), "Not switched on in Shippo yet");
  // and USPS buys
  answer = SOLD_LABEL;
  s.press("Buy label – $21.30");
  s.press("Buy label – $21.30");
  await rest();
  assert.deepEqual(shippo.calls.filter(([k]) => k === "transaction").map(([, b]) => b.rate), ["rate-ups-ground-02", "rate-usps-priority-02"]);
  assert.deepEqual(s.find((n) => n.type === "h3").map((n) => s.text(n)), ["Label bought"]);
  s.close();
});

// ── The shop's own copy of each label (Andy, 2026-12-15, after his first real label: "plz make sure you save the
// labels in the system"). Shippo's PDF is kept in the shop's PRIVATE Storage, beside the label's note; "Print label"
// opens it through a link that lasts two minutes and only Admin can ask for; a copy that fails never stops a buy.
const TRACKED = [["Orders", { tracking_carrier: "usps", tracking_number: "9400100000000000000001" }]];
const BOUGHT_BEFORE = { state: "bought", orderId: "41", carrier: "ups", service: "Ground Saver", trackingNumber: "1Z999AA10123456784", labelUrl: "https://example.test/label-before.pdf", amount: 6.43, insured: null, signature: false, boughtAt: "2026-12-15T18:00:00.000Z" };
const kept = (db, id = 41) => JSON.parse(db.files[`ship-labels/${id}.json`]);

test("the shop keeps its own copy of each label bought, privately: kept at the buy, the order touched only for its tracking; a copy that fails never stops the buy, Shippo's link stays, and it is kept later", async () => {
  const { shipRates, shipBuy, shipStatus, LABEL_PDFS_DIR, labelPdfFile } = await ship();
  assert.deepEqual([LABEL_PDFS_DIR, labelPdfFile(41)], ["ship-label-pdfs", "ship-label-pdfs/41.pdf"]);
  const db = fakeShop(), shippo = fakeShippo();
  await shipRates(db, { orderId: 41, parcel: PARCEL }, { shippo });
  const r = await shipBuy(db, { orderId: 41, rateId: "rate-usps-priority-01" }, { shippo });
  assert.deepEqual(shippo.pdfs, ["https://example.test/label-fake.pdf"], "Shippo's own link to the label, once");
  assert.match(db.files["ship-label-pdfs/41.pdf"], /^%PDF-1\.4 made-up label/);
  const note = kept(db);
  assert.deepEqual([note.copy, note.labelUrl, note.trackingNumber, note.copyTried], ["kept", "https://example.test/label-fake.pdf", "9400100000000000000001", undefined]);
  assert.ok(!Number.isNaN(Date.parse(note.copyAt)));
  assert.deepEqual([r.label.kept, r.label.labelUrl, r.notice], [true, "https://example.test/label-fake.pdf", null]);
  assert.deepEqual(db.updates, TRACKED, "one write to the order: its tracking, nothing else");
  assert.equal((await shipStatus(db, { orderId: 41 }, { shippo })).label.kept, true);
  assert.equal(shippo.pdfs.length, 1, "kept once: opening the window again fetches nothing");

  // Shippo's PDF doesn't come: the label is still bought, tracked and printable from Shippo's link.
  const db2 = fakeShop(), down = fakeShippo({ pdf: () => { throw new Error("Shippo's label didn't come in time."); } });
  await shipRates(db2, { orderId: 41, parcel: PARCEL }, { shippo: down });
  const t0 = Date.now();
  const r2 = await quiet(() => shipBuy(db2, { orderId: 41, rateId: "rate-usps-priority-01" }, { shippo: down, now: t0 }));
  assert.deepEqual([r2.label.state, r2.label.kept, r2.label.labelUrl, r2.notice], ["bought", false, "https://example.test/label-fake.pdf", null]);
  assert.deepEqual(r2.tracking, { tracking_carrier: "usps", tracking_number: "9400100000000000000001", tracking_url: null });
  assert.deepEqual(db2.updates, TRACKED);
  assert.equal(db2.files["ship-label-pdfs/41.pdf"], undefined);
  assert.deepEqual([kept(db2).state, kept(db2).copy, kept(db2).copyTried, kept(db2).trackingNumber], ["bought", undefined, new Date(t0).toISOString(), "9400100000000000000001"]);
  assert.equal(down.calls.filter(([k]) => k === "transaction").length, 1, "bought once, never undone or bought again");
  // Within ten minutes it is not asked again; after, Shippo answers and the copy is kept.
  await quiet(() => shipStatus(db2, { orderId: 41 }, { shippo: down, now: t0 + 60e3 }));
  assert.equal(down.pdfs.length, 1);
  down.pdf = null;
  const later = await shipStatus(db2, { orderId: 41 }, { shippo: down, now: t0 + 11 * 60e3 });
  assert.deepEqual([later.label.kept, down.pdfs.length, kept(db2).copy, kept(db2).copyTried], [true, 2, "kept", undefined]);
  assert.match(db2.files["ship-label-pdfs/41.pdf"], /^%PDF-/);
  assert.deepEqual(db2.updates, TRACKED, "the order is never touched by the copy");
});

test("a label bought before the shop kept copies (order #23's case): kept once when its window opens or the Orders list loads, never the order; an erased one, never again", async () => {
  const { shipStatus, shipCosts } = await ship();
  const db = fakeShop(), shippo = fakeShippo();
  db.files["ship-labels/41.json"] = JSON.stringify(BOUGHT_BEFORE);
  const first = await shipStatus(db, { orderId: 41 }, { shippo });
  assert.deepEqual([first.label.kept, shippo.pdfs], [true, ["https://example.test/label-before.pdf"]]);
  const { copy, copyAt, ...same } = kept(db);
  assert.deepEqual([copy, same], ["kept", BOUGHT_BEFORE], "every word of the note as it was, plus the copy");
  assert.ok(!Number.isNaN(Date.parse(copyAt)));
  assert.match(db.files["ship-label-pdfs/41.pdf"], /^%PDF-/);
  await shipStatus(db, { orderId: 41 }, { shippo });
  assert.equal(shippo.pdfs.length, 1, "once");
  assert.deepEqual(db.updates, [], "the order row never touched");

  // The Orders list: at most two kept per look, the costs answered as before; then none left to keep.
  const many = fakeShop(), lister = fakeShippo();
  for (const id of [41, 42, 43]) many.files[`ship-labels/${id}.json`] = JSON.stringify({ ...BOUGHT_BEFORE, orderId: String(id), labelUrl: `https://example.test/label-${id}.pdf` });
  const plain = await shipCosts(many, { ids: [41, 42, 43] });
  assert.deepEqual([Object.keys(plain.costs), lister.pdfs], [["41", "42", "43"], []], "without Shippo handed in, nothing fetched");
  const one = await shipCosts(many, { ids: [41, 42, 43] }, { shippo: lister });
  assert.deepEqual([one, lister.pdfs], [plain, ["https://example.test/label-41.pdf", "https://example.test/label-42.pdf"]]);
  await shipCosts(many, { ids: [41, 42, 43] }, { shippo: lister });
  await shipCosts(many, { ids: [41, 42, 43] }, { shippo: lister });
  assert.equal(lister.pdfs.length, 3, "each kept once");
  assert.deepEqual(Object.keys(many.files).filter((f) => f.startsWith("ship-label-pdfs/")).sort(), ["ship-label-pdfs/41.pdf", "ship-label-pdfs/42.pdf", "ship-label-pdfs/43.pdf"]);
  // Shippo down while the list loads: the costs still answer.
  const slow = fakeShop(), no = fakeShippo({ pdf: () => { throw new Error("Shippo's label couldn't be reached."); } });
  slow.files["ship-labels/41.json"] = JSON.stringify(BOUGHT_BEFORE);
  assert.deepEqual((await quiet(() => shipCosts(slow, { ids: [41] }, { shippo: no }))).costs["41"].amount, 6.43);

  // Erased by Admin -> Privacy, no https link, or not bought: never fetched.
  const gone = fakeShop(), never = fakeShippo();
  gone.files["ship-labels/41.json"] = JSON.stringify({ ...BOUGHT_BEFORE, copy: "erased" });
  gone.files["ship-labels/42.json"] = JSON.stringify({ ...BOUGHT_BEFORE, orderId: "42", labelUrl: "http://example.test/label.pdf" });
  gone.files["ship-labels/43.json"] = JSON.stringify({ state: "unsure", at: "2026-12-15T18:00:00.000Z", rate: "rate-x" });
  for (const id of [41, 42, 43]) await shipStatus(gone, { orderId: id }, { shippo: never });
  await shipCosts(gone, { ids: [41, 42, 43] }, { shippo: never });
  assert.deepEqual([never.pdfs, Object.keys(gone.files).filter((f) => f.endsWith(".pdf"))], [[], []]);
});

test("Print label's link: two minutes to the shop's own copy; Shippo's link when there is none; Admin's sign-in before it", async () => {
  const { shipLabelLink } = await ship();
  const db = fakeShop();
  db.files["ship-labels/41.json"] = JSON.stringify({ ...BOUGHT_BEFORE, copy: "kept" });
  db.files["ship-label-pdfs/41.pdf"] = "%PDF-1.4 made-up";
  assert.deepEqual(await shipLabelLink(db, { orderId: 41 }), { url: "https://store.example.test/object/sign/system/ship-label-pdfs/41.pdf?token=made-up-for-tests&for=120", ours: true });
  delete db.files["ship-label-pdfs/41.pdf"];
  assert.deepEqual(await shipLabelLink(db, { orderId: 41 }), { url: "https://example.test/label-before.pdf", ours: false }, "the copy gone: Shippo's");
  db.files["ship-labels/42.json"] = JSON.stringify({ ...BOUGHT_BEFORE, orderId: "42" });
  assert.deepEqual(await shipLabelLink(db, { orderId: 42 }), { url: "https://example.test/label-before.pdf", ours: false }, "no copy yet: Shippo's");
  db.files["ship-labels/43.json"] = JSON.stringify({ ...BOUGHT_BEFORE, orderId: "43", labelUrl: null });
  await refused(shipLabelLink(db, { orderId: 43 }), 404, /^This label can't be opened from here\. Print it from your Shippo account, under Transactions\.$/);
  await refused(shipLabelLink(db, { orderId: 44 }), 404, /^No label was bought for this order\.$/);
  // The bucket stays private: only this link, and only through Admin's router after its sign-in (the gate test above
  // holds "ship-label-link" in KINDS: no token, 401). Nothing else makes a link, and nothing makes the bucket public.
  const code = read("api/_lib/shipping.js") + read("api/_lib/systemNote.js");
  assert.equal((code.match(/createSignedUrl\(/g) || []).length, 1);
  assert.doesNotMatch(code, /public:\s*true|getPublicUrl/);
  assert.match(read("api/admin.js"), /body\.kind === "ship-label-link"\) return res\.status\(200\)\.json\(await shipLabelLink\(db, body\)\)/);
});

test("Shippo's label PDF: fetched from its own link without the shop's key, and only a real PDF is kept", async () => {
  const { shippo, ShippoError } = await load("api/_lib/shippo.js");
  const seen = [];
  const answer = (body, status = 200) => async (url, init) => { seen.push([url, init.headers]); return new Response(body, { status }); };
  const bytes = await shippo.labelPdf("https://deliver.example.test/label-41.pdf", { fetchImpl: answer(new TextEncoder().encode("%PDF-1.4 made-up")) });
  assert.equal(String.fromCharCode(...bytes.slice(0, 5)), "%PDF-");
  assert.deepEqual(seen, [["https://deliver.example.test/label-41.pdf", { Accept: "application/pdf" }]], "no key, no Authorization: only Accept");
  const no = async (p, words) => assert.rejects(p, (e) => { assert.ok(e instanceof ShippoError); assert.match(e.message, words); return true; });
  await no(shippo.labelPdf("http://deliver.example.test/label.pdf", { fetchImpl: answer("x") }), /isn't an https link/);
  await no(shippo.labelPdf(null, { fetchImpl: answer("x") }), /isn't an https link/);
  assert.equal(seen.length, 1, "a link that isn't https is never fetched");
  await no(shippo.labelPdf("https://deliver.example.test/gone.pdf", { fetchImpl: answer("Not found", 404) }), /answered 404/);
  await no(shippo.labelPdf("https://deliver.example.test/page", { fetchImpl: answer("<html>sign in</html>") }), /isn't a PDF/);
  await no(shippo.labelPdf("https://deliver.example.test/x.pdf", { fetchImpl: async () => { throw new TypeError("fetch failed"); } }), /couldn't be reached/);
  const door = read("api/_lib/shippo.js");
  assert.doesNotMatch(door.slice(door.indexOf("async function labelPdf"), door.indexOf("export const shippo")), /Authorization|ShippoToken|shippoKey/);
});

test("Admin: Print label opens the label 20% smaller in a new tab, opened inside the tap; not made, the full-size copy, then Shippo's link", async () => {
  // A made-up label as a real PDF (labelPrint.js redraws it); "%PDF-1.4 made-up" is not one, so it can't be made smaller.
  const doc = await PDFDocument.create();
  doc.addPage([288, 432]).drawRectangle({ x: 4, y: 4, width: 280, height: 424, borderWidth: 2 });
  const real = await doc.save();
  const kept = (pdf) => ({ "ship-labels/41.json": JSON.stringify({ ...BOUGHT_BEFORE, copy: "kept", copyAt: "2026-12-15T18:01:00.000Z" }), "ship-label-pdfs/41.pdf": pdf });
  const tabs = [];
  const keep = globalThis.window;
  const tap = async (el, opens = true) => {
    globalThis.window = { open: (u, t) => {
      if (!opens) return null;
      const tab = { u, t, opener: "admin", went: [], closed: false, document: { title: "", body: { style: {}, textContent: "" } }, location: { replace: (x) => tab.went.push(x) }, close() { tab.closed = true; } };
      tabs.push(tab);
      return tab;
    } };
    let prevented = 0;
    try { await quiet(async () => { el.props.onClick({ preventDefault() { prevented += 1; } }); await rest(); }); } finally { if (keep === undefined) delete globalThis.window; else globalThis.window = keep; }
    return prevented;
  };
  const SMALLER = "https://store.example.test/object/sign/system/ship-label-prints/41.pdf?token=made-up-for-tests&for=120";
  const FULL = "https://store.example.test/object/sign/system/ship-label-pdfs/41.pdf?token=made-up-for-tests&for=120";
  const SHIPPO = "https://example.test/label-before.pdf";

  // The shop's copy: the label 20% smaller, nothing else asked.
  const one = await panel(ORIGINAL, { files: kept(real) });
  assert.match(one.s.text(), /The tracking is saved on this order, and a copy of the label is kept in the shop's private records\./);
  const [print] = one.s.find((n) => n.type === "a");
  assert.deepEqual([one.s.text(print), print.props.href, print.props.target, print.props.rel], ["Print label ↗", SHIPPO, "_blank", "noopener noreferrer"], "Shippo's link stays under it");
  assert.equal(await tap(print), 1);
  assert.deepEqual([tabs[0].u, tabs[0].t, tabs[0].opener, tabs[0].document.body.textContent, tabs[0].went], ["", "_blank", null, "Opening the label…", [SMALLER]]);
  assert.deepEqual(one.asked, ["ship-status", "ship-label-print"]);
  assert.ok(one.db.files["ship-label-prints/41.pdf"], "kept, private, beside the copy");
  // The browser refuses the tab: the tap is the plain link (Shippo's), nothing asked.
  assert.equal(await tap(print, false), 0);
  assert.deepEqual([tabs.length, one.asked], [1, ["ship-status", "ship-label-print"]]);
  one.s.close();

  // It can't be made smaller: the full-size copy, as before.
  const two = await panel(ORIGINAL, { files: kept("%PDF-1.4 made-up") });
  const [print2] = two.s.find((n) => n.type === "a");
  assert.equal(await tap(print2), 1);
  assert.deepEqual([tabs[1].went, two.asked], [[FULL], ["ship-status", "ship-label-print", "ship-label-link"]]);
  // Neither can be had: Shippo's own link, in the same tab.
  delete two.db.files["ship-label-pdfs/41.pdf"];
  two.shippo.pdf = () => { throw new Error("Shippo is down"); };
  assert.equal(await tap(print2), 1);
  assert.deepEqual([tabs[2].went, two.asked.slice(3)], [[SHIPPO], ["ship-label-print", "ship-label-link"]]);
  two.s.close();

  // No copy kept yet (Shippo down at the buy): no line about a copy; Shippo's label is made smaller from its own link.
  const three = await panel(ORIGINAL, { files: { "ship-labels/41.json": JSON.stringify({ ...BOUGHT_BEFORE, copyTried: new Date().toISOString() }) } });
  assert.match(three.s.text(), /The tracking is saved on this order\./);
  assert.doesNotMatch(three.s.text(), /a copy of the label is kept/);
  three.shippo.pdf = () => real;
  const [plainLink] = three.s.find((n) => n.type === "a");
  assert.equal(await tap(plainLink), 1);
  assert.deepEqual([tabs[3].went, three.asked, three.shippo.pdfs], [[SMALLER], ["ship-status", "ship-label-print"], [SHIPPO]]);
  // Shippo's label can't be read: its own link, as before; the full-size copy is never asked (there is none).
  three.shippo.pdf = () => new TextEncoder().encode("%PDF-1.4 made-up");
  assert.equal(await tap(plainLink), 1);
  assert.deepEqual([tabs[4].went, three.asked.slice(2)], [[SHIPPO], ["ship-label-print"]]);
  three.s.close();
});
