// Admin -> Orders, "+ Add Order" and "Send Invoice". Found in the whole-Admin check, 2026-12-02:
// - Save Order read no answer from the database (src/lib/adminDb.js answers a failure with { error } and
//   never throws): an order that wasn't saved closed the form as if it was, and was gone. With something
//   missing it did nothing at all. With a new client, the client was saved first, so Save Order again
//   saved that client a second time.
// - Send Invoice: when the email failed after the invoice was saved, the form stayed filled, and Send
//   again saved a second order (and the new client again). Its errors sat in the "sent" box, styled as a success, and went
//   away after 4 seconds.
// Each test but the controls fails on 1f60725. FAKE data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { quiet, settle } from "./parts/screen.js";
import { order } from "./parts/adminFake.js";
import { ordersTab } from "./parts/adminScreens.js";

const ANA = { id: 1, name: "Ana Test", email: "ana@example.com" };
// The <select> that offers this value, picked.
const pick = (screen, value) => {
  const [sel] = screen.find(n => n.type === "select" && screen.find(o => o.type === "option" && o.props.value === value, n).length > 0);
  assert.ok(sel, `a list offering ${value}`);
  sel.props.onChange({ target: { value } });
};
const field = (screen, placeholder) => screen.find(n => n.type === "input" && n.props.placeholder === placeholder)[0];
const press = async (screen, label) => { await screen.press(label); await settle(); };

async function newOrderForm(tables, opts) {
  const t = await ordersTab(tables, { opts });
  await press(t.screen, "+ Add Order");
  return t;
}
// The New Order boxes' grey examples read as examples ("e.g. Jane"), and Amount is typed (2026-12-14).
const amountBox = (screen) => screen.find(n => n.type === "input" && n.props.type === "number")[0];
const newClient = (screen) => {
  pick(screen, "__manual__");
  screen.type(field(screen, "e.g. Jane"), "Bo");
  screen.type(field(screen, "e.g. jane@email.com"), "bo@example.com");
  screen.type(field(screen, "Or type a custom item title"), "Test Piece");
  screen.type(amountBox(screen), "350");
};

test("+ Add Order: an order that wasn't saved is said and the form stays; Save Order again saves it, and the new client once", async () => {
  const fail = { "Orders.insert": "denied" };
  const { db, screen } = await newOrderForm({ Orders: [], Clients: [] }, { fail });
  newClient(screen);
  await press(screen, "Save Order");
  assert.deepEqual(screen.alerts(), ["⚠ The order wasn't saved (denied). Please try again."]);
  assert.match(screen.text(), /New Order/, "the form stays, with what was typed");
  assert.equal(db.rows.Orders.length, 0);
  delete fail["Orders.insert"];
  await press(screen, "Save Order");
  assert.deepEqual(screen.alerts(), []);
  assert.equal(db.rows.Orders.length, 1);
  assert.deepEqual(db.rows.Clients.map(c => c.email), ["bo@example.com"], "the client once, not twice");
  assert.doesNotMatch(screen.text(), /New Order/, "saved: the form closes");
});

test("+ Add Order: a new client that wasn't saved stops it there, said; no order without its client", async () => {
  const { db, screen } = await newOrderForm({ Orders: [], Clients: [] }, { fail: { "Clients.insert": "denied" } });
  newClient(screen);
  await press(screen, "Save Order");
  assert.deepEqual(screen.alerts(), ["⚠ The new client wasn't saved (denied), so the order wasn't either. Please try again."]);
  assert.equal(db.rows.Orders.length, 0);
});

test("+ Add Order: Save Order with something missing says what, and saves nothing", async () => {
  const { db, screen } = await newOrderForm({ Orders: [], Clients: [ANA] });
  await press(screen, "Save Order");
  assert.deepEqual(screen.alerts(), ["⚠ Please pick a client and fill in Artwork / Item."]);
  pick(screen, "__manual__");
  await press(screen, "Save Order");
  assert.deepEqual(screen.alerts(), ["⚠ Please fill in the new client's First Name and Email, and Artwork / Item."]);
  assert.deepEqual(db.writes(), []);
});

test("control: + Add Order for a client on the list saves once and closes", async () => {
  const { db, screen } = await newOrderForm({ Orders: [], Clients: [ANA] });
  pick(screen, "ana@example.com");
  screen.type(field(screen, "Or type a custom item title"), "Test Piece");
  screen.type(amountBox(screen), "350");
  await press(screen, "Save Order");
  assert.deepEqual(screen.alerts(), []);
  assert.deepEqual(db.rows.Orders.map(o => [o.client_email, o.item_title]), [["ana@example.com", "Test Piece"]]);
  assert.doesNotMatch(screen.text(), /New Order/);
});

async function invoiceForm(tables, { fail, sendEmail } = {}) {
  const t = await ordersTab(tables, { opts: { fail }, sendEmail });
  await press(t.screen, "✉ Send Invoice");
  return t;
}
const invoiceFor = (screen, client) => {
  if (client === "new") {
    pick(screen, "__new__");
    screen.type(field(screen, "e.g. Jane"), "Bo");
    screen.type(field(screen, "e.g. jane@email.com"), "bo@example.com");
  } else pick(screen, client);
  screen.type(field(screen, "Or type a custom item title"), "Test Piece");
  screen.type(screen.find(n => n.type === "input" && n.props.type === "number")[0], "350");
};

test("Send Invoice: the email didn't go out after the invoice was saved: said in red, the form closes, one order", async () => {
  await quiet(async () => {
    const { db, screen } = await invoiceForm({ Orders: [], Clients: [ANA] }, { sendEmail: async () => { throw new Error("mail down"); } });
    invoiceFor(screen, "ana@example.com");
    await press(screen, "Send Invoice →");
    assert.equal(db.rows.Orders.length, 1, "the invoice is saved");
    const [said, ...more] = screen.alerts();
    assert.deepEqual(more, []);
    assert.match(said, /^⚠ Invoice \S+ was saved, but the email to ana@example\.com didn't go out \(mail down\)\. To try again, press More on that order, then ✉ Resend\.$/);
    assert.doesNotMatch(screen.text(), /Send Invoice to Client/, "the form closes: Send again can't save a second order");
    assert.match(screen.text(), /Test Piece/, "the order is on the list");
  });
});

test("Send Invoice: an invoice that wasn't saved is said in red; Send again saves the new client once", async () => {
  await quiet(async () => {
    const fail = { "Orders.insert": "denied" };
    const sent = [];
    const { db, screen } = await invoiceForm({ Orders: [], Clients: [] }, { fail, sendEmail: async (m) => { sent.push(m.to); } });
    invoiceFor(screen, "new");
    await press(screen, "Send Invoice →");
    assert.deepEqual(screen.alerts(), ["⚠ Error sending invoice: denied"]);
    assert.deepEqual(sent, []);
    delete fail["Orders.insert"];
    await press(screen, "Send Invoice →");
    assert.deepEqual(screen.alerts(), []);
    assert.deepEqual(db.rows.Clients.map(c => c.email), ["bo@example.com"], "the client once, not twice");
    assert.equal(db.rows.Orders.length, 1);
    assert.deepEqual(sent, ["bo@example.com"]);
    assert.match(screen.text(), /Invoice sent to bo@example\.com/, "control: sent is said, as before");
  });
});

test("Resend: an email that didn't go out is said in red", async () => {
  // The More menu listens for a tap anywhere else on the page.
  globalThis.document ||= { addEventListener() {}, removeEventListener() {} };
  await quiet(async () => {
    const { screen } = await ordersTab({ Orders: [order(1, "pending", { invoice_token: "tok-1" })], Clients: [] }, { sendEmail: async () => { throw new Error("mail down"); } });
    await press(screen, "More");
    await press(screen, "✉ Resend");
    await press(screen, "Send again");
    assert.deepEqual(screen.alerts(), ["⚠ Error resending invoice."]);
  });
});

test("More opens in the order's own window, never a menu over the next row: the invoice, Link, Resend and Delete, each a tap away", async () => {
  await quiet(async () => {
    const { screen } = await ordersTab({ Orders: [order(1, "pending", { invoice_token: "tok-1" }), order(2, "pending")], Clients: [] });
    await press(screen, "More");
    const win = () => screen.find((n) => n.props?.role === "dialog")[0];
    assert.ok(win(), "a window, with the order's own head");
    assert.match(screen.text(win()), /^Close × More for this order /, "Close first, in reach however far it scrolls");
    assert.deepEqual(screen.find((n) => n.props?.className === "o-menu"), [], "no drop-down hanging over the rows");
    const list = screen.find((n) => n.props?.className === "o-more-list")[0];
    assert.equal(screen.text(list), "👁 Open the invoice 🔗 Link ✉ Resend Delete");
    await press(screen, "🔗 Link");
    assert.match(screen.text(win()), /^Close × The collector's invoice link /, "the pick opens in the same window");
    assert.deepEqual(screen.find((n) => n.props?.className === "o-more-list"), [], "and the list steps aside");
  });
});

test("Send Invoice: a second invoice sent soon after the first keeps its 'sent' line its full 4 seconds", async (t) => {
  await quiet(async () => {
    const { screen } = await invoiceForm({ Orders: [], Clients: [ANA, { id: 2, name: "Bo Test", email: "bo@example.com" }] }, { sendEmail: async () => {} });
    t.mock.timers.enable({ apis: ["setTimeout"] });
    invoiceFor(screen, "ana@example.com");
    await press(screen, "Send Invoice →");
    assert.match(screen.text(), /Invoice sent to ana@example\.com/);
    t.mock.timers.tick(3000); await settle();
    await press(screen, "✉ Send Invoice");
    invoiceFor(screen, "bo@example.com");
    await press(screen, "Send Invoice →");
    assert.match(screen.text(), /Invoice sent to bo@example\.com/);
    t.mock.timers.tick(1500); await settle();
    assert.match(screen.text(), /Invoice sent to bo@example\.com/, "the first send's timer no longer wipes the second line");
    t.mock.timers.tick(2600); await settle();
    assert.doesNotMatch(screen.text(), /Invoice sent to/, "control: it still goes after its own 4 seconds");
  });
});
