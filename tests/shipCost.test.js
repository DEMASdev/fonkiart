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
//  6. From Costa Rica (Andy, 2026-12-14: "We do want to know the cost of shipping from CR!! For admin to know only and
//     each order to save separately ( $ this much if shipped from CR ) be it using dhl or fedex"): FedEx's 2026
//     estimate for each order's box, checked against the price list's own pages; a real DHL or FedEx quote typed; each
//     order's figure KEPT once it is saved or the order goes out, and never priced again by a newer list; the same
//     orders in "Shipping so far"; hidden from collectors like the rest, and erased with an order the erase deletes.
//     And DHL's beside it (Andy, 2026-12-15: "i want to know also using DHL from CR cost / statistics"): DHL Express
//     Worldwide by DHL's own 2026 Costa Rica list, its edges, rounding and zones read off its pages; kept the same way
//     (an order kept before it gets DHL's once, from its kept box); FedEx's figures unchanged; "Shipping so far" the
//     same orders three ways. For knowing only, never a choice.
// FAKE data only: made-up orders, a made-up Shippo answering from this file, a stand-in Storage. Nothing is sent.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, statSync } from "node:fs";
import { draw, load, part, read, root, settle } from "./parts/screen.js";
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
        in(k, vs) { const want = new Set(vs.map(String)); calls.push(["in", table, vs.length]); tests.push((r) => want.has(String(r[k]))); return b; },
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
// Since 2026-12-14 the row keeps one quiet figure ("Shipping $24.10"); the costs and From Costa Rica live in the order's
// Details, in its own window (OrderDialog.jsx). These open it, read a section of it, and close it.
const tap = (n) => n.props.onClick({ preventDefault() {}, stopPropagation() {} });
const openDetails = (screen, id) => {
  tap(screen.find((n) => n.type === "button" && screen.text(n) === "Details", rowOf(screen, id))[0]);
  const [dialog] = screen.find((n) => n.props.role === "dialog" && n.props["data-order"] === id);
  assert.ok(dialog, `order ${id}: its window opens`);
  return dialog;
};
// A section reads as the browser shows it: its heading, then its lines.
const said = (screen, section) => section ? section.children.map((c) => screen.text(c)).filter(Boolean).join(" ") : "";
const sectionOf = (screen, name) => screen.find((n) => n.type === "section" && n.props["aria-label"] === name, screen.find((n) => n.props.role === "dialog")[0])[0];
const closeDialog = (screen) => tap(screen.find((n) => n.type === "button" && n.props["aria-label"] === "Close")[0]);
const costLine = (screen) => screen.find((n) => n.type === "div" && /^o-cost\b/.test(n.props.className || ""), sectionOf(screen, "Shipping"))[0];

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
  // The row: one quiet figure once the cost is known, nothing else about it.
  assert.equal(screen.text(cellOf(screen, 501)), "Shipping $24.10", "delivered: no next step, only what it cost");
  assert.match(screen.text(cellOf(screen, 502)), /Shipping \$18\.70$/);
  for (const id of [503, 504, 505, 506]) assert.doesNotMatch(screen.text(cellOf(screen, id)), /\$/, `order ${id}: no figure in the row`);
  // Its Details: the label's cost and where it came from (no button); the typed one with Edit cost; the missing one
  // quietly, with Add cost; none on an order not gone out, a pickup or an unpaid one.
  openDetails(screen, 501);
  assert.equal(screen.text(costLine(screen)), "Shipping cost $24.10 Label bought here");
  assert.equal(screen.find((n) => n.props.className === "o-cost-src", costLine(screen))[0].props.title, "USPS · Priority Mail");
  assert.ok(!screen.find((n) => n.type === "button", costLine(screen)).some((b) => /cost/i.test(screen.text(b))), "a label's cost has no button");
  closeDialog(screen);
  assert.equal(screen.find((n) => n.props.role === "dialog").length, 0, "Close closes it");
  openDetails(screen, 502);
  assert.equal(screen.text(costLine(screen)), "Shipping cost $18.70 Edit cost");
  closeDialog(screen);
  openDetails(screen, 503);
  assert.equal(screen.text(costLine(screen)), "No shipping cost yet Add cost");
  closeDialog(screen);
  for (const id of [504, 505, 506]) {
    openDetails(screen, id);
    assert.equal(costLine(screen), undefined, `order ${id}: no cost line`);
    closeDialog(screen);
  }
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
  const press = (id, label) => { openDetails(screen, id); screen.press(label); };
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
  assert.equal(screen.text(costLine(screen)), "Shipping cost $31.40 Edit cost", "its window stays open, the cost in it");
  assert.equal(screen.text(cellOf(screen, 503)).match(/Shipping \$[\d.]+$/)?.[0], "Shipping $31.40", "and the row's figure");
  assert.match(screen.text(), /Every shipped order has its cost\./);
  assert.match(screen.text(), /Spent on shipping \$74\.20/);
  // Corrected: it opens with what is kept; then taken off.
  closeDialog(screen);
  press(502, "Edit cost");
  assert.equal(box().props.value, "18.70");
  screen.press("Remove cost");
  await settle();
  assert.deepEqual(sets.at(-1), { orderId: 502, amount: null });
  assert.equal(screen.text(costLine(screen)), "No shipping cost yet Add cost");
  assert.doesNotMatch(screen.text(cellOf(screen, 502)), /\$/, "the row's figure goes with it");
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

// ── 6. From Costa Rica ─────────────────────────────────────────────────────────────────────────────────────────────
const crRates = () => load("src/lib/crShipRates.js");

test("From Costa Rica: the price list is ONE data file, with its source and date, and its numbers hold together", async () => {
  const { CR_RATES } = await crRates();
  assert.equal(CR_RATES.source, "https://www.fedex.com/content/dam/fedex/international/rates/fedex-rates-all-es-cr-2026.pdf");
  assert.deepEqual([CR_RATES.effective, CR_RATES.zone, CR_RATES.divisor], ["2026-01-05", "B", 5000]);
  for (const [key, s] of Object.entries(CR_RATES.services)) {
    assert.equal(s.upTo.length, 41, `${key}: every half kilo from 0.5 to 20.5`);
    assert.ok(s.upTo.every((v, i) => i === 0 || v >= s.upTo[i - 1]), `${key}: never cheaper for more weight`);
    // Above 20.5 kg, the rate is per kilo of the WHOLE weight: 21 kg never comes to less than the table's 20.5 kg.
    assert.ok(s.perKg[0].usd * 21 >= s.upTo[40], `${key}: 21 kg x rate is not below the 20.5 kg price`);
  }
  // The proof it is the whole weight: on page 13, 21 kg x $11.30 is exactly the 20.5 kg price, $237.30.
  assert.equal(Math.round(CR_RATES.services.economy.perKg[0].usd * 21 * 100) / 100, CR_RATES.services.economy.upTo[40]);
  // Rows read off the guide's own pages (zone B): page 13, International Economy; page 11, International Priority.
  assert.deepEqual([0.5, 2, 3, 8, 20.5].map((kg) => CR_RATES.services.economy.upTo[kg * 2 - 1]), [79.6, 104.5, 119.2, 185, 237.3]);
  assert.deepEqual([0.5, 2, 3, 8, 20.5].map((kg) => CR_RATES.services.priority.upTo[kg * 2 - 1]), [95.1, 124.5, 142.5, 217.9, 294.6]);
  // Only Admin's rules read it.
  const all = [...walk("api"), ...walk("src")];
  assert.deepEqual(all.filter((f) => /from "[./]*(lib\/)?crShipRates(\.js)?"/.test(read(f))).sort(), ["src/lib/shipCost.js"]);
});

test("From Costa Rica: the billed weight (greater of real and size, rounded up as FedEx does) and the estimate for each preset box", async () => {
  const { billedKg, crEstimate, crPrice } = await rules();
  const { PRESETS } = await load("src/lib/shipLabel.js");
  const { CR_RATES } = await crRates();
  const got = Object.fromEntries(PRESETS.map((p) => { const e = crEstimate(p); return [p.key, [e.billedKg, e.economy, e.priority]]; }));
  assert.deepEqual(got, {
    mini: [2, 104.5, 124.5], // 0.91 kg real, 1.05 kg by size -> 2 kg
    small: [3, 119.2, 142.5], // 2.72 kg real -> 3; 2.73 by size -> 3
    medium: [8, 185, 217.9], // 5.44 kg real -> 5.5; 7.87 by size -> 8
    large: [22, 248.6, 310.2], // 21.24 by size -> 22: 22 x 11.30 and 22 x 14.10
    tube: [2, 104.5, 124.5], // 1.36 by size -> 2
  });
  assert.deepEqual(billedKg({ length: 10, width: 8, height: 4, weight: 2 }), { actualKg: 0.907, dimKg: 1.049, billedKg: 2 });
  // The real weight to the next half kilo when it is the heavier: 3.1 kg real in a small box -> 3.5 kg.
  assert.equal(billedKg({ length: 4, width: 4, height: 4, weight: 3.1 / 0.45359237 }).billedKg, 3.5);
  // Above 20.5 kg, whole kilos: 20.6 kg real -> 21, 21.2 -> 22; and each band's rate.
  assert.equal(billedKg({ length: 4, width: 4, height: 4, weight: 20.6 / 0.45359237 }).billedKg, 21);
  assert.equal(billedKg({ length: 4, width: 4, height: 4, weight: 21.2 / 0.45359237 }).billedKg, 22);
  assert.deepEqual([21, 44, 45, 70, 71].map((kg) => crPrice(CR_RATES.services.economy, kg)), [237.3, 497.2, 459, 714, 717.1]);
  // Never an estimate for something that isn't a box.
  for (const p of [null, {}, { length: 10, width: 8, height: 4, weight: 0 }, { length: "x", width: 8, height: 4, weight: 2 }]) assert.equal(crEstimate(p), null);
});

// DHL from Costa Rica (Andy, 2026-12-15: "i want to know also using DHL from CR cost / statistics"). POSITIVE CONTROL:
// these two tests fail against the code before DHL was added (no DHL_CR_RATES, no dhlEstimate), so they can't pass blind.
const DHL_SOURCE = "https://mydhl.express.dhl/content/dam/downloads/cr/es/rate-guide/service_and_rate_guide_cr_es_2026.pdf";
test("DHL from Costa Rica: its price list is its OWN entry beside FedEx's, with its source and pages, and its numbers hold together", async () => {
  const { CR_RATES, DHL_CR_RATES } = await crRates();
  assert.ok(DHL_CR_RATES, "DHL's list is there");
  assert.deepEqual([DHL_CR_RATES.id, DHL_CR_RATES.source, DHL_CR_RATES.service.name, DHL_CR_RATES.service.pages, DHL_CR_RATES.zonesPage, DHL_CR_RATES.divisor],
    ["dhl-cr-2026", DHL_SOURCE, "Express Worldwide", "25-26", 23, 5000]);
  assert.notEqual(DHL_CR_RATES.id, CR_RATES.id, "a new list is a new entry, never an edit of FedEx's");
  for (const [zone, z] of Object.entries(DHL_CR_RATES.zones)) {
    assert.deepEqual([z.upTo.length, z.kilos.length, z.tens.length], [20, 20, 4], `zone ${zone}: every half kilo to 10, every kilo 11 to 30, then 40 to 70`);
    const rows = [...z.upTo, ...z.kilos, ...z.tens];
    assert.ok(rows.every((v, i) => i === 0 || v > rows[i - 1]), `zone ${zone}: never cheaper for more weight`);
    // The printed rows agree with the page's own "for each extra half kilo / kilo" rates, row by row.
    for (let kg = 11; kg <= 30; kg++) {
      const before = kg === 11 ? z.upTo[19] : z.kilos[kg - 12];
      const half = z.half.find((b) => kg >= b.from && kg <= b.to).usd;
      assert.equal(Math.round((before + 2 * half) * 100) / 100, z.kilos[kg - 11], `zone ${zone}: ${kg} kg = ${kg - 1} kg + 2 half kilos`);
    }
    for (let i = 0; i < 4; i++) assert.equal(Math.round(((i ? z.tens[i - 1] : z.kilos[19]) + 10 * z.perKg[0].usd) * 100) / 100, z.tens[i], `zone ${zone}: ${40 + 10 * i} kg`);
  }
  // Rows read off the guide's own pages 25 and 26: zone 3 (the US outside Miami), then zone 2 (Miami).
  const row = (z, kg) => (kg <= 10 ? z.upTo[kg * 2 - 1] : kg <= 30 ? z.kilos[kg - 11] : z.tens[kg / 10 - 4]);
  assert.deepEqual([0.5, 2, 10, 11, 20, 21, 30, 70].map((kg) => row(DHL_CR_RATES.zones[3], kg)), [142.8, 222, 390, 404.6, 536, 550.6, 682, 1258]);
  assert.deepEqual([0.5, 2, 10, 11, 20, 21, 30, 70].map((kg) => row(DHL_CR_RATES.zones[2], kg)), [107.2, 150.7, 304.9, 320.9, 464.9, 480.1, 616.9, 1192.9]);
  // Page 21: the remote-area charge and the box's own charges, each with its figure.
  assert.deepEqual([DHL_CR_RATES.area, DHL_CR_RATES.overweight.usd, DHL_CR_RATES.oversize.usd, DHL_CR_RATES.handling.usd], [{ perKg: 0.7, min: 39, page: 21 }, 126, 23, 23]);
});

test("DHL from Costa Rica: the billed weight (greater of real and size, to the NEAREST half kilo, as its page 26 says), every band's edge, its zones, and each preset box", async () => {
  const { dhlBilledKg, dhlPrice, dhlEstimate, dhlZone, dhlAreaCharge, crEstimate } = await rules();
  const { PRESETS } = await load("src/lib/shipLabel.js");
  assert.equal(typeof dhlEstimate, "function", "DHL's estimate is there");
  const got = Object.fromEntries(PRESETS.map((p) => { const z3 = dhlEstimate(p, 3), z2 = dhlEstimate(p, 2); return [p.key, [z3.billedKg, z3.total, z2.total, z3.extras]]; }));
  assert.deepEqual(got, {
    mini: [1, 169, 121.3, []], // 0.91 kg real, 1.05 by size -> 1 kg
    small: [2.5, 248.5, 165.4, []], // 2.72 real, 2.73 by size -> 2.5
    medium: [8, 363.6, 274.5, []], // 7.87 by size -> 8
    large: [21, 550.6, 480.1, []], // 21.24 by size -> 21; 91 x 76 cm, so no size charge
    tube: [1.5, 195.5, 136, []], // 1.36 by size -> 1.5
  });
  // FedEx's figures for the same boxes, exactly as before DHL's were added.
  assert.deepEqual(PRESETS.map((p) => crEstimate(p).economy), [104.5, 119.2, 185, 248.6, 104.5]);
  // Every edge of the table: the lightest, each band's first and last, above the top, past the last row.
  const edges = [0.5, 10, 10.5, 11, 20, 20.5, 21, 30, 31, 35, 40, 70, 71, 300, 301, 3000, 3001];
  assert.deepEqual(edges.map((kg) => dhlPrice(3, kg)), [142.8, 390, 397.3, 404.6, 536, 543.3, 550.6, 682, 696.4, 754, 826, 1258, 1279.4, 6180, 6207.4, 80160, null]);
  assert.deepEqual(edges.map((kg) => dhlPrice(2, kg)), [107.2, 304.9, 312.9, 320.9, 464.9, 472.5, 480.1, 616.9, 631.3, 688.9, 760.9, 1192.9, 1211.8, 5539.9, 5562.7, 67099.9, null]);
  // Rounding to the NEAREST half kilo (a tie goes up), at least half a kilo; above 30 kg, to the nearest kilo.
  const real = (kg) => dhlBilledKg({ length: 4, width: 4, height: 4, weight: kg / 0.45359237 }).billedKg;
  assert.deepEqual([0.1, 2.2, 2.24, 2.25, 2.26, 2.74, 29.9, 30.2, 30.5, 44.4].map(real), [0.5, 2, 2, 2.5, 2.5, 2.5, 30, 30, 31, 44]);
  // The size weight, when it is the greater: 20 x 20 x 20 in at 1 lb is 26.2 kg by size -> 26 kg.
  assert.deepEqual(dhlBilledKg({ length: 20, width: 20, height: 20, weight: 1 }), { actualKg: 0.454, dimKg: 26.219, billedKg: 26 });
  // The box's own charges (page 21): over 70 kg; a side over 100 cm or a second over 80 cm; 25 to 70 kg real.
  const extras = (box) => dhlEstimate(box, 3).extras.map((x) => [x.what, x.usd]);
  assert.deepEqual(extras({ length: 10, width: 10, height: 10, weight: 71 / 0.45359237 }), [["overweight", 126]]);
  assert.deepEqual(extras({ length: 40, width: 10, height: 10, weight: 5 }), [["oversize", 23]], "101.6 cm long");
  assert.deepEqual(extras({ length: 33, width: 32, height: 4, weight: 5 }), [["oversize", 23]], "a second side of 81.3 cm");
  assert.deepEqual(extras({ length: 20, width: 16, height: 10, weight: 25 / 0.45359237 }), [["handling", 23]], "25 kg on the scale");
  assert.equal(dhlEstimate({ length: 40, width: 10, height: 10, weight: 5 }, 3).total, Math.round((dhlPrice(3, 13) + 23) * 100) / 100);
  // Its zones (page 23): Miami 2; the rest of the US and Puerto Rico 3; the other territories and abroad: none.
  const at = (ship_city, ship_state, ship_country = "United States") => dhlZone({ ship_city, ship_state, ship_country });
  assert.deepEqual([at("Miami", "FL"), at(" miami ", "Florida", "USA"), at("Miami Beach", "FL"), at("Austin", "TX"), at("San Juan", "PR"), at("Charlotte Amalie", "VI"), at("Hagatna", "GU"), at("Toronto", "ON", "Canada"), dhlZone({ ship_city: "Miami", ship_state: "FL" })],
    [2, 2, 3, 3, 3, null, null, null, 2]);
  // The remote-area charge it leaves out: $0.70 a kilo, at least $39.
  assert.deepEqual([dhlAreaCharge(8), dhlAreaCharge(100)], [39, 70]);
  // Never an estimate for something that isn't a box, or an address outside the zones.
  for (const [p, z] of [[null, 3], [{}, 3], [{ length: 10, width: 8, height: 4, weight: 0 }, 3], [PRESETS[0], 7], [PRESETS[0], null]]) assert.equal(dhlEstimate(p, z), null);
});

test("From Costa Rica: a real quote (DHL or FedEx, in dollars), the figure that counts, and when an order has gone out", async () => {
  const { crQuoteOf, crFigure, crLower, crGoneOut, crSoFar } = await rules();
  assert.deepEqual(crQuoteOf("dhl", "$98"), { quote: { carrier: "dhl", amount: 98 } });
  assert.deepEqual(crQuoteOf("fedex", "1,120.5"), { quote: { carrier: "fedex", amount: 1120.5 } });
  assert.deepEqual(crQuoteOf("", "  "), { quote: null }, "an empty box: no quote");
  assert.deepEqual(crQuoteOf("", "98"), { problem: "Choose DHL or FedEx." });
  assert.deepEqual(crQuoteOf("ups", "98"), { problem: "Choose DHL or FedEx." });
  assert.deepEqual(crQuoteOf("dhl", "ninety"), { problem: "Type the cost in dollars, like 24.10." });
  assert.match(crQuoteOf("dhl", "5001").problem, /more than \$5,000\. Type what this one quote is\./);
  const est = { economy: 104.5, priority: 124.5 }, dhl = { total: 169 };
  assert.deepEqual(crFigure({ estimate: est, dhl, quote: null }, "fedex"), { amount: 104.5, from: "estimate" });
  assert.deepEqual(crFigure({ estimate: est, dhl, quote: null }, "dhl"), { amount: 169, from: "estimate" });
  // A real quote counts for its own carrier; the other carrier's estimate stays as it is.
  const quoted = { estimate: est, dhl, quote: { carrier: "dhl", amount: 88 } };
  assert.deepEqual([crFigure(quoted, "dhl"), crFigure(quoted, "fedex")], [{ amount: 88, from: "quote" }, { amount: 104.5, from: "estimate" }]);
  assert.equal(crFigure({ estimate: null, dhl: null, quote: null }, "fedex"), null);
  assert.equal(crFigure({ estimate: est, dhl, quote: null }, "ups"), null);
  // The lower one, marked quietly; none when there is only one, or they are the same.
  assert.deepEqual([crLower({ estimate: est, dhl }), crLower(quoted), crLower({ estimate: est, dhl: null }), crLower({ estimate: { economy: 169 }, dhl })], ["fedex", "dhl", null, null]);
  assert.deepEqual([
    order(1, "shipped"), order(2, "delivered"), order(3, "paid", { tracking_carrier: "ups", tracking_number: "1Z999AA10123456784" }),
    order(4, "paid"), order(5, "delivered", { tracking_carrier: "pickup" }), order(6, "pending"),
  ].map((o) => crGoneOut(o)), [true, true, true, false, false, false]);
  assert.equal(crGoneOut(order(4, "paid"), true), true, "a label bought here");
  // "Shipping so far": THE SAME orders three ways (a US cost, and a figure from each carrier), each by the figure that
  // counts. Order 5 has no DHL figure, so it is left out of all three, never out of one only.
  const orders = [order(1, "delivered", { amount: 900 }), order(2, "shipped", { amount: 400 }), order(3, "shipped"), order(4, "paid"), order(5, "shipped")];
  const costs = { 1: { amount: 24.1, source: "label" }, 2: { amount: 18.7, source: "hand" }, 5: { amount: 30, source: "hand" } };
  const crs = { 1: { estimate: est, dhl }, 2: { estimate: est, dhl, quote: { carrier: "dhl", amount: 60 } }, 3: { estimate: est, dhl }, 4: { estimate: est, dhl }, 5: { estimate: est, dhl: null } };
  const c = crSoFar(orders, costs, crs);
  const r3 = (x) => Math.round(x * 1000) / 1000;
  assert.deepEqual({ ...c, fedex: { ...c.fedex, times: r3(c.fedex.times) }, dhl: { ...c.dhl, times: r3(c.dhl.times) } }, {
    orders: 2,
    us: { total: 42.8, average: 21.4 },
    fedex: { total: 209, average: 104.5, times: 4.883, quotes: 0 },
    dhl: { total: 229, average: 114.5, times: 5.35, quotes: 1 },
  });
  const none = { total: 0, average: null, times: null, quotes: 0 };
  assert.deepEqual(crSoFar([], {}, {}), { orders: 0, us: { total: 0, average: null }, fedex: none, dhl: none });
});

const crOrders = () => [
  { id: 71, status: "shipped", item_title: "Portrait I", amount: 1200, ...TO, tracking_carrier: "ups", tracking_number: "1Z999AA10123456771", tracking_url: null },
  { id: 72, status: "paid", item_title: "Print of the Sea", amount: 90, ...TO, ...NO_TRACK },
  { id: 73, status: "delivered", item_title: "Portrait III", amount: 500, ...TO, tracking_carrier: "pickup", tracking_number: null, tracking_url: null },
  { id: 74, status: "pending", item_title: "Portrait IV", amount: 900, ...TO, ...NO_TRACK },
  { id: 75, status: "paid", item_title: "Portrait V", amount: 700, ...TO, ...NO_TRACK },
  { id: 76, status: "shipped", item_title: "Portrait VI", amount: 650, ...TO, ship_state: "PR", tracking_carrier: "usps", tracking_number: "9400100000000000000076", tracking_url: null },
];
const crShop = (files = {}) => {
  const db = fakeShop(crOrders(), files);
  db.tables.Artworks.push({ title: "Print of the Sea", category: "Prints" });
  return db;
};
const NOW = Date.parse("2026-12-14T18:00:00Z");

test("From Costa Rica, the list: ONE request; each order's box and estimate; an order gone out is kept then, one that hasn't follows the list", async () => {
  const s = await ship();
  const db = crShop({
    // A label bought before the box was kept on it: its box is read from the prices it was bought from.
    "ship-labels/75.json": JSON.stringify({ state: "bought", orderId: "75", carrier: "usps", amount: 31.2, rate: "rate-usps-75", boughtAt: "2026-12-12T10:00:00.000Z" }),
    "ship-quotes/75.json": JSON.stringify({ at: "2026-12-12T09:58:00.000Z", parcel: { length: 16, width: 13, height: 4, weight: 6 }, rates: { "rate-usps-75": { id: "rate-usps-75" } } }),
  });
  const { cr } = await s.shipCr(db, { ids: [71, 72, 73, 74, 75, 76, "71"] }, { now: NOW });
  assert.deepEqual(Object.keys(cr).sort(), ["71", "72", "74", "75", "76"], "a pickup has no shipping to price");
  const pick = (id) => [cr[id].box.key, cr[id].box.from, cr[id].estimate?.economy ?? null, cr[id].estimate?.priority ?? null, cr[id].dhl?.total ?? null, cr[id].kept?.when ?? null];
  assert.deepEqual(pick(71), ["medium", "piece", 185, 217.9, 274.5, "shipped"], "an original: the Medium box; shipped, so kept now");
  assert.deepEqual(pick(72), ["tube", "piece", 104.5, 124.5, 136, null], "a print: the tube; not gone out, so not kept");
  assert.deepEqual(pick(74), ["medium", "piece", 185, 217.9, 274.5, null]);
  assert.deepEqual(pick(75), ["label", "label", 119.2, 142.5, 165.4, "shipped"], "the label's own box; a label bought, so kept");
  assert.deepEqual(pick(76), ["medium", "piece", null, null, 363.6, "shipped"], "Puerto Rico: another FedEx zone, so no FedEx estimate; DHL's zone 3");
  assert.deepEqual([cr[71].dhl.zone, cr[76].dhl.zone], [2, 3], "Miami is DHL's zone 2");
  assert.deepEqual(cr[75].labelBox, { key: "label", name: "The label's box", length: 16, width: 13, height: 4, weight: 6, from: "label" });
  assert.equal(cr[71].estimate.list, "fedex-cr-2026-01-05");
  assert.equal(cr[71].kept.at, "2026-12-14T18:00:00.000Z");
  // Kept in its own note, only for the orders that went out.
  assert.deepEqual(Object.keys(db.files).filter((f) => f.startsWith("ship-cr/")).sort(), ["ship-cr/71.json", "ship-cr/75.json", "ship-cr/76.json"]);
  assert.deepEqual(JSON.parse(db.files["ship-cr/71.json"]), { orderId: "71", box: { key: "medium", name: "Medium", length: 24, width: 20, height: 5, weight: 12, from: "piece" },
    estimate: { list: "fedex-cr-2026-01-05", effective: "2026-01-05", actualKg: 5.443, dimKg: 7.866, billedKg: 8, economy: 185, priority: 217.9 },
    dhl: { list: "dhl-cr-2026", zone: 2, actualKg: 5.443, dimKg: 7.866, billedKg: 8, worldwide: 274.5, extras: [], total: 274.5 },
    quote: null, keptAt: "2026-12-14T18:00:00.000Z", keptWhen: "shipped" });
  // One request: Orders read in one query, each folder listed once.
  assert.deepEqual(db.calls.filter(([k, t]) => k === "in" && t === "Orders"), [["in", "Orders", 6]]);
  assert.deepEqual(db.calls.filter(([k]) => k === "list").map(([, d]) => d).sort(), ["ship-cr", "ship-labels"]);
  // Read again: the kept ones are only read now, never written again.
  db.calls.length = 0;
  await s.shipCr(db, { ids: [71, 72, 75] }, { now: NOW + 86400000 });
  assert.deepEqual(db.calls.filter(([k]) => k === "upload"), []);
  for (const ids of [undefined, "1,2", Array(5001).fill(1), ["../x"]]) await refused(s.shipCr(db, { ids }), 400, /Which order/);
  assert.deepEqual(await s.shipCr(db, { ids: [] }), { cr: {} });
});

test("From Costa Rica, the freeze: a newer price list moves an order not gone out, and NEVER one already kept", async () => {
  const s = await ship();
  const { CR_RATES, DHL_CR_RATES } = await crRates();
  const db = crShop();
  const first = (await s.shipCr(db, { ids: [71, 74] }, { now: NOW })).cr;
  assert.deepEqual([first[71].estimate.economy, first[74].estimate.economy, first[71].dhl.total, first[74].dhl.total, !!first[71].kept, !!first[74].kept], [185, 185, 274.5, 274.5, true, false]);
  const kept = db.files["ship-cr/71.json"];
  // New lists arrive (here: each carrier's 8 kg price raised in place, then put back).
  const was = CR_RATES.services.economy.upTo[15], wasDhl = DHL_CR_RATES.zones[2].upTo[15];
  CR_RATES.services.economy.upTo[15] = 199.99;
  DHL_CR_RATES.zones[2].upTo[15] = 299.99;
  try {
    const after = (await s.shipCr(db, { ids: [71, 74] }, { now: NOW + 86400000 })).cr;
    assert.deepEqual([after[74].estimate.economy, after[74].dhl.total], [199.99, 299.99], "control: the order not gone out follows the new lists");
    assert.deepEqual([after[71].estimate.economy, after[71].dhl.total], [185, 274.5], "the kept order keeps its figures, FedEx's and DHL's");
    assert.equal(db.files["ship-cr/71.json"], kept, "its note, exactly as it was");
    // A quote saved on a kept order leaves its kept estimates alone, too.
    await s.shipCrSet(db, { orderId: 71, quote: { carrier: "dhl", amount: "96.40" } }, { now: NOW + 2 * 86400000 });
    const note = JSON.parse(db.files["ship-cr/71.json"]);
    assert.deepEqual([note.estimate.economy, note.dhl.total, note.keptAt, note.keptWhen, note.quote], [185, 274.5, "2026-12-14T18:00:00.000Z", "shipped", { carrier: "dhl", amount: 96.4, at: "2026-12-16T18:00:00.000Z" }]);
    // Only her choosing another box prices it again, by the lists in force that day.
    const moved = (await s.shipCrSet(db, { orderId: 71, box: "medium" }, { now: NOW + 3 * 86400000 })).cr;
    assert.deepEqual([moved.estimate.economy, moved.dhl.total, moved.kept, moved.quote.amount], [199.99, 299.99, { at: "2026-12-17T18:00:00.000Z", when: "saved" }, 96.4]);
  } finally {
    CR_RATES.services.economy.upTo[15] = was;
    DHL_CR_RATES.zones[2].upTo[15] = wasDhl;
  }
});

test("DHL from Costa Rica: an order kept before DHL's figure was added gets it ONCE, from its kept box, beside FedEx's untouched; never again", async () => {
  const s = await ship();
  const { DHL_CR_RATES } = await crRates();
  // Kept on Dec 10 in the Small box, by a FedEx figure that is not today's list (so a re-price would show).
  const old = { orderId: "71", box: { key: "small", name: "Small framed", length: 16, width: 13, height: 4, weight: 6, from: "chosen" },
    estimate: { list: "fedex-cr-2026-01-05", effective: "2026-01-05", actualKg: 2.722, dimKg: 2.727, billedKg: 3, economy: 111.11, priority: 133.33 },
    quote: { carrier: "fedex", amount: 99, at: "2026-12-10T15:00:00.000Z" }, keptAt: "2026-12-10T15:00:00.000Z", keptWhen: "saved" };
  const db = crShop({ "ship-cr/71.json": JSON.stringify(old) });
  const { cr } = await s.shipCr(db, { ids: [71] }, { now: NOW });
  const dhl = { list: "dhl-cr-2026", zone: 2, actualKg: 2.722, dimKg: 2.727, billedKg: 2.5, worldwide: 165.4, extras: [], total: 165.4 };
  assert.deepEqual(cr[71].dhl, dhl, "priced from its KEPT box (Small), not the piece's usual one (Medium)");
  assert.deepEqual([cr[71].estimate.economy, cr[71].quote.amount, cr[71].kept], [111.11, 99, { at: "2026-12-10T15:00:00.000Z", when: "saved" }], "FedEx's kept figure and her quote, as they were");
  assert.deepEqual(JSON.parse(db.files["ship-cr/71.json"]), { ...old, dhl }, "written beside FedEx's; everything else exactly as it was");
  assert.equal(db.calls.filter(([k]) => k === "upload").length, 1, "written once");
  // Read again, after a newer DHL list: only read, never written, never priced again.
  const wasDhl = DHL_CR_RATES.zones[2].upTo[4];
  DHL_CR_RATES.zones[2].upTo[4] = 999;
  try {
    db.calls.length = 0;
    const again = (await s.shipCr(db, { ids: [71, 72] }, { now: NOW + 86400000 })).cr;
    assert.equal(again[71].dhl.total, 165.4);
    assert.deepEqual(db.calls.filter(([k]) => k === "upload"), []);
    // Control: a box at the same weight, not kept, follows the newer list.
    assert.equal((await rules()).dhlEstimate(old.box, 2).total, 999);
  } finally {
    DHL_CR_RATES.zones[2].upTo[4] = wasDhl;
  }
});

test("From Costa Rica, saving: a box chosen, a DHL or FedEx quote typed, corrected, taken off; refused with nothing kept", async () => {
  const s = await ship();
  const db = crShop();
  // A pending order: saving keeps it (the estimate with its usual box), and the quote counts.
  const a = (await s.shipCrSet(db, { orderId: 74, quote: { carrier: "fedex", amount: "142.10" } }, { now: NOW })).cr;
  assert.deepEqual([a.box.key, a.estimate.economy, a.dhl.total, a.quote, a.kept], ["medium", 185, 274.5, { carrier: "fedex", amount: 142.1, at: "2026-12-14T18:00:00.000Z" }, { at: "2026-12-14T18:00:00.000Z", when: "saved" }]);
  const b = (await s.shipCrSet(db, { orderId: 74, box: "large", quote: { carrier: "dhl", amount: "$120" } }, { now: NOW })).cr;
  assert.deepEqual([b.box, b.estimate.billedKg, b.estimate.economy, b.dhl.billedKg, b.dhl.total, b.quote.carrier, b.quote.amount], [{ key: "large", name: "Large", length: 36, width: 30, height: 6, weight: 25, from: "chosen" }, 22, 248.6, 21, 480.1, "dhl", 120]);
  const c = (await s.shipCrSet(db, { orderId: 74, quote: null }, { now: NOW })).cr;
  assert.deepEqual([c.quote, c.box.key, c.estimate.economy, c.dhl.total], [null, "large", 248.6, 480.1], "the quote taken off; the box and its estimates stay");
  const d = (await s.shipCrSet(db, { orderId: 74, quote: { carrier: "", amount: "" } }, { now: NOW })).cr;
  assert.equal(d.quote, null, "an empty amount: no quote");
  // Refused, and nothing changed.
  const before = structuredClone(db.files);
  await refused(s.shipCrSet(db, { orderId: 74 }), 400, /Choose a box or type a quote/);
  await refused(s.shipCrSet(db, { orderId: 74, quote: { carrier: "ups", amount: "50" } }), 400, /Choose DHL or FedEx/);
  await refused(s.shipCrSet(db, { orderId: 74, quote: { carrier: "dhl", amount: "fifty" } }), 400, /in dollars/);
  await refused(s.shipCrSet(db, { orderId: 74, quote: "50" }), 400, /in dollars/);
  await refused(s.shipCrSet(db, { orderId: 74, box: "crate" }), 400, /Which box/);
  await refused(s.shipCrSet(db, { orderId: 74, box: "label" }), 409, /no label bought here/);
  await refused(s.shipCrSet(db, { orderId: 73, box: "mini" }), 409, /picked up or delivered by hand/);
  await refused(s.shipCrSet(db, { orderId: 99, box: "mini" }), 404, /isn't there/);
  await refused(s.shipCrSet(db, { orderId: "74;drop", box: "mini" }), 400, /Which order/);
  assert.deepEqual(db.files, before);
});

test("From Costa Rica: a label bought here keeps its box, so the estimate is for the box it really went in", async () => {
  const s = await ship();
  const db = fakeShop(), shippo = fakeShippo();
  const seen = await s.shipRates(db, { orderId: 61, parcel: { length: 30, width: 24, height: 4, weight: 9 } }, { shippo });
  await s.shipBuy(db, { orderId: 61, rateId: seen.rates[0].id }, { shippo });
  assert.deepEqual(JSON.parse(db.files["ship-labels/61.json"]).parcel, { length: 30, width: 24, height: 4, weight: 9 });
  db.files["ship-quotes/61.json"] = "{}"; // the prices asked again later: the label still knows its box
  const { cr } = await s.shipCr(db, { ids: [61] }, { now: NOW });
  // 30 x 24 x 4 in is 47,194 cm3, / 5000 = 9.44 kg by size -> 10 kg (9 lb is 4.1 kg on the scale).
  assert.deepEqual([cr[61].box.key, cr[61].box.length, cr[61].estimate.billedKg, cr[61].kept.when], ["label", 30, 10, "shipped"]);
});

test("Admin -> Orders: each order's From Costa Rica line, one request, and the same orders in Shipping so far", async () => {
  const asked = [];
  const est = (economy, priority, billedKg = 8) => ({ list: "fedex-cr-2026-01-05", effective: "2026-01-05", actualKg: 5.443, dimKg: 7.866, billedKg, economy, priority });
  const dhl = (total, billedKg = 8, zone = 2) => ({ list: "dhl-cr-2026", zone, actualKg: 5.443, dimKg: 7.866, billedKg, worldwide: total, extras: [], total });
  const box = { key: "medium", name: "Medium", length: 24, width: 20, height: 5, weight: 12, from: "piece" };
  const adminAction = async (kind, payload = {}) => {
    asked.push([kind, payload]);
    if (kind === "ship-costs") return { costs: { 501: { amount: 24.1, source: "label", carrier: "USPS" }, 502: { amount: 18.7, source: "hand" } } };
    if (kind === "ship-cr") return { cr: {
      501: { box, estimate: est(185, 217.9), dhl: dhl(274.5), quote: null, kept: { at: "2026-12-10T15:00:00.000Z", when: "shipped" }, labelBox: null },
      502: { box, estimate: est(185, 217.9), dhl: dhl(274.5), quote: { carrier: "dhl", amount: 96.4, at: "2026-12-11T15:00:00.000Z" }, kept: { at: "2026-12-11T15:00:00.000Z", when: "saved" }, labelBox: null },
      503: { box, estimate: est(185, 217.9), dhl: dhl(274.5), quote: null, kept: null, labelBox: null },
      504: { box, estimate: null, dhl: dhl(363.6, 8, 3), quote: null, kept: null, labelBox: null },
      506: { box: { ...box, key: "tube", name: "Print tube", length: 26, width: 4, height: 4, weight: 2 }, estimate: est(104.5, 124.5, 2), dhl: dhl(136, 1.5), quote: null, kept: null, labelBox: null },
    } };
    return { coupons: {} };
  };
  const { screen } = await ordersTab({ Orders: shopOrders(), Clients: [] }, { adminAction });
  await settle();
  assert.deepEqual(asked.filter(([k]) => k === "ship-cr").map(([, p]) => p), [{ ids: ["501", "502", "503", "504", "506"] }], "one request: every order but the pickup");
  // Never in the row: in each order's Details, said plainly, the surcharges and the lock-in said there only.
  for (const id of [501, 502, 503, 504, 505, 506]) assert.doesNotMatch(screen.text(rowOf(screen, id)), /Costa Rica|Economy|estimate|surcharge|Kept|Box & quote/, `order ${id}: the row stays clean`);
  const cr = (id) => { openDetails(screen, id); const words = said(screen, sectionOf(screen, "From Costa Rica")); closeDialog(screen); return words; };
  // FedEx and DHL together, one line each, the lower one marked quietly (each "?": its own test below).
  const LEDE = "From Costa Rica For comparison only: what this piece would cost to send from Costa Rica. Not the price of a label here.";
  assert.equal(cr(501), `${LEDE} $185.00 FedEx Economy Lower $274.50 DHL Express Worldwide Locked in since Dec 10 Box & quote`);
  assert.equal(cr(502), `${LEDE} $185.00 FedEx Economy $96.40 DHL quote Lower Locked in since Dec 11 Edit quote`, "a DHL quote is DHL's figure; FedEx's estimate stays");
  assert.equal(cr(503), `${LEDE} $185.00 FedEx Economy Lower $274.50 DHL Express Worldwide Locks in when it ships; until then it follows each carrier's prices Box & quote`);
  assert.equal(cr(504), `${LEDE} No FedEx estimate for this address $363.60 DHL Express Worldwide Locks in when it ships; until then it follows each carrier's prices Box & quote`);
  assert.match(cr(506), /\$104\.50 FedEx Economy Lower \$136\.00 DHL Express Worldwide/, "a pending order too: what it would cost");
  assert.equal(cr(505), "", "a pickup: nothing");
  // Shipping so far: the same two orders with a US cost ($42.80), three ways side by side: FedEx $185.00 + $185.00;
  // DHL $274.50 + the $96.40 quote.
  const [band] = screen.find((n) => n.type === "section" && n.props["aria-label"] === "Shipping so far");
  const [cmp] = screen.find((n) => n.props.className === "ship-sofar-cr", band);
  assert.equal(screen.text(cmp), "For comparison only: the same 2 orders from Costa Rica From the US $42.80 $21.40 an orderFedEx from Costa Rica $370.00 $185.00 an orderabout 8.6 times the US costDHL from Costa Rica $370.90 $185.45 an orderabout 8.7 times the US cost Estimates by each carrier's 2026 price list, before fuel and area charges; DHL 1 of 2 by a real quote.");
  assert.deepEqual(screen.find((n) => n.props.className === "ship-sofar-cr-fig", cmp).map((n) => n.props["data-carrier"]), ["us", "fedex", "dhl"]);
  screen.close();
  // Not read: said calmly in the band, and no line shown as if there were none.
  const failing = await ordersTab({ Orders: shopOrders(), Clients: [] }, { adminAction: async (kind) => { if (kind === "ship-cr") throw new Error("Server error"); return kind === "ship-costs" ? { costs: { 501: { amount: 24.1, source: "label" } } } : { coupons: {} }; } });
  await settle();
  assert.match(failing.screen.text(), /The Costa Rica figures couldn't be read just now\./);
  assert.doesNotMatch(failing.screen.text(), /From Costa Rica/);
  failing.screen.close();
});

test("Admin -> Orders: the From Costa Rica panel: the box choice opens, a quote needs DHL or FedEx (said in the page), then saves; the rule that keeps it is on screen", async () => {
  const sets = [];
  const box = { key: "medium", name: "Medium", length: 24, width: 20, height: 5, weight: 12, from: "piece" };
  const { crEstimate, dhlEstimate } = await rules();
  const kept = { 503: { box, estimate: crEstimate(box), dhl: dhlEstimate(box, 2), quote: null, kept: null, labelBox: null } };
  const adminAction = async (kind, payload = {}) => {
    if (kind === "ship-costs") return { costs: {} };
    if (kind === "ship-cr") return { cr: structuredClone(kept) };
    if (kind === "ship-cr-set") {
      sets.push(payload);
      const chosen = payload.box ? { key: "mini", name: "Mini", length: 10, width: 8, height: 4, weight: 2, from: "chosen" } : kept[503].box;
      kept[503] = { box: chosen, estimate: crEstimate(chosen), dhl: dhlEstimate(chosen, 2), quote: payload.quote ? { ...payload.quote, at: "2026-12-14T18:00:00.000Z" } : null, kept: { at: "2026-12-14T18:00:00.000Z", when: "saved" }, labelBox: null };
      return { cr: kept[503] };
    }
    return { coupons: {} };
  };
  const { screen } = await ordersTab({ Orders: shopOrders(), Clients: [] }, { adminAction });
  await settle();
  openDetails(screen, 503);
  screen.press("Box & quote");
  const panel = () => screen.find((n) => n.props.className === "cr-panel")[0];
  assert.ok(panel(), "the panel opens in the order's window");
  assert.equal(screen.find((n) => n.props.className === "cr-panel", sectionOf(screen, "From Costa Rica")).length, 1, "...in its From Costa Rica section");
  assert.match(screen.text(panel()), /From Costa Rica What this piece would cost to send from Costa Rica to the collector\. Only you see this\./);
  assert.match(screen.text(panel()), /Medium 24 × 20 × 5 in, 12 lb the usual box for this piece Change box/);
  assert.match(screen.text(panel()), /FedEx International Economy \$185\.00 ?FedEx International Priority \$217\.90 ?DHL Express Worldwide \$274\.50/);
  assert.match(screen.text(panel()), /FedEx: billed at 8 kg ?: the greater of 5\.4 kg on the scale and 7\.9 kg by its size, rounded up as FedEx does\. From FedEx's 2026 Costa Rica price list ?, in force from Jan 5, 2026 ?\. An estimate, before FedEx's weekly fuel charge and an area charge of up to \$45 ?\./);
  assert.match(screen.text(panel()), /DHL: billed at 8 kg ?: the same greater weight, to the nearest half kilo, as DHL's list says\. To Miami ?, DHL's zone 2 ?\. From DHL's 2026 Costa Rica price list ?\. An estimate, before DHL's monthly fuel charge and, for a remote address, an area charge of at least \$39 ?\./);
  assert.deepEqual(screen.find((n) => n.type === "a", panel()).map((a) => a.props.href), ["https://www.fedex.com/content/dam/fedex/international/rates/fedex-rates-all-es-cr-2026.pdf", DHL_SOURCE]);
  assert.match(screen.text(panel()), /Until this order goes out, its estimates follow FedEx's and DHL's current price lists\. They are kept with the order when it ships, or as soon as you save here\./);
  // The box choice, open: the five boxes, each with what it comes to.
  screen.press("Change box");
  const boxes = screen.find((n) => n.props.role === "radio" && n.props["data-box"]);
  assert.deepEqual(boxes.map((n) => screen.text(n)), [
    "Mini10 × 8 × 4 in, 2 lbFedEx $104.50 · DHL $121.30", "Small framed16 × 13 × 4 in, 6 lbFedEx $119.20 · DHL $165.40",
    "Medium24 × 20 × 5 in, 12 lbFedEx $185.00 · DHL $274.50", "Large36 × 30 × 6 in, 25 lbFedEx $248.60 · DHL $480.10",
    "Print tube26 × 4 × 4 in, 2 lbFedEx $104.50 · DHL $136.00"]);
  assert.deepEqual(boxes.map((n) => n.props["aria-checked"]), [false, false, true, false, false]);
  boxes[0].props.onClick();
  assert.match(screen.text(panel()), /FedEx International Economy \$104\.50 ?FedEx International Priority \$124\.50 ?DHL Express Worldwide \$121\.30/, "the estimates for the box picked");
  // A quote with no carrier: said in the page, nothing sent.
  const input = () => screen.find((n) => n.type === "input" && /cr-quote-input/.test(n.props.className))[0];
  screen.type(input(), "96.4");
  screen.press("Save");
  await settle();
  assert.deepEqual([screen.alerts(), sets], [["⚠ Choose DHL or FedEx."], []]);
  screen.press("DHL");
  screen.press("Save");
  await settle();
  assert.deepEqual(sets, [{ orderId: 503, box: "mini", quote: { carrier: "dhl", amount: 96.4 } }]);
  assert.equal(panel(), undefined, "the panel closes");
  assert.equal(said(screen, sectionOf(screen, "From Costa Rica")), "From Costa Rica For comparison only: what this piece would cost to send from Costa Rica. Not the price of a label here. $104.50 FedEx Economy $96.40 DHL quote Lower Locked in since Dec 14 Edit quote");
  // Opened again: kept, said so; the quote can be taken off.
  screen.press("Edit quote");
  assert.match(screen.text(panel()), /Kept with this order since Dec 14, 2026\. A newer FedEx or DHL price list never changes it; only choosing another box prices it again\./);
  assert.equal(input().props.value, "96.40");
  screen.press("Remove quote");
  await settle();
  assert.deepEqual(sets.at(-1), { orderId: 503, quote: null });
  assert.match(said(screen, sectionOf(screen, "From Costa Rica")), /From Costa Rica For comparison only: what this piece would cost to send from Costa Rica\. Not the price of a label here\. \$104\.50 FedEx Economy Lower \$121\.30 DHL Express Worldwide/);
  screen.close();
});

test("Admin -> Orders: each carrier's \"?\" says how much, what, why and up to how much: the box, the billed weight, what it leaves out", async () => {
  const shipCost = await rules();
  const { CrLine } = await part("src/admin/ShipCost.jsx", { "../lib/adminDb": { adminAction: async () => ({}) }, "../lib/shipCost": shipCost, "../lib/shipLabel": await load("src/lib/shipLabel.js"), "./InfoTip": await part("src/admin/InfoTip.jsx") });
  const { PRESETS } = await load("src/lib/shipLabel.js");
  const medium = { ...PRESETS.find((p) => p.key === "medium"), from: "piece" };
  const tips = (cr) => {
    const s = draw(CrLine, { cr, open: false, onOpen() {} });
    for (const q of s.find((n) => n.type === "button" && /info-q/.test(n.props.className || ""))) q.props.onClick({ stopPropagation() {} });
    const said = s.find((n) => n.props.role === "note").map((n) => s.text(n));
    s.close();
    return said;
  };
  const cr = { box: medium, estimate: shipCost.crEstimate(medium), dhl: shipCost.dhlEstimate(medium, 2), quote: null, kept: null };
  assert.deepEqual(tips(cr), [
    "FedEx's estimate: International Economy from Costa Rica, $185.00 (International Priority, faster: $217.90), by its 2026 Costa Rica price list, for the Medium box (24 × 20 × 5 in, 12 lb), billed at 8 kg. Not included: FedEx's fuel charge, set each week (its list prints no figure), and, for some US addresses, an area charge of $4 to $45. For knowing only: no collector or checkout ever sees it.",
    "DHL's estimate: Express Worldwide from Costa Rica to Miami (DHL's zone 2), $274.50, by its 2026 Costa Rica price list, for the Medium box (24 × 20 × 5 in, 12 lb), billed at 8 kg. DHL has no slower, cheaper service from Costa Rica. Not included: DHL's fuel charge, set each month (its list prints no figure); for a remote address, an area charge of $39.00 ($0.70 a kilo, at least $39); and taxes. For knowing only: no collector or checkout ever sees it.",
  ]);
  // A real DHL quote: said first, the estimate after it; FedEx's "?" unchanged.
  const quoted = tips({ ...cr, quote: { carrier: "dhl", amount: 96.4, at: "2026-12-14T18:00:00.000Z" } });
  assert.match(quoted[1], /^Your real DHL quote, \$96\.40, counts in place of DHL's estimate\. DHL's estimate: Express Worldwide/);
  assert.match(quoted[0], /^FedEx's estimate: International Economy/);
  // A box DHL charges for (112 cm long: 14.5 kg by size, $455.70 + $23), and a tube (round ones cost $23 more): both said, with the figure.
  const long = { key: "chosen", name: "Long", length: 44, width: 10, height: 10, weight: 8, from: "chosen" };
  assert.match(tips({ box: long, estimate: null, dhl: shipCost.dhlEstimate(long, 3), quote: null })[0], /DHL's zone 3\), \$478\.70, .* billed at 14\.5 kg, with DHL's \$23 charge for a side over 100 cm, or a second side over 80 cm\./);
  const tube = { ...PRESETS.find((p) => p.key === "tube"), from: "piece" };
  assert.match(tips({ box: tube, estimate: shipCost.crEstimate(tube), dhl: shipCost.dhlEstimate(tube, 3), quote: null })[1], /\$195\.50, .* billed at 1\.5 kg\. .* and taxes\. If the tube is round, DHL adds \$23 for handling it by hand\./);
});

test("From Costa Rica: hidden from collectors, like the rest: only Admin's files name it, and a collector's answers never carry it", async () => {
  const all = [...walk("api"), ...walk("src"), "index.html"];
  const code = (f) => read(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const naming = all.filter((f) => /ship-cr\b|shipCrs?\b|CR_DIR|crFile|crEstimate|crFigure|crLower|crSoFar|CrLine|CrPanel|CR_RATES|dhlEstimate|dhlZone|DHL_CR_RATES|From Costa Rica|Costa Rica/.test(code(f))).sort();
  // pasteContact.js: the country's NAME, so a pasted Costa Rica address is read as one (New Order, Admin only); no figure.
  assert.deepEqual(naming, ["api/_lib/erasePerson.js", "api/_lib/shipping.js", "api/admin.js", "src/admin/OrdersTab.jsx", "src/admin/ShipCost.jsx", "src/lib/crShipRates.js", "src/lib/pasteContact.js", "src/lib/shipCost.js"]);
  assert.doesNotMatch(code("src/lib/pasteContact.js"), /economy|priority|estimate|fedex|dhl|crShipRates|shipCost/i, "the paste parser holds no price");
  // ...and only Admin loads it (api/_lib/telegram.js: the shop's Telegram bot, which answers only Admin's paired chats).
  // src/lib/aiReader.js: Admin's handwriting reader (2026-12-16), itself loaded only by Admin's screens (checked here too).
  assert.ok(all.filter((f) => /from "[./\w]*\/pasteContact(\.js)?"/.test(read(f))).every((f) => f.startsWith("src/admin/") || f === "api/_lib/telegram.js" || f === "src/lib/aiReader.js"), "...and only Admin loads it");
  // src/lib/readDetails.js (2026-12-17): the one way Admin's picture doors read, itself loaded only by Admin's screens.
  assert.ok(all.filter((f) => /from "[./\w]*\/aiReader(\.js)?"/.test(read(f))).every((f) => f.startsWith("src/admin/") || f === "api/admin.js" || f === "src/lib/readDetails.js"), "...and only Admin loads the handwriting reader");
  const readers = all.filter((f) => /from "[./\w]*\/readDetails(\.js)?"/.test(read(f)));
  assert.ok(readers.length >= 3 && readers.every((f) => f.startsWith("src/admin/")), `...and only Admin's screens load the way they read: ${readers}`);
  // Control: the scan sees the buyer's side.
  assert.ok(all.includes("api/catalog-feed.js") && all.includes("api/_lib/emails.js") && all.includes("src/pages/InvoicePage.jsx") && all.includes("src/pages/CartPage.jsx"));
  // A collector's invoice page and their signed-in orders, with a Costa Rica note kept for the order.
  const store = await load("api/_lib/storeOps.js");
  const token = "8f0c2a5e-1111-2222-3333-444455556602";
  const rows = [{ id: 602, invoice_token: token, client_email: "demo.collector@example.test", item_title: "Portrait I", amount: 1200, status: "shipped", ...TO, tracking_carrier: "ups", tracking_number: "1Z999AA10123456784", invoice_approved: true }];
  const db = fakeShop(rows, { "ship-cr/602.json": JSON.stringify({ orderId: "602", box: { key: "medium" }, estimate: { economy: 185.01, priority: 217.91 }, dhl: { list: "dhl-cr-2026", zone: 2, total: 274.51 }, quote: { carrier: "dhl", amount: 96.41 }, keptAt: "2026-12-14T17:00:00.000Z", keptWhen: "saved" }) });
  db.tables.Settings = [{ id: 1 }];
  const withEmail = db.from;
  db.from = (table) => { const q = withEmail(table); q.ilike = q.eq; q.order = () => q; q.in = () => q; return q; };
  db.auth = { getUser: async (t) => (t === "good-jwt" ? { data: { user: { email: "demo.collector@example.test", email_confirmed_at: "2026-01-01" } }, error: null } : { data: {}, error: { message: "bad" } }) };
  const invoice = await store.opInvoice(db, { token });
  const buyer = await store.opBuyer(db, { headers: { authorization: "Bearer good-jwt" } });
  assert.equal(invoice.order.id, 602, "control: the invoice was read");
  assert.deepEqual(buyer.orders.map((o) => o.id), [602], "control: their orders were read");
  for (const out of [invoice, buyer]) assert.doesNotMatch(JSON.stringify(out), /185\.01|217\.91|274\.51|96\.41|costa|dhl|estimate|worldwide/i);
  assert.deepEqual(db.calls, [], "they never even open the private notes");
});
