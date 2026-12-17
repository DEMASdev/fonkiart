// A collector saved with a name and an address, and NO email and NO phone, through every way in (Andy, 2026-12-16:
// "There were a few failures trying to add a client it was missing email and phone which we didn't have and it was not
// letting us please fix it"). The cause was a deploy, not the code: f9c21da (email optional) was pushed at 16:45, Vercel
// skipped its build, and the old Admin (email required) stayed live until 4f75401 deployed it at about 17:05. These hold
// the line on every door: Clients (+ Add Client, Edit, From a picture, Paste, From Telegram) and New Order (+ New client,
// From a picture, Paste, From Telegram, and a collector on file with no phone). The database answering "email can't be
// empty" (23502, until db/2026-12-16-clients-email-optional.sql is run) is said in one calm line on both screens.
// Invented names only. FAKE data only. Run: node --test tests/nameOnlyCollector.test.js
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { component, draw, part, settle } from "./parts/screen.js";
import { fakeAdminDb } from "./parts/adminFake.js";
import { addressBits, nothing, ordersTab } from "./parts/adminScreens.js";

// Every screen drawn is closed after its test, passed or failed (an open one keeps Telegram's list polling).
const drawn = [];
const kept = (t) => { drawn.push(t.screen); return t; };
afterEach(() => { for (const s of drawn.splice(0)) s.close(); });

// Name and address only: what Andy had for the collectors that would not save.
const TYPED = "Rowan Ellis\n12 Coral Way\nIslaMorada, FL 33036";
const REFUSED = { message: 'null value in column "email" of relation "Clients" violates not-null constraint', code: "23502" };
const NO_EMAIL_DB = /the shop's database still asks every collector for an email/;

const photo = () => new File([new Uint8Array([137, 80, 78, 71])], "chat.png", { type: "image/png" });
const byLabel = (screen, label) => screen.find((n) => n.props["aria-label"] === label);
const fileBox = (screen, scope) => screen.find((n) => n.type === "input" && n.props.type === "file" && !n.props.capture, scope)[0];
const choose = async (screen, input) => { input.props.onChange({ target: { files: [photo()], value: "C:\\fakepath\\x" } }); await settle(); };
const box = (screen, placeholder) => {
  const [b] = screen.find((n) => n.type === "input" && n.props.placeholder === placeholder);
  assert.ok(b, `a box showing "${placeholder}"`);
  return b;
};
const pasteBox = (screen) => screen.find((n) => n.type === "textarea" && n.props.className === "paste-fill-box")[0];
const paste = async (screen, text) => {
  const p = pasteBox(screen);
  assert.ok(p, "Paste the collector's details");
  p.props.onPaste({ clipboardData: { files: [], items: [], getData: () => text }, preventDefault() {} });
  await settle();
};
// "From Telegram": one draft of name and address only, as a chat would send it.
function telegram() {
  const asked = [];
  let list = [{ id: "5550009-30", at: "2026-12-16T17:40:00Z", from: "Andy", kind: "text", text: TYPED, piece: null, price: null, found: { first: "Rowan", last: "Ellis", city: "IslaMorada", state: "FL" } }];
  const act = async (kind, body = {}) => {
    asked.push(kind);
    if (kind === "intake-list") return { drafts: structuredClone(list) };
    if (kind === "intake-drop") { list = list.filter((d) => d.id !== body.id); return { ok: true }; }
    throw new Error(`unexpected ${kind}`);
  };
  return { act, asked };
}
const openDraft = async (screen) => {
  await screen.press("From Telegram (1)"); await settle();
  screen.find((n) => n.type === "button" && n.props.className === "btn-p tg-open")[0].props.onClick(); await settle();
};

// ── Admin -> Clients ──
async function clientsTab(list = [], { readPicture, telegram: tg, fail } = {}) {
  const db = fakeAdminDb({ Clients: list, Orders: [] }, { fail });
  const useOnce = await part("src/lib/useOnce.js");
  const Tab = await component("src/admin/ClientsTab.jsx", {
    ...(await addressBits({ readPicture, telegram: tg })), "../lib/adminDb": { adminDb: db.adminDb, adminAction: async () => ({ ok: true }) },
    "../components/PasswordInput": nothing, "../components/PasswordRules": nothing, "../components/CopyButton": nothing,
    "../lib/pwRules": { pwRulesMet: () => true }, "../lib/newPassword": { makePassword: () => "", collectorNote: () => "" },
    "./AskRow": { default: (await part("src/admin/AskRow.jsx", { "../lib/useOnce": useOnce })).default }, "../lib/useOnce": useOnce,
  });
  const screen = draw(Tab);
  await settle();
  return kept({ db, screen });
}
// What a saved card holds that matters here.
const card = (c) => [c.name, c.email, c.phone || "", c.address, c.city, c.zip];
const SAVED = ["Rowan Ellis", null, "", "12 Coral Way", "IslaMorada", "33036"];
const saveClient = async (screen, label = "Save Client") => { await screen.press(label); await settle(); };
const noError = (screen) => {
  assert.deepEqual(screen.alerts(), []);
  assert.doesNotMatch(screen.text(), /wasn't saved|Add the collector's name|doesn't look right/);
};

test("Clients, + Add Client: a name and an address, no email, no phone: saved", async () => {
  const { db, screen } = await clientsTab();
  await screen.press("+ Add Client"); await settle();
  screen.type(box(screen, "e.g. Jane Smith"), "Rowan Ellis");
  screen.type(box(screen, "e.g. 123 Main St"), "12 Coral Way");
  screen.type(box(screen, "e.g. Miami"), "IslaMorada");
  screen.type(box(screen, "e.g. 33101"), "33036");
  await saveClient(screen);
  noError(screen);
  assert.deepEqual(db.rows.Clients.map(card), [SAVED]);
  assert.doesNotMatch(screen.text(), /New Client/, "the form closed");
});

test("Clients, Edit: a card with no email and no phone updates, and stays without them", async () => {
  const ROWAN = { id: 7, name: "Rowan Ellis", email: null, phone: null, address: "12 Coral Way", city: "Miami", state: "FL", zip: "33036", country: "USA" };
  const { db, screen } = await clientsTab([ROWAN]);
  await screen.press("Edit"); await settle();
  assert.match(screen.text(), /Edit Client/);
  screen.type(box(screen, "e.g. Miami"), "IslaMorada");
  await saveClient(screen, "Update Client");
  noError(screen);
  assert.deepEqual(db.rows.Clients.map(card), [SAVED]);
  assert.equal(db.writes().filter(([op]) => op === "update").length, 1);
});

test("Clients, From a picture: name and address read, no email, no phone: Save Client keeps them", async () => {
  const { db, screen } = await clientsTab([], { readPicture: async () => TYPED });
  byLabel(screen, "From a picture")[0].props.onClick(); await settle();
  await choose(screen, fileBox(screen, screen.find((n) => n.props.role === "dialog")[0]));
  assert.equal(box(screen, "e.g. Jane Smith").props.value, "Rowan Ellis");
  assert.equal(box(screen, "e.g. jane@email.com").props.value, "");
  await saveClient(screen);
  noError(screen);
  assert.deepEqual(db.rows.Clients.map(card), [SAVED]);
});

test("Clients, Paste the collector's details: name and address only: Save Client keeps them", async () => {
  const { db, screen } = await clientsTab();
  await screen.press("+ Add Client"); await settle();
  await paste(screen, TYPED);
  assert.equal(box(screen, "e.g. Miami").props.value, "IslaMorada");
  await saveClient(screen);
  noError(screen);
  assert.deepEqual(db.rows.Clients.map(card), [SAVED]);
});

test("Clients, From Telegram: a draft of name and address only: Save Client keeps them, and the draft goes", async () => {
  const tg = telegram();
  const { db, screen } = await clientsTab([], { telegram: tg.act });
  await openDraft(screen);
  assert.equal(box(screen, "e.g. Jane Smith").props.value, "Rowan Ellis");
  await saveClient(screen);
  noError(screen);
  assert.deepEqual(db.rows.Clients.map(card), [SAVED]);
  assert.ok(tg.asked.includes("intake-drop"), "the draft deleted once saved");
});

test("Clients: the database still asking for an email: one calm line, the form kept; control: the same card saves once it doesn't", async () => {
  const fail = { "Clients.insert": REFUSED };
  const { db, screen } = await clientsTab([], { fail });
  await screen.press("+ Add Client"); await settle();
  await paste(screen, TYPED);
  await saveClient(screen);
  assert.match(screen.text(), NO_EMAIL_DB);
  assert.doesNotMatch(screen.text(), /try again/i, "never 'try again', which could not work");
  assert.match(screen.text(), /New Client/, "the form stays, with what was typed");
  assert.equal(db.rows.Clients.length, 0);
  delete fail["Clients.insert"];
  await saveClient(screen);
  noError(screen);
  assert.deepEqual(db.rows.Clients.map(card), [SAVED]);
});

// ── Admin -> Orders -> + Add Order ──
const pickClient = (screen, value) => {
  const [sel] = screen.find((n) => n.type === "select" && screen.find((o) => o.type === "option" && o.props.value === value, n).length > 0);
  assert.ok(sel, `a list offering ${value}`);
  sel.props.onChange({ target: { value } });
};
const item = (screen) => {
  screen.type(box(screen, "Or type a custom item title"), "Tide Pool");
  screen.type(screen.find((n) => n.type === "input" && n.props.type === "number")[0], "850");
};
const saveOrder = async (screen) => { await screen.press("Save Order"); await settle(); };
const orderOf = (o) => [o.client_name, o.client_email, o.ship_address, o.ship_city, o.ship_zip];
const ORDER = ["Rowan Ellis", "", "12 Coral Way", "IslaMorada", "33036"];
const savedBoth = (db, screen) => {
  assert.deepEqual(screen.alerts(), []);
  assert.deepEqual(db.rows.Clients.map(card), [SAVED], "the card: name and address, email null, no phone");
  assert.deepEqual(db.rows.Orders.map(orderOf), [ORDER], "the order, with its ship-to");
  assert.doesNotMatch(screen.text(), /New Order/, "the form closed");
};

test("New Order, + New client: a name and an address, no email, no phone: the card and the order both save", async () => {
  const { db, screen } = kept(await ordersTab({ Orders: [], Clients: [] }));
  await screen.press("+ Add Order"); await settle();
  pickClient(screen, "__manual__"); await settle();
  screen.type(box(screen, "e.g. Jane"), "Rowan");
  screen.type(box(screen, "e.g. Smith"), "Ellis");
  screen.type(box(screen, "e.g. 123 Main St"), "12 Coral Way");
  screen.type(box(screen, "e.g. Miami"), "IslaMorada");
  screen.type(box(screen, "e.g. 33101"), "33036");
  item(screen);
  await saveOrder(screen);
  savedBoth(db, screen);
});

test("New Order, + New client from a picture: name and address read, no email, no phone: Save Order saves", async () => {
  const { db, screen } = kept(await ordersTab({ Orders: [], Clients: [] }, { readPicture: async () => TYPED }));
  byLabel(screen, "From a picture")[0].props.onClick(); await settle();
  await choose(screen, fileBox(screen, screen.find((n) => n.props.role === "dialog")[0]));
  assert.equal(box(screen, "e.g. Jane").props.value, "Rowan");
  assert.equal(box(screen, "e.g. jane@email.com").props.value, "");
  assert.equal(box(screen, "e.g. +1 305 000 0000").props.value, "");
  item(screen);
  await saveOrder(screen);
  savedBoth(db, screen);
});

test("New Order, Paste the collector's details: name and address only: Save Order saves", async () => {
  const { db, screen } = kept(await ordersTab({ Orders: [], Clients: [] }));
  await screen.press("+ Add Order"); await settle();
  pickClient(screen, "__manual__"); await settle();
  await paste(screen, TYPED);
  assert.equal(box(screen, "e.g. Miami").props.value, "IslaMorada");
  item(screen);
  await saveOrder(screen);
  savedBoth(db, screen);
});

test("New Order, From Telegram: a draft of name and address only: Save Order saves, and the draft goes", async () => {
  const tg = telegram();
  const { db, screen } = kept(await ordersTab({ Orders: [], Clients: [] }, { telegram: tg.act }));
  await openDraft(screen);
  assert.equal(box(screen, "e.g. Jane").props.value, "Rowan");
  item(screen);
  await saveOrder(screen);
  savedBoth(db, screen);
  assert.ok(tg.asked.includes("intake-drop"));
});

test("New Order, a collector on file with no phone and no email: \"Some info is missing\" offers the boxes, and never stops Save Order", async () => {
  const ROWAN = { id: 7, name: "Rowan Ellis", email: null, phone: null, address: "12 Coral Way", city: "IslaMorada", state: "FL", zip: "33036", country: "USA" };
  const { db, screen } = kept(await ordersTab({ Orders: [], Clients: [ROWAN] }));
  await screen.press("+ Add Order"); await settle();
  pickClient(screen, "7"); await settle();
  assert.match(screen.text(), /Some info is missing for this client\. Fill in what you know:/);
  assert.equal(box(screen, "e.g. +1 305 000 0000").props.value, "", "the phone box, empty, left empty");
  item(screen);
  await saveOrder(screen);
  assert.deepEqual(screen.alerts(), []);
  assert.deepEqual(db.rows.Orders.map(orderOf), [ORDER], "saved, with the card's address as its ship-to");
  assert.deepEqual(db.writes().filter(([, t]) => t === "Clients"), [], "nothing typed, so the card is left as it is");
});

test("New Order: the database still asking for an email: one calm line, no order; control: the same order saves once it doesn't", async () => {
  const fail = { "Clients.insert": REFUSED };
  const { db, screen } = kept(await ordersTab({ Orders: [], Clients: [] }, { opts: { fail } }));
  await screen.press("+ Add Order"); await settle();
  pickClient(screen, "__manual__"); await settle();
  await paste(screen, TYPED);
  item(screen);
  await saveOrder(screen);
  assert.deepEqual(screen.alerts(), ["⚠ The new client wasn't saved, so the order wasn't either: the shop's database still asks every collector for an email. Add one to save them today; keeping collectors without one needs a one-time change by Andy."]);
  assert.equal(db.rows.Orders.length, 0);
  assert.match(screen.text(), /New Order/, "the form stays");
  delete fail["Clients.insert"];
  await saveOrder(screen);
  savedBoth(db, screen);
});
