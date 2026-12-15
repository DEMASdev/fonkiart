// Admin -> Orders, an order made by hand carries its ship-to (Andy, 2026-12-14, entering real orders: "i just hit save
// and the orders page shows me order needs address , which i inputed already when i created the customer , either
// way i went and click add ... which is UNESSESARY and it doesn't have country ! big bad bugs !").
// - Save Order put the typed address on the new Clients row only: the order had no ship_* at all, so it was flagged
//   "Needs address". The same with a client on the list who had an address on file, and with Send Invoice.
// - Country showed a grey "USA" example and saved empty; the Add pop-up then asked for it.
// - Amount showed a grey "350" and saved empty; Send Invoice saved a new client with no First Name as no one.
// Each test but the controls fails on d7b2573. FAKE data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { settle } from "./parts/screen.js";
import { ordersTab } from "./parts/adminScreens.js";
import { needsAddress, shipPrefill } from "../src/lib/orderRow.js";
import { shipFromClient, withUsCountry, isUsState, orderShipTo, US_COUNTRY, SHIP_COLUMNS } from "../src/lib/shipAddress.js";
import { usCountry } from "../src/lib/shipLabel.js";

const ANA = { id: 1, name: "Ana Test", email: "ana@example.com", phone: "+1 305 555 0100", address: "1 Palm Way", city: "Miami", state: "FL", zip: "33101", country: "USA" };
const PIA = { id: 2, name: "Pia Test", email: "pia@example.com", phone: "", address: "", city: "", state: "", zip: "", country: "" };
const pick = (screen, value) => {
  const [sel] = screen.find(n => n.type === "select" && screen.find(o => o.type === "option" && o.props.value === value, n).length > 0);
  assert.ok(sel, `a list offering ${value}`);
  sel.props.onChange({ target: { value } });
};
const field = (screen, placeholder) => {
  const [box] = screen.find(n => n.type === "input" && n.props.placeholder === placeholder);
  assert.ok(box, `a box showing "${placeholder}"`);
  return box;
};
const press = async (screen, label) => { await screen.press(label); await settle(); };
const shipOf = (row) => Object.fromEntries(SHIP_COLUMNS.map(c => [c, row[c] ?? null]));
const newOrder = async (tables) => { const t = await ordersTab(tables); await press(t.screen, "+ Add Order"); return t; };
const item = (screen, amount = "350") => {
  screen.type(field(screen, "Or type a custom item title"), "Test Piece");
  if (amount !== null) screen.type(screen.find(n => n.type === "input" && n.props.type === "number")[0], amount);
};

test("New Order, + New client with an address: the order carries it whole, with Country, and is not flagged", async () => {
  const { db, screen } = await newOrder({ Orders: [], Clients: [] });
  pick(screen, "__manual__");
  screen.type(field(screen, "e.g. Jane"), "Bo");
  screen.type(field(screen, "e.g. Smith"), "Test");
  screen.type(field(screen, "e.g. jane@email.com"), "bo@example.com");
  screen.type(field(screen, "e.g. +1 305 000 0000"), "+1 305 555 0199");
  screen.type(field(screen, "e.g. 123 Main St"), "9 Ocean Dr");
  screen.type(field(screen, "e.g. Miami"), "Miami Beach");
  screen.type(field(screen, "e.g. FL"), "FL");
  screen.type(field(screen, "e.g. 33101"), "33139");
  item(screen);
  await press(screen, "Save Order");
  assert.deepEqual(screen.alerts(), []);
  const [o] = db.rows.Orders;
  assert.deepEqual(shipOf(o), { ship_name: "Bo Test", ship_address: "9 Ocean Dr", ship_city: "Miami Beach", ship_state: "FL", ship_zip: "33139", ship_country: "USA", ship_phone: "+1 305 555 0199" });
  assert.equal(needsAddress(o), false);
  assert.doesNotMatch(screen.text(), /Needs address/, "the saved row shows its ship-to, no flag");
  assert.match(screen.text(), /Miami Beach, FL/);
  // Country was never typed: it starts as a real value, so the client has it too.
  assert.equal(db.rows.Clients[0].country, "USA");
  assert.equal(usCountry(o.ship_country), "US", "the label code reads it as the US");
});

test("New Order, + New client: Country is a real, editable value, not a grey example", async () => {
  const { screen } = await newOrder({ Orders: [], Clients: [] });
  pick(screen, "__manual__");
  const country = field(screen, "e.g. USA");
  assert.equal(country.props.value, US_COUNTRY);
  // Every example in the new client's boxes reads as one.
  const examples = screen.find(n => n.type === "input" && typeof n.props.placeholder === "string" && /jane|smith|main st|miami|\bfl\b|33101|usa|305/i.test(n.props.placeholder));
  assert.ok(examples.length >= 9);
  for (const box of examples) assert.match(box.props.placeholder, /^e\.g\. /);
  screen.type(country, "France");
  assert.equal(field(screen, "e.g. USA").props.value, "France", "it can be changed");
  // Since 2026-12-14 the State box follows the country: outside the US it is a plain State / Province box.
  assert.equal(field(screen, "State / Province").props.value, "");
  assert.equal(screen.find(n => n.type === "input" && n.props.placeholder === "e.g. FL").length, 0);
});

test("New Order, a client on the list with an address on file: the order carries it", async () => {
  const { db, screen } = await newOrder({ Orders: [], Clients: [ANA] });
  pick(screen, "ana@example.com");
  item(screen);
  await press(screen, "Save Order");
  assert.deepEqual(screen.alerts(), []);
  const [o] = db.rows.Orders;
  assert.deepEqual(shipOf(o), shipFromClient(ANA));
  assert.equal(needsAddress(o), false);
  assert.doesNotMatch(screen.text(), /Needs address/);
});

test("New Order, a client on the list with no address: what is typed in the missing boxes lands on the order too", async () => {
  const { db, screen } = await newOrder({ Orders: [], Clients: [PIA] });
  pick(screen, "pia@example.com");
  screen.type(field(screen, "e.g. 123 Main St"), "4 Gallery Row");
  screen.type(field(screen, "e.g. Miami"), "Key West");
  screen.type(field(screen, "e.g. FL"), "Florida");
  item(screen);
  await press(screen, "Save Order");
  assert.deepEqual(screen.alerts(), []);
  const [o] = db.rows.Orders;
  assert.equal(o.ship_address, "4 Gallery Row");
  assert.equal(o.ship_city, "Key West");
  assert.equal(o.ship_name, "Pia Test");
  assert.equal(o.ship_country, "USA", "a US state with no country: the US");
  assert.equal(needsAddress(o), false);
  assert.equal(db.rows.Clients[0].address, "4 Gallery Row", "control: the client's record is updated as before");
});

test("control: New Order for a client with no address and none typed: no ship-to, the flag stays, the pop-up fills from the client later", async () => {
  const { db, screen } = await newOrder({ Orders: [], Clients: [PIA] });
  pick(screen, "pia@example.com");
  item(screen);
  await press(screen, "Save Order");
  const [o] = db.rows.Orders;
  for (const c of SHIP_COLUMNS) assert.equal(o[c] ?? null, null, c);
  assert.equal(needsAddress(o), true);
  assert.match(screen.text(), /Needs address/);
});

test("New Order: Amount must be typed; the grey example is not a price", async () => {
  const { db, screen } = await newOrder({ Orders: [], Clients: [ANA] });
  pick(screen, "ana@example.com");
  item(screen, null);
  const amount = screen.find(n => n.type === "input" && n.props.type === "number")[0];
  assert.equal(amount.props.placeholder, "e.g. 350");
  await press(screen, "Save Order");
  assert.deepEqual(screen.alerts(), ["⚠ Please fill in the Amount (USD)."]);
  assert.deepEqual(db.writes(), []);
  screen.type(screen.find(n => n.type === "input" && n.props.type === "number")[0], "0");
  await press(screen, "Save Order");
  assert.deepEqual(screen.alerts(), [], "control: a typed 0 (a Giveaway) saves");
  assert.equal(db.rows.Orders.length, 1);
});

const invoice = async (tables) => { const t = await ordersTab(tables); await press(t.screen, "✉ Send Invoice"); return t; };
const invItem = (screen) => {
  screen.type(field(screen, "Or type a custom item title"), "Test Piece");
  screen.type(screen.find(n => n.type === "input" && n.props.type === "number")[0], "350");
};

test("Send Invoice to a client on the list with an address on file: the order carries it", async () => {
  const { db, screen } = await invoice({ Orders: [], Clients: [ANA] });
  pick(screen, "ana@example.com");
  invItem(screen);
  await press(screen, "Send Invoice →");
  assert.deepEqual(screen.alerts(), []);
  const [o] = db.rows.Orders;
  assert.deepEqual(shipOf(o), shipFromClient(ANA));
  assert.equal(needsAddress(o), false);
});

test("Send Invoice, new client: First Name is needed, as in Save Order; nothing is saved without it", async () => {
  const { db, screen } = await invoice({ Orders: [], Clients: [] });
  pick(screen, "__new__");
  screen.type(field(screen, "e.g. jane@email.com"), "bo@example.com");
  invItem(screen);
  await press(screen, "Send Invoice →");
  assert.deepEqual(screen.alerts(), ["⚠ Please fill in the new client's First Name."]);
  // The message sits under Send Invoice, where the eye is, not above the form out of sight.
  const order = screen.find(n => n.props.role === "alert" || (n.type === "button" && screen.text(n) === "Send Invoice →"));
  assert.deepEqual(order.map(n => n.type === "button" ? "Send Invoice" : "message"), ["Send Invoice", "message"]);
  assert.deepEqual(db.writes(), []);
  screen.type(field(screen, "e.g. Jane"), "Bo");
  await press(screen, "Send Invoice →");
  assert.deepEqual(screen.alerts(), []);
  assert.deepEqual(db.rows.Clients.map(c => c.name), ["Bo"], "control: with a First Name, the client and the order save");
  assert.equal(db.rows.Orders[0].client_name, "Bo");
});

test("the Add address pop-up: Country empty and a US state (code or name) reads the US; anything else stays", () => {
  const client = { name: "Jane Test", email: "jane@example.com", phone: "", address: "9 Saved Rd", city: "Naples", state: "FL", zip: "34102", country: "" };
  const order = { id: 1, client_email: "jane@example.com", status: "pending" };
  assert.equal(shipPrefill(order, { client }).form.ship_country, "USA");
  assert.equal(shipPrefill(order, { client: { ...client, state: "Florida" } }).form.ship_country, "USA");
  assert.equal(shipPrefill(order, { client: { ...client, state: " new  york " } }).form.ship_country, "USA");
  assert.equal(shipPrefill(order, { client: { ...client, state: "D.C." } }).form.ship_country, "USA");
  // Not a US state, or a country already there: left as it is.
  assert.equal(shipPrefill(order, { client: { ...client, state: "Ontario" } }).form.ship_country, "");
  assert.equal(shipPrefill(order, { client: { ...client, state: "" } }).form.ship_country, "");
  assert.equal(shipPrefill(order, { client: { ...client, country: "Canada", state: "ON" } }).form.ship_country, "Canada");
  assert.equal(shipPrefill(order, { client: { ...client, country: "United States" } }).form.ship_country, "United States");
  // The rule itself, as the pop-up uses it on leaving the State box and on Save.
  const form = { ship_name: "J", ship_address: "1 St", ship_city: "Miami", ship_state: "fl", ship_zip: "", ship_country: "  ", ship_phone: "" };
  assert.equal(withUsCountry(form).ship_country, "USA");
  const abroad = { ...form, ship_state: "Bavaria" };
  assert.equal(withUsCountry(abroad), abroad, "not a US state: the very same form, unchanged");
  for (const s of ["FL", "Florida", "CA", "california", "PR", "Puerto Rico", "DC", "Washington DC"]) assert.ok(isUsState(s), s);
  for (const s of ["", "ON", "Ontario", "Bavaria", "FLA", "Floridaa"]) assert.ok(!isUsState(s), s);
  // The spelling the shop uses, and the label code takes.
  assert.equal(usCountry(US_COUNTRY), "US");
  assert.deepEqual(orderShipTo({ name: "No Street", phone: "1" }), {}, "a client with no street gives no ship-to");
});
