// The State box (src/admin/StatePicker.jsx) and Paste to fill (src/admin/PasteToFill.jsx), drawn by themselves.
// Andy, 2026-12-14: "the state doesn't have a drop down neither auto finishes when i enter the first letters of the
// state, like Mic... michiga or FL / florida or i can just click select it from the drop down" and "there should be an
// intuitive text box area where i can paste info and try to guess organize the info of the new client then i can save
// or fix it". Run: node --test tests/statePicker.test.js
import { test } from "node:test";
import assert from "node:assert/strict";
import { React, draw, read } from "./parts/screen.js";
import { addressBits } from "./parts/adminScreens.js";

const bits = await addressBits();
const StatePicker = bits["./StatePicker"].default;
const PasteToFill = bits["./PasteToFill"].default;
const KEY = (key) => ({ key, preventDefault() {}, stopPropagation() {} });

// A form holding one State box, as New Order, the address pop-up, Clients and Ships from do.
function form(start = "", country = "USA") {
  const kept = { value: start, blurs: 0 };
  const Host = (p) => {
    const [value, setValue] = React.useState(start);
    kept.value = value;
    return { type: StatePicker, props: { value, country: p.country, onChange: setValue, onBlur: () => { kept.blurs += 1; } } };
  };
  const screen = draw(Host, { country });
  const box = () => screen.find((n) => n.type === "input")[0];
  const names = () => screen.find((n) => n.props.role === "option").map((n) => screen.text(n));
  const on = () => screen.find((n) => n.props.role === "option" && n.props["aria-selected"]).map((n) => screen.text(n));
  return { screen, kept, box, names, on };
}

test("typing the first letters offers the states that fit, best first; Enter keeps the 2-letter code", () => {
  const f = form();
  f.screen.type(f.box(), "Mic");
  assert.equal(f.box().props["aria-expanded"], true);
  assert.deepEqual(f.names(), ["Michigan MI"]);
  assert.deepEqual(f.on(), ["Michigan MI"], "the best one is ready for Enter");
  f.box().props.onKeyDown(KEY("Enter"));
  assert.equal(f.kept.value, "MI", "the order keeps the code");
  assert.equal(f.box().props.value, "Michigan", "the box shows the name");
  assert.equal(f.box().props["aria-expanded"], false, "the list closes");

  f.screen.type(f.box(), "flo");
  assert.equal(f.names()[0], "Florida FL");
  f.box().props.onKeyDown(KEY("Enter"));
  assert.equal(f.kept.value, "FL");
  f.screen.close();
});

test("the arrow keys walk the list, round and round; Escape closes it without choosing", () => {
  const f = form();
  f.screen.type(f.box(), "new");
  const all = f.names();
  assert.ok(all.length >= 4 && all.includes("New York NY"));
  assert.equal(f.on()[0], all[0]);
  f.box().props.onKeyDown(KEY("ArrowDown"));
  assert.equal(f.on()[0], all[1]);
  f.box().props.onKeyDown(KEY("ArrowUp"));
  f.box().props.onKeyDown(KEY("ArrowUp"));
  assert.equal(f.on()[0], all[all.length - 1], "up from the first goes to the last");
  f.box().props.onKeyDown(KEY("Escape"));
  assert.equal(f.names().length, 0);
  assert.equal(f.kept.value, "new", "nothing chosen: what was typed stays");
  f.screen.close();
});

test("a click or a tap on a name chooses it; the small arrow opens the whole list", () => {
  const f = form();
  const all = f.screen.find((n) => n.type === "button")[0];
  assert.match(all.props["aria-label"], /Show every state/);
  all.props.onClick();
  assert.equal(f.names().length, 56, "the 50 states, DC and the territories");
  const fl = f.screen.find((n) => n.props.role === "option" && f.screen.text(n) === "Florida FL")[0];
  fl.props.onClick();
  assert.equal(f.kept.value, "FL");
  assert.equal(f.box().props.value, "Florida");
  f.screen.close();
});

test("leaving the box keeps the code when what was typed can only be one state; anything else stays as typed", () => {
  const f = form();
  f.screen.type(f.box(), "florida");
  f.box().props.onBlur({});
  assert.equal(f.kept.value, "FL");
  assert.equal(f.kept.blurs, 1, "the form hears it too (the address pop-up fills Country on it)");
  f.box().props.onFocus({ target: {} });
  f.screen.type(f.box(), "Ontario");
  f.box().props.onBlur({});
  assert.equal(f.kept.value, "Ontario", "not a US state: kept as typed");
  f.screen.close();
});

test("an order that already holds a state shows it as it is: a code by its name, a name as written", () => {
  assert.equal(form("FL").box().props.value, "Florida");
  assert.equal(form("Florida").box().props.value, "Florida");
  assert.equal(form("Bavaria").box().props.value, "Bavaria");
});

test("outside the US it is a plain State / Province box, with no list", () => {
  const f = form("", "Costa Rica");
  assert.equal(f.box().props.placeholder, "State / Province");
  assert.equal(f.box().props.role, undefined);
  f.screen.type(f.box(), "San José");
  assert.equal(f.kept.value, "San José");
  assert.equal(f.names().length, 0);
  assert.equal(f.screen.find((n) => n.type === "button").length, 0);
  f.screen.close();
});

test("built into the page: no browser list, no browser pop-ups", () => {
  for (const file of ["src/admin/StatePicker.jsx", "src/admin/PasteToFill.jsx"]) {
    const src = read(file);
    assert.doesNotMatch(src, /<select|<datalist|\b(alert|confirm|prompt)\(/, file);
  }
  for (const file of ["src/admin/OrdersTab.jsx", "src/admin/ShipAddressDialog.jsx", "src/admin/ClientsTab.jsx", "src/admin/ShipsFrom.jsx"]) {
    assert.match(read(file), /<StatePicker\b/, `${file} uses the one State box`);
  }
});

// Paste to fill
function paste(only) {
  const got = { fields: null, keys: null, cleared: 0 };
  const screen = draw(PasteToFill, { only, onFill: (fields, keys) => { got.fields = fields; got.keys = keys; }, onClear: () => { got.cleared += 1; } });
  const box = () => screen.find((n) => n.type === "textarea")[0];
  return { screen, got, box };
}
const SAMPLE = "Jane Smith\njane@example.com\n(305) 555-0100\n1 Palm Way Apt 2\nMiami, FL 33101\nUSA\nloves the minis";

test("Paste to fill: a pasted block fills the boxes at once and says what it filled; the rest stays in sight", () => {
  const p = paste();
  assert.match(p.screen.text(), /Paste the collector's details/);
  let stopped = false;
  p.box().props.onPaste({ clipboardData: { getData: () => SAMPLE }, preventDefault() { stopped = true; } });
  assert.equal(stopped, true);
  assert.deepEqual(p.got.fields, { first: "Jane", last: "Smith", email: "jane@example.com", phone: "(305) 555-0100", street: "1 Palm Way Apt 2", city: "Miami", state: "FL", zip: "33101", country: "USA" });
  assert.match(p.screen.text(), /Filled in: first name, last name, email, phone, street, city, state, ZIP, country\. Marked in pink; check them, then save\./);
  assert.match(p.screen.text(), /Not placed, check by hand: loves the minis/);
  p.screen.press("Clear");
  assert.equal(p.got.cleared, 1);
  assert.equal(p.box().props.value, "");
  assert.doesNotMatch(p.screen.text(), /Filled in|Not placed/);
  p.screen.close();
});

test("Paste to fill: typed in, then Fill in; nothing recognisable says so and fills nothing", () => {
  const p = paste();
  p.screen.type(p.box(), "see you at the show");
  p.screen.press("Fill in");
  assert.equal(p.got.fields, null);
  assert.match(p.screen.text(), /Nothing here looked like a name, email, phone or address/);
  p.screen.close();
});

test("Paste to fill on Send Invoice: only name, email and phone are filled; the address shows as not placed", () => {
  const p = paste(["first", "last", "email", "phone"]);
  p.screen.type(p.box(), SAMPLE);
  p.screen.press("Fill in");
  assert.deepEqual(p.got.keys, ["first", "last", "email", "phone"]);
  assert.match(p.screen.text(), /Not placed, check by hand: loves the minis 1 Palm Way Apt 2 Miami FL 33101 USA/);
  p.screen.close();
});
