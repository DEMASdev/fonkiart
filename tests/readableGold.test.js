// Gold that reads (2026-12-10). Two faults were left after the shop's main buttons went pink ("No black", 5da9f83):
//   - the step's main action, .confirm-btn (the checkout's Continue, Checkout, Continue Shopping, I've Sent the
//     Payment, Unsubscribe), was white words on the gold, 2.9:1. It is now the pink with ink words, gold with ink words
//     under the pointer, the same as .btn-p and .buy-btn. Not ready yet, or busy: lilac grey with plum words;
//   - the words drawn in the gold #b8923f on white read 2.9:1 (the piece window's collection, the top bar's ← Home,
//     the prices, the eyebrows). They are now #8a6a20, the shop's gold deep enough to read (5.04:1 on white). On the
//     pink (the welcome window's OFF) even the deep gold reads 2:1, so there the words are ink.
// The bright gold #b8923f stays on the lines, hairlines, borders, stars and icons. Admin keeps its own (reported).
// Controls: the shop before this change (5da9f83) fails these checks; the instrument still finds the gold the icons
// keep and the deep gold the prices already had, so it reads the sheet and the pages.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { read, root as repo } from "./parts/screen.js";

// ── the instrument (the same as tests/noBlackButtons.test.js) ──────────────────────────────
const strip = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "");
const rulesOf = (css) => [...strip(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, sels, body]) => [sels.trim().replace(/\s+/g, " "), body]);
const rootOf = (css) => rulesOf(css).filter(([s]) => s === ":root").map(([, b]) => b).join(";");
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
function rgbaOf(c) {
  c = c.trim().toLowerCase();
  if (c === "black") return [0, 0, 0, 1];
  if (c === "white") return [255, 255, 255, 1];
  let m = c.match(/^#([0-9a-f]{3,4})$/);
  if (m) { const [r, g, b, a = "f"] = m[1]; return [r, g, b].map((x) => parseInt(x + x, 16)).concat(parseInt(a + a, 16) / 255); }
  m = c.match(/^#([0-9a-f]{6})([0-9a-f]{2})?$/);
  if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)).concat(m[2] ? parseInt(m[2], 16) / 255 : 1);
  m = c.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/);
  if (m) return [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]];
  return null;
}
function coloursIn(value, root) {
  const v = value.replace(/!important/g, "").replace(/var\((--[\w-]+)\)/g, (all, name) => (root.match(new RegExp(`(?:^|;|\\s)${name}:([^;]+)`)) || [])[1]?.trim() ?? all);
  return (v.match(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)|\b(?:black|white)\b/gi) ?? []).map((c) => [c, rgbaOf(c)]).filter(([, x]) => x);
}
const over = ([r, g, b, a], [R, G, B]) => [r * a + R * (1 - a), g * a + G * (1 - a), b * a + B * (1 - a)];
const same = (x, y) => !!x && !!y && x.slice(0, 3).every((v, i) => Math.abs(v - y[i]) < 0.5) && Math.abs((x[3] ?? 1) - (y[3] ?? 1)) < 0.01;
const selsOf = (s) => s.split(/,(?![^()]*\))/).map((x) => x.trim());
const body = (css, sel) => rulesOf(css).filter(([s]) => selsOf(s).includes(sel)).map(([, b]) => b).join(";");
const prop = (b, name) => [...b.matchAll(new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;]+)`, "g"))].map((m) => m[1].trim()).at(-1);
const files = (dir, ok) => { const out = []; const walk = (d) => { for (const e of readdirSync(new URL(`${d}/`, repo), { withFileTypes: true })) { if (e.isDirectory()) walk(`${d}/${e.name}`); else if (ok(e.name)) out.push(`${d}/${e.name}`); } }; walk(dir); return out; };

// The gold family: a warm yellow-brown hue, coloured enough to be seen as gold (the ink and the greys are not).
function isGold([r, g, b]) {
  [r, g, b] = [r / 255, g / 255, b / 255];
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, l = (mx + mn) / 2;
  if (!d) return false;
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60; if (h < 0) h += 360;
  return h >= 30 && h <= 55 && s >= 0.25;
}

const CSS = read("src/index.css");
const ROOT = rootOf(CSS);
const colour = (value) => (value ? coloursIn(value, ROOT)[0]?.[1] : null) ?? null;
const PINK = [223, 136, 183, 1], GOLD = [184, 146, 63, 1], INK = [28, 26, 24, 1], WHITE = [255, 255, 255];
const BUYER_CODE = files("src", (n) => /\.jsx?$/.test(n)).filter((f) => !f.startsWith("src/admin/"));

// Gold that stays bright on purpose: lines, icons and stars, not words. Each by name, with why.
const ICONS = new Map([
  [".topbar-title svg", "the logo's mark"], [".contact-detail svg", "an icon"], [".star", "a star of the frame"],
  [".footer-social a:hover", "the social icons (svg only)"], ["35%", "the cart icon's pulse (@keyframes cartIconPulse)"],
  [".topbar-icon-btn:hover", "the top bar's icon buttons"], [".welcome-close-x", "the ✕ glyph (4.19:1, over the 3:1 an icon needs)"],
  [".coupon-copy", "no page draws it"],
]);
const isIcon = (sel) => ICONS.has(sel) || /^\.(?:cart-joy-star|star-fall-one|shine-star)[\w.-]*$/.test(sel);
// Admin's own, in this sheet: reported to the owner, not changed (the brief).
const ADMIN_HERE = new Set([".order-art-none", ".track-link", ".warn-msg"]);
// The ground a word stands on, where it is not the page's white.
const GROUND = { ".welcome-pct-off": PINK, ".hero-title em": PINK };

// Every rule in the sheet whose words are drawn in the gold family, and what they read on their ground.
function goldWords(css) {
  const out = [];
  for (const [sels, b] of rulesOf(css)) {
    const c = colour(prop(b, "color"));
    if (!c || !isGold(c)) continue;
    for (const sel of selsOf(sels)) {
      const ground = over(colour(prop(b, "background")) ?? [255, 255, 255, 0], GROUND[sel] ? over(GROUND[sel], WHITE) : WHITE);
      out.push({ sel, c, r: ratio(over(c, ground), ground) });
    }
  }
  return out;
}

// ── the checks, each a list of faults (none for the shop as it is) ─────────────────────
function confirmFaults(css) {
  const out = [];
  const rest = body(css, ".confirm-btn"), fill = colour(prop(rest, "background")), words = colour(prop(rest, "color"));
  if (!same(fill, PINK)) out.push(`.confirm-btn: not the shop's pink (${prop(rest, "background")})`);
  if (!same(words, INK)) out.push(`.confirm-btn: its words not the ink (${prop(rest, "color")})`);
  if (!fill || !words || ratio(over(words, over(fill, WHITE)), over(fill, WHITE)) < 4.5) out.push(".confirm-btn: its words under 4.5:1");
  const hb = body(css, ".confirm-btn:hover"), hover = colour(prop(hb, "background")), hw = colour(prop(hb, "color")) ?? words;
  if (!same(hover, GOLD)) out.push(`.confirm-btn:hover: not the gold (${prop(hb, "background")})`);
  if (!same(hw, INK) || ratio(hw, over(hover ?? GOLD, WHITE)) < 4.5) out.push(".confirm-btn:hover: its words not ink at 4.5:1");
  return out;
}
// Not ready (the checkout's Continue before the details are in) and busy (disabled): clearly not the pink, still read.
function quietFaults(css) {
  const out = [];
  for (const sel of [".confirm-btn.is-not-ready", ".confirm-btn.is-not-ready:hover", ".confirm-btn:disabled", ".confirm-btn:disabled:hover"]) {
    const b = body(css, sel), fill = colour(prop(b, "background")), words = colour(prop(b, "color"));
    if (!fill || same(fill, PINK) || same(fill, GOLD)) out.push(`${sel}: looks ready (${prop(b, "background")})`);
    else if (!words || ratio(over(words, over(fill, WHITE)), over(fill, WHITE)) < 4.5) out.push(`${sel}: its words under 4.5:1`);
  }
  return out;
}
// The keyboard's ring: nothing takes it away from the step's main action.
function ringFaults(css) {
  const out = [];
  for (const [sels, b] of rulesOf(css)) for (const sel of selsOf(sels)) {
    if (/confirm-btn|checkout-go|pay-row-go|pay-return-(?:go|btn)/.test(sel) && /(?:^|;)\s*outline(?:-style|-width)?\s*:\s*(?:none|0)\b/.test(b)) out.push(`${sel}: takes the ring away`);
  }
  return out;
}
// The tags of the step's main action in the pages: none paints over the class with its own fill or words.
function inlineButtonFaults(sources) {
  const out = [];
  for (const [file, code] of sources) {
    for (const m of code.matchAll(/<button\b/g)) {
      let depth = 0, i = m.index;
      for (; i < code.length; i++) { const ch = code[i]; if (ch === "{") depth++; else if (ch === "}") depth--; else if (ch === ">" && depth === 0) break; }
      const tag = code.slice(m.index, i);
      if (/confirm-btn/.test(tag) && /style=\{\{[^}]*\b(?:background|color)\s*:/.test(tag)) out.push(`${file}: ${tag.slice(0, 90)}…`);
    }
  }
  return out;
}
// Words in the gold, in this sheet: 4.5:1 or more on their ground, the icons and Admin's set aside by name.
function goldWordFaults(css) {
  return goldWords(css).filter((w) => w.r < 4.5 && !isIcon(w.sel) && !ADMIN_HERE.has(w.sel) && w.sel !== ".hero-title em").map((w) => `${w.sel}: ${w.r.toFixed(2)}:1`);
}
// Words in the gold, in the pages' own style objects (color:"..."): 4.5:1 or more on the white they stand on.
function goldInlineFaults(sources) {
  const out = [];
  for (const [file, code] of sources) for (const [, value] of code.matchAll(/\bcolor\s*:\s*"([^"]*)"/g)) {
    for (const [c, x] of coloursIn(value, ROOT)) if (isGold(x) && ratio(over(x, WHITE), WHITE) < 4.5) out.push(`${file}: color ${value} (${c}) ${ratio(over(x, WHITE), WHITE).toFixed(2)}:1`);
  }
  return out;
}

test("the step's main action (.confirm-btn) is the pink with ink words, the gold with ink words under the pointer", () => {
  assert.deepEqual(confirmFaults(CSS), []);
});
test("not ready and busy, it is clearly not the pink, and its words still read at 4.5:1", () => {
  assert.deepEqual(quietFaults(CSS), []);
});
test("the keyboard's ring stays on the step's main action", () => {
  assert.deepEqual(ringFaults(CSS), []);
});
test("no page paints its own fill or words over .confirm-btn (the checkout's Continue said not-ready in gold)", () => {
  const sources = BUYER_CODE.map((f) => [f, read(f)]);
  assert.deepEqual(inlineButtonFaults(sources), []);
  const co = read("src/components/CheckoutModal.jsx");
  assert.match(co, /className=\{`confirm-btn checkout-go\$\{detailsOk \? "" : " is-not-ready"\}`\}/, "the details' Continue says not-ready by its class");
  assert.match(co, /className=\{`confirm-btn checkout-go\$\{canNext \? "" : " is-not-ready"\}`\}/, "the way to pay's Continue says not-ready by its class");
});
test("no word a buyer reads is left in a gold under 4.5:1 on its ground, in the sheet", () => {
  assert.deepEqual(goldWordFaults(CSS), []);
});
test("no word a buyer reads is left in a gold under 4.5:1, in the pages' own styles", () => {
  assert.deepEqual(goldInlineFaults(BUYER_CODE.map((f) => [f, read(f)])), []);
});
test("the words take the deep gold #8a6a20 (5.04:1); on the welcome window's pink, the ink", () => {
  const DEEP = [138, 106, 32, 1];
  for (const sel of [".page-hero-eyebrow", ".modal-cat", ".zelle-amount", ".own-art .pay-art-price", ".cart-drawer-price", ".cart-page-return",
    ".cart-page-item-cat", ".quicklink-cta", ".inv-congrats-sub", ".invoice-total .invoice-value", ".inv-strip-money", ".inv-strip-hint", ".care-num",
    ".checkout-piece-price", ".checkout-wall-total-sum", ".checkout-eyebrow"]) {
    assert.ok(same(colour(prop(body(CSS, sel), "color")), DEEP), `${sel} is #8a6a20 (${prop(body(CSS, sel), "color")})`);
  }
  assert.equal(ratio(DEEP, WHITE).toFixed(2), "5.04");
  assert.ok(same(colour(prop(body(CSS, ".welcome-pct-off"), "color")), INK), "the OFF on the pink is the ink");
  assert.ok(ratio(INK, PINK) >= 4.5, "ink on the pink reads");
});
test("the bright gold stays on the lines and icons (the instrument still finds it, so it reads the sheet)", () => {
  assert.match(ROOT, /--gold:#b8923f/i, "the gold itself is unchanged");
  const found = goldWords(CSS);
  for (const sel of [".topbar-title svg", ".contact-detail svg", ".star"]) {
    assert.ok(found.some((w) => w.sel === sel && same(w.c, GOLD)), `${sel} keeps the bright gold`);
  }
  assert.ok(found.some((w) => w.sel === ".card-price" && w.r >= 4.5), "the cards' price, already deep gold, is found and reads");
  assert.ok(/#b8923f|var\(--gold\)/i.test(prop(body(CSS, ".checkout-piece-label::before"), "background") || ""), "the checkout's fine gold line stays");
  // the inline instrument reads too: it finds the deep gold the Exclusive Collectors page already had
  assert.ok(/color:\s*"#8a6a20"/.test(read("src/pages/ExclusiveCollectorsPage.jsx")), "an inline deep gold is there to be read");
  assert.deepEqual(goldInlineFaults([["probe", 'x={{color:"var(--gold)"}}']]).length, 1, "the inline check catches the bright gold");
});
