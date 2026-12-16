// Send Invoice's ways to pay, on a phone (2026-12-16, 390 wide): "Credit Card (Stripe)" stood in a narrow column over
// three lines, its note in another column beside it. Now each way is its box, then its name (kept on one line) with a
// short note beside it, or under it when the line is too narrow: one line on a computer, two clean ones on a phone.
// The note for the card is shorter: "(exact amount, nothing to paste)". Fonts stay 16px and up.
// Each test but the controls fails on 50eaac5. FAKE data only. Run: node --test tests/invoicePayRows.test.js
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { quiet, read, settle } from "./parts/screen.js";
import { DATA, ordersTab } from "./parts/adminScreens.js";

const drawn = [];
afterEach(() => { for (const s of drawn.splice(0)) s.close(); });
async function invoiceForm(data = DATA) {
  const t = await ordersTab({ Orders: [], Clients: [] }, { data });
  drawn.push(t.screen);
  await quiet(async () => { await t.screen.press("✉ Send Invoice"); await settle(); });
  return t.screen;
}
const words = (screen, n) => screen.text(n).replace(/\s+/g, " ").trim();

test("each way to pay: its box, then its name (one piece) and its note (another), never loose words in a row", async () => {
  const screen = await invoiceForm({ ...DATA, settings: { paypalHandle: "@TestShopPP" } });
  const rows = screen.find((n) => n.type === "label" && n.props.className === "o-pay");
  const seen = rows.map((label) => {
    const [tick] = screen.find((n) => n.type === "input" && n.props.type === "checkbox", label);
    assert.ok(tick, "a box to tick");
    assert.equal(label.props.style, undefined, "dressed by its class, not by a style of its own");
    const name = screen.find((n) => n.props.className === "o-pay-name", label).map((n) => words(screen, n));
    const what = screen.find((n) => n.props.className === "o-pay-what", label).map((n) => words(screen, n));
    return [...name, ...what];
  });
  assert.deepEqual(seen, [
    ["💜 Zelle"],
    ["🔵 Venmo", "(handle from Settings)"],
    ["💰 Cash App", "(cashtag from Settings)"],
    ["💙 PayPal", "(email or @name from Settings)"],
    ["💳 Credit Card (Stripe)", "(exact amount, nothing to paste)"],
  ]);
});

test("control: the ticks still choose the ways, as before (Zelle on by default; the card ticked is kept)", async () => {
  const screen = await invoiceForm();
  const tickFor = (word) => {
    const [label] = screen.find((n) => n.type === "label" && screen.text(n).includes(word));
    return screen.find((n) => n.type === "input" && n.props.type === "checkbox", label)[0];
  };
  assert.equal(tickFor("Zelle").props.checked, true);
  assert.equal(tickFor("Credit Card").props.checked, false);
  tickFor("Credit Card").props.onChange({ target: { checked: true } }); await settle();
  assert.equal(tickFor("Credit Card").props.checked, true);
});

test("the layout: the box in its own column, the name never broken, the note wrapping under it on a narrow line; 16px and up", () => {
  const css = read("src/admin/adminTight.css");
  const rule = (sel) => { const m = css.match(new RegExp(`${sel.replace(/[.]/g, "\\.")} \\{([^}]*)\\}`)); assert.ok(m, sel); return m[1]; };
  assert.match(rule(".orders-tab .o-pay"), /display:grid;grid-template-columns:auto minmax\(0, 1fr\)/);
  assert.match(rule(".orders-tab .o-pay-words"), /display:flex;flex-wrap:wrap/);
  assert.match(rule(".orders-tab .o-pay-name"), /white-space:nowrap/);
  assert.match(rule(".orders-tab .o-pay-what"), /color:var\(--muted\)/);
  for (const sel of [".orders-tab .o-pay", ".orders-tab .o-pay-words", ".orders-tab .o-pay-name", ".orders-tab .o-pay-what"]) {
    for (const [, px] of rule(sel).matchAll(/font-size:(\d+)px/g)) assert.ok(Number(px) >= 16, `${sel}: ${px}px`);
  }
  assert.doesNotMatch(read("src/admin/OrdersTab.jsx"), /client pays the exact amount, nothing to paste/, "the long note is gone");
});
