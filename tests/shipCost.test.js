// What shipping really costs the shop, order by order, and "Shipping so far" in Admin -> Orders (Andy, 2026-12-14: "for
// now we pay shipping, we WANT to know the cost of shipping before we ship ... admin see's it ... then after a few
// orders we'll decide to either do flat cost or put shipping cost or free shipping"; "that cost should be saved on
// each order ... the real shipping cost! but do not display to the client"). What is held here:
//  1. A label bought in Admin keeps its own cost: Shippo's rate amount, the whole charge (the insurance and the
//     signature are inside it, never added on top), and it can't be changed by hand.
//  2. A piece sent any other way: Aliana types its cost in "Shipping cost (USD)", may correct it or take it off;
//     refused for an unpaid order, a pickup, or something that isn't a price.
//  3. "Shipping so far": orders shipped, spent, the average, the share of those sales, and how many have no cost,
//     read in ONE request that reads only the notes it needs.
//  4. Admin -> Orders shows it: the band at the top, each shipped order's cost, the form on the order's panel.
//  5. Hidden from collectors: no buyer's page, email, feed or response reads it (the sign-in: tests/shipping.test.js
//     KINDS, every op 401 without it).
// FAKE data only: made-up orders, a made-up Shippo answering from this file, a stand-in Storage. Nothing is sent.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, statSync } from "node:fs";
import { load, read, root, settle } from "./parts/screen.js";
import { order } from "./parts/adminFake.js";
import { ordersTab } from "./parts/adminScreens.js";

const ship = () => load("api/_lib/shipping.js");
const rules = () => load("src/lib/shipCost.js");
const TO = { ship_name: "Demo Collector", ship_address: "1 Example Way", ship_city: "Miami", ship_state: "FL", ship_zip: "33101", ship_country: "United States" };
const NO_TRACK = { tracking_carrier: null, tracking_number: null, tracking_url: null };
const PAID = { id: 61, status: "paid", item_title: "Portrait I", amount: 1200, ...TO, ...NO_TRACK };
const SENT = { id: 62, status: "shipped", item_title: "Portrait II", amount: 800, ...TO, tracking_carrier: "ups", tracking_number: "1Z999AA10123456784", tracking_url: null };
const PICKED_UP = { id: 63, status: "delivered", item_title: "Portrait III", amount: 500, ...TO, tracking_carrier: "pickup", tracking_number: null, tracking_url: null };
const UNPAID = { id: 64, status: "confirmed", item_title: "Portrait IV", amount: 900, ...TO, ...NO_TRACK };
const FROM = { name: "Demo Studio", street: "2 Example Ave", city: "Miami", state: "FL", zip: "33102", phone: "305-555-0100", email: "studio@example.test" };

// The shop's Orders and its private notes, as supabase-js answers them; every Storage call is counted.
function fakeShop(orders = [PAID, SENT, PICKED_UP, UNPAID], files = {}) {
  const tables = { Orders: structuredClone(orders), Artworks: [{ title: "Portrait I", category: "The Ladies" }] };
  const calls = [];
  const db = {
    tables, files: { "ships-from.json": JSON.stringify(FROM), ...files }, calls,
    from(table) {
      const tests = [];
      let op = "select", payload = null, single = false;
      const b = {
        select() { return b; }, limit() { return b; },
        update(v) { op = "update"; payload = v; return b; },
        eq(k, v) { tests.push((r) => String(r[k]) === String(v)); return b; },
        maybeSingle() { single = true; return b; },
        then(ok, bad) {
          return Promise.resolve().then(() => {
            const hit = (tables[table] ||= []).filter((r) => tests.every((t) => t(r)));
            if (op === "update") { hit.forEach((r) => Object.assign(r, payload)); return { data: null, error: null }; }
            const out = hit.map((r) => structuredClone(r));
            return { data: single ? out[0] ?? null : out, error: null };
          }).then(ok, bad);
        },
      };
      return b;
    },
    storage: {
      async createBucket() { return { data: {}, error: null }; },
      from: () => ({
        async download(p) { calls.push(["download", p]); return db.files[p] == null ? { data: null, error: { message: "Object not found", statusCode: "404" } } : { data: new Blob([db.files[p]]), error: null }; },
        async upload(p, blob, { upsert } = {}) {
          calls.push(["upload", p]);
          if (!upsert && db.files[p] != null) return { data: null, error: { message: "The resource already exists", statusCode: "409" } };
          db.files[p] = await blob.text();
          return { data: { path: p }, error: null };
        },
        async remove(paths) { calls.push(["remove", ...paths]); for (const p of paths) delete db.files[p]; return { data: [], error: null }; },
        async list(dir, { limit = 1000, offset = 0 } = {}) {
          calls.push(["list", dir]);
          const names = Object.keys(db.files).filter((f) => f.startsWith(`${dir}/`)).map((f) => f.slice(dir.length + 1)).sort();
          return { data: names.slice(offset, offset + limit).map((name) => ({ name })), error: null };
        },
      }),
    },
  };
  return db;
}
// Shippo's rates for the parcel: with the signature, and the same without it. The insurance is inside each amount
// (included_insurance_price), as Shippo's Rate object says: "already included in the amount".
const rate = (object_id, provider, amount, name, token, included_insurance_price) =>
  ({ object_id, provider, amount, currency: "USD", servicelevel: { name, token }, estimated_days: 2, included_insurance_price, attributes: [] });
const SIGNED = [rate("rate-usps-priority-11", "USPS", "24.10", "Priority Mail", "usps_priority", "6.25"), rate("rate-ups-ground-11", "UPS", "31.40", "Ground", "ups_ground", "9.10")];
const PLAIN = [rate("rate-usps-priority-12", "USPS", "21.30", "Priority Mail", "usps_priority", "6.25"), rate("rate-ups-ground-12", "UPS", "25.40", "Ground", "ups_ground", "9.10")];
const fakeShippo = () => ({
  connected: () => true,
  async createShipment(body) { return { object_id: "shp-fake-11", rates: body.extra?.signature_confirmation ? SIGNED : PLAIN, messages: [] }; },
  async createTransaction() { return { status: "SUCCESS", object_id: "txn-fake-11", tracking_number: "9400100000000000000011", label_url: "https://example.test/label-fake-11.pdf", messages: [] }; },
});
const refused = async (promise, status, words) => {
  await assert.rejects(promise, (e) => { assert.equal(e.status, status, e.message); assert.match(e.message, words); return true; });
};

// ── 1. A label bought here ─────────────────────────────────────────────────────────────────────────────────────────
test("a label bought in Admin keeps its own cost: Shippo's whole rate (insurance and signature inside it), never typed", async () => {
  const s = await ship();
  const db = fakeShop(), shippo = fakeShippo();
  const seen = await s.shipRates(db, { orderId: 61, parcel: { length: 24, width: 20, height: 5, weight: 12 } }, { shippo });
  const usps = seen.rates.find((r) => r.carrierName === "USPS");
  assert.deepEqual([usps.amount, usps.insurance, usps.signature], [24.1, 6.25, 2.8], "the price shown, and what the insurance and signature are INSIDE it");
  await s.shipBuy(db, { orderId: 61, rateId: usps.id }, { shippo });
  const { costs } = await s.shipCosts(db, { ids: [61, 62] });
  assert.deepEqual(costs, { 61: { amount: 24.1, source: "label", carrier: "USPS", service: "Priority Mail", at: JSON.parse(db.files["ship-labels/61.json"]).boughtAt } });
  assert.notEqual(costs[61].amount, 24.1 + 6.25 + 2.8, "never the extras added on top");
  // It can't be changed by hand, nor taken off.
  for (const amount of ["5", ""]) await refused(s.shipCostSet(db, { orderId: 61, amount }), 409, /bought here.*can't be changed by hand/);
  assert.equal(db.files["ship-costs/61.json"], undefined);
});

// ── 2. Any other way ───────────────────────────────────────────────────────────────────────────────────────────────
test("a piece sent another way: its cost typed, corrected, taken off; refused when unpaid, a pickup, or not a price", async () => {
  const s = await ship();
  const db = fakeShop();
  const now = Date.parse("2026-12-14T17:00:00Z");
  assert.deepEqual(await s.shipCostSet(db, { orderId: 62, amount: "$18.7" }, { now }), { cost: { amount: 18.7, source: "hand", at: "2026-12-14T17:00:00.000Z" } });
  assert.deepEqual(JSON.parse(db.files["ship-costs/62.json"]), { orderId: "62", amount: 18.7, currency: "USD", at: "2026-12-14T17:00:00.000Z" });
  await s.shipCostSet(db, { orderId: 62, amount: "1,021.05" }, { now });
  assert.equal(JSON.parse(db.files["ship-costs/62.json"]).amount, 1021.05, "corrected");
  assert.deepEqual((await s.shipCosts(db, { ids: [62] })).costs, { 62: { amount: 1021.05, source: "hand", at: "2026-12-14T17:00:00.000Z" } });
  assert.deepEqual(await s.shipCostSet(db, { orderId: 62, amount: "" }), { cost: null });
  assert.equal(db.files["ship-costs/62.json"], undefined, "taken off");
  // A paid order not marked shipped yet may have its cost too (it goes out today).
  await s.shipCostSet(db, { orderId: 61, amount: 12 });
  assert.equal(JSON.parse(db.files["ship-costs/61.json"]).amount, 12);
  // Refused, and nothing kept.
  const before = structuredClone(db.files);
  await refused(s.shipCostSet(db, { orderId: 64, amount: "10" }), 409, /paid order/);
  await refused(s.shipCostSet(db, { orderId: 63, amount: "10" }), 409, /picked up or delivered by hand/);
  for (const amount of ["ten", "-5", "1.005", "5001", "12$5", "1e3", "12,5", "$"]) await refused(s.shipCostSet(db, { orderId: 62, amount }), 400, /cost|\$5,000/);
  await refused(s.shipCostSet(db, { orderId: "62; drop", amount: "5" }), 400, /Which order/);
  await refused(s.shipCostSet(db, { orderId: 99, amount: "5" }), 404, /isn't there/);
  assert.deepEqual(db.files, before);
  const { costOf } = await rules();
  assert.deepEqual(["0", "24.1", ".5", " $ 1,024.00 ", "USD 7", "24.10 usd", "  "].map((t) => costOf(t).amount), [0, 24.1, 0.5, 1024, 7, 24.1, null]);
});

// ── 3. "Shipping so far" ───────────────────────────────────────────────────────────────────────────────────────────
test("the costs for the whole list: ONE request, each folder listed once, only the notes asked for read", async () => {
  const s = await ship();
  const label = (id, amount, state = "bought") => JSON.stringify({ state, orderId: String(id), carrier: "fedex", service: "Home Delivery", amount, boughtAt: "2026-12-10T10:00:00.000Z" });
  const typed = (id, amount) => JSON.stringify({ orderId: String(id), amount, currency: "USD", at: "2026-12-11T10:00:00.000Z" });
  const db = fakeShop([], {
    "ship-labels/1.json": label(1, 29.95), "ship-labels/2.json": label(2, null, "unsure"), "ship-costs/2.json": typed(2, 15),
    "ship-costs/3.json": typed(3, 9.5), "ship-costs/4.json": typed(4, 40), "ship-labels/5.json": label(5, 31.4), "ship-quotes/1.json": "{}",
  });
  const { costs } = await s.shipCosts(db, { ids: [1, 2, 3, "1", 6] });
  assert.deepEqual(costs, {
    1: { amount: 29.95, source: "label", carrier: "FedEx", service: "Home Delivery", at: "2026-12-10T10:00:00.000Z" },
    2: { amount: 15, source: "hand", at: "2026-12-11T10:00:00.000Z" }, // a label never sure: what she typed
    3: { amount: 9.5, source: "hand", at: "2026-12-11T10:00:00.000Z" },
  });
  assert.deepEqual(db.calls.filter(([k]) => k === "list").map(([, d]) => d).sort(), ["ship-costs", "ship-labels"]);
  assert.deepEqual(db.calls.filter(([k]) => k === "download").map(([, p]) => p).sort(), ["ship-costs/2.json", "ship-costs/3.json", "ship-labels/1.json", "ship-labels/2.json"],
    "never 4 and 5 (not asked), never 6 (no note), each once");
  assert.ok(db.calls.every(([k]) => k === "list" || k === "download"), "it only reads");
  for (const ids of [undefined, "1,2", Array(5001).fill(1), ["../x"]]) await refused(s.shipCosts(db, { ids }), 400, /Which order/);
});

test("Shipping so far: shipped orders only (a label always; no pickup, nothing unpaid), the average and the share over the ones with a cost", async () => {
  const { shippingSoFar, shipsCounted } = await rules();
  const orders = [
    order(1, "delivered", { amount: 1200, tracking_carrier: "usps", tracking_number: "9400100000000000000001" }),
    order(2, "shipped", { amount: 800 }),
    order(3, "paid", { amount: 600, tracking_carrier: "fedex", tracking_number: "999999999999" }),
    order(4, "paid", { amount: 500 }),                               // not gone out yet
    order(5, "delivered", { amount: 300, tracking_carrier: "pickup" }), // picked up
    order(6, "pending", { amount: 900 }),
  ];
  const costs = { 1: { amount: 24.1, source: "label" }, 2: { amount: 18.7, source: "hand" } };
  assert.deepEqual(orders.map((o) => shipsCounted(o, costs[o.id])), [true, true, true, false, false, false]);
  assert.deepEqual(shippingSoFar(orders, costs), { shipped: 3, counted: 2, missing: 1, total: 42.8, average: 21.4, sales: 2000, share: 42.8 / 2000 });
  assert.deepEqual(shippingSoFar([], {}), { shipped: 0, counted: 0, missing: 0, total: 0, average: null, sales: 0, share: null });
  assert.equal(shipsCounted(order(7, "paid"), { amount: 5, source: "hand" }), true, "a cost typed before it was marked shipped counts");
  assert.equal(shipsCounted(order(8, "pending", { tracking_carrier: "pickup" }), { amount: 20, source: "label" }), true, "a label bought is money spent");
});

// ── 4. Admin -> Orders ─────────────────────────────────────────────────────────────────────────────────────────────
function shopOrders() {
  return [
    order(501, "delivered", { item_title: "Test Sunset", amount: 1200, tracking_carrier: "usps", tracking_number: "9400100000000000000501" }),
    order(502, "shipped", { item_title: "Test Lilies", amount: 800, tracking_carrier: "ups", tracking_number: "1Z999AA10123456502" }),
    order(503, "paid", { item_title: "Test Heron", amount: 600, tracking_carrier: "fedex", tracking_number: "999999999503" }),
    order(504, "paid", { item_title: "Test Mango", amount: 500 }),
    order(505, "delivered", { item_title: "Test Palm", amount: 300, tracking_carrier: "pickup" }),
    order(506, "pending", { item_title: "Test Wave", amount: 900 }),
  ];
}
const rowOf = (screen, id) => screen.find((n) => n.type === "tr" && n.props["data-order"] === id && /order-row/.test(n.props.className))[0];
const cellOf = (screen, id) => screen.find((n) => n.type === "td" && n.props["data-label"] === "Shipping", rowOf(screen, id))[0];

test("Admin -> Orders: the band at the top, each shipped order's cost (a label's not editable), from ONE request", async () => {
  const asked = [];
  const adminAction = async (kind, payload = {}) => {
    asked.push([kind, payload]);
    if (kind === "ship-costs") return { costs: { 501: { amount: 24.1, source: "label", carrier: "USPS", service: "Priority Mail" }, 502: { amount: 18.7, source: "hand" } } };
    return { coupons: {} };
  };
  const { screen } = await ordersTab({ Orders: shopOrders(), Clients: [] }, { adminAction });
  await settle();
  assert.deepEqual(asked.filter(([k]) => k === "ship-costs").map(([, p]) => p), [{ ids: ["501", "502", "503", "504", "505"] }], "one request, paid orders only");
  const [band] = screen.find((n) => n.type === "section" && n.props["aria-label"] === "Shipping so far");
  assert.equal(screen.text(screen.find((n) => n.type === "h3", band)[0]), "Shipping so far");
  const figs = screen.find((n) => n.type === "dt" || n.type === "dd", band).map((n) => screen.text(n));
  assert.deepEqual(figs, ["Orders shipped", "3", "Spent on shipping", "$42.80", "Average per order", "$21.40", "Of their sales", "2.1%"]);
  assert.match(screen.text(band), /1 shipped order has no cost yet\. Add it on the order below\./);
  assert.match(screen.text(band), /Only you see this\./);
  // Each order: the label's cost and where it came from (no button); the typed one with Edit cost; the missing one
  // quietly, with Add cost; none on an order not gone out, a pickup or an unpaid one.
  assert.match(screen.text(cellOf(screen, 501)), /Shipping cost \$24\.10 Label bought here$/);
  assert.equal(screen.find((n) => n.props.className === "o-cost-src", cellOf(screen, 501))[0].props.title, "USPS · Priority Mail");
  assert.ok(!screen.find((n) => n.type === "button", cellOf(screen, 501)).some((b) => /cost/i.test(screen.text(b))), "a label's cost has no button");
  assert.match(screen.text(cellOf(screen, 502)), /Shipping cost \$18\.70 Edit cost$/);
  assert.match(screen.text(cellOf(screen, 503)), /No shipping cost yet Add cost$/);
  for (const id of [504, 505, 506]) assert.doesNotMatch(screen.text(cellOf(screen, id)), /cost/i, `order ${id}: no cost line`);
  screen.close();
});

test("Admin -> Orders: 'Shipping cost (USD)' on the order's panel: a wrong price said in the page, then saved; corrected; taken off", async () => {
  const kept = { 501: { amount: 24.1, source: "label", carrier: "USPS" }, 502: { amount: 18.7, source: "hand" } };
  const sets = [];
  const adminAction = async (kind, payload = {}) => {
    if (kind === "ship-costs") return { costs: structuredClone(kept) };
    if (kind === "ship-cost-set") {
      sets.push(payload);
      const { costOf } = await rules();
      const { amount, problem } = costOf(payload.amount);
      if (problem) throw new Error(problem);
      if (amount === null) { delete kept[payload.orderId]; return { cost: null }; }
      kept[payload.orderId] = { amount, source: "hand", at: "2026-12-14T17:00:00.000Z" };
      return { cost: kept[payload.orderId] };
    }
    return { coupons: {} };
  };
  const { screen } = await ordersTab({ Orders: shopOrders(), Clients: [] }, { adminAction });
  await settle();
  const press = (id, label) => screen.find((n) => n.type === "button" && screen.text(n) === label, rowOf(screen, id))[0].props.onClick({ preventDefault() {}, stopPropagation() {} });
  const box = () => screen.find((n) => n.type === "input" && n.props.inputMode === "decimal")[0];
  press(503, "Add cost");
  assert.equal(screen.text(screen.find((n) => n.type === "label" && n.props.className === "o-cost-label")[0]), "Shipping cost (USD)");
  assert.equal(box().props.value, "", "never filled in for her");
  assert.match(screen.text(), /the collector never sees it/);
  screen.type(box(), "twelve");
  screen.press("Save");
  await settle();
  assert.deepEqual([screen.alerts(), sets], [["⚠ Type the cost in dollars, like 24.10."], []], "said in the page, nothing sent");
  screen.type(box(), "31.4");
  screen.press("Save");
  await settle();
  assert.deepEqual(sets, [{ orderId: 503, amount: 31.4 }]);
  assert.equal(box(), undefined, "the form closes");
  assert.match(screen.text(cellOf(screen, 503)), /Shipping cost \$31\.40 Edit cost$/);
  assert.match(screen.text(), /Every shipped order has its cost\./);
  assert.match(screen.text(), /Spent on shipping \$74\.20/);
  // Corrected: it opens with what is kept; then taken off.
  press(502, "Edit cost");
  assert.equal(box().props.value, "18.70");
  screen.press("Remove cost");
  await settle();
  assert.deepEqual(sets.at(-1), { orderId: 502, amount: null });
  assert.match(screen.text(cellOf(screen, 502)), /No shipping cost yet Add cost$/);
  screen.close();
});

test("Admin -> Orders: costs that can't be read are said, never shown as 'no cost'; nothing shipped says so calmly", async () => {
  const failing = await ordersTab({ Orders: shopOrders(), Clients: [] }, { adminAction: async (kind) => { if (kind === "ship-costs") throw new Error("Server error"); return { coupons: {} }; } });
  await settle();
  assert.ok(failing.screen.alerts().includes("The shipping costs couldn't be read just now. Open Orders again in a moment."));
  assert.doesNotMatch(failing.screen.text(), /No shipping cost yet/);
  failing.screen.close();
  const quiet = await ordersTab({ Orders: [order(1, "pending"), order(2, "paid")], Clients: [] }, { adminAction: async () => ({ costs: {} }) });
  await settle();
  assert.match(quiet.screen.text(), /Nothing has shipped yet\. As each piece goes out, what it cost to send gathers here\./);
  quiet.screen.close();
});

// ── 5. Hidden from collectors ──────────────────────────────────────────────────────────────────────────────────────
const walk = (dir) => readdirSync(new URL(dir, root)).flatMap((n) => {
  const p = `${dir}/${n}`;
  return statSync(new URL(p, root)).isDirectory() ? walk(p) : /\.(js|jsx|html)$/.test(n) ? [p] : [];
});

test("hidden from collectors: only Admin's files name it; no buyer's page, email, feed or checkout reads it", () => {
  const all = [...walk("api"), ...walk("src"), "index.html"];
  const code = (f) => read(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, ""); // what runs, not what explains it
  const naming = all.filter((f) => /ship-costs?|ship-cost-set|shipCosts?\b|ShipCost|shippingSoFar|Shipping so far|Shipping cost/.test(code(f))).sort();
  assert.deepEqual(naming, ["api/_lib/erasePerson.js", "api/_lib/shipping.js", "api/admin.js", "src/admin/OrdersTab.jsx", "src/admin/ShipCost.jsx", "src/lib/shipCost.js"]);
  // The shared rules are loaded only by Admin's screen and the server behind the sign-in.
  const loading = all.filter((f) => /from "[./\w]*\/shipCost(\.js)?"|from "\.\/ShipCost"/.test(read(f))).sort();
  assert.deepEqual(loading, ["api/_lib/shipping.js", "src/admin/OrdersTab.jsx", "src/admin/ShipCost.jsx"]);
  // Control: the scan reads the buyer's side (the Cart says the shop pays shipping, and nothing more).
  assert.match(read("src/pages/CartPage.jsx"), /No tax and no shipping charge at checkout/);
  assert.ok(all.includes("api/catalog-feed.js") && all.includes("api/_lib/emails.js") && all.includes("src/pages/InvoicePage.jsx"), "the feed, the emails and the invoice page are scanned");
});

test("hidden from collectors: the invoice page's and the signed-in collector's answers carry no shipping cost, even when one is kept", async () => {
  const store = await load("api/_lib/storeOps.js");
  const token = "8f0c2a5e-1111-2222-3333-444455556601";
  const rows = [{ id: 601, invoice_token: token, client_email: "demo.collector@example.test", item_title: "Portrait I", amount: 1200, status: "shipped", ...TO, tracking_carrier: "ups", tracking_number: "1Z999AA10123456784", invoice_approved: true }];
  const db = fakeShop(rows, {
    "ship-costs/601.json": JSON.stringify({ orderId: "601", amount: 37.25, currency: "USD", at: "2026-12-14T17:00:00.000Z" }),
    "ship-labels/601.json": JSON.stringify({ state: "bought", orderId: "601", carrier: "ups", amount: 37.25 }),
  });
  db.tables.Settings = [{ id: 1 }];
  const withEmail = db.from;
  db.from = (table) => { const q = withEmail(table); q.ilike = q.eq; q.order = () => q; q.in = () => q; return q; };
  db.auth = { getUser: async (t) => (t === "good-jwt" ? { data: { user: { email: "demo.collector@example.test", email_confirmed_at: "2026-01-01" } }, error: null } : { data: {}, error: { message: "bad" } }) };
  const invoice = await store.opInvoice(db, { token });
  const buyer = await store.opBuyer(db, { headers: { authorization: "Bearer good-jwt" } });
  assert.equal(invoice.order.id, 601, "control: the invoice was read");
  assert.deepEqual(buyer.orders.map((o) => o.id), [601], "control: their orders were read");
  for (const [name, out] of [["invoice", invoice], ["collector's orders", buyer]]) {
    const text = JSON.stringify(out);
    assert.doesNotMatch(text, /37\.25|ship.?cost|label|shippo/i, `${name}: no shipping cost`);
  }
  assert.deepEqual(db.calls, [], "they never even open the private notes");
});

// ── The look ───────────────────────────────────────────────────────────────────────────────────────────────────────
test("the look: nothing under 16px, the shop's pink and gold on white, no cream, sand or green, no browser pop-up", () => {
  const css = read("src/admin/shipCost.css").replace(/\/\*[\s\S]*?\*\//g, "");
  const sizes = [...css.matchAll(/font-size:(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1]));
  assert.ok(sizes.length >= 10, `the sizes are read: ${sizes}`);
  assert.deepEqual(sizes.filter((n) => n < 16), []);
  assert.match(css, /#df88b7/i);
  assert.match(css, /#b8923f/i);
  assert.match(css, /\.ship-sofar \{[^}]*background:#fff/);
  assert.doesNotMatch(css, /#(f5f5dc|fffdd0|fdf5e6|faf0e6|fff8e7|f4e4c1|c2b280|e1c699|f5deb3|00[89a-f][0-9a-f]00|2e7d32|4caf50)\b|\b(beige|ivory|cornsilk|wheat|green)\b/i);
  for (const f of ["src/admin/ShipCost.jsx", "src/admin/OrdersTab.jsx"]) assert.doesNotMatch(read(f), /\b(alert|confirm|prompt)\(/, `${f}: no browser pop-ups`);
  assert.match(read("src/admin/ShipCost.jsx"), /import "\.\/shipCost\.css"/);
});
