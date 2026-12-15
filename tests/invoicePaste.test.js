// Admin -> Orders -> Send Invoice, round B (2026-12-15), on the real screen. FAKE data only.
//  1. The PayPal tick shows only once the shop's PayPal is saved (Admin -> Settings -> PayPal), by the same rule the
//     Cart's checkout reads (src/lib/payWays.js hasPayPal). Without it the invoice page shows no PayPal at all, so a
//     tick would promise the collector a way to pay that never appears. Zelle, Venmo and Cash App are unchanged.
//  2. A pasted block that holds an address keeps it (Andy's live test, 2026-12-14: it said "check by hand" and kept
//     nothing): the Shipping Address boxes open, filled in, editable, with New Order's State picker, and Send Invoice
//     saves the address on the new collector and on the order, as Save Order does. No address pasted: nothing changes.
// Each test but the controls fails on 9f7a494. Run: node --test tests/invoicePaste.test.js
import { test } from "node:test";
import assert from "node:assert/strict";
import { load, quiet, read, settle } from "./parts/screen.js";
import { DATA, ordersTab } from "./parts/adminScreens.js";

const SAMPLE = "Jane Smith\njane@example.com\n(305) 555-0100\n1 Palm Way Apt 2\nMiami, FL 33101\nUSA\nloves the minis";
const NO_ADDRESS = "Jane Smith\njane@example.com\n(305) 555-0100";
const withPayPal = (paypalHandle) => ({ ...DATA, settings: { paypalHandle } });
const box = (screen, placeholder) => screen.find((n) => n.type === "input" && n.props.placeholder === placeholder)[0];
const marked = (screen) => screen.find((n) => typeof n.props.className === "string" && n.props.className.split(" ").includes("is-guessed")).length;
const tickFor = (screen, word) => {
  const [label] = screen.find((n) => n.type === "label" && screen.text(n).includes(word));
  return label ? screen.find((n) => n.type === "input" && n.props.type === "checkbox", label)[0] : undefined;
};

// Send Invoice open, a new client picked: its paste box, ready.
async function invoiceForNew(tables = { Orders: [], Clients: [] }, opts = {}) {
  const t = await ordersTab(tables, opts);
  await t.screen.press("✉ Send Invoice"); await settle();
  const [sel] = t.screen.find((n) => n.type === "select" && t.screen.find((o) => o.type === "option" && o.props.value === "__new__", n).length > 0);
  sel.props.onChange({ target: { value: "__new__" } }); await settle();
  const paste = async (text) => {
    const [b] = t.screen.find((n) => n.type === "textarea" && n.props.className === "paste-fill-box");
    assert.ok(b, "the paste box sits at the top of a new client");
    b.props.onPaste({ clipboardData: { getData: () => text }, preventDefault() {} }); await settle();
  };
  const piece = (title = "Test Piece", amount = "350") => {
    t.screen.type(box(t.screen, "Or type a custom item title"), title);
    t.screen.type(t.screen.find((n) => n.type === "input" && n.props.type === "number")[0], amount);
  };
  const send = async () => { await quiet(async () => { await t.screen.press("Send Invoice →"); await settle(); }); };
  return { ...t, paste, piece, send };
}

// ── 1. PayPal: only once it is saved ─────────────────────────────────────────────────────────────────────────

test("the shared rule: PayPal is saved only with a name; the Cart's checkout reads the same rule", async () => {
  const { hasPayPal, cartWays } = await load("src/lib/payWays.js");
  for (const none of [undefined, null, {}, { paypalHandle: "" }, { paypalHandle: "   " }, { paypalHandle: 42 }]) {
    assert.equal(hasPayPal(none), false, JSON.stringify(none));
    assert.equal(cartWays(none).paypal, false, `checkout: ${JSON.stringify(none)}`);
  }
  assert.equal(hasPayPal({ paypalHandle: "@TestShopPP" }), true);
  assert.equal(cartWays({ paypalHandle: "@TestShopPP" }).paypal, true, "control: saved, offered at checkout");
  assert.equal(cartWays({ paypalHandle: "@TestShopPP", payOff: ["paypal"] }).paypal, false, "control: the checkout's own switch still counts there");
  assert.match(read("src/lib/payWays.js"), /paypal: !off\.includes\("paypal"\) && hasPayPal\(settings\)/, "the checkout reads the one rule");
});

test("Send Invoice: no PayPal saved, no PayPal tick (a quiet line says where it is set); Zelle, Venmo and Cash App unchanged", async () => {
  for (const data of [DATA, withPayPal(""), withPayPal("   ")]) {
    const { screen } = await invoiceForNew({ Orders: [], Clients: [] }, { data });
    assert.equal(tickFor(screen, "PayPal"), undefined, `no PayPal tick: ${JSON.stringify(data.settings)}`);
    assert.match(screen.text(), /PayPal shows here once it is saved in Settings → PayPal\./);
    for (const way of ["Zelle", "Venmo", "Cash App", "Credit Card (Stripe)"]) assert.ok(tickFor(screen, way), `${way}: its tick, as before`);
    screen.close();
  }
});

test("control: the shop's PayPal saved, the PayPal tick shows, unticked, and no line about Settings", async () => {
  const { screen } = await invoiceForNew({ Orders: [], Clients: [] }, { data: withPayPal("@TestShopPP") });
  const pp = tickFor(screen, "PayPal");
  assert.ok(pp, "a PayPal tick");
  assert.equal(pp.props.checked, false);
  assert.doesNotMatch(screen.text(), /PayPal shows here once/);
});

test("Send Invoice: with no PayPal saved, an invoice never carries PayPal in its ways, even one ticked before it was taken off", async () => {
  const t = await invoiceForNew({ Orders: [], Clients: [] }, { data: withPayPal("@TestShopPP") });
  await t.paste(NO_ADDRESS);
  t.piece();
  tickFor(t.screen, "PayPal").props.onChange({ target: { checked: true } }); await settle();
  t.screen.give({ data: DATA }); await settle(); // PayPal taken off in Settings while the form is open
  assert.equal(tickFor(t.screen, "PayPal"), undefined);
  await t.send();
  assert.equal(t.db.rows.Orders.length, 1);
  assert.equal(t.db.rows.Orders[0].payment_methods, "zelle", "Zelle, as ticked; no PayPal");
});

// ── 2. A pasted address is kept ──────────────────────────────────────────────────────────────────────────────

test("a paste with an address opens the Shipping Address, filled in and marked softly; the State is New Order's picker", async () => {
  const { screen, paste, db } = await invoiceForNew();
  assert.equal(box(screen, "e.g. 123 Main St"), undefined, "no address boxes before a paste");
  await paste(SAMPLE);
  assert.equal(box(screen, "e.g. Jane").props.value, "Jane");
  assert.equal(box(screen, "e.g. jane@email.com").props.value, "jane@example.com");
  assert.equal(box(screen, "e.g. 123 Main St").props.value, "1 Palm Way Apt 2");
  assert.equal(box(screen, "e.g. Miami").props.value, "Miami");
  assert.equal(box(screen, "e.g. FL").props.value, "Florida", "the State box shows the name of the code it keeps");
  assert.equal(box(screen, "e.g. 33101").props.value, "33101");
  assert.equal(box(screen, "e.g. USA").props.value, "USA");
  assert.match(screen.text(), /Shipping Address/);
  assert.equal(marked(screen), 9, "every box the paste filled is marked, as its line says");
  assert.match(screen.text(), /Not placed, check by hand: loves the minis/, "only what is not an address is left to check by hand");
  assert.doesNotMatch(screen.text(), /check by hand:[^]*1 Palm Way/, "the street is no longer left to check by hand");
  screen.type(box(screen, "e.g. Miami"), "Coral Gables");
  assert.equal(marked(screen), 8, "the box just fixed is no longer marked");
  assert.equal(db.rows.Clients.length, 0, "nothing saved by the paste itself");
});

test("Send Invoice keeps the pasted address (as fixed) on the new collector and on the order, as Save Order does", async () => {
  const t = await invoiceForNew();
  await t.paste(SAMPLE);
  t.screen.type(box(t.screen, "e.g. 123 Main St"), "2 Palm Way");
  t.piece();
  await t.send();
  assert.deepEqual(t.screen.alerts(), []);
  const [c] = t.db.rows.Clients;
  assert.deepEqual([c.name, c.email, c.phone, c.address, c.city, c.state, c.zip, c.country],
    ["Jane Smith", "jane@example.com", "(305) 555-0100", "2 Palm Way", "Miami", "FL", "33101", "USA"]);
  const [o] = t.db.rows.Orders;
  assert.deepEqual([o.ship_name, o.ship_address, o.ship_city, o.ship_state, o.ship_zip, o.ship_country, o.ship_phone],
    ["Jane Smith", "2 Palm Way", "Miami", "FL", "33101", "USA", "(305) 555-0100"]);
  assert.equal(o.client_email, "jane@example.com");
  assert.equal(o.invoice_approved, false, "still an invoice, waiting for the collector");
  assert.equal(box(t.screen, "e.g. 123 Main St"), undefined, "the form closed and starts clean");
});

test("control: no address pasted, nothing changes: no address boxes, the collector saved with name, email and phone only, the order without a ship-to", async () => {
  const t = await invoiceForNew();
  await t.paste(NO_ADDRESS);
  assert.equal(box(t.screen, "e.g. 123 Main St"), undefined, "no Shipping Address");
  assert.doesNotMatch(t.screen.text(), /Shipping Address/);
  t.piece();
  await t.send();
  assert.deepEqual(t.db.rows.Clients.map(({ id, created_at, ...rest }) => rest), [{ name: "Jane Smith", email: "jane@example.com", phone: "(305) 555-0100" }]);
  const [o] = t.db.rows.Orders;
  assert.equal(o.ship_address, undefined, "no ship-to: the collector adds it on the invoice page, as before");
});

test("Clear takes the pasted address away with the rest, and closes the Shipping Address", async () => {
  const { screen, paste } = await invoiceForNew();
  await paste(SAMPLE);
  assert.ok(box(screen, "e.g. 123 Main St"));
  await screen.press("Clear"); await settle();
  assert.equal(box(screen, "e.g. Jane").props.value, "");
  assert.equal(box(screen, "e.g. 123 Main St"), undefined);
  assert.equal(marked(screen), 0);
});

test("control: a collector picked from the list is untouched: the address on file goes on the order, no address boxes", async () => {
  const on = { id: 1, name: "Ana Test", email: "ana@example.com", phone: "305 000 0001", address: "9 Bay Rd", city: "Miami", state: "FL", zip: "33139", country: "USA" };
  const t = await ordersTab({ Orders: [], Clients: [on] });
  await t.screen.press("✉ Send Invoice"); await settle();
  const [sel] = t.screen.find((n) => n.type === "select" && t.screen.find((o) => o.type === "option" && o.props.value === "ana@example.com", n).length > 0);
  sel.props.onChange({ target: { value: "ana@example.com" } }); await settle();
  assert.equal(box(t.screen, "e.g. 123 Main St"), undefined);
  t.screen.type(box(t.screen, "Or type a custom item title"), "Test Piece");
  t.screen.type(t.screen.find((n) => n.type === "input" && n.props.type === "number")[0], "350");
  await quiet(async () => { await t.screen.press("Send Invoice →"); await settle(); });
  assert.equal(t.db.writes().filter(([op, table]) => table === "Clients").length, 0, "the collector on file is not written");
  assert.equal(t.db.rows.Orders[0].ship_address, "9 Bay Rd");
});
