// Admin -> Orders -> New Order -> + New client: Paste the collector's details, end to end on the real screen.
// Andy, 2026-12-14: "there should be an intuitive text box area where i can paste info and try to guess organize the
// info of the new client then i can save or fix it". FAKE data only. Run: node --test tests/ordersPaste.test.js
import { test } from "node:test";
import assert from "node:assert/strict";
import { settle } from "./parts/screen.js";
import { ordersTab } from "./parts/adminScreens.js";

const SAMPLE = "Jane Smith\njane@example.com\n(305) 555-0100\n1 Palm Way Apt 2\nMiami, FL 33101\nUSA\nloves the minis";
const box = (screen, placeholder) => {
  const [b] = screen.find((n) => n.type === "input" && n.props.placeholder === placeholder);
  assert.ok(b, `a box showing "${placeholder}"`);
  return b;
};
const marked = (screen) => screen.find((n) => typeof n.props.className === "string" && n.props.className.split(" ").includes("is-guessed")).length;
async function newClient(tables = { Orders: [], Clients: [] }) {
  const t = await ordersTab(tables);
  await t.screen.press("+ Add Order"); await settle();
  const [sel] = t.screen.find((n) => n.type === "select" && t.screen.find((o) => o.type === "option" && o.props.value === "__manual__", n).length > 0);
  sel.props.onChange({ target: { value: "__manual__" } }); await settle();
  const pasteBox = () => t.screen.find((n) => n.type === "textarea" && n.props.className === "paste-fill-box")[0];
  return { ...t, pasteBox };
}

test("a paste fills every box at once, each marked softly; touching a box takes its mark away; Save keeps it all", async () => {
  const { db, screen, pasteBox } = await newClient();
  assert.ok(pasteBox(), "the paste box sits at the top of a new client");
  pasteBox().props.onPaste({ clipboardData: { getData: () => SAMPLE }, preventDefault() {} }); await settle();
  assert.equal(box(screen, "e.g. Jane").props.value, "Jane");
  assert.equal(box(screen, "e.g. Smith").props.value, "Smith");
  assert.equal(box(screen, "e.g. jane@email.com").props.value, "jane@example.com");
  assert.equal(box(screen, "e.g. +1 305 000 0000").props.value, "(305) 555-0100");
  assert.equal(box(screen, "e.g. 123 Main St").props.value, "1 Palm Way Apt 2");
  assert.equal(box(screen, "e.g. Miami").props.value, "Miami");
  assert.equal(box(screen, "e.g. FL").props.value, "Florida", "the State box shows the name of the code it keeps");
  assert.equal(box(screen, "e.g. 33101").props.value, "33101");
  assert.equal(box(screen, "e.g. USA").props.value, "USA");
  assert.equal(marked(screen), 9);
  assert.match(screen.text(), /Not placed, check by hand: loves the minis/, "nothing is lost without a word");
  assert.equal(db.rows.Clients.length, 0, "nothing saved by the paste itself");

  screen.type(box(screen, "e.g. Jane"), "Janet");
  assert.equal(marked(screen), 8, "the box just fixed is no longer marked");

  screen.type(box(screen, "Or type a custom item title"), "Test Piece");
  screen.type(screen.find((n) => n.type === "input" && n.props.type === "number")[0], "350");
  await screen.press("Save Order"); await settle();
  assert.deepEqual(screen.alerts(), []);
  const [c] = db.rows.Clients;
  assert.equal(c.name, "Janet Smith");
  assert.equal(c.email, "jane@example.com");
  assert.equal(c.address, "1 Palm Way Apt 2");
  assert.equal(c.state, "FL");
  const [o] = db.rows.Orders;
  assert.deepEqual([o.ship_name, o.ship_address, o.ship_city, o.ship_state, o.ship_zip, o.ship_country], ["Janet Smith", "1 Palm Way Apt 2", "Miami", "FL", "33101", "USA"]);
});

test("Clear puts the boxes back as they were before the paste", async () => {
  const { screen, pasteBox } = await newClient();
  screen.type(box(screen, "e.g. 123 Main St"), "typed by hand");
  pasteBox().props.onPaste({ clipboardData: { getData: () => SAMPLE }, preventDefault() {} }); await settle();
  assert.equal(box(screen, "e.g. 123 Main St").props.value, "1 Palm Way Apt 2");
  await screen.press("Clear"); await settle();
  assert.equal(box(screen, "e.g. Jane").props.value, "");
  assert.equal(box(screen, "e.g. 123 Main St").props.value, "typed by hand");
  assert.equal(box(screen, "e.g. USA").props.value, "USA");
  assert.equal(marked(screen), 0);
});

test("the form ends in one bar: Save Order and Cancel, with what went wrong said beside them", async () => {
  const { screen } = await newClient();
  const bar = () => screen.find((n) => n.props.className === "o-form-bar")[0];
  assert.ok(bar());
  const labels = screen.find((n) => n.type === "button", bar()).map((n) => screen.text(n));
  assert.deepEqual(labels, ["Save Order", "Cancel"]);
  await screen.press("Save Order"); await settle();
  assert.equal(screen.find((n) => n.props.role === "alert", bar()).length, 1, "the message sits in the bar");
  screen.find((n) => n.type === "button" && screen.text(n) === "Cancel", bar())[0].props.onClick();
  await settle();
  assert.equal(screen.find((n) => n.props.className === "o-form-bar").length, 0, "Cancel closes the form");
});
