// The category name on the art cards (the small capitals above the painting's title, in the shop's grid
// and on the New, Specials, Sold and Cart cards) must stand out from the title: 20px, weight 600
// (Andy, 2026-12-08: "more bolded and bigger ... does not blend with the names of the paintings").
// Positive control: the old rule (16px, no weight) fails the size and weight tests.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const css = read("src/index.css");
const rule = css.match(/^\.card-cat\s*\{([^}]*)\}/m)?.[1] ?? "";
const prop = (name) => rule.match(new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;]+)`))?.[1].trim();

test("the category line is 20px, weight 600", () => {
  assert.ok(rule, "a .card-cat rule exists");
  assert.equal(prop("font-size"), "20px");
  assert.equal(prop("font-weight"), "600");
});
test("its uppercase, spacing and colour are unchanged", () => {
  assert.equal(prop("text-transform"), "uppercase");
  assert.equal(prop("letter-spacing"), ".12em");
  assert.equal(prop("color"), "rgba(255,255,255,.8)");
});
test("no later rule shrinks it back", () => {
  assert.equal([...css.matchAll(/\.card-cat\s*\{/g)].length, 1);
});
test("weight 600 of DM Sans is actually loaded, so it is not a smeared fake bold", () => {
  assert.match(read("index.html"), /family=DM\+Sans:wght@[0-9;]*600/);
});
test("control: the old rule would fail", () => {
  const old = ".card-cat { font-size:16px;letter-spacing:.12em;text-transform:uppercase; }";
  assert.ok(!/font-size:\s*20px/.test(old) && !/font-weight:\s*600/.test(old));
});
