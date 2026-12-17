// A collector kept with no email (Andy, 2026-12-16, "290a": "Yes. Kept by name and address, and the email-only parts,
// like receipts and the Collectors Room, just skip them"). Admin -> Clients saves them with email null; New Order picks
// them by their card's id, so two collectors with no email stay two people; every email-only step says so in one calm
// line and sends nothing. Invented names only. Run: node --test tests/noEmailCollector.test.js
import { test } from "node:test";
import assert from "node:assert/strict";
import { component, draw, load, part, settle, quiet } from "./parts/screen.js";
import { fakeAdminDb } from "./parts/adminFake.js";
import { addressBits, nothing, DATA } from "./parts/adminScreens.js";

const ROWAN = { id: 7, name: "Rowan Ellis", email: null, phone: "", address: "12 Coral Way", city: "Miami", state: "FL", zip: "33133", country: "USA" };
const MARA = { id: 8, name: "Mara Quinn", email: null, phone: "", address: "4 Bay Rd", city: "Tampa", state: "FL", zip: "33602", country: "USA" };
const ANA = { id: 1, name: "Ana Test", email: "ana@example.com", phone: "", address: "1 Palm Way", city: "Miami", state: "FL", zip: "33101", country: "USA" };
const NO_INVOICE = "No email on file: add one to send an invoice.";
const NO_SENT = "No email on file, so no email was sent.";
const NO_ROOM = "No email on file: add one to give them a Collectors Room password.";
const REFUSED = { message: 'null value in column "email" of relation "Clients" violates not-null constraint', code: "23502" };

// The database answering "email can't be empty" (Postgres 23502) to a new card, as a NOT NULL column would.
const refusing = (db) => ({ from: (table) => {
  const q = db.adminDb.from(table);
  if (table !== "Clients") return q;
  return { ...q, insert: (rows) => { db.refused = rows; const r = { select: () => r, single: () => r, then: (ok, bad) => Promise.resolve({ data: null, error: REFUSED }).then(ok, bad) }; return r; } };
} });

async function clientsTab(list, { refuse } = {}) {
  const db = fakeAdminDb({ Clients: list, Orders: [] });
  const actions = [];
  const useOnce = await part("src/lib/useOnce.js");
  const Tab = await component("src/admin/ClientsTab.jsx", {
    ...(await addressBits()), "../lib/adminDb": { adminDb: refuse ? refusing(db) : db.adminDb, adminAction: async (...a) => { actions.push(a); return { ok: true }; } },
    "../components/PasswordInput": { default: (p) => ({ type: "input", props: { ...p, "data-password": true } }) }, "../components/PasswordRules": nothing, "../components/CopyButton": nothing,
    "../lib/pwRules": { pwRulesMet: () => true }, "../lib/newPassword": { makePassword: () => "Kp7m-Xr4t-Wq9z", collectorNote: () => "" },
    "./AskRow": { default: (await part("src/admin/AskRow.jsx", { "../lib/useOnce": useOnce })).default }, "../lib/useOnce": useOnce,
  });
  const screen = draw(Tab);
  await settle();
  const box = (ph) => screen.find((n) => n.type === "input" && n.props.placeholder === ph)[0];
  return { db, screen, box, actions };
}

async function ordersTab(tables, { sendEmail = async () => {}, statusMail = false } = {}) {
  const db = fakeAdminDb(tables);
  globalThis.window ||= { location: { origin: "https://shop.example" } };
  const shipCost = await load("src/lib/shipCost.js");
  const adminAction = async () => ({});
  const Tab = await component("src/admin/OrdersTab.jsx", {
    "../lib/supabase": { BREVO_SENDER: { name: "Test Shop", email: "shop@example.com" } },
    "../lib/adminDb": { adminDb: db.adminDb, adminAction },
    "./ShipCost": await part("src/admin/ShipCost.jsx", { "../lib/adminDb": { adminAction }, "../lib/shipCost": shipCost, "../lib/shipLabel": await load("src/lib/shipLabel.js"), "./InfoTip": nothing }),
    "../lib/shipCost": shipCost,
    "../lib/adminLink": await load("src/lib/adminLink.js"),
    "../utils/helpers": { sendEmail },
    // statusMail: a status change that emails, as Confirmed, Paid, Shipped and Delivered do.
    "../lib/adminEmails": { invoiceEmail: () => ({ heading: "Invoice", content: "<p>Invoice</p>" }), statusEmailFor: () => (statusMail ? { subject: "Your order", heading: "Hi", content: "<p>Hi</p>" } : null) },
    "../lib/invoiceView": { invoiceLink: (origin, token) => `${origin}/?invoice=${token}`, findArtwork: () => null },
    "../lib/invoiceNumber": await load("src/lib/invoiceNumber.js"),
    "../components/CopyButton": nothing, "./ArtThumb": nothing, "./CouponAsk": nothing, "./CartsLeft": nothing, "./ShipAddressDialog": nothing, "./ShipPanel": nothing,
    "./OrderDialog": await part("src/admin/OrderDialog.jsx", { "./ArtThumb": nothing }),
    ...(await addressBits()),
    "../lib/orderStatus": await load("src/lib/orderStatus.js"),
    "../lib/tracking": await load("src/lib/tracking.js"),
    "../lib/shipAddress": await load("src/lib/shipAddress.js"),
    "../lib/orderRow": await load("src/lib/orderRow.js"),
    "../lib/payWays": await load("src/lib/payWays.js"),
  });
  const screen = draw(Tab, { data: DATA, action: null, onActionHandled() {}, onPending() {} });
  await settle();
  const press = async (label) => { await screen.press(label); await settle(); };
  const box = (ph) => screen.find((n) => n.type === "input" && n.props.placeholder === ph)[0];
  const list = () => screen.find((n) => n.type === "select" && screen.find((o) => o.type === "option" && o.props.value === "__manual__" || o.props?.value === "__new__", n).length > 0)[0];
  const pick = (value) => list().props.onChange({ target: { value } });
  const item = () => { screen.type(box("Or type a custom item title"), "Tide Study"); screen.type(screen.find((n) => n.type === "input" && n.props.type === "number")[0], "420"); };
  return { db, screen, press, box, list, pick, item };
}
const options = (sel) => sel.children.filter((o) => o.type === "option").map((o) => [o.props.value, o.children.join("")]);

test("Clients: a collector saved with no email keeps email null, reads '—' on the list, and is found by name", async () => {
  const { db, screen, box, actions } = await clientsTab([]);
  await screen.press("+ Add Client"); await settle();
  assert.match(screen.text(), /Email(?! \*)/, "the email box has no star");
  screen.type(box("e.g. Jane Smith"), "Rowan Ellis");
  screen.type(box("e.g. 123 Main St"), "12 Coral Way");
  await settle();
  assert.match(screen.text(), new RegExp(NO_ROOM.replace(/[.:]/g, "\\$&")), "the Collectors Room says why it waits");
  assert.equal(screen.find((n) => n.props?.["data-password"]).length, 0, "no password box with no email");
  assert.equal(screen.has("Make one for me"), false);
  await screen.press("Save Client"); await settle();
  assert.equal(db.rows.Clients.length, 1);
  assert.equal(db.rows.Clients[0].email, null, "null, never an empty string");
  assert.equal(db.rows.Clients[0].name, "Rowan Ellis");
  assert.equal(actions.length, 0, "no password and nothing sent");
  assert.match(screen.text(), /Rowan Ellis\s*—/);
  screen.type(screen.find((n) => n.type === "input" && n.props.className === "crm-search")[0], "rowan"); await settle();
  assert.match(screen.text(), /Rowan Ellis/);
});

test("Clients: a typed email that isn't one says so and saves nothing; control: a real one saves, lower-cased", async () => {
  const { db, screen, box } = await clientsTab([]);
  await screen.press("+ Add Client"); await settle();
  screen.type(box("e.g. Jane Smith"), "Rowan Ellis");
  screen.type(box("e.g. jane@email.com"), "rowan@"); await settle();
  await screen.press("Save Client"); await settle();
  assert.equal(db.rows.Clients.length, 0);
  assert.match(screen.text(), /That email doesn't look right/);
  screen.type(box("e.g. jane@email.com"), "Rowan@Example.com"); await settle();
  await screen.press("Save Client"); await settle();
  assert.deepEqual(db.rows.Clients.map((c) => c.email), ["rowan@example.com"]);
});

test("Clients: a database that still asks for an email says so in one calm line", async () => {
  const { db, screen, box } = await clientsTab([], { refuse: true });
  await screen.press("+ Add Client"); await settle();
  screen.type(box("e.g. Jane Smith"), "Rowan Ellis"); await settle();
  await screen.press("Save Client"); await settle();
  assert.equal(db.refused[0].email, null);
  assert.match(screen.text(), /the shop's database still asks every collector for an email/);
});

test("New Order: two collectors with no email are two choices, by id, and each order keeps its own name", async () => {
  for (const [id, name] of [["7", "Rowan Ellis"], ["8", "Mara Quinn"]]) {
    const t = await ordersTab({ Orders: [], Clients: [ROWAN, MARA, ANA] });
    await t.press("+ Add Order");
    const offered = options(t.list()).filter(([v]) => /^\d+$/.test(v));
    assert.deepEqual(offered, [["7", "Rowan Ellis — no email"], ["8", "Mara Quinn — no email"], ["1", "Ana Test — ana@example.com"]]);
    t.pick(id); await settle();
    t.item();
    await t.press("Save Order");
    assert.deepEqual(t.screen.alerts(), []);
    assert.equal(t.db.rows.Orders.length, 1);
    assert.equal(t.db.rows.Orders[0].client_name, name);
    assert.equal(t.db.rows.Orders[0].client_email, "");
  }
});

test("New Order: + New client with no email saves the card with email null, then the order", async () => {
  const t = await ordersTab({ Orders: [], Clients: [] });
  await t.press("+ Add Order");
  t.pick("__manual__"); await settle();
  assert.equal(t.screen.find((n) => n.type === "label" && n.children.join("") === "Email *").length, 0, "no star on Email");
  t.screen.type(t.box("e.g. Jane"), "Rowan");
  t.screen.type(t.box("e.g. Smith"), "Ellis");
  t.item();
  await t.press("Save Order");
  assert.deepEqual(t.screen.alerts(), []);
  assert.deepEqual(t.db.rows.Clients.map((c) => [c.name, c.email]), [["Rowan Ellis", null]]);
  assert.deepEqual(t.db.rows.Orders.map((o) => [o.client_name, o.client_email]), [["Rowan Ellis", ""]]);
});

test("Send Invoice: a collector with no email says so before and after the tap, and nothing is saved or sent", async () => {
  const sent = [];
  const t = await ordersTab({ Orders: [], Clients: [ROWAN, ANA] }, { sendEmail: async (m) => { sent.push(m); } });
  await t.press("✉ Send Invoice");
  t.pick("7"); await settle();
  assert.match(t.screen.text(), /No email on file: add one to send an invoice\./);
  t.item();
  await quiet(async () => { await t.press("Send Invoice →"); });
  assert.deepEqual(t.screen.alerts(), [`⚠ ${NO_INVOICE}`]);
  assert.equal(sent.length, 0);
  assert.deepEqual(t.db.writes(), []);
  // + New client with no email: the same line, nothing written.
  t.pick("__new__"); await settle();
  t.screen.type(t.box("e.g. Jane"), "Mara");
  await quiet(async () => { await t.press("Send Invoice →"); });
  assert.deepEqual(t.screen.alerts(), [`⚠ ${NO_INVOICE}`]);
  assert.equal(sent.length, 0);
  assert.deepEqual(t.db.writes(), []);
});

test("control: Send Invoice to a collector with an email still sends it", async () => {
  const sent = [];
  const t = await ordersTab({ Orders: [], Clients: [ROWAN, ANA] }, { sendEmail: async (m) => { sent.push(m); } });
  await t.press("✉ Send Invoice");
  t.pick("1"); await settle();
  assert.doesNotMatch(t.screen.text(), /No email on file/);
  t.item();
  await quiet(async () => { await t.press("Send Invoice →"); });
  assert.equal(sent.length, 1);
  assert.equal(t.db.rows.Orders[0].client_email, "ana@example.com");
});

const order = (more) => ({ id: 31, item_title: "Tide Study", amount: 420, status: "pending", created_at: "2026-12-16T12:00:00Z", ...more });
const statusTo = async (t, status) => {
  const [sel] = t.screen.find((n) => n.type === "select" && n.props["aria-label"] === "Status");
  sel.props.onChange({ target: { value: status } }); await settle();
};

test("a status that would email: with no email it says so under the status and sends nothing; control: with one it sends", async () => {
  for (const [client_email, client_name, says, mails] of [["", "Rowan Ellis", true, 0], ["ana@example.com", "Ana Test", false, 1]]) {
    const sent = [];
    const t = await ordersTab({ Orders: [order({ client_email, client_name })], Clients: [ROWAN, ANA] }, { statusMail: true, sendEmail: async (m) => { sent.push(m); } });
    if (!client_email) assert.match(t.screen.text(), /No email on file/, "the row says it has no email");
    await quiet(() => statusTo(t, "confirmed"));
    assert.equal(t.db.rows.Orders[0].status, "confirmed");
    assert.equal(sent.length, mails);
    assert.equal(t.screen.text().includes(NO_SENT), says);
  }
});

test("Pickup for a collector with no email: one calm line and Save, no Send; it saves and sends nothing", async () => {
  const sent = [];
  const paid = order({ status: "paid", client_email: "", client_name: "Rowan Ellis", ship_name: "Rowan Ellis", ship_address: "12 Coral Way", ship_city: "Miami", ship_state: "FL", ship_zip: "33133", ship_country: "USA" });
  const t = await ordersTab({ Orders: [paid], Clients: [ROWAN] }, { statusMail: true, sendEmail: async (m) => { sent.push(m); } });
  await t.press("Ship");
  const [way] = t.screen.find((n) => n.type === "button" && /^Pickup/.test(t.screen.text(n)));
  way.props.onClick(); await settle();
  assert.match(t.screen.text(), /No email on file, so nothing is sent to the collector\./);
  assert.equal(t.screen.has("Send"), false);
  await quiet(() => t.press("Save"));
  assert.equal(t.db.rows.Orders[0].tracking_carrier, "pickup");
  assert.equal(sent.length, 0);
});
