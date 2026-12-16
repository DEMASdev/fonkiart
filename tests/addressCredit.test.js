// The free address data is credited where it shows (2026-12-16). The list of suggestions always said "© OpenStreetMap
// contributors", but a check answered by the US Census ("Did you mean …?", "✓ Address found") said nothing of where it
// came from. Now the line under a check names its source, in the same quiet style as the list's: "Source: U.S. Census
// Bureau" for the Census, "© OpenStreetMap contributors" for OpenStreetMap. It sits beside what a screen reader
// announces, not inside it, and goes with the line it belongs to.
// Each test but the controls fails on 50eaac5. FAKE data only. Run: node --test tests/addressCredit.test.js
import { test } from "node:test";
import assert from "node:assert/strict";
import { React, addressBox, draw, load, read, settle } from "./parts/screen.js";

const CENSUS = "Source: U.S. Census Bureau";
const OSM = "© OpenStreetMap contributors";
const TYPED = { street: "12 Coral Wy", city: "IslaMorada", state: "FL", zip: "33036", country: "USA" };
const BETTER = { street: "12 Coral Way", city: "IslaMorada", state: "FL", zip: "33036", country: "USA" };

// A form as the site's have it: the five parts in its own state, the street box inside; the server answers `from`.
async function form(start, from, found = [BETTER]) {
  const AddressBox = (await addressBox({ findAddresses: async () => ({ found, from }) })).default;
  const box = { parts: { ...start } };
  function Form() {
    const [parts, setParts] = React.useState(box.parts);
    box.parts = parts;
    return { type: "div", props: { children: [{ type: AddressBox, props: { parts, placeholder: "123 Main St", onStreet: (v) => setParts((p) => ({ ...p, street: v })), onPick: (p) => setParts((x) => ({ ...x, ...p })) } }] } };
  }
  const screen = draw(Form);
  const credit = () => screen.find((n) => n.props.className === "addr-say-credit").map((n) => screen.text(n));
  const status = () => screen.find((n) => n.props.role === "status").map((n) => screen.text(n));
  return { screen, box, credit, status };
}
const checked = async (t) => { const R = await load("src/lib/addressMatch.js"); t.mock.timers.tick(R.CHECK_WAIT_MS + 10); await settle(); };

test("a check the Census answered: Did you mean, with the Census credited under it; Use this keeps it under ✓ Address found", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const f = await form(TYPED, "census");
  await checked(t);
  assert.match(f.status()[0], /^Did you mean: 12 Coral Way, IslaMorada, FL 33036\?/);
  assert.deepEqual(f.credit(), [CENSUS]);
  for (const s of f.screen.find((n) => n.props.role === "status")) {
    assert.doesNotMatch(f.screen.text(s), /Census|OpenStreetMap/, "the credit is not read out with the line");
  }
  f.screen.press("Use this"); await settle();
  assert.deepEqual(f.status(), ["✓ Address found"]);
  assert.deepEqual(f.credit(), [CENSUS], "the address found came from the Census too");
  t.mock.timers.reset();
});

test("a check OpenStreetMap answered (the Census found nothing): its makers are credited, as in the list", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const f = await form(TYPED, "osm");
  await checked(t);
  assert.match(f.status()[0], /^Did you mean/);
  assert.deepEqual(f.credit(), [OSM]);
  t.mock.timers.reset();
});

test("control: Keep mine takes the line and its credit away; an answer with no source credits no one", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const f = await form(TYPED, "census");
  await checked(t);
  f.screen.press("Keep mine"); await settle();
  assert.deepEqual([f.status(), f.credit()], [[], []]);
  const g = await form(TYPED, "");
  await checked(t);
  assert.match(g.status()[0], /^Did you mean/);
  assert.deepEqual(g.credit(), [], "no source named, none made up");
  t.mock.timers.reset();
});

test("the credit looks like the list's: quiet, 16px, the same muted plum", () => {
  const css = read("src/addressBox.css");
  const rule = (sel) => { const m = css.match(new RegExp(`${sel.replace(/[.]/g, "\\.")} \\{([^}]*)\\}`)); assert.ok(m, sel); return m[1]; };
  const list = rule(".addr-credit"), line = rule(".addr-say-credit");
  for (const prop of ["font-size", "color", "line-height"]) {
    const of = (r) => r.match(new RegExp(`${prop}:([^;]+)`))?.[1];
    assert.equal(of(line), of(list), prop);
  }
  assert.match(read("src/components/AddressBox.jsx"), /census: "Source: U\.S\. Census Bureau"/);
});
