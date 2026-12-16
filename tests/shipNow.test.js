// Admin -> Orders, right after "+ Add Order" saves (Andy, 2026-12-16: "when creating an order it should say immediately
// ship or do you want to ship or do you want to create a shipping label for this order immediately").
// - Paid: the order's own window asks "Saved. Ship this piece now?". Ship now opens its Ship, on "Buy the label here",
//   the prices coming in (the real ShipPanel, on made-up prices: Shippo is never asked); nothing is bought without a tap
//   on a price ("for now we pay shipping, we WANT to know the cost of shipping before we ship!"). Later closes it.
// - Paid, no address yet: "Add address, then ship" opens the address step; once saved, the Ship opens, as above.
// - Not paid yet: no offer, one calm line ("if a customer doesn't pay we do not ship period").
// Every test but the controls fails on 256c86c (the save closed the form and said nothing). FAKE data only.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { load, part, settle } from "./parts/screen.js";
import { ordersTab, nothing } from "./parts/adminScreens.js";

// Every screen drawn is closed after its test, passed or failed (an open one keeps Telegram's list polling).
const drawn = [];
const kept = (t) => { drawn.push(t.screen); return t; };
afterEach(() => { for (const s of drawn.splice(0)) s.close(); });

const Q = "Saved. Ship this piece now?";
const UNPAID = "Saved. It ships once it's paid.";
const ROWAN = { id: 1, name: "Rowan Ellis", email: null, phone: null };

const pick = (screen, value) => {
  const [sel] = screen.find(n => n.type === "select" && screen.find(o => o.type === "option" && o.props.value === value, n).length > 0);
  assert.ok(sel, `a list offering ${value}`);
  sel.props.onChange({ target: { value } });
};
const field = (screen, placeholder) => {
  const [box] = screen.find(n => n.type === "input" && n.props.placeholder === placeholder);
  assert.ok(box, `a box "${placeholder}"`);
  return box;
};
const press = async (screen, label) => { await screen.press(label); await settle(); };
const dialogs = (screen) => screen.find(n => n.props.role === "dialog");
const title = (screen) => dialogs(screen).map(d => screen.text(screen.find(n => n.type === "h2", d)[0]));

// The server's answers: made-up prices (three carriers, every extra priced), the shop connected, Ships-from set.
// asked: every kind the screen asked for, so "nothing bought" is read, not assumed.
const rate = (carrier, carrierName, service, amount, days) => ({ id: `${carrier}-${service}-${amount}`, carrier, carrierName, service, amount, days });
const RATES = [rate("usps", "USPS", "Ground Advantage", 18.4, 4), rate("ups", "UPS", "Ground", 21.15, 3), rate("fedex", "FedEx", "Home Delivery", 24.9, 3)];
const priced = (k) => RATES.map(r => ({ ...r, id: `${r.id}-${k}`, amount: Math.round((r.amount + (k.includes("i") ? 6 : 0) + (k.includes("s") ? 7.25 : 0)) * 100) / 100 }));
function server() {
  const asked = [];
  const adminAction = async (kind, payload) => {
    asked.push(kind);
    if (kind === "ship-status") return { connected: true, shipsFrom: { name: "Test Studio", city: "Miami", state: "FL" }, label: null };
    if (kind === "ship-rates") return { options: Object.fromEntries(["", "i", "s", "is"].map(k => [k, priced(k)])), rates: priced(payload.insurance ? (payload.signature ? "is" : "i") : (payload.signature ? "s" : "")), insurance: !!payload.insurance, signature: !!payload.signature };
    if (kind === "ship-buy") throw new Error("a label was bought in a test");
    return { coupons: {}, choose: true, percent: 15 };
  };
  return { asked, adminAction };
}
// The address step (ShipAddressDialog.jsx, tested on its own elsewhere) stands in here: Save gives these fields.
const PLACE = { ship_name: "Rowan Ellis", ship_address: "12 Coral Way", ship_city: "IslaMorada", ship_state: "FL", ship_zip: "33036", ship_country: "USA" };
const AddressStep = ({ onSave, onClose }) => ({ type: "section", props: { "aria-label": "Ship to", children: [
  { type: "h2", props: { children: "Where does it go?" } },
  { type: "button", props: { type: "button", onClick: () => onSave(PLACE), children: "Save address" } },
  { type: "button", props: { type: "button", onClick: onClose, children: "Cancel" } },
] } });
// What the label asks of the server (the costs-so-far lines read their own, ship-costs and ship-cr, as the tab opens).
const labelCalls = (asked) => asked.filter(k => /^ship-(status|rates|buy)$/.test(k));
const SwitchStandIn = ({ on, label, disabled, onClick }) => ({ type: "button", props: { role: "switch", "aria-checked": on, "aria-label": label, disabled, onClick, children: on ? "On" : "Off" } });

async function tab(tables, opts) {
  const { asked, adminAction } = server();
  const ShipPanel = await part("src/admin/ShipPanel.jsx", {
    "../lib/adminDb": { adminAction }, "../lib/orderStatus": await load("src/lib/orderStatus.js"), "../lib/shipAddress": await load("src/lib/shipAddress.js"),
    "../lib/tracking": await load("src/lib/tracking.js"), "../lib/shipLabel": await load("src/lib/shipLabel.js"), "./SeasonsSettings": { Switch: SwitchStandIn }, "./InfoTip": nothing,
  });
  const t = kept(await ordersTab(tables, { opts, adminAction, parts: { "./ShipPanel": ShipPanel, "./ShipAddressDialog": { default: AddressStep } } }));
  await press(t.screen, "+ Add Order");
  return { ...t, asked };
}
const item = (screen) => {
  screen.type(field(screen, "Or type a custom item title"), "Tide Pool");
  screen.type(screen.find(n => n.type === "input" && n.props.type === "number")[0], "850");
};
// A new collector with a name and an address, no email and no phone.
const newCollector = (screen) => {
  pick(screen, "__manual__");
  screen.type(field(screen, "e.g. Jane"), "Rowan");
  screen.type(field(screen, "e.g. Smith"), "Ellis");
  screen.type(field(screen, "e.g. 123 Main St"), "12 Coral Way");
  screen.type(field(screen, "e.g. Miami"), "IslaMorada");
  screen.type(field(screen, "e.g. FL"), "FL");
  screen.type(field(screen, "e.g. 33101"), "33036");
};
const paidBy = async (screen, method = "Zelle") => { pick(screen, "paid"); await settle(); await press(screen, method); };

test("Save Order, Paid: the order's own window asks \"Saved. Ship this piece now?\", the prices first; Later closes it", async () => {
  const { db, screen, asked } = await tab({ Orders: [], Clients: [] });
  newCollector(screen);
  item(screen);
  await paidBy(screen);
  await press(screen, "Save Order");
  assert.deepEqual(screen.alerts(), []);
  assert.equal(db.rows.Orders.length, 1, "saved once");
  assert.deepEqual(title(screen), [Q], "one window, the question as its title");
  const [dlg] = dialogs(screen);
  assert.match(screen.text(dlg), /Tide Pool/, "the piece, in the window's head");
  assert.match(screen.text(dlg), /The label prices come first: USPS, UPS and FedEx, side by side\. Nothing is bought until you choose one\./);
  assert.deepEqual(screen.find(n => n.type === "button", dlg).map(b => screen.text(b)).filter(w => w !== "Close ×"), ["Ship now", "Later"]);
  assert.doesNotMatch(screen.text(), /New Order/, "the form closed");
  assert.equal(screen.text().includes(UNPAID), false, "a Paid order is never told it waits on payment");
  await press(screen, "Later");
  assert.deepEqual(dialogs(screen), [], "Later: closed");
  assert.equal(labelCalls(asked).length, 0, "nothing was asked of shipping");
  assert.ok(screen.has("Ship"), "the order's Ship stays on its row for later");
});

test("Ship now: the order's Ship opens on \"Buy the label here\", its prices in; nothing is bought", async () => {
  const { db, screen, asked } = await tab({ Orders: [], Clients: [] });
  newCollector(screen);
  item(screen);
  await paidBy(screen);
  await press(screen, "Save Order");
  await press(screen, "Ship now");
  await settle();
  assert.deepEqual(title(screen), ["Ship this piece"], "the same window, now its Ship");
  const [label] = screen.find(n => n.type === "button" && /o-way\b/.test(n.props.className || "") && n.props["aria-pressed"] === true);
  assert.ok(label, "a way is chosen");
  assert.match(screen.text(label), /Buy the label here/);
  assert.deepEqual(labelCalls(asked), ["ship-status", "ship-rates"], "the prices came on their own; no label bought");
  const words = screen.text(dialogs(screen)[0]);
  for (const carrier of ["USPS", "UPS", "FedEx"]) assert.match(words, new RegExp(carrier), `${carrier} priced`);
  assert.ok(screen.find(n => n.type === "input" && n.props.type === "radio").length >= 3, "a price to choose for each");
  assert.equal(db.rows.Orders[0].status, "paid");
  assert.deepEqual(db.writes().filter(([op, t]) => t === "Orders" && op !== "insert"), [], "the order itself unchanged");
});

test("Paid, no address yet: \"Add address, then ship\" opens the address step; once saved, the Ship opens with its prices", async () => {
  const { db, screen, asked } = await tab({ Orders: [], Clients: [ROWAN] });
  pick(screen, "1");
  item(screen);
  await paidBy(screen, "Cash");
  await press(screen, "Save Order");
  assert.deepEqual(screen.alerts(), []);
  assert.deepEqual(title(screen), [Q]);
  assert.match(screen.text(dialogs(screen)[0]), /Its shipping address comes first\. Add it, and the label prices open next\./);
  await press(screen, "Add address, then ship");
  assert.deepEqual(dialogs(screen), [], "the question steps aside for the address");
  assert.match(screen.text(), /Where does it go\?/, "the address step is open");
  await press(screen, "Save address");
  await settle();
  const [o] = db.rows.Orders;
  assert.equal(o.ship_city, "IslaMorada", "the address saved on the order");
  assert.doesNotMatch(screen.text(), /Where does it go\?/, "the address step closed");
  assert.deepEqual(title(screen), ["Ship this piece"], "and its Ship opened");
  assert.deepEqual(labelCalls(asked), ["ship-status", "ship-rates"], "prices in, nothing bought");
});

test("Paid, no address: Cancel on the address step ends it there; a later address does not open the Ship by itself", async () => {
  const { screen, asked } = await tab({ Orders: [], Clients: [ROWAN] });
  pick(screen, "1");
  item(screen);
  await paidBy(screen, "Cash");
  await press(screen, "Save Order");
  await press(screen, "Add address, then ship");
  await press(screen, "Cancel");
  assert.doesNotMatch(screen.text(), /Where does it go\?/);
  assert.deepEqual(dialogs(screen), []);
  // The row's own Add address, later: it saves the address and stops there, as it always has.
  await press(screen, "Add address");
  await press(screen, "Save address");
  await settle();
  assert.deepEqual(dialogs(screen), [], "no Ship opened uninvited");
  assert.equal(labelCalls(asked).length, 0);
});

test("Save Order, not paid yet: no offer to ship, one calm line", async () => {
  for (const status of ["pending", "confirmed"]) {
    const { db, screen, asked } = await tab({ Orders: [], Clients: [] });
    newCollector(screen);
    item(screen);
    if (status !== "pending") pick(screen, status);
    await press(screen, "Save Order");
    assert.deepEqual(screen.alerts(), []);
    assert.equal(db.rows.Orders[0].status, status);
    assert.deepEqual(dialogs(screen), [], `${status}: no window`);
    assert.equal(screen.has("Ship now"), false);
    assert.match(screen.text(), /Saved\. It ships once it's paid\./, `${status}: said`);
    assert.equal(labelCalls(asked).length, 0);
  }
});

test("control: Save Order, Shipped or Delivered: no offer and no payment line (it is out already)", async () => {
  for (const status of ["shipped", "delivered"]) {
    const { db, screen } = await tab({ Orders: [], Clients: [] });
    newCollector(screen);
    item(screen);
    pick(screen, status);
    await press(screen, "Save Order");
    assert.deepEqual(screen.alerts(), []);
    assert.equal(db.rows.Orders[0].status, status);
    assert.deepEqual(dialogs(screen), []);
    assert.equal(screen.text().includes(UNPAID), false);
  }
});

test("control: an order that wasn't saved asks nothing; the form stays, said", async () => {
  const { db, screen } = await tab({ Orders: [], Clients: [] }, { fail: { "Orders.insert": "denied" } });
  newCollector(screen);
  item(screen);
  await paidBy(screen);
  await press(screen, "Save Order");
  assert.deepEqual(screen.alerts(), ["⚠ The order wasn't saved (denied). Please try again."]);
  assert.equal(db.rows.Orders.length, 0);
  assert.deepEqual(dialogs(screen), []);
  assert.match(screen.text(), /New Order/);
});

test("the ship question's words: no emoji, no native dialogs, its buttons 16px and up, the shop's colours only", async () => {
  const { read } = await import("./parts/screen.js");
  const src = read("src/admin/OrdersTab.jsx");
  for (const s of [Q, UNPAID, "Ship now", "Later", "Add address, then ship"]) assert.ok(src.includes(s), `"${s}" in the screen`);
  const q = [...src.matchAll(/const (SHIP_NOW_\w+|SAVED_UNPAID) = "([^"]+)"/g)].map(m => m[2]);
  assert.equal(q.length, 4);
  for (const s of q) assert.doesNotMatch(s, /\p{Extended_Pictographic}/u, `no emoji: ${s}`);
  assert.doesNotMatch(src, /\b(alert|confirm|prompt)\(/, "no browser pop-ups");
  const css = read("src/admin/adminTight.css");
  const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]*o-shipnow[^{}]*)\{([^{}]*)\}/g)].map(m => m[2]);
  assert.ok(rules.length >= 3, "its own rules");
  for (const body of rules) {
    for (const [, px] of body.matchAll(/font-size:\s*(\d+)px/g)) assert.ok(Number(px) >= 16, `font ${px}px`);
    assert.doesNotMatch(body, /#(?![0-9a-f]{3,6}\b)|beige|ivory|cream|sand|green/i);
  }
});
