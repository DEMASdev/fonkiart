// A US ZIP is five numbers (or a ZIP+4). On 2026-12-16 a US address with the ZIP "0201" was saved as it was. Now a US
// ZIP that is not five numbers gets one calm line just under its box ("A US ZIP has 5 digits, e.g. 33036"), never a
// dialog, and the form's Save waits until it is right: New Order's new client, a collector on file missing their ZIP,
// Send Invoice's new client, Admin -> Clients (+ Add Client and Edit), and the order's shipping address pop-up. Any
// other country's postal code is its own and is left as it is: Costa Rica's five numbers, the UK's letters.
// Each test but the controls fails on 50eaac5. Invented names only. FAKE data only. Run: node --test tests/usZip.test.js
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { React, addressBox, component, draw, load, part, quiet, read, settle } from "./parts/screen.js";
import { fakeAdminDb } from "./parts/adminFake.js";
import { addressBits, nothing, ordersTab } from "./parts/adminScreens.js";

const NOTE = "A US ZIP has 5 digits, e.g. 33036";
const HELD = "⚠ Please check the ZIP above.";
const drawn = [];
const kept = (t) => { drawn.push(t.screen); return t; };
afterEach(() => { for (const s of drawn.splice(0)) s.close(); });

const box = (screen, placeholder) => {
  const [b] = screen.find((n) => n.type === "input" && n.props.placeholder === placeholder);
  assert.ok(b, `a box showing "${placeholder}"`);
  return b;
};
const notes = (screen) => screen.find((n) => n.props.className === "addr-zip-note").map((n) => screen.text(n));
const pick = (screen, value) => {
  const [sel] = screen.find((n) => n.type === "select" && screen.find((o) => o.type === "option" && o.props.value === value, n).length > 0);
  assert.ok(sel, `a list offering ${value}`);
  sel.props.onChange({ target: { value } });
};
const press = async (screen, label) => { await quiet(async () => { await screen.press(label); await settle(); }); };

// ── the rule ──────────────────────────────────────────────────────────────────────────────────────────────────────
test("the rule: a US ZIP is five numbers or a ZIP+4; anywhere else the postal code is the country's own", async () => {
  const { zipNote, ZIP_NOTE } = await load("src/lib/addressMatch.js");
  assert.equal(ZIP_NOTE, NOTE);
  for (const p of [{ zip: "0201", country: "USA" }, { zip: "3303", country: "" }, { zip: "3303", country: "United States" },
    { zip: "0201", state: "FL" }, { zip: "330361", country: "US" }, { zip: "3303a", country: "USA" }, { zip: "33036-12", country: "USA" }]) {
    assert.equal(zipNote(p), NOTE, JSON.stringify(p));
  }
  for (const p of [{ zip: "33036", country: "USA" }, { zip: "33036-1234", country: "USA" }, { zip: " 33036 ", country: "" },
    { zip: "10101", country: "Costa Rica" }, { zip: "1010", country: "Costa Rica" }, { zip: "SW1A 1AA", country: "United Kingdom" },
    { zip: "1010", state: "San José" }, { zip: "", country: "USA" }, {}, null]) {
    assert.equal(zipNote(p), "", JSON.stringify(p));
  }
});

// ── New Order ─────────────────────────────────────────────────────────────────────────────────────────────────────
async function newOrderWithNewClient(tables = { Orders: [], Clients: [] }) {
  const t = kept(await ordersTab(tables));
  await press(t.screen, "+ Add Order");
  pick(t.screen, "__manual__"); await settle();
  t.screen.type(box(t.screen, "e.g. Jane"), "Rowan");
  t.screen.type(box(t.screen, "e.g. 123 Main St"), "12 Coral Way");
  t.screen.type(box(t.screen, "e.g. Miami"), "IslaMorada");
  t.screen.type(box(t.screen, "Or type a custom item title"), "Test Piece");
  t.screen.type(t.screen.find((n) => n.type === "input" && n.props.type === "number")[0], "350");
  return t;
}

test("New Order, + New client: a 4-digit US ZIP gets the note at its box, once she leaves it; Save Order waits, then saves it right", async () => {
  const { db, screen } = await newOrderWithNewClient();
  const zip = () => box(screen, "e.g. 33101");
  zip().props.onFocus?.({});
  screen.type(zip(), "3303");
  assert.deepEqual(notes(screen), [], "no note while she is still typing the ZIP");
  zip().props.onBlur?.({});
  assert.deepEqual(notes(screen), [NOTE], "left the box: one calm line under it");
  await press(screen, "Save Order");
  assert.deepEqual(screen.alerts(), [HELD]);
  assert.deepEqual(db.writes(), [], "nothing saved");
  assert.match(screen.text(), /New Order/, "the form stays, with what was typed");
  screen.type(zip(), "33036");
  assert.deepEqual(notes(screen), [], "five numbers: the note goes");
  await press(screen, "Save Order");
  assert.deepEqual(screen.alerts(), []);
  assert.deepEqual(db.rows.Clients.map((c) => [c.name, c.zip, c.country]), [["Rowan", "33036", "USA"]]);
  assert.equal(db.rows.Orders.length, 1);
});

test("control: New Order with a Costa Rica or a UK address saves its postal code as it is, no note", async () => {
  for (const [country, zip] of [["Costa Rica", "1010"], ["United Kingdom", "SW1A 1AA"]]) {
    const { db, screen } = await newOrderWithNewClient();
    screen.type(box(screen, "e.g. USA"), country);
    screen.type(box(screen, "e.g. 33101"), zip);
    assert.deepEqual(notes(screen), [], country);
    await press(screen, "Save Order");
    assert.deepEqual(screen.alerts(), [], country);
    assert.deepEqual(db.rows.Clients.map((c) => [c.zip, c.country]), [[zip, country]]);
  }
});

test("New Order, a collector on file missing their ZIP: a short US ZIP typed for them waits too", async () => {
  const RIO = { id: 4, name: "Rio Vale", email: "rio@example.com", phone: "305 555 0100", address: "8 Bay Rd", city: "Miami", state: "FL", zip: "", country: "USA" };
  const { db, screen } = kept(await ordersTab({ Orders: [], Clients: [RIO] }));
  await press(screen, "+ Add Order");
  pick(screen, "4"); await settle();
  screen.type(box(screen, "Or type a custom item title"), "Test Piece");
  screen.type(screen.find((n) => n.type === "input" && n.props.type === "number")[0], "350");
  screen.type(box(screen, "e.g. 33101"), "0201");
  assert.deepEqual(notes(screen), [NOTE]);
  await press(screen, "Save Order");
  assert.deepEqual(screen.alerts(), [HELD]);
  assert.deepEqual(db.writes(), []);
  screen.type(box(screen, "e.g. 33101"), "02010");
  await press(screen, "Save Order");
  assert.deepEqual(screen.alerts(), []);
  assert.equal(db.rows.Clients[0].zip, "02010");
});

// ── Send Invoice ──────────────────────────────────────────────────────────────────────────────────────────────────
test("Send Invoice, a new client with an address: a short US ZIP is named at its box, and nothing is saved or sent until it is right", async () => {
  const sent = [];
  const { db, screen } = kept(await ordersTab({ Orders: [], Clients: [] }, { sendEmail: async (m) => { sent.push(m.to); } }));
  await press(screen, "✉ Send Invoice");
  pick(screen, "__new__"); await settle();
  const [paste] = screen.find((n) => n.type === "textarea" && n.props.className === "paste-fill-box");
  paste.props.onPaste({ clipboardData: { files: [], items: [], getData: () => "Rowan Ellis\nrowan@example.com\n12 Coral Way\nIslaMorada, FL 33036\nUSA" }, preventDefault() {} });
  await settle();
  screen.type(box(screen, "Or type a custom item title"), "Test Piece");
  screen.type(screen.find((n) => n.type === "input" && n.props.type === "number")[0], "350");
  screen.type(box(screen, "e.g. 33101"), "3303");
  assert.deepEqual(notes(screen), [NOTE]);
  await press(screen, "Send Invoice →");
  assert.deepEqual(screen.alerts(), [HELD]);
  assert.deepEqual([db.writes(), sent], [[], []], "nothing saved, nothing sent");
  screen.type(box(screen, "e.g. 33101"), "33036-1234");
  assert.deepEqual(notes(screen), []);
  await press(screen, "Send Invoice →");
  assert.deepEqual(screen.alerts(), []);
  assert.deepEqual(sent, ["rowan@example.com"]);
  assert.equal(db.rows.Clients[0].zip, "33036-1234");
});

// ── Admin -> Clients ──────────────────────────────────────────────────────────────────────────────────────────────
async function clientsTab(list = []) {
  const db = fakeAdminDb({ Clients: list, Orders: [] });
  const useOnce = await part("src/lib/useOnce.js");
  const Tab = await component("src/admin/ClientsTab.jsx", {
    ...(await addressBits()), "../lib/adminDb": { adminDb: db.adminDb, adminAction: async () => ({ ok: true }) },
    "../components/PasswordInput": nothing, "../components/PasswordRules": nothing, "../components/CopyButton": nothing,
    "../lib/pwRules": { pwRulesMet: () => true }, "../lib/newPassword": { makePassword: () => "", collectorNote: () => "" },
    "./AskRow": { default: (await part("src/admin/AskRow.jsx", { "../lib/useOnce": useOnce })).default }, "../lib/useOnce": useOnce,
  });
  const screen = draw(Tab);
  await settle();
  return kept({ db, screen });
}

test("Clients, + Add Client: a 4-digit US ZIP gets the note; Save Client waits; five numbers save", async () => {
  const { db, screen } = await clientsTab();
  await press(screen, "+ Add Client");
  screen.type(box(screen, "e.g. Jane Smith"), "Rowan Ellis");
  screen.type(box(screen, "e.g. 123 Main St"), "12 Coral Way");
  screen.type(box(screen, "e.g. Miami"), "IslaMorada");
  const zip = () => box(screen, "e.g. 33101");
  zip().props.onFocus?.({});
  screen.type(zip(), "3303");
  assert.deepEqual(notes(screen), [], "not while typing it");
  zip().props.onBlur?.({});
  assert.deepEqual(notes(screen), [NOTE]);
  await press(screen, "Save Client");
  assert.deepEqual(screen.alerts(), ["Please check the ZIP above."]);
  assert.deepEqual(db.writes(), []);
  screen.type(zip(), "33036");
  await press(screen, "Save Client");
  assert.deepEqual(screen.alerts(), []);
  assert.deepEqual(db.rows.Clients.map((c) => [c.name, c.zip]), [["Rowan Ellis", "33036"]]);
});

test("Clients, Edit: a saved card's ZIP changed to 4 digits waits; control: a Costa Rica card's own postal code saves", async () => {
  const ROWAN = { id: 7, name: "Rowan Ellis", email: "rowan@example.com", phone: null, address: "12 Coral Way", city: "IslaMorada", state: "FL", zip: "33036", country: "USA" };
  const LUZ = { id: 8, name: "Luz Mora", email: "luz@example.com", phone: null, address: "Calle 5", city: "San José", state: "San José", zip: "10101", country: "Costa Rica" };
  {
    const { db, screen } = await clientsTab([ROWAN]);
    await press(screen, "Edit");
    screen.type(box(screen, "e.g. 33101"), "3303");
    assert.deepEqual(notes(screen), [NOTE]);
    await press(screen, "Update Client");
    assert.deepEqual(screen.alerts(), ["Please check the ZIP above."]);
    assert.deepEqual(db.writes(), []);
    screen.type(box(screen, "e.g. 33101"), "33037");
    await press(screen, "Update Client");
    assert.deepEqual(screen.alerts(), []);
    assert.equal(db.rows.Clients[0].zip, "33037");
  }
  {
    const { db, screen } = await clientsTab([LUZ]);
    await press(screen, "Edit");
    screen.type(box(screen, "e.g. 33101"), "1010");
    assert.deepEqual(notes(screen), [], "Costa Rica's postal code is its own");
    await press(screen, "Update Client");
    assert.deepEqual(screen.alerts(), []);
    assert.equal(db.rows.Clients[0].zip, "1010");
  }
});

// ── the order's shipping address pop-up ───────────────────────────────────────────────────────────────────────────
async function addressStep(form, onSave) {
  globalThis.document ||= { activeElement: null };
  const usStates = await load("src/lib/usStates.js");
  const shipAddress = await load("src/lib/shipAddress.js");
  // No page here: the pop-up's own box (its focus and its Tab) is an empty one.
  const room = { querySelectorAll: () => [], querySelector: () => null, contains: () => false };
  const react = { ...React, useRef: (init) => { const r = React.useRef(init); if (r.current === null) r.current = room; return r; } };
  const Dialog = await component("src/admin/ShipAddressDialog.jsx", {
    react, "../lib/shipAddress": shipAddress, "../lib/orderRow": await load("src/lib/orderRow.js"), "./ArtThumb": nothing,
    "./StatePicker": await part("src/admin/StatePicker.jsx", { "../lib/usStates": usStates }),
    "../components/AddressBox": await addressBox(),
  });
  const empty = Object.fromEntries(shipAddress.SHIP_COLUMNS.map((c) => [c, ""]));
  const screen = draw(Dialog, { order: { id: 1, item_title: "Test Piece" }, art: null, clientName: "Rowan Ellis", busy: false,
    prefill: { form: { ...empty, ...form }, from: { client: false, orders: [] } }, onSave, onClose: () => {} });
  await settle();
  const save = async () => { screen.find((n) => n.type === "form")[0].props.onSubmit({ preventDefault() {} }); await settle(); };
  return kept({ screen, save });
}
const ADDRESS = { ship_name: "Rowan Ellis", ship_address: "12 Coral Way", ship_city: "IslaMorada", ship_state: "FL", ship_country: "USA" };
const zipBox = (screen) => {
  const [label] = screen.find((n) => n.type === "label" && screen.text(n).startsWith("ZIP / postal code"));
  return label && screen.find((n) => n.type === "input", label)[0];
};

test("the shipping address pop-up: a 4-digit US ZIP gets the note under the ZIP and Country; Save address waits; five numbers save", async () => {
  const saved = [];
  const { screen, save } = await addressStep({ ...ADDRESS, ship_zip: "3303" }, async (fields) => { saved.push(fields); return null; });
  assert.deepEqual(notes(screen), [NOTE]);
  await save();
  assert.deepEqual(screen.alerts(), [HELD]);
  assert.deepEqual(saved, []);
  const zip = zipBox(screen);
  assert.ok(zip, "the ZIP box");
  screen.type(zip, "33036");
  assert.deepEqual(notes(screen), []);
  await save();
  assert.deepEqual(screen.alerts(), []);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].ship_zip, "33036");
});

test("control: the pop-up saves a Costa Rica address's own postal code as it is", async () => {
  const saved = [];
  const { screen, save } = await addressStep({ ...ADDRESS, ship_state: "San José", ship_country: "Costa Rica", ship_zip: "1010" }, async (fields) => { saved.push(fields); return null; });
  assert.deepEqual(notes(screen), []);
  await save();
  assert.deepEqual(screen.alerts(), []);
  assert.equal(saved[0].ship_zip, "1010");
});

// ── the keyboard ──────────────────────────────────────────────────────────────────────────────────────────────────
// The keyboard a phone shows in every ZIP box (2026-12-16: a collector in London typing "SW1A 1AA" was given a number
// pad, which has no letters): the number pad only for a US address, by the same US test as the note (zipKeys); anywhere
// else, and while nothing written says where, the full keyboard. Each test but the control fails on b6a8f30.
const keyboard = (b) => b.props.inputMode;
test("the keyboard, the rule: the number pad for a US address only; the full keyboard for the UK, Costa Rica and an address not yet placed", async () => {
  const { zipKeys, usAddress, zipNote } = await load("src/lib/addressMatch.js");
  for (const p of [{ country: "USA" }, { country: "United States" }, { country: "us" }, { state: "FL" }, { state: "Florida" }, { state: "PR" }, { country: "USA", state: "" }]) {
    assert.deepEqual([zipKeys(p), usAddress(p)], ["numeric", true], JSON.stringify(p));
  }
  for (const p of [{ country: "United Kingdom" }, { country: "Costa Rica", state: "San José" }, { state: "London" }, { state: "San José" }, { country: "Canada", state: "ON" }]) {
    assert.deepEqual([zipKeys(p), usAddress(p)], ["text", false], JSON.stringify(p));
  }
  for (const p of [{}, { zip: "SW1A 1AA" }, { country: " ", state: "" }, null, undefined]) {
    assert.deepEqual([zipKeys(p), usAddress(p)], ["text", null], JSON.stringify(p));
  }
  assert.equal(zipNote({ zip: "0201" }), NOTE, "control: the note still reads an address not yet placed as the US (the shop is in the US)");
});

test("the keyboard, Admin's forms: New Order, a collector missing their ZIP, Send Invoice, Clients and the shipping address pop-up", async () => {
  {
    const { screen } = await newOrderWithNewClient();
    const zip = () => box(screen, "e.g. 33101");
    screen.type(box(screen, "e.g. USA"), "United Kingdom");
    assert.equal(keyboard(zip()), "text", "New Order, the UK");
    screen.type(box(screen, "e.g. USA"), "USA");
    assert.equal(keyboard(zip()), "numeric", "New Order, the US");
  }
  {
    const RIO = { id: 4, name: "Rio Vale", email: "rio@example.com", phone: "305 555 0100", address: "8 Bay Rd", city: "Miami", state: "FL", zip: "", country: "USA" };
    const { screen } = kept(await ordersTab({ Orders: [], Clients: [RIO] }));
    await press(screen, "+ Add Order");
    pick(screen, "4"); await settle();
    assert.equal(keyboard(box(screen, "e.g. 33101")), "numeric", "a US collector on file missing their ZIP");
  }
  {
    const { screen } = kept(await ordersTab({ Orders: [], Clients: [] }));
    await press(screen, "✉ Send Invoice");
    pick(screen, "__new__"); await settle();
    const [paste] = screen.find((n) => n.type === "textarea" && n.props.className === "paste-fill-box");
    paste.props.onPaste({ clipboardData: { files: [], items: [], getData: () => "Ada Lowe\nada@example.com\n10 Downing Street\nLondon SW1A 2AA\nUnited Kingdom" }, preventDefault() {} });
    await settle();
    assert.equal(keyboard(box(screen, "e.g. 33101")), "text", "Send Invoice, a new client in the UK");
  }
  {
    const { screen } = await clientsTab();
    await press(screen, "+ Add Client");
    assert.equal(keyboard(box(screen, "e.g. 33101")), "text", "+ Add Client, nothing yet says where");
    screen.type(box(screen, "e.g. USA"), "USA");
    assert.equal(keyboard(box(screen, "e.g. 33101")), "numeric", "+ Add Client, the US");
  }
  {
    const LUZ = { id: 8, name: "Luz Mora", email: "luz@example.com", phone: null, address: "Calle 5", city: "San José", state: "San José", zip: "10101", country: "Costa Rica" };
    const { screen } = await clientsTab([LUZ]);
    await press(screen, "Edit");
    assert.equal(keyboard(box(screen, "e.g. 33101")), "text", "Edit, a Costa Rica card");
  }
  {
    const { screen } = await addressStep({ ...ADDRESS, ship_zip: "33036" }, async () => null);
    assert.equal(keyboard(zipBox(screen)), "numeric", "the pop-up, a US address");
  }
  {
    const { screen } = await addressStep({ ...ADDRESS, ship_state: "", ship_country: "United Kingdom", ship_zip: "SW1A 1AA" }, async () => null);
    assert.equal(keyboard(zipBox(screen)), "text", "the pop-up, the UK");
  }
});

test("calm, never a dialog: the note is a quiet line (16px, the plum of Did you mean), and no alert(), confirm() or prompt()", () => {
  const css = read("src/addressBox.css");
  const rule = css.match(/\.addr-zip-note \{([^}]*)\}/);
  assert.ok(rule, "the note's own style");
  assert.match(rule[1], /font-size:16px/);
  assert.match(rule[1], /color:#8e3f6f/);
  for (const f of ["src/components/AddressBox.jsx", "src/admin/OrdersTab.jsx", "src/admin/ClientsTab.jsx", "src/admin/ShipAddressDialog.jsx"]) {
    assert.doesNotMatch(read(f), /\b(window\.)?(alert|confirm|prompt)\(/, f);
  }
});
