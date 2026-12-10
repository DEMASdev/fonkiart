// The category name on the art cards (the New, Specials and Cart cards) is the collection's title, set like a gallery
// label's eyebrow: bigger than before, centred on its own line, in its own colour (not the title's ink), with real
// space before the title. The owner, 2026-12-09: "The category name if possible even bigger and in the middle
// some what, also maybe in different color, so its more visible and separated".
// Since the owner's "no black" the same day ("We don't like tha black ... Find a better order / combo no black") it has
// no plaque: it stands on the card's white wall label (tests/wideCaption.test.js) in the shop's rose, which must be
// 4.5:1 or more on that white by itself, and the shop's collection headings wear the same rose (tests/shopByCollection.test.js).
// Controls: the rule before the plaque (20px white letters, left-aligned) and the dark plaque of 2026-12-09 both fail.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const css = read("src/index.css");
const ruleOf = (sheet) => sheet.match(/^\.card-cat\s*\{([^}]*)\}/m)?.[1] ?? "";
const propOf = (rule, name) => rule.match(new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;]+)`))?.[1].trim();
const rule = ruleOf(css);
const prop = (name) => propOf(rule, name);

// WCAG 2 relative luminance and contrast
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
// The label it stands on: the card's own panel under the picture.
const label = propOf(css.match(/^\.card-over\s*\{([^}]*)\}/m)?.[1] ?? "", "background");

// The name's contrast on the label, by itself: no plaque of its own may carry it.
function nameContrast(r, ground = label) {
  const text = propOf(r, "color");
  if (!/^#[0-9a-f]{6}$/i.test(text || "") || !/^#[0-9a-f]{6}$/i.test(ground || "")) return 0;
  return ratio(lum(hex(text)), lum(hex(ground)));
}

test("it is bigger than before (20px) and stays 600, in capitals", () => {
  assert.ok(rule, "a .card-cat rule exists");
  assert.ok(parseFloat(prop("font-size")) > 20, `font-size ${prop("font-size")}`);
  assert.equal(prop("font-size"), "24px");
  assert.equal(prop("font-weight"), "600");
  assert.equal(prop("text-transform"), "uppercase");
});

test("it is centred across the card, on a line of its own", () => {
  assert.equal(prop("align-self"), "center", "the name sits in the middle of the card");
  assert.equal(prop("text-align"), "center", "a name that wraps stays centred line by line");
  // the space after the last letter (letter-spacing) is given back on the left, so the words are truly centred
  const ls = prop("letter-spacing");
  assert.equal(prop("padding"), `0 0 0 ${ls}`);
  assert.ok(parseFloat(prop("margin-bottom")) >= 12, `real space before the title (${prop("margin-bottom")})`);
});

test("its colour is the shop's rose, the same as the collection headings, not the title's ink", () => {
  assert.equal(prop("color").toLowerCase(), "#b0528a");
  const title = css.match(/^\.card-title\s*\{([^}]*)\}/m)?.[1] ?? "";
  assert.notEqual(propOf(title, "color")?.toLowerCase(), prop("color").toLowerCase());
  assert.equal(propOf(css.match(/^\.wall-title\s*\{([^}]*)\}/m)?.[1] ?? "", "color"), prop("color"), "the walls' names wear the same rose");
});

test("no plaque: no fill and no frame of its own, it stands on the card's white label", () => {
  assert.equal(label, "#ffffff", "the label under the picture is white");
  assert.equal(prop("background"), undefined, "no fill behind the name");
  assert.equal(prop("border"), undefined, "no frame round the name");
  assert.equal(prop("text-shadow"), "none", "no halo");
});

test("the rose on the white label is 4.5:1 or more by itself", () => {
  const cr = nameContrast(rule);
  assert.ok(cr >= 4.5, `contrast ${cr.toFixed(2)}`); // 4.75 today
});

test("only the shop's rose is used (no cream, no green, no black)", () => {
  const colours = rule.match(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi) ?? [];
  assert.ok(colours.length >= 1, "control: its colour is read");
  for (const c of colours) assert.ok(/^#b0528a$/i.test(c), `unexpected colour ${c}`);
});

test("a long name wraps inside the card instead of running out of it", () => {
  assert.equal(prop("max-width"), "100%");
  assert.equal(prop("overflow-wrap"), "anywhere");
  assert.equal(prop("text-wrap"), "balance");
});

test("there is one rule for it, so no later rule undoes it", () => {
  assert.equal([...css.matchAll(/\.card-cat\s*\{/g)].length, 1);
});

test("weight 600 of DM Sans is actually loaded, so it is not a smeared fake bold", () => {
  assert.match(read("index.html"), /family=DM\+Sans:wght@[0-9;]*600/);
});

test("controls: the rule before the plaque, the brand pink alone, and the dark plaque of 2026-12-09 all fail", () => {
  const old = ruleOf(".card-cat { font-size:20px;font-weight:600;line-height:1.2;letter-spacing:.12em;text-transform:uppercase;color:rgba(255,255,255,.8);margin-bottom:4px; }");
  assert.ok(!(parseFloat(propOf(old, "font-size")) > 20));
  assert.notEqual(propOf(old, "text-align"), "center");
  assert.notEqual(propOf(old, "color"), "#b0528a");
  assert.equal(nameContrast(old), 0);
  // the brand pink straight on the white label is too faint to read
  assert.ok(nameContrast(ruleOf(".card-cat { color:#df88b7; }")) < 4.5);
  // the dark plaque the owner turned down: a fill and a frame of its own, and not the rose
  const plaque = ruleOf(".card-cat { align-self:center;max-width:100%;font-size:24px;font-weight:600;line-height:1.15;letter-spacing:.18em;text-transform:uppercase;color:#df88b7;text-align:center;text-wrap:balance;overflow-wrap:anywhere;margin-bottom:12px;padding:6px 14px 6px calc(14px + .18em);background:rgba(10,8,6,.86);border:1px solid #b8923f;border-radius:2px;text-shadow:none; }");
  assert.notEqual(propOf(plaque, "background"), undefined);
  assert.notEqual(propOf(plaque, "border"), undefined);
  assert.notEqual(propOf(plaque, "color"), "#b0528a");
});
