// A shopper must see which typing box they are in. Every typing box used to switch the browser's ring
// off and put nothing, or a faint colour, in its place. The box being typed in now wears a ring, and
// nothing may switch it off. Read from the source files; no browser.
//
// THE COLOUR IS GOLD, BY ANDY'S RULING (2026-12-08): "I like the picture you showed me in gold outline".
// He chose the glowing gold outline over the dark ring after being told that gold measures 2.9:1 on the
// white page and 2.1:1 on the pink Collectors section (the usual minimum is 3:1), and that it sits close
// to the Contact boxes' thin gold border. It is his design call: these tests pin his choice, they do not
// re-argue it. The dark Collectors Room keeps its light ring with no glow.
import { test } from "node:test";
import assert from "node:assert/strict";
import { read } from "./parts/screen.js";

const lum = (hex) => {
  const c = hex.replace("#", "").match(/../g).map((h) => parseInt(h, 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// The ring Andy chose: gold, 3px, a 2px gap, and a soft gold glow (a page can turn the glow off with --ring-glow).
const GOLD = "#b8923f";
const GLOW = "var(--ring-glow,0 0 0 2px rgba(184,146,63,.25),0 0 14px 4px rgba(184,146,63,.55))";
const RING = { outline: `3px solid var(--ring,${GOLD})`, "outline-offset": "2px", "box-shadow": GLOW };

// Every typing box: the file and a piece of the line that styles it.
const BOXES = [
  ["src/components/WelcomeModal.jsx", 'style={{ width:"100%", border:"1px solid var(--border)", padding:"11px 14px"', "Welcome pop-up email"],
  ["src/components/AuthModal.jsx", 'style={{ width:"100%", border:"1px solid var(--border)", padding:"11px 14px"', "Collectors sign-in email"],
  ["src/pages/CatalogPage.jsx", 'letterSpacing:".04em", background:"var(--cream)"', "Shop Sort list"],
  ["src/index.css", ".fld input,.fld textarea,.fld select {", "Contact / Track / Checkout boxes"],
  ["src/index.css", ".checkout-gallery .fld input, .checkout-coupon-input {", "Checkout boxes and coupon"],
  ["src/index.css", ".collectors-input {", "Home Collectors Club email"],
  ["src/index.css", ".catalog-search {", "catalog search"],
  ["src/index.css", ".crm-search {", "admin search"],
  ["src/index.css", ".ship-dlg-field input {", "shipping window"],
  ["src/cartBox.css", ".cart-box-input {", "cart sign-in box"],
  ["src/threads.css", ".rq-input {", "request box"],
  ["src/admin/privacy.css", ".pv-find-row input {", "privacy search"],
  ["src/admin/ItemList.jsx", 'padding:"7px 11px"', "admin item search"],
  ["src/admin/ItemForm.jsx", 'padding:"8px 12px"', "admin item box"],
  ["src/admin/SettingsForm.jsx", 'padding:"10px 12px", letterSpacing', "admin settings list"],
  ["src/admin/SettingsForm.jsx", 'padding:"8px 12px"', "admin settings box"],
  ["src/pages/CollectorsRoomPage.jsx", 'padding:"12px 16px", fontFamily:"\'DM Sans\',sans-serif", fontSize:16, minHeight:120', "Collectors Room message"],
  ["src/pages/CollectorsRoomPage.jsx", 'padding:"12px 16px", fontFamily:"\'DM Sans\',sans-serif", fontSize:16, boxSizing', "Collectors Room box"],
];
const lineOf = (text, marker) => text.split("\n").find((l) => l.includes(marker));
const ringOff = (line) => /outline\s*:\s*(none|0)\b|outline:"none"/.test(line);

// One CSS rule: the line that holds `marker`, split into its selector and its declarations.
function rule(css, marker) {
  const line = lineOf(css, marker);
  if (!line) return null;
  const m = line.match(/^(.*?)\{([^{}]*)\}\s*\}?\s*$/);
  if (!m) return null;
  const decl = {};
  for (const d of m[2].split(";")) {
    const i = d.indexOf(":");
    if (i > 0) decl[d.slice(0, i).trim()] = d.slice(i + 1).trim();
  }
  return { selector: m[1].replace(/^@supports not selector\(:focus-visible\) \{\s*/, "").trim(), decl };
}
const isGoldRing = (r, outline = RING.outline) =>
  !!r && r.decl.outline === outline && r.decl["outline-offset"] === RING["outline-offset"] && r.decl["box-shadow"] === RING["box-shadow"];

// The three rules that draw the ring on a focused typing box.
const MAIN = "textarea:focus-visible, select:focus-visible {";
const OLD_BROWSERS = "textarea:focus, select:focus {";
const COUPON = ".orders-tab .o-coupon-box:focus-within {";
const TYPING_INPUT = "input:not([type=checkbox],[type=radio],[type=range],[type=file],[type=color],[type=button],[type=submit],[type=reset],[type=image],[type=hidden])";

test("every typing box keeps its ring on (nothing switches it off)", () => {
  for (const [file, marker, name] of BOXES) {
    const line = lineOf(read(file), marker);
    assert.ok(line, `${name}: its style line is still there`);
    assert.ok(!ringOff(line), `${name}: the ring is not switched off`);
  }
});

test("the ring exists on every kind of typing box: input, textarea, select, and the coupon box", () => {
  const css = read("src/index.css");
  const main = rule(css, MAIN);
  assert.ok(main, "there is a ring rule for a focused typing box");
  assert.equal(main.selector, `${TYPING_INPUT}:focus-visible, textarea:focus-visible, select:focus-visible`, "it covers typing inputs, textareas and selects");
  assert.ok(main.decl.outline && !/none|\b0\b/.test(main.decl.outline), "it draws an outline");

  const old = rule(css, OLD_BROWSERS);
  assert.ok(/@supports not selector\(:focus-visible\)/.test(lineOf(css, OLD_BROWSERS) || ""), "older browsers get the ring on :focus");
  assert.equal(old.selector, `${TYPING_INPUT}:focus, textarea:focus, select:focus`, "the older-browser ring covers the same boxes");

  const coupon = rule(css, COUPON);
  assert.ok(coupon && coupon.decl.outline && !/none/.test(coupon.decl.outline), "the coupon frame wears the ring");
  assert.match(css, /\.orders-tab \.o-coupon-box input:focus-visible \{ outline:none; \}/, "the bare input inside the coupon frame does not double it");
});

test("the ring is Andy's glowing gold outline: #b8923f, 3px, a 2px gap, and the glow", () => {
  const css = read("src/index.css");
  assert.ok(isGoldRing(rule(css, MAIN)), "focused input, textarea and select: gold ring with glow");
  assert.ok(isGoldRing(rule(css, OLD_BROWSERS)), "older browsers: the same gold ring with glow");
  assert.ok(isGoldRing(rule(css, COUPON), `3px solid ${GOLD}`), "coupon frame: the same gold ring");
  assert.equal(css.match(/--gold:(#[0-9a-fA-F]{6})/)[1].toLowerCase(), GOLD, "the ring is the site's own gold");
  // What Andy was told before he chose it (2026-12-08). Recorded, not a gate: it is his design call.
  assert.equal(contrast(GOLD, "#ffffff").toFixed(1), "2.9", "gold on the white page");
  assert.equal(contrast(GOLD, "#ffcdf4").toFixed(1), "2.1", "gold on the pink Collectors section");
});

test("the dark Collectors Room keeps its light ring, with no glow", () => {
  const src = read("src/pages/CollectorsRoomPage.jsx");
  assert.match(src, /"--ring":CR\.text, "--ring-glow":"none"/, "light ring, glow off");
  const cr = src.match(/text:"(#[0-9a-fA-F]{6})"/)[1];
  const bg = src.match(/bg:"(#[0-9a-fA-F]{6})"/)[1];
  assert.ok(contrast(cr, bg) >= 3, "the light ring stands out on the dark page");
});

test("positive control: the checks fail on the old dark ring and on a ring switched off", () => {
  const dark = [
    `${TYPING_INPUT}:focus-visible, textarea:focus-visible, select:focus-visible { outline:3px solid var(--ring,var(--ink));outline-offset:2px; }`,
    ".orders-tab .o-coupon-box:focus-within { outline:3px solid var(--ink);outline-offset:2px; }",
  ].join("\n");
  assert.equal(isGoldRing(rule(dark, MAIN)), false, "the dark ring is not the gold ring");
  assert.equal(isGoldRing(rule(dark, COUPON), `3px solid ${GOLD}`), false, "the dark coupon ring is not the gold ring");
  assert.equal(isGoldRing(rule(dark.replace(/ \{.*\}/, " { outline:3px solid var(--ring,#b8923f);outline-offset:2px; }"), MAIN)), false, "gold with no glow is not his choice");
  assert.equal(rule(":root{--ink:#1c1a18} .x:focus{border-color:#b8923f}", MAIN), null, "CSS with no ring rule has no ring");
  const oldLines = [
    '.collectors-input { border:1px solid var(--label);padding:11px 14px;font-size:16px;outline:none;color:var(--ink); }',
    'style={{ width:"100%", border:"1px solid var(--border)", padding:"11px 14px", fontSize:16, outline:"none", marginBottom:8 }}',
  ];
  for (const l of oldLines) assert.ok(ringOff(l), "a line that switches the ring off is caught");
  assert.ok(!/"--ring-glow":"none"/.test('<div style={{ "--ring":CR.text, minHeight:"100vh"'), "a Collectors Room without the glow switch is caught");
});
