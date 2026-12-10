// The category name on the art cards (the shop's grid and the New, Specials, Sold and Cart cards) is the
// collection's title, set like a gallery plaque: bigger than before, centred on its own line, in the brand pink
// (not the title's white), on a small plaque of deep ink inside a gold hairline frame, with real
// space before the title. The owner, 2026-12-09: "The category name if possible even bigger and in the middle
// some what, also maybe in different color, so its more visible and separated".
// The plaque carries the contrast by itself: pink on it must be 4.5:1 or more even over a pure white painting,
// wherever it hangs. Since 2026-12-09 it sits on the dark panel under the picture (tests/wideCaption.test.js), and
// the shop's collection headings wear the same plaque (tests/shopByCollection.test.js).
// Control: the rule before this change (20px white letters, left-aligned, no plaque) fails these tests.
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
const over = ([r, g, b, a], under) => [r, g, b].map((c, i) => a * c + (1 - a) * under[i]);
const rgba = (s) => s?.match(/^rgba\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\)$/)?.slice(1).map(Number);

// The plaque's contrast over the worst case, a pure white painting (and over black, the other end).
function plaqueContrast(r) {
  const text = propOf(r, "color"), bg = rgba(propOf(r, "background"));
  if (!/^#[0-9a-f]{6}$/i.test(text || "") || !bg) return 0;
  const t = lum(hex(text));
  return Math.min(ratio(t, lum(over(bg, [255, 255, 255]))), ratio(t, lum(over(bg, [0, 0, 0]))));
}

test("it is bigger than before (20px) and stays 600, in capitals", () => {
  assert.ok(rule, "a .card-cat rule exists");
  assert.ok(parseFloat(prop("font-size")) > 20, `font-size ${prop("font-size")}`);
  assert.equal(prop("font-size"), "24px");
  assert.equal(prop("font-weight"), "600");
  assert.equal(prop("text-transform"), "uppercase");
});

test("it is centred across the card, on a line of its own", () => {
  assert.equal(prop("align-self"), "center", "the plaque sits in the middle of the card");
  assert.equal(prop("text-align"), "center", "a name that wraps stays centred line by line");
  // the space after the last letter (letter-spacing) is given back on the left, so the words are truly centred
  const ls = prop("letter-spacing");
  assert.match(prop("padding") || "", new RegExp(`calc\\(\\s*14px \\+ ${ls.replace(".", "\\.")}\\s*\\)$`));
  assert.ok(parseFloat(prop("margin-bottom")) >= 12, `real space before the title (${prop("margin-bottom")})`);
});

test("its colour is the brand pink, not the title's white", () => {
  assert.equal(prop("color").toLowerCase(), "#df88b7");
  const title = css.match(/^\.card-title\s*\{([^}]*)\}/m)?.[1] ?? "";
  assert.notEqual(propOf(title, "color")?.toLowerCase(), prop("color").toLowerCase());
});

test("the plaque is the same deep ink as the shop's collection headings, framed by a gold hairline", () => {
  const wallInk = propOf(css.match(/^\.wall-plaque\s*\{([^}]*)\}/m)?.[1] ?? "", "background");
  assert.ok(wallInk, "the collection heading's plaque is found");
  assert.equal(prop("background"), wallInk);
  assert.equal(prop("border"), "1px solid #b8923f");
  assert.equal(prop("text-shadow"), "none", "no halo is needed on the plaque");
});

test("pink on the plaque is 4.5:1 or more over any painting, even pure white", () => {
  const cr = plaqueContrast(rule);
  assert.ok(cr >= 4.5, `contrast ${cr.toFixed(2)}`);
  assert.ok(cr >= 5.5, `measured margin kept: ${cr.toFixed(2)}`); // 5.64 today
});

test("only the brand colours are used: pink, gold and the deep ink (no cream, no green)", () => {
  const colours = rule.match(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi) ?? [];
  for (const c of colours) assert.ok(/^(#df88b7|#b8923f|rgba\(10,8,6,[.\d]+\))$/i.test(c), `unexpected colour ${c}`);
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

test("control: the rule before this change fails the size, centring, colour and contrast tests", () => {
  const old = ruleOf(".card-cat { font-size:20px;font-weight:600;line-height:1.2;letter-spacing:.12em;text-transform:uppercase;color:rgba(255,255,255,.8);margin-bottom:4px; }");
  assert.ok(!(parseFloat(propOf(old, "font-size")) > 20));
  assert.notEqual(propOf(old, "text-align"), "center");
  assert.notEqual(propOf(old, "color"), "#df88b7");
  assert.equal(plaqueContrast(old), 0);
  // and a plaque too thin to carry the contrast is caught
  assert.ok(plaqueContrast(ruleOf(".card-cat { color:#df88b7;background:rgba(10,8,6,.5); }")) < 4.5);
});
