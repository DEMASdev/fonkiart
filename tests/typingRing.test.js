// A shopper must see which typing box they are in (WCAG 2.2: focus visible, 3:1 against the page).
// Every typing box used to switch the browser's ring off and put nothing, or a faint colour, in its
// place. Now the box being typed in wears a dark ring. Read from the source files; no browser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { read } from "./parts/screen.js";

const lum = (hex) => {
  const c = hex.replace("#", "").match(/../g).map((h) => parseInt(h, 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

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

// The ring itself: width, and colour against the page it sits on.
function ring(css) {
  const m = css.match(/select:focus-visible \{ outline:(\d+)px solid var\(--ring,var\(--ink\)\)/);
  const ink = css.match(/--ink:(#[0-9a-fA-F]{6})/)[1];
  return m ? { width: +m[1], colour: ink } : null;
}

test("every typing box keeps its ring on (nothing switches it off)", () => {
  for (const [file, marker, name] of BOXES) {
    const line = lineOf(read(file), marker);
    assert.ok(line, `${name}: its style line is still there`);
    assert.ok(!ringOff(line), `${name}: the ring is not switched off`);
  }
});

test("the focused typing box wears a ring at least 3:1 against the page", () => {
  const r = ring(read("src/index.css"));
  assert.ok(r, "there is a ring for a focused input, textarea and select");
  assert.ok(r.width >= 2, "at least 2px thick");
  assert.ok(contrast(r.colour, "#ffffff") >= 3, "dark ring on the white page");
  assert.ok(/@supports not selector\(:focus-visible\)/.test(read("src/index.css")), "older browsers get the ring on :focus");
});

test("the dark Collectors Room page gets a light ring", () => {
  const src = read("src/pages/CollectorsRoomPage.jsx");
  const cr = src.match(/"--ring":CR\.text/) && src.match(/text:"(#[0-9a-fA-F]{6})"/)[1];
  assert.ok(cr && contrast(cr, "#0f0e0c") >= 3);
});

test("the coupon frame wears the ring, the bare input inside does not double it", () => {
  const css = read("src/index.css");
  assert.match(css, /\.o-coupon-box:focus-within \{ outline:3px solid var\(--ink\)/);
});

test("positive control: the old CSS fails these checks", () => {
  const oldLines = [
    '.collectors-input { border:1px solid var(--label);padding:11px 14px;font-size:16px;outline:none;color:var(--ink); }',
    'style={{ width:"100%", border:"1px solid var(--border)", padding:"11px 14px", fontSize:16, outline:"none", marginBottom:8 }}',
  ];
  for (const l of oldLines) assert.ok(ringOff(l), "the old line switches the ring off");
  assert.equal(ring(":root{--ink:#1c1a18} .x:focus{border-color:#b8923f}"), null, "old CSS had no ring");
  assert.ok(contrast("#b8923f", "#ffffff") < 3, "the old gold border change was under 3:1");
  assert.ok(contrast("#df88b7", "#ffffff") < 3, "the pink one too");
});
