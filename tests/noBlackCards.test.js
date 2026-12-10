// No black on the shop's cards and labels. The owner, 2026-12-09, on his phone, looking at the Key lime pie card on
// New Collections (a near-black panel under the picture, the collection's name on a black box, a black SOLD badge on
// the card below): "We don't like tha black ... Find a better order / combo no black".
// The card is now a gallery wall label: white, under a fine gold hairline, the collection's name in the shop's rose,
// the title in ink, the price in a deep gold, the pink button with ink words; SOLD is a white pill with a pink dot;
// the walls' names stand on the white page between gold rules. These tests hold the black out of every card, panel,
// plaque and badge a buyer sees in the shop, in the stylesheets AND in the pages' own inline styles.
// Controls: the shop before this change (421bd3f) fails, on its own words, copied below; the shop's own colours (pink,
// gold, white, the sale red, the rose, the plum) pass, so the instrument is not simply against everything.
import { test } from "node:test";
import assert from "node:assert/strict";
import { read } from "./parts/screen.js";

const SHEETS = ["src/index.css", "src/firstLook.css", "src/requestYours.css"];
// The pages that hang the shop's cards, and the parts drawn inside a card.
const PAGES = ["CatalogPage", "NewCollectionsPage", "SpecialsPage", "SoldPage", "CartPage", "CollectionsPage"].map((p) => `src/pages/${p}.jsx`);
const PARTS = ["ShopButton", "RequestYours", "FirstLook"].map((p) => `src/components/${p}.jsx`);
// Home: the inline styles of the button over the three pictures are read with the page.
PAGES.push("src/pages/HomePage.jsx");

// ── the instrument ──────────────────────────────────────────────
const strip = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "");
// Every rule, inside @media too: [selectors, body].
const rulesOf = (css) => [...strip(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, sels, body]) => [sels.trim().replace(/\s+/g, " "), body]);
const rootOf = (css) => rulesOf(css).filter(([s]) => s === ":root").map(([, b]) => b).join(";");
// A buyer-facing card or label: any class of the card, its panel, plaque, badges and words, the walls, the sold lines.
// And Home's "Shop the Collection" over the three pictures (the coordinator, 2026-12-09: it falls under "no black" too).
const CARDISH = /\.(?:card|wall)(?:-[\w-]+)?(?![\w-])|\.request-yours(?:-[\w-]+)?(?![\w-])|\.hero-shop-btn(?![\w-])/;
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
// One colour as [r, g, b, a], or null when it is not a colour.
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
// Every colour named in a background value: var(--x) is read from :root, a gradient gives each of its stops.
function coloursIn(value, root) {
  const v = value.replace(/!important/g, "").replace(/var\((--[\w-]+)\)/g, (all, name) => (root.match(new RegExp(`(?:^|;|\\s)${name}:([^;]+)`)) || [])[1]?.trim() ?? all);
  return (v.match(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)|\b(?:black|white)\b/gi) ?? []).map((c) => [c, rgbaOf(c)]).filter(([, x]) => x);
}
// Near-black: a colour darker than #4d4d4d (luminance 0.075), laid on at 30% or more. That catches a solid black panel
// and a black glass over a picture alike, whatever lies under it (Home's old grey glass was black at 56%). A soft
// shadow-like tint under 30% is not a fill. The sale red (0.13), the rose (0.17) and the pink (0.36) are well above it.
const NEAR_BLACK = 0.075;
const isNearBlack = ([r, g, b, a]) => a >= 0.3 && lum([r, g, b]) < NEAR_BLACK;
// The black fills in a set of stylesheets: [selector, colour] for every card-ish rule whose background is near-black.
function blackInSheets(sheets) {
  const root = sheets.map(rootOf).join(";");
  const found = [], read = [];
  for (const css of sheets) for (const [sels, body] of rulesOf(css)) {
    if (!CARDISH.test(sels)) continue;
    for (const [, prop, value] of body.matchAll(/(?:^|;)\s*(background(?:-color|-image)?)\s*:\s*([^;]+)/g)) {
      read.push(`${sels} ${prop}`);
      for (const [c, x] of coloursIn(value, root)) if (isNearBlack(x)) found.push(`${sels} { ${prop}: ${c} }`);
    }
  }
  return { found, read };
}
// The black fills in pages' inline styles: every background:"..." written in a page (React's style objects).
function blackInPages(sources, root) {
  const found = [], read = [];
  for (const [file, code] of sources) {
    for (const [, value] of code.matchAll(/background(?:Color|Image)?\s*:\s*(?:"([^"]*)"|'[^']*'|`[^`]*`)/g)) {
      if (value === undefined) continue;
      read.push(`${file}: ${value}`);
      for (const [c, x] of coloursIn(value, root)) if (isNearBlack(x)) found.push(`${file}: background ${c}`);
    }
  }
  return { found, read };
}

const live = SHEETS.map(read);
const root = rootOf(live[0]);

test("the instrument: only a black or near-black colour, laid on at 30% or more, is caught", () => {
  const caught = (c) => isNearBlack(rgbaOf(c));
  for (const c of ["#000", "black", "#1c1a18", "#0a0908", "#1a1816", "rgba(10,8,6,.86)", "rgba(10,8,6,.75)", "rgba(10,8,6,.56)", "rgba(0,0,0,.5)", "#333"]) assert.ok(caught(c), `${c} is near-black`);
  for (const c of ["#fff", "#ffffff", "#df88b7", "#b8923f", "#b0528a", "#c0392b", "#8a6a20", "rgba(10,8,6,.2)", "rgba(0,0,0,.12)"]) assert.ok(!caught(c), `${c} is not`);
  assert.deepEqual(coloursIn("var(--ink) !important", ":root{--ink:#1c1a18}".replace(/[{}]/g, ";")).map(([c]) => c), ["#1c1a18"], "var() is read from :root");
  assert.deepEqual(coloursIn("linear-gradient(to top,rgba(10,8,6,.75) 0%,transparent 60%)", "").map(([c]) => c), ["rgba(10,8,6,.75)"], "a gradient gives its stops");
  assert.equal(ratio([255, 255, 255], [0, 0, 0]).toFixed(1), "21.0", "WCAG contrast");
});

test("no card, panel, plaque or badge in the shop's stylesheets has a black or near-black fill", () => {
  const { found, read: seen } = blackInSheets(live);
  // not blind: the card, its picture, its panel, its button and its badges are all read
  for (const sel of [".card", ".card img", ".card-over", ".card-btn", ".card-badge-sale", ".card-badge-new", ".card-badge-sold", ".card-sold", ".hero-shop-btn", ".hero-shop-btn:hover"]) {
    assert.ok(seen.some((s) => s.startsWith(`${sel} `)), `control: ${sel}'s background is read`);
  }
  assert.ok(seen.length >= 12, `control: ${seen.length} card and label backgrounds read`);
  assert.deepEqual(found, [], "black or near-black fills");
});

test("no shop page, and nothing drawn inside a card, sets a black or near-black fill of its own", () => {
  const sources = [...PAGES, ...PARTS].map((f) => [f, read(f)]);
  const { found, read: seen } = blackInPages(sources, root);
  // not blind: the pages' own backgrounds are read (today the Catalog's room and the Collections' empty-cover tint)
  assert.ok(seen.length >= 2, `control: the pages' own backgrounds are read (${seen.length})`);
  assert.ok(seen.some((s) => s.startsWith("src/pages/CollectionsPage.jsx") && s.includes("#eeeeee")), "control: the Collections cover's own tint is read");
  assert.deepEqual(found, [], "black or near-black inline fills");
});

// The shop before this change, in its own words (421bd3f): every one of these is caught.
const BEFORE_CSS = `:root { --ink:#1c1a18; }
.card-over { position:relative;flex:none;display:flex;flex-direction:column;justify-content:flex-end;margin:10px -10px -10px;padding:22px;background:var(--ink) !important; }
.card-cat { align-self:center;max-width:100%;font-size:24px;font-weight:600;line-height:1.15;letter-spacing:.18em;text-transform:uppercase;color:#df88b7;text-align:center;text-wrap:balance;overflow-wrap:anywhere;margin-bottom:12px;padding:6px 14px 6px calc(14px + .18em);background:rgba(10,8,6,.86);border:1px solid #b8923f;border-radius:2px;text-shadow:none; }
.wall-plaque { min-width:0;max-width:100%;padding:10px 22px 10px calc(22px + .2em);background:rgba(10,8,6,.86);border:1px solid #b8923f;border-radius:2px;text-wrap:balance;overflow-wrap:anywhere; }
.card-badge-sale { background:#c0392b;color:#fff; }
.card-badge-new  { background:var(--sidebar-bg);color:#fff; }
.hero-shop-btn { position:absolute;bottom:20px;left:50%;transform:translateX(-50%);z-index:10;background:rgba(10,8,6,.56);backdrop-filter:blur(6px);border:1px solid rgba(212,168,71,.6);color:#fff;padding:11px 22px; }
.hero-shop-btn:hover { background:#d4a847;border-color:#d4a847; }`;
const BEFORE_PAGES = [
  ["NewCollectionsPage (before)", `{item.isSold && <div className="card-badge" style={{top:10,background:"#1c1a18",color:"#fff",letterSpacing:".12em"}}>Sold</div>}`],
  ["CollectionsPage (before)", `<div className="card-over" style={{ opacity:1, background:"linear-gradient(to top,rgba(10,8,6,.75) 0%,transparent 60%)" }}>`],
];
test("control: the shop before this change fails: the dark panel, the dark plaques, the black SOLD badge, the dark shade, Home's grey glass button; its sale and new badges and the button's gold hover do not", () => {
  const css = blackInSheets([BEFORE_CSS + "\n:root { --sidebar-bg:#DF88B7; }"]);
  assert.deepEqual(css.found, [
    ".card-over { background: #1c1a18 }",
    ".card-cat { background: rgba(10,8,6,.86) }",
    ".wall-plaque { background: rgba(10,8,6,.86) }",
    ".hero-shop-btn { background: rgba(10,8,6,.56) }",
  ]);
  const pages = blackInPages(BEFORE_PAGES, ";--ink:#1c1a18");
  assert.deepEqual(pages.found, ["NewCollectionsPage (before): background #1c1a18", "CollectionsPage (before): background rgba(10,8,6,.75)"]);
});

// ── what took the black's place ─────────────────────────────────
const rule = (sel, css = live.join("\n")) => strip(css).match(new RegExp(`(?:^|\\n)${sel.replace(/[.*+?^${}()|[\]\\:]/g, "\\$&")}\\s*\\{([^}]*)\\}`))?.[1] ?? null;
const prop = (b, name) => b?.match(new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;]+)`))?.[1].trim();
const solid = (v) => { const [[, x] = []] = coloursIn(v || "", root); return x; };

test("SOLD: a white pill with the word in ink and a small pink dot before it, a gold hairline round it, on every page that shows one", () => {
  const pill = rule(".card-badge-sold"), dot = rule(".card-badge-sold::before");
  assert.ok(pill && dot, "the pill and its dot have rules");
  assert.equal(prop(pill, "background"), "#fff");
  assert.equal(prop(pill, "color"), "var(--ink)");
  assert.equal(prop(pill, "border"), "1px solid #b8923f");
  assert.equal(prop(pill, "border-radius"), "999px", "a pill");
  assert.equal(prop(dot, "content"), '""');
  assert.equal(prop(dot, "background"), "#df88b7", "the dot is the shop's pink");
  assert.equal(prop(dot, "border-radius"), "50%");
  assert.equal(prop(dot, "width"), prop(dot, "height"), "a round dot");
  assert.ok(ratio(solid(prop(pill, "color")), solid(prop(pill, "background"))) >= 4.5, "the word reads on the pill");
  for (const f of ["CatalogPage", "NewCollectionsPage", "SpecialsPage", "SoldPage"]) {
    const code = read(`src/pages/${f}.jsx`);
    const badges = [...code.matchAll(/<div className="([^"]*card-badge[^"]*)" style=\{\{([^}]*)\}\}>Sold<\/div>/g)];
    assert.equal(badges.length, 1, `${f}: its Sold badge`);
    assert.deepEqual([badges[0][1], badges[0][2]], ["card-badge card-badge-sold", "top:10"], `${f}: the pill, in the picture's corner, no colour of its own`);
  }
});

test("the card's button: the shop's pink with ink words, gold on hover; in the cart its gold, pink on hover; every state reads (white words on the pink would not)", () => {
  const ink = solid("var(--ink)");
  assert.equal(prop(rule(".card-btn"), "color"), "var(--ink)");
  for (const sel of [".card-btn", ".card-btn:hover", ".card-btn.is-checkout", ".card-btn.is-checkout:hover"]) {
    const bg = solid(prop(rule(sel), "background"));
    assert.ok(bg, `${sel} has its colour`);
    assert.ok(!isNearBlack(bg), `${sel} is not black`);
    assert.ok(ratio(ink, bg) >= 4.5, `${sel}: ink words ${ratio(ink, bg).toFixed(2)}`);
  }
  assert.ok(ratio([255, 255, 255], solid("var(--sidebar-bg)")) < 4.5, "control: white words on the pink are too faint");
});

test("Home's Shop the Collection: a white label in a gold hairline with ink words, the shop's pink on hover; both read", () => {
  const btn = rule(".hero-shop-btn"), hover = rule(".hero-shop-btn:hover");
  assert.equal(prop(btn, "background"), "#fff");
  assert.equal(prop(btn, "border"), "1px solid #b8923f");
  assert.equal(prop(btn, "color"), "var(--ink)");
  assert.equal(prop(hover, "background"), "#df88b7");
  const ink = solid("var(--ink)");
  for (const bg of [prop(btn, "background"), prop(hover, "background")]) assert.ok(ratio(ink, solid(bg)) >= 4.5, `ink on ${bg}: ${ratio(ink, solid(bg)).toFixed(2)}`);
  // its place and its way to the collection are unchanged
  assert.match(btn, /^ position:absolute;bottom:20px;left:50%;transform:translateX\(-50%\);z-index:10;/);
  assert.match(btn, /padding:11px 22px;cursor:pointer;font-family:'DM Sans',sans-serif;font-size:16px;/);
  assert.match(read("src/pages/HomePage.jsx"), /<button className="hero-shop-btn" onClick=\{\(\) => setPage\("catalog"\)\}>Shop the Collection →<\/button>/);
});

test("the badges in the picture's corner read: NEW ink on the pink, SALE white on the red, SOLD ink on the white pill", () => {
  for (const sel of [".card-badge-new", ".card-badge-sale", ".card-badge-sold"]) {
    const r = rule(sel), words = solid(prop(r, "color")), ground = solid(prop(r, "background"));
    assert.ok(words && ground, `${sel} has its colours`);
    assert.ok(ratio(words, ground) >= 4.5, `${sel}: ${ratio(words, ground).toFixed(2)}`);
  }
  assert.equal(prop(rule(".card-badge-new"), "color"), "var(--ink)");
});

test("the sold lines on the card read in ink on the white label", () => {
  const label = solid(prop(rule(".card-over"), "background"));
  for (const sel of [".request-yours-line", ".card-sold"]) {
    const words = solid(prop(rule(sel), "color"));
    assert.ok(words, `${sel} has its colour`);
    assert.ok(ratio(words, label) >= 4.5, `${sel}: ${ratio(words, label).toFixed(2)}`);
  }
  assert.equal(prop(rule(".request-yours-line"), "color"), "var(--ink)");
  assert.equal(prop(rule(".card-sold"), "color"), "var(--ink)");
});
