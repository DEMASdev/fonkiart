// No black on the shop's buttons, behind its windows, or in the Collectors' rooms. The owner, 2026-12-09, on the shop's
// black: "We don't like tha black ... Find a better order / combo no black". The cards went white first
// (tests/noBlackCards.test.js). This holds everything else a buyer sees:
//   - the main buttons (the piece window's Add to Cart, the shop's .btn-p, "Notify me", the cart box's send): the
//     shop's pink with ink words, gold on hover;
//   - the hovers that turned black (pages, the windows' ✕, View Cart, the cart box's ✕ and Sign in): the pink;
//   - the veils behind every window, the zoom, the menu and the cart: white, each window standing on a fine gold line,
//     and the ✕ on the veil with a deep-gold edge, 3:1 or more;
//   - the chosen way to pay: never a black box;
//   - the Private Collectors Room and the Exclusive Collectors page: white, ink words, the pink buttons.
// Admin stays as it is (the owner's brief): its rules are set aside here by name, and stay dark on purpose.
// Controls: the shop before this change (3a33b50), in its own words below, fails every check; Admin's dark is still
// found when it is not set aside, so the instrument reads the whole sheet.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { read, root as repo } from "./parts/screen.js";

// ── the instrument (the same as tests/noBlackCards.test.js) ──────────────────────────────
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
const isNearBlack = ([r, g, b, a]) => a >= 0.3 && lum([r, g, b]) < 0.075;
// A colour laid over a ground: what the eye gets.
const over = ([r, g, b, a], [R, G, B]) => [r * a + R * (1 - a), g * a + G * (1 - a), b * a + B * (1 - a)];
const PINK = [223, 136, 183, 1];
const INK = [28, 26, 24, 1];
const WHITE = [255, 255, 255];
const same = (x, y) => !!x && !!y && x.slice(0, 3).every((v, i) => Math.abs(v - y[i]) < 0.5) && Math.abs((x[3] ?? 1) - (y[3] ?? 1)) < 0.01;

// Admin's own rules, set aside by name: its sign-in page, its panels and its dialogs (src/admin/).
const ADMIN = /\.(?:admin-[\w-]+|login-wrap|orders-tab|o-[\w-]+|art-(?:choice|leave-bg|leave|photos|save|new|undo|btn-plain|form-head)|ship-dlg[\w-]*|track-save|crm-[\w-]+)(?![\w-])/;
const ADMIN_SHEETS = new Set(["src/admin/artForm.css", "src/admin/privacy.css", "src/covers.css", "src/newArt.css"]);
const files = (dir, test) => { const out = []; const walk = (d) => { for (const e of readdirSync(new URL(`${d}/`, repo), { withFileTypes: true })) { if (e.isDirectory()) walk(`${d}/${e.name}`); else if (test(e.name)) out.push(`${d}/${e.name}`); } }; walk(dir); return out; };
const SHEETS = files("src", (n) => n.endsWith(".css"));
const BUYER_SHEETS = SHEETS.filter((f) => !ADMIN_SHEETS.has(f));
const BUYER_CODE = files("src", (n) => /\.jsx?$/.test(n)).filter((f) => !f.startsWith("src/admin/"));
const ROOT = rootOf(read("src/index.css"));
// A rule's selectors, one by one: a comma inside :is(...) does not split it.
const selsOf = (s) => s.split(/,(?![^()]*\))/).map((x) => x.trim());

// The near-black fills in some stylesheets: every selector, Admin's set aside unless asked.
function darkFills(sheets, { adminAside = true } = {}) {
  const found = [], seen = new Set();
  for (const css of sheets) for (const [sels, body] of rulesOf(css)) {
    for (const sel of selsOf(sels)) {
      if (adminAside && ADMIN.test(sel)) continue;
      for (const [, prop, value] of body.matchAll(/(?:^|;)\s*(background(?:-color|-image)?)\s*:\s*([^;]+)/g)) {
        seen.add(sel);
        for (const [c, x] of coloursIn(value, ROOT)) if (isNearBlack(x)) found.push(`${sel} { ${prop}: ${c} }`);
      }
    }
  }
  return { found, seen };
}
// The near-black fills in the pages' inline styles: background:"..." in React's style objects.
function darkInline(sources) {
  const found = [];
  for (const [file, code] of sources) for (const [, value] of code.matchAll(/background(?:Color|Image)?\s*:\s*"([^"]*)"/g)) {
    for (const [c, x] of coloursIn(value, ROOT)) if (isNearBlack(x)) found.push(`${file}: background ${c}`);
  }
  return found;
}
// One rule's declarations, every rule with exactly this selector in order (inside @media too): the last one wins.
const body = (css, sel) => rulesOf(css).filter(([s]) => selsOf(s).includes(sel)).map(([, b]) => b).join(";");
const prop = (b, name) => [...b.matchAll(new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;]+)`, "g"))].map((m) => m[1].trim()).at(-1);
const colour = (value) => (value ? coloursIn(value, ROOT)[0]?.[1] : null) ?? null;
const px = (value) => parseFloat(value || "0");

// ── the checks, each a list of faults (none for the shop as it is) ─────────────────────
// The main actions: the pink, ink words on it at 4.5:1 or more, gold on hover with ink words, 16px or more.
const PRIMARY = { ".btn-p": ".btn-p:hover", ".buy-btn": ".buy-btn:hover", ".firstlook-btn": ".firstlook-btn:hover", ".cart-box-send": ".cart-box-send:hover:not(:disabled)" };
function primaryFaults(css) {
  const out = [];
  for (const [sel, hover] of Object.entries(PRIMARY)) {
    const b = body(css, sel), fill = colour(prop(b, "background")), words = colour(prop(b, "color"));
    if (!same(fill, PINK)) out.push(`${sel}: not the shop's pink (${prop(b, "background")})`);
    if (!fill || !words || ratio(over(words, over(fill, WHITE)), over(fill, WHITE)) < 4.5) out.push(`${sel}: its words under 4.5:1`);
    if (prop(b, "font-size") && px(prop(b, "font-size")) < 16) out.push(`${sel}: words under 16px`);
    const h = colour(prop(body(css, hover), "background"));
    if (!h || isNearBlack(h) || (words && ratio(words, over(h, WHITE)) < 4.5)) out.push(`${hover}: dark, or its words under 4.5:1`);
  }
  return out;
}
// The hovers that turned black: the pink now, with ink words.
const HOVERS = [".page-btn:hover:not(:disabled)", ".modal-close:hover", ".cart-drawer-view-btn:hover", ".cart-box-x:hover", ".cart-signin-go:hover", ".modal-zoom-close:hover"];
function hoverFaults(css) {
  return HOVERS.flatMap((sel) => {
    const b = body(css, sel), fill = colour(prop(b, "background")), words = colour(prop(b, "color"));
    return same(fill, PINK) && words && ratio(words, over(fill, WHITE)) >= 4.5 ? [] : [`${sel}: not the pink with ink words (${prop(b, "background")})`];
  });
}
// The veils: white. Behind a piece and its zoom, 92 to 95%, so the shop is a whisper and the art the hero.
const VEILS = { ".modal-bg": [0.92, 0.95], ".modal-zoom-bg": [0.92, 0.95], ".sidebar-overlay": [0.5, 1], ".cart-overlay": [0.5, 1], ".cart-box-bg": [0.5, 1] };
function veilFaults(css) {
  const out = [];
  for (const [sel, [lo, hi]] of Object.entries(VEILS)) {
    const v = colour(prop(body(css, sel), "background"));
    if (!v || !same([...v.slice(0, 3), 1], [255, 255, 255, 1]) || v[3] < lo - 1e-9 || v[3] > hi + 1e-9) out.push(`${sel}: not a white veil of ${lo}-${hi} (${prop(body(css, sel), "background")})`);
  }
  // Each window stands on the veil on a fine gold line (or, at the screen's edge, a soft shadow).
  for (const sel of [".modal-bg > :is(.modal, .checkout, .welcome-modal, .pay-thanks-modal)", ".cr-modal"]) {
    if (!/#b8923f/i.test(prop(body(css, sel), "box-shadow") || "")) out.push(`${sel}: no gold line on the veil`);
  }
  for (const sel of [".cart-drawer", ".sidebar.open"]) if (!prop(body(css, sel), "box-shadow")) out.push(`${sel}: no edge on the veil`);
  return out;
}
// The ✕ on the white veil, and the zoom's "2 / 5": seen at once. The veil measured at its palest and its darkest
// (94% white over white, and over black).
const VEIL = [over([255, 255, 255, 0.94], WHITE), over([255, 255, 255, 0.94], [0, 0, 0])];
function closeFaults(css) {
  const out = [];
  for (const sel of [".modal-zoom-close", ".modal-close"]) {
    const b = body(css, sel);
    const fill = colour(prop(b, "background")) || [255, 255, 255, 0];
    const edge = colour(prop(b, "border")), glyph = colour(prop(b, "color"));
    for (const v of VEIL) {
      const face = over(fill, v);
      if (!edge || ratio(over(edge, face), v) < 3) out.push(`${sel}: its edge under 3:1 on the veil`);
      if (!glyph || ratio(over(glyph, face), face) < 4.5) out.push(`${sel}: its ✕ under 4.5:1`);
    }
  }
  const count = body(css, ".modal-zoom-count"), c = colour(prop(count, "color"));
  for (const v of VEIL) if (!c || ratio(over(c, v), v) < 4.5) out.push(".modal-zoom-count: under 4.5:1 on the veil");
  if (px(prop(count, "font-size")) < 16) out.push(".modal-zoom-count: under 16px");
  return [...new Set(out)];
}
// The way to pay that is chosen: a white or pale fill, never black; its words in ink; the old box style (.pay-opt) white
// with a rose edge, 3:1 or more.
function payFaults(css) {
  const out = [];
  const opt = body(css, ".pay-opt.sel"), f = colour(prop(opt, "background")), e = colour(prop(opt, "border-color"));
  if (!same(f, [255, 255, 255, 1])) out.push(".pay-opt.sel: not white");
  if (!e || ratio(e, WHITE) < 3) out.push(".pay-opt.sel: its edge under 3:1");
  const row = body(css, ".pay-row.sel"), rf = colour(prop(row, "background"));
  if (!rf || isNearBlack(rf) || ratio(colour(prop(row, "color")) || WHITE, over(rf, WHITE)) < 4.5) out.push(".pay-row.sel: dark, or its words under 4.5:1");
  return out;
}
// The Private Collectors Room: its colours (const CR) white and ink, every button's words 4.5:1 on their fill.
function roomFaults(src) {
  const out = [];
  const cr = Object.fromEntries([...((src.match(/const CR = \{([^}]*)\}/) || [])[1] || "").matchAll(/(\w+):"([^"]*)"/g)].map(([, k, v]) => [k, colour(v)]));
  if (!same(cr.bg, [255, 255, 255, 1]) || !same(cr.card, [255, 255, 255, 1])) out.push("the room is not white");
  for (const k of ["bg", "card", "border", "gold", "muted", "text", "pink", "field"]) if (!cr[k] || isNearBlack(cr[k]) && k !== "text") out.push(`CR.${k}: missing or near-black`);
  for (const k of ["text", "gold", "muted"]) if (cr[k] && cr.bg && ratio(cr[k], cr.bg) < 4.5) out.push(`CR.${k}: words under 4.5:1 on the room`);
  if (cr.field && cr.bg && ratio(cr.field, cr.bg) < 3) out.push("CR.field: the boxes' edge under 3:1");
  // every filled thing with words on it: background:CR.x, color:...
  const fills = [...src.matchAll(/background:CR\.(\w+), color:(?:CR\.(\w+)|"([^"]*)")/g)];
  if (fills.length < 4) out.push(`the room's buttons and ribbon not found (${fills.length})`);
  for (const [all, f, w, lit] of fills) {
    const fill = cr[f], words = w ? cr[w] : colour(lit);
    if (!fill || !words || isNearBlack(fill) || ratio(words, over(fill, WHITE)) < 4.5) out.push(`${all}: dark, or its words under 4.5:1`);
  }
  return out.concat(darkInline([["CollectorsRoomPage", src]]));
}
// The Exclusive Collectors page: no black glass over the art, a white label under it, no white words on the pink.
function exclusiveFaults(src) {
  const out = darkInline([["ExclusiveCollectorsPage", src]]);
  if (/color:"(?:#fff|#ffffff|rgba\(255,255,255[^"]*)"/i.test(src)) out.push("white words on the pink header");
  const price = (src.match(/fontVariantNumeric:"lining-nums", color:"(#[0-9a-fA-F]{6})"/) || [])[1];
  if (!price || ratio(colour(price), WHITE) < 4.5) out.push("the price is not in a deep gold, 4.5:1 on white");
  return out;
}

// ── the shop as it is ──────────────────────────────────────────────────────────────────
const live = BUYER_SHEETS.map(read).join("\n");
const ROOM = read("src/pages/CollectorsRoomPage.jsx");
const EXCLUSIVE = read("src/pages/ExclusiveCollectorsPage.jsx");

test("the instrument: near-black is caught, the shop's own colours are not, veils and edges are measured", () => {
  for (const c of ["#000", "#1c1a18", "#333", "#3b3633", "rgba(10,8,6,.88)", "rgba(28,26,24,.55)", "rgba(0,0,0,.32)", "#1a1816"]) assert.ok(isNearBlack(rgbaOf(c)), `${c} is near-black`);
  for (const c of ["#fff", "#df88b7", "#b8923f", "#8a6a20", "#b0528a", "#5b4a5c", "#c0392b", "rgba(255,255,255,.94)", "rgba(0,0,0,.12)"]) assert.ok(!isNearBlack(rgbaOf(c)), `${c} is not`);
  assert.equal(ratio(INK, PINK).toFixed(2), "6.89", "ink on the pink");
  assert.equal(ratio(INK, [184, 146, 63]).toFixed(2), "5.97", "ink on the gold");
  assert.equal(ratio([138, 106, 32], WHITE).toFixed(2), "5.04", "the deep gold on white");
  assert.equal(VEIL.map((v) => Math.round(v[0])).join(" "), "255 240", "the veil at its palest and its darkest");
  assert.ok(SHEETS.length >= 10 && BUYER_SHEETS.length >= 8, `control: the sheets are found (${SHEETS.length})`);
  assert.ok(BUYER_CODE.length > 60, `control: the pages are found (${BUYER_CODE.length})`);
});

test("no black or near-black fill a buyer can see, in any stylesheet of the shop", () => {
  const { found, seen } = darkFills(BUYER_SHEETS.map(read));
  assert.deepEqual(found, [], `black fills: ${found.join(" | ")}`);
  // not blind: every rule this change made white or pink is read
  for (const sel of [...Object.keys(PRIMARY), ...Object.values(PRIMARY), ...HOVERS, ...Object.keys(VEILS), ".pay-opt.sel", ".pay-row.sel", ".cr-modal", ".cr-modal-img", ".modal-zoom-close"]) assert.ok(seen.has(sel), `${sel} is read`);
});

test("no black or near-black fill in any page's own inline styles (Admin's pages aside)", () => {
  assert.deepEqual(darkInline(BUYER_CODE.map((f) => [f, read(f)])), []);
});

test("Admin stays as it is: its own dark is left, and the instrument still finds it", () => {
  const all = darkFills(SHEETS.map(read), { adminAside: false }).found.join("\n");
  for (const sel of [".login-wrap .btn-p {", ".track-save {", ".orders-tab .o-btn-ink {"]) assert.ok(all.includes(sel), `${sel} found (Admin, left as it is)`);
  const css = read("src/index.css");
  assert.equal(prop(body(css, ".login-wrap .btn-p"), "background"), "var(--ink)", "Admin's sign-in button keeps its ink");
  assert.equal(prop(body(css, ".admin-wrap .btn-p"), "background"), "#b0528a", "Admin's panel buttons keep their rose");
});

test("the main buttons: the shop's pink, ink words 6.9:1, gold on hover, 16px", () => assert.deepEqual(primaryFaults(live), []));
test("the hovers that turned black: the pink, with ink words", () => assert.deepEqual(hoverFaults(live), []));
test("behind every window, the zoom, the menu and the cart: a white veil; each window on a fine gold line", () => assert.deepEqual(veilFaults(live), []));
test("the ✕ on the veil: a deep-gold edge 3:1 or more, an ink ✕; the zoom's count readable, 16px", () => assert.deepEqual(closeFaults(live), []));
test("the chosen way to pay: never a black box", () => assert.deepEqual(payFaults(live), []));
test("the Private Collectors Room: white, ink words, the pink buttons", () => assert.deepEqual(roomFaults(ROOM), []));
test("the Exclusive Collectors page: the piece whole, a white label under it, ink words on the pink", () => assert.deepEqual(exclusiveFaults(EXCLUSIVE), []));

// ── positive control: the shop before this change (3a33b50), in its own words ─────────────
const BEFORE_CSS = [
  ".btn-p { background:var(--ink);color:#fff;border:none;padding:11px 24px;cursor:pointer;font-family:'DM Sans',sans-serif;font-size:14px; }",
  ".btn-p:hover { background:#333; }",
  ".buy-btn { background:var(--ink);color:#fff;border:none;padding:15px;cursor:pointer;font-size:16px; }",
  ".buy-btn:hover { background:var(--gold); }",
  ".firstlook-btn { flex:0 0 auto;min-height:48px;padding:0 20px;background:var(--ink);color:#fff;border:none;font-size:16px; }",
  ".firstlook-btn:hover { background:var(--gold); }",
  ".cart-box-send { width:100%;background:var(--ink);color:#fff;border:none;padding:15px;font-size:16px; }",
  ".cart-box-send:hover:not(:disabled) { background:#3b3633; }",
  ".page-btn:hover:not(:disabled) { background:var(--ink);color:#fff;border-color:var(--ink); }",
  ".modal-close { align-self:flex-end;width:32px;height:32px;border-radius:50%;background:var(--cream);border:1px solid var(--border);cursor:pointer;color:var(--muted);font-size:18px; }",
  ".modal-close:hover { background:var(--ink);color:#fff;border-color:var(--ink); }",
  ".cart-drawer-view-btn:hover { background:var(--ink);color:#fff; }",
  ".cart-box-x:hover { background:var(--ink);color:#fff;border-color:var(--ink); }",
  ".cart-signin-go:hover { background:var(--ink);color:#fff; }",
  ".modal-bg { position:fixed;inset:0;z-index:700;background:rgba(10,8,6,.88);backdrop-filter:blur(6px); }",
  ".modal-zoom-bg { position:fixed;inset:0;z-index:800;background:rgba(10,8,6,.96); }",
  ".modal-zoom-close { position:fixed;top:20px;right:24px;width:40px;height:40px;border-radius:50%;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.35);cursor:pointer;color:#fff;font-size:20px; }",
  ".modal-zoom-close:hover { background:#fff;color:var(--ink); }",
  ".modal-zoom-count { position:fixed;left:0;right:0;margin:0;text-align:center;font-size:16px;letter-spacing:.2em;color:rgba(255,255,255,.82);pointer-events:none; }",
  ".sidebar-overlay { display:none;position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:190; }",
  ".cart-overlay { position:fixed;inset:0;background:rgba(0,0,0,.32);z-index:599; }",
  ".cart-box-bg { position:fixed;inset:0;z-index:710;background:rgba(28,26,24,.55); }",
  ".pay-opt.sel { border-color:var(--ink);background:var(--ink);color:#fff; }",
  ".pay-row.sel { background:#fff0fb;color:var(--ink);box-shadow:inset 3px 0 0 var(--gold); }",
  ".cr-modal { background:#1a1816;max-width:800px;width:100%; }",
  ".cr-modal-img { width:100%;height:100%;object-fit:contain;background:#0a0908; }",
].join("\n");
const BEFORE_ROOM = `  const CR = { bg:"#0f0e0c", card:"#1a1816", border:"#2e2a24", gold:"#c9a96e", muted:"#7a6f63", text:"#f2f2f2" };
    <div style={{ aspectRatio:"4/3", overflow:"hidden", background:"#0a0908" }}>
    <button className="tap" onClick={e=>{e.stopPropagation();setCheckout(item);}} style={{ background:CR.gold, color:"#fff", border:"none", padding:"8px 16px" }}>Acquire</button>
    <div style={{ background:CR.gold, color:"#fff", padding:"6px 16px", fontSize:16 }}>Early Access · Collectors Only</div>
    <button onClick={sendCommission} style={{ background:CR.gold, color:"#fff", border:"none", padding:"15px" }}>Send Commission Request →</button>
    <div className="lock-scroll" style={{ position:"fixed", inset:0, background:"rgba(0,0,0,.92)", zIndex:300 }}>
    <button onClick={() => {}} style={{ background:CR.gold, color:"#fff", border:"none", padding:15 }}>Acquire This Work →</button>`;
const BEFORE_EXCLUSIVE = `<div style={{ fontFamily:"'Cormorant Garamond',serif", fontSize:16, letterSpacing:".16em", textTransform:"uppercase", color:"rgba(255,255,255,.55)", marginBottom:4 }}>Private Collectors Circle</div>
  <div style={{ position:"absolute", bottom:0, left:0, right:0, background:"linear-gradient(to top,rgba(10,8,6,.88) 0%,transparent 65%)", padding:"20px 14px 14px" }}>
  {a.price && <div style={{ fontFamily:"'Cormorant Garamond',serif", fontSize:19, fontWeight:600, fontVariantNumeric:"lining-nums", color:"var(--gold)", letterSpacing:".02em" }}>$1</div>}`;

test("positive control: the shop before this change fails every check, on its own words", () => {
  const { found } = darkFills([BEFORE_CSS]);
  assert.equal(found.length, 19, `every black fill of before is caught: ${found.join(" | ")}`);
  assert.equal(primaryFaults(BEFORE_CSS).filter((f) => /not the shop's pink/.test(f)).length, 4, "the four main buttons were not pink");
  assert.ok(primaryFaults(BEFORE_CSS).some((f) => /\.btn-p: words under 16px/.test(f)), "the shop's .btn-p was 14px");
  assert.equal(hoverFaults(BEFORE_CSS).length, 6, "six hovers went black");
  assert.equal(veilFaults(BEFORE_CSS).filter((f) => /not a white veil/.test(f)).length, 5, "five black veils");
  assert.ok(closeFaults(BEFORE_CSS).some((f) => /modal-zoom-close: its edge/.test(f)), "the old zoom ✕, white glass on a white veil, is lost");
  assert.ok(closeFaults(BEFORE_CSS).some((f) => /modal-close: its edge/.test(f)), "the old ✕'s pale gold edge is too faint for the veil");
  assert.ok(closeFaults(BEFORE_CSS).some((f) => /modal-zoom-count/.test(f)), "the old white count is lost on the veil");
  assert.ok(payFaults(BEFORE_CSS).includes(".pay-opt.sel: not white"), "the old black chosen box");
  const room = roomFaults(BEFORE_ROOM);
  assert.ok(room.includes("the room is not white"), "the dark room");
  assert.equal(room.filter((f) => /its words under 4\.5:1/.test(f)).length, 4, "white words on the old gold buttons, 2.1:1");
  assert.equal(room.filter((f) => /background #0a0908|background rgba\(0,0,0,\.92\)/.test(f)).length, 2, "the black tile and the black window behind a piece");
  const ex = exclusiveFaults(BEFORE_EXCLUSIVE);
  assert.ok(ex.some((f) => /rgba\(10,8,6,\.88\)/.test(f)), "the black glass over the art");
  assert.ok(ex.includes("white words on the pink header"), "the faint white words on the pink");
  assert.ok(ex.includes("the price is not in a deep gold, 4.5:1 on white"), "the old gold price");
});
