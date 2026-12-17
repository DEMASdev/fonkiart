// The State box has room for the whole name, wherever Admin asks for an address (2026-12-17: on a phone, New Client
// showed "North Carolin"). The box shows the name and keeps the code; it sat in half a phone's line, or a quarter of
// New Order's on a computer, columns sized for a 2-letter code. Now City and State share one line (.addr-line,
// src/admin/statePicker.css) that gives each its full room: side by side where the line holds both, each on a line of
// its own where it does not. ZIP and Country stay a pair. Both tests fail on 5bc1a3b. Invented collectors only.
// Run: node --test tests/stateRoom.test.js
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { React, addressBox, component, draw, load, part, quiet, read, settle } from "./parts/screen.js";
import { fakeAdminDb } from "./parts/adminFake.js";
import { addressBits, nothing, ordersTab } from "./parts/adminScreens.js";

const drawn = [];
const kept = (t) => { drawn.push(t.screen); return t; };
afterEach(() => { for (const s of drawn.splice(0)) s.close(); });

// The longest name the box can show, "Northern Mariana Islands", is 11.53em wide in the shop's DM Sans (measured in
// Chrome, 2026-12-17: 184.4px at 16px, 196px at 17px). "North Carolina" is 6.68em.
const LONGEST_EM = 11.53;
const px = (css, selector, prop) => {
  const rule = css.match(new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{([^}]*)\\}`));
  assert.ok(rule, `${selector} is in the CSS`);
  const m = rule[1].match(new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`));
  assert.ok(m, `${selector} sets ${prop}`);
  return m[1].trim();
};

test("the shared line: each box starts at the room the longest name needs, with the box's own padding, arrow and border", () => {
  const css = read("src/admin/statePicker.css");
  assert.match(px(css, ".addr-line", "display"), /^flex$/);
  assert.match(px(css, ".addr-line", "flex-wrap"), /^wrap$/, "a line too narrow for two puts each on its own");
  const flex = px(css, ".addr-line > *", "flex");
  const basis = flex.match(/^1 1 calc\(([\d.]+)em \+ (\d+)px\)$/);
  assert.ok(basis, `each box grows and shrinks from a set width: ${flex}`);
  assert.equal(px(css, ".addr-line > *", "min-width"), "0", "and never pushes the page sideways");
  // The room inside the box: its left padding (the widest of Admin's boxes), the arrow's room on the right, the border.
  const arrow = parseFloat(px(css, ".state-pick > input", "padding-right"));
  const index = read("src/index.css");
  const left = Math.max(...[".fld input,.fld textarea,.fld select", ".ship-dlg-field input"].map((s) => parseFloat(px(index, s, "padding").split(/\s+/)[1])));
  assert.ok(Number(basis[1]) >= LONGEST_EM, `${basis[1]}em holds "Northern Mariana Islands" (${LONGEST_EM}em)`);
  assert.ok(Number(basis[2]) >= arrow + left + 2, `${basis[2]}px holds the arrow (${arrow}px), the padding (${left}px) and the border`);
  // The address pop-up's grid gives the line its whole width.
  assert.equal(px(css, ".ship-dlg-form > .addr-line", "grid-column"), "1 / -1");
});

// Every State box drawn on a screen, and those on a shared line.
const homes = (screen) => {
  const boxes = screen.find((n) => /(^| )state-pick( |$)/.test(String(n.props.className || "")));
  const onLine = new Set(screen.find((n) => n.props.className === "addr-line").flatMap((l) => screen.find((n) => boxes.includes(n), l)));
  return { boxes: boxes.length, onLine: boxes.filter((b) => onLine.has(b)).length };
};
const pick = (screen, value) => {
  const [sel] = screen.find((n) => n.type === "select" && screen.find((o) => o.type === "option" && o.props.value === value, n).length > 0);
  assert.ok(sel, `a list offering ${value}`);
  sel.props.onChange({ target: { value } });
};
const press = async (screen, label) => { await quiet(async () => { await screen.press(label); await settle(); }); };
const MARA = { id: 9, name: "Mara Quinn", email: "mara@example.com", phone: "", address: "", city: "", state: "", zip: "", country: "" };

test("every State box in Admin sits on the shared line: New Order, Send Invoice, a client missing details, Clients, the address pop-up", async () => {
  // New Order, + New client.
  let t = kept(await ordersTab({ Orders: [], Clients: [MARA] }));
  await press(t.screen, "+ Add Order");
  pick(t.screen, "__manual__"); await settle();
  assert.deepEqual(homes(t.screen), { boxes: 1, onLine: 1 }, "New Order, + New client");
  // New Order, a collector on the list with no address yet.
  pick(t.screen, "9"); await settle();
  assert.match(t.screen.text(), /Mara Quinn/);
  assert.deepEqual(homes(t.screen), { boxes: 1, onLine: 1 }, "New Order, a client missing details");

  // Send Invoice, + New client.
  t = kept(await ordersTab({ Orders: [], Clients: [MARA] }));
  await press(t.screen, "✉ Send Invoice");
  pick(t.screen, "__new__"); await settle();
  assert.deepEqual(homes(t.screen), { boxes: 0, onLine: 0 }, "control: no address asked until one is given");
  // A pasted address opens the invoice's address lines (Paste to fill).
  const [paste] = t.screen.find((n) => n.type === "textarea" && n.props.className === "paste-fill-box");
  assert.ok(paste, "Paste the collector's details");
  paste.props.onPaste({ clipboardData: { files: [], items: [], getData: () => "Rowan Ellis\nrowan@example.com\n12 Coral Way\nIslaMorada, FL 33036" }, preventDefault() {} });
  await settle();
  assert.deepEqual(homes(t.screen), { boxes: 1, onLine: 1 }, "Send Invoice, + New client, with an address");

  // Clients, + Add Client.
  const db = fakeAdminDb({ Clients: [], Orders: [] });
  const useOnce = await part("src/lib/useOnce.js");
  const Clients = await component("src/admin/ClientsTab.jsx", {
    ...(await addressBits()), "../lib/adminDb": { adminDb: db.adminDb, adminAction: async () => ({ ok: true }) },
    "../components/PasswordInput": nothing, "../components/PasswordRules": nothing, "../components/CopyButton": nothing,
    "../lib/pwRules": { pwRulesMet: () => true }, "../lib/newPassword": { makePassword: () => "", collectorNote: () => "" },
    "./AskRow": { default: (await part("src/admin/AskRow.jsx", { "../lib/useOnce": useOnce })).default }, "../lib/useOnce": useOnce,
  });
  const clients = kept({ screen: draw(Clients) }).screen;
  await settle();
  await press(clients, "+ Add Client");
  assert.match(clients.text(), /New Client/);
  assert.deepEqual(homes(clients), { boxes: 1, onLine: 1 }, "Clients, New Client");

  // The order's shipping address pop-up.
  globalThis.document ||= { activeElement: null };
  const shipAddress = await load("src/lib/shipAddress.js");
  const room = { querySelectorAll: () => [], querySelector: () => null, contains: () => false };
  const react = { ...React, useRef: (init) => { const r = React.useRef(init); if (r.current === null) r.current = room; return r; } };
  const Dialog = await component("src/admin/ShipAddressDialog.jsx", {
    react, "../lib/shipAddress": shipAddress, "../lib/orderRow": await load("src/lib/orderRow.js"), "./ArtThumb": nothing,
    "./StatePicker": await part("src/admin/StatePicker.jsx", { "../lib/usStates": await load("src/lib/usStates.js") }),
    "../components/AddressBox": await addressBox(),
  });
  const empty = Object.fromEntries(shipAddress.SHIP_COLUMNS.map((c) => [c, ""]));
  const dialog = kept({ screen: draw(Dialog, { order: { id: 1, item_title: "Test Piece" }, art: null, clientName: "Rowan Ellis", busy: false,
    prefill: { form: { ...empty, ship_country: "USA" }, from: { client: false, orders: [] } }, onSave: async () => null, onClose: () => {} }) }).screen;
  await settle();
  assert.deepEqual(homes(dialog), { boxes: 1, onLine: 1 }, "the address pop-up");
  // control: the pop-up still asks every line, in order, City and State together.
  const labels = dialog.find((n) => n.props.className === "ship-label-text").map((n) => dialog.text(n));
  assert.deepEqual(labels, shipAddress.SHIP_FIELDS.map(([, label]) => label));
  const [line] = dialog.find((n) => n.props.className === "addr-line");
  assert.deepEqual(dialog.find((n) => n.props.className === "ship-label-text", line).map((n) => dialog.text(n)),
    shipAddress.SHIP_FIELDS.filter(([c]) => c === "ship_city" || c === "ship_state").map(([, label]) => label));
});
