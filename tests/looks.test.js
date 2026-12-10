// The shop's three looks on ONE shop (Andy, 2026-12-09, "255bm A"): the same pieces, the same cart and checkout;
// V1 the default and official look. Held here:
//   - the look is chosen before the first paint by the first script in index.html: ?look= first, then the look this
//     browser chose (fonkiart-look), then v1; anything else is v1 (the script itself, lifted from the live file);
//   - V1's bundle carries none of V2: nothing the shop loads at the start reaches V2's files except by a dynamic
//     import (the import graph of the live files, walked from src/main.jsx);
//   - the V1 · V2 · V3 switcher stays hidden while its flag (LOOK_SWITCHER_ON) is off, and works when it is on;
//   - V2 is written for V2 alone, on today's rules: every rule of its sheet is under html[data-look="v2"], its words
//     at 16px or more, the art never cut; its Home says IslaMorada, never shows a Collectors-only piece, and opens
//     the shop's own piece window;
//   - the shop's pager: the page you are on reads ink on the gold, 5.97:1 (it was white, 2.9:1).
// Control: on the shop before this change (33f047c) every test here fails.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { posix } from "node:path";
import vm from "node:vm";
import { React, part, draw, read, root, load } from "./parts/screen.js";

// ── the look, before the first paint ─────────────────────────────────────────
function lookScript() {
  const html = read("index.html");
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].filter(([, code]) => /data-look/.test(code));
  assert.equal(scripts.length, 1, "index.html sets the look with one inline script");
  return { html, code: scripts[0][1], at: scripts[0].index };
}
// The live script, run as a browser would: the address, what this browser keeps, and <html>.
function lookOf({ query = "", stored = null, blocked = false } = {}) {
  const set = {};
  const box = { getItem: (key) => { if (blocked) throw new Error("the browser keeps nothing"); return key === "fonkiart-look" ? stored : null; } };
  vm.runInNewContext(lookScript().code, {
    location: { search: query }, localStorage: box, URLSearchParams,
    document: { documentElement: { setAttribute: (name, value) => { set[name] = value; } } },
  });
  return set["data-look"];
}
const looksModule = async (kept = []) => part("src/looks/looks.js", { "../lib/keep": { keep: { set: (k, v) => kept.push([k, v]), get: () => null, remove() {} } } });

test("the look: ?look= first, then the look this browser chose, then v1, set on <html> before the shop's sheet or code", () => {
  const { html, at } = lookScript();
  assert.ok(at < html.indexOf("<link"), "before the first stylesheet or icon, so no look ever flashes another");
  assert.ok(at < html.indexOf('<script type="module"'), "before the shop's code");
  assert.equal(lookOf({ query: "?look=v2", stored: "v3" }), "v2", "the address wins over this browser's choice");
  assert.equal(lookOf({ query: "?look=v3" }), "v3");
  assert.equal(lookOf({ query: "?look=v1", stored: "v2" }), "v1", "?look=v1 shows the official look to anyone");
  assert.equal(lookOf({ stored: "v2" }), "v2", "no ?look=: the look this browser chose");
  assert.equal(lookOf({ query: "?artwork=12&look=", stored: "v3" }), "v3", "an empty ?look= is no choice");
  assert.equal(lookOf(), "v1", "nothing chosen: v1, the default and official look");
  assert.equal(lookOf({ query: "?look=%20V2%20" }), "v2", "a look written loosely still counts");
  assert.equal(lookOf({ query: "?look=v2", blocked: true }), "v2", "a browser that keeps nothing still previews");
  assert.equal(lookOf({ blocked: true }), "v1", "and otherwise sees v1, never a blank page");
});

test("an unknown look is v1: in the first script, and in the shop's own reading of it", async () => {
  for (const query of ["?look=v4", "?look=V9", "?look=constructor", "?look=__proto__", "?look=toString", "?look=v2x"]) {
    assert.equal(lookOf({ query, stored: "v2" }), "v1", `${query}: v1`);
  }
  for (const stored of ["v7", "hasOwnProperty", "[object Object]", "null", ""]) assert.equal(lookOf({ stored }), "v1", `kept "${stored}": v1`);
  const looks = await looksModule();
  assert.deepEqual([looks.LOOKS, looks.DEFAULT_LOOK, looks.LOOK_KEY], [["v1", "v2", "v3"], "v1", "fonkiart-look"]);
  assert.match(lookScript().code, new RegExp(`"${looks.LOOK_KEY}"`), "the first script and the shop read the same key");
  const at = (value) => { globalThis.document = { documentElement: { getAttribute: () => value } }; try { return looks.lookNow(); } finally { delete globalThis.document; } };
  assert.deepEqual(["v1", "v2", "v3", "v4", "constructor", null].map(at), ["v1", "v2", "v3", "v1", "v1", "v1"]);
  // A look with no parts of its own (V1, and V3 until it is built) draws the shop at once; V2 loads its own first.
  assert.equal(looks.loadLook("v1"), null);
  assert.equal(looks.loadLook("v3"), null, "V3 is not built yet: it opens as V1");
  assert.equal(looks.loadLook("constructor"), null);
  assert.deepEqual(["v1", "v2", "v3"].map(looks.lookBuilt), [true, true, false]);
  // V2's parts cannot load (here they cannot: the test has no files to give them, as a dropped network would):
  // the page falls back to V1, never a blank page.
  const html = { look: "v2", setAttribute(name, value) { if (name === "data-look") this.look = value; } };
  const loading = looks.loadLook("v2", html);
  assert.ok(loading && typeof loading.then === "function", "V2 waits for its own parts");
  await loading;
  assert.deepEqual([html.look, looks.lookLoaded()], ["v1", null]);
});

// ── V1's bundle ─────────────────────────────────────────────────────────────
// Every file the shop's code reaches by a static import or export, from src/main.jsx. A dynamic import() is
// left out: the bundler gives it a file of its own, loaded only when asked.
const resolveFrom = (from, spec) => {
  const base = posix.normalize(posix.join(posix.dirname(from), spec));
  const hit = [base, `${base}.js`, `${base}.jsx`, `${base}/index.js`, `${base}/index.jsx`].find((p) => existsSync(new URL(p, root)) && !/\/$/.test(p) && /\.\w+$/.test(p));
  assert.ok(hit, `${from}: "${spec}" is found`);
  return hit;
};
function staticGraph(start) {
  const seen = new Set(), todo = [start];
  while (todo.length) {
    const file = todo.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    if (!/\.(jsx?|mjs)$/.test(file)) continue;
    const code = read(file).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    for (const [, spec] of code.matchAll(/^\s*(?:import|export)\s+(?:[^'"`;]*?\s+from\s+)?["']([^"']+)["']/gm)) {
      if (spec.startsWith(".")) todo.push(resolveFrom(file, spec));
    }
  }
  return seen;
}
const V2_FILES = ["src/looks/v2.js", "src/looks/v2.css", "src/looks/HeaderV2.jsx", "src/looks/HomeV2.jsx"];
const SWITCHER_FILES = ["src/looks/LookSwitcher.jsx", "src/looks/switcher.css"];

test("V1's bundle carries none of V2: the shop reaches V2's files and the switcher only by a dynamic import", () => {
  for (const f of [...V2_FILES, ...SWITCHER_FILES]) assert.ok(existsSync(new URL(f, root)), `${f} is there`);
  const v1 = staticGraph("src/main.jsx");
  // The instrument reads the shop: the pages, the sheet and the looks' engine are all reached.
  for (const f of ["src/App.jsx", "src/pages/HomePage.jsx", "src/pages/CatalogPage.jsx", "src/index.css", "src/looks/looks.js", "src/lib/heroSlides.js"]) {
    assert.ok(v1.has(f), `${f} is reached from src/main.jsx (${v1.size} files)`);
  }
  for (const f of [...V2_FILES, ...SWITCHER_FILES]) assert.ok(!v1.has(f), `${f} is NOT in V1's bundle`);
  // And it can see them: from V2's own entry, all of V2 is reached.
  const v2 = staticGraph("src/looks/v2.js");
  for (const f of V2_FILES) assert.ok(v2.has(f), `${f} is reached from V2's entry`);
  assert.ok(staticGraph("src/looks/LookSwitcher.jsx").has("src/looks/switcher.css"), "the switcher's own sheet comes with it");
  // The only ways in: a dynamic import each.
  assert.match(read("src/looks/looks.js"), /const PARTS = \{ v2: \(\) => import\("\.\/v2\.js"\) \};/);
  assert.match(read("src/App.jsx"), /const LookSwitcher = lazy\(\(\) => import\("\.\/looks\/LookSwitcher\.jsx"\)\);/);
  const main = read("src/main.jsx");
  assert.match(main, /const loading = loadLook\(lookNow\(\)\)\nif \(loading\) loading\.then\(draw\)\nelse draw\(\)/, "V1 is drawn at once, as before");
});

// ── the switcher ────────────────────────────────────────────────────────────
const switcher = async (looks) => (await part("src/looks/LookSwitcher.jsx", { "./looks": looks })).default;

test("the V1 · V2 · V3 switcher stays hidden while its flag is off; on, it shows the three and keeps the choice", async () => {
  const kept = [];
  const looks = await looksModule(kept);
  assert.equal(looks.LOOK_SWITCHER_ON, false, "the flag is off until V3 exists");
  const Switcher = await switcher(looks);
  const hidden = draw(Switcher, { current: "v1", choose() {} });
  assert.deepEqual([hidden.buttons(), hidden.text()], [[], ""], "flag off: nothing on the page");
  hidden.close();
  // The shop draws it only behind the flag, and loads its file only then.
  const app = read("src/App.jsx");
  assert.match(app, /\{LOOK_SWITCHER_ON && <Suspense fallback=\{null\}><LookSwitcher \/><\/Suspense>\}/);
  assert.equal((app.match(/<LookSwitcher\b/g) || []).length, 1, "drawn in one place only");
  // Positive control: on, it shows the three, the look you are in marked, a look not built yet not choosable.
  const chosen = [];
  const on = draw(Switcher, { on: true, current: "v2", choose: (l) => chosen.push(l) });
  assert.deepEqual(on.buttons(), ["V1", "V2", "V3"]);
  const btn = (l) => on.button(l).props;
  assert.deepEqual(["V1", "V2", "V3"].map((l) => [btn(l)["aria-pressed"], !!btn(l).disabled]), [[false, false], [true, false], [false, true]]);
  on.press("V2"); on.press("V1");
  assert.deepEqual(chosen, ["v1"], "the look you are in does nothing; another is chosen");
  on.close();
  // A choice: kept in this browser, ?look= taken out of the address (it would win), the page opened in the look.
  const went = [];
  const where = (href) => ({ href, replace: (u) => went.push(["replace", u]), reload: () => went.push(["reload"]) });
  assert.equal(looks.chooseLook("v2", where("https://fonkiart.test/?look=v3&artwork=7")), "v2");
  assert.equal(looks.chooseLook("v1", where("https://fonkiart.test/")), "v1");
  assert.equal(looks.chooseLook("nope", where("https://fonkiart.test/")), "v1", "an unknown choice is v1");
  assert.deepEqual(kept, [["fonkiart-look", "v2"], ["fonkiart-look", "v1"], ["fonkiart-look", "v1"]]);
  assert.deepEqual(went, [["replace", "https://fonkiart.test/?artwork=7"], ["reload"], ["reload"]]);
});

// ── V2, on today's rules ────────────────────────────────────────────────────
const strip = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "");
const rulesOf = (css) => [...strip(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, sels, body]) => [sels.trim().replace(/\s+/g, " "), body]);
const selsOf = (s) => s.split(/,(?![^()]*\))/).map((x) => x.trim());

test("V2's sheet is written for V2 alone, on today's rules: 16px words, the art never cut, readable words", () => {
  const css = read("src/looks/v2.css");
  const rules = rulesOf(css);
  assert.ok(rules.length > 50, `the sheet is read (${rules.length} rules)`);
  for (const [sels] of rules) for (const sel of selsOf(sels)) assert.ok(sel.startsWith('html[data-look="v2"]'), `"${sel}" is under html[data-look="v2"]`);
  for (const [sels, body] of rules) {
    for (const [, size] of body.matchAll(/font-size\s*:\s*([\d.]+)px/g)) assert.ok(+size >= 16, `${sels}: ${size}px`);
    assert.doesNotMatch(body, /object-fit\s*:\s*cover/, `${sels}: the art is never cut`);
    assert.doesNotMatch(body, /(?:^|;)\s*color\s*:\s*(?:#fff\b|#ffffff|white)/i, `${sels}: no white words (on the gold they read 2.9:1)`);
  }
  // The words drawn in the gold are the deep gold (5.0:1); the bright gold stays on lines and fills with ink words.
  const words = rules.flatMap(([s, b]) => [...b.matchAll(/(?:^|;)\s*color\s*:\s*([^;]+)/g)].map((m) => [s, m[1].trim().toLowerCase()]));
  assert.ok(words.length > 10, "the words' colours are read");
  for (const [s, c] of words) assert.notEqual(c, "#b8923f", `${s}: words in the bright gold`);
  const fill = (sel) => rulesOf(css).find(([s]) => selsOf(s).includes(sel))?.[1] || "";
  for (const sel of ['html[data-look="v2"] .v2-btn', 'html[data-look="v2"] .collectors-submit']) {
    assert.match(fill(sel), /background:#b8923f;color:var\(--ink\)/, `${sel}: the gold with ink words, 5.97:1`);
  }
  assert.match(fill('html[data-look="v2"] .v2-hero-title em'), /color:#b0528a/, "the hero's art in the shop's rose, 4.75:1 (the light pink read 2.4:1)");
  for (const sel of ['html[data-look="v2"] .v2-hero-art img', 'html[data-look="v2"] .v2-card-img img', 'html[data-look="v2"] .v2-tile-img img']) {
    assert.match(fill(sel), /object-fit:contain/, `${sel}: the whole piece`);
  }
});

const PIECES = [
  { id: 1, title: "Test Tide", category: "Ocean", image: "https://img.example.test/1.jpg", price: 900 },
  { id: 2, title: "Test Reef", category: "Ocean", image: "https://img.example.test/2.jpg", price: 1200, salePrice: 950 },
  { id: 3, title: "Test Ask", category: "Ladies", image: "https://img.example.test/3.jpg" },
  { id: 4, title: "Test Private", category: "Ladies", image: "https://img.example.test/4.jpg", price: 5000, isCollectorsOnly: true },
  { id: 5, title: "Test Sold", category: "Ladies", image: "https://img.example.test/5.jpg", price: 700, isSold: true },
  { id: 6, title: "Test Kids", category: "Minis", image: "https://img.example.test/6.jpg", price: 300, isChildren: true },
];
const Pic = ({ src, alt }) => ({ type: "img", props: { src, alt } });
const homeV2 = async () => (await part("src/looks/HomeV2.jsx", {
  react: React, "../components/CollectorsSection": { default: () => null }, "../components/Pic": { default: Pic },
  "../lib/heroSlides": await load("src/lib/heroSlides.js"),
})).default;

test("V2's Home: IslaMorada, no Collectors-only piece, the shop's prices, and a tap opens the shop's own piece window", async () => {
  const Home = await homeV2();
  const viewed = [], went = [];
  const p = draw(Home, { data: { items: PIECES, settings: {} }, setPage: (x) => went.push(x), onView: (i) => viewed.push(i.id) });
  const text = p.text();
  assert.match(text, /Original art · IslaMorada, Florida Keys/);
  assert.doesNotMatch(text, /Isla\s+Morada/);
  const shown = p.find((n) => n.type === "img").map((n) => n.props.src);
  assert.ok(shown.length >= 4, `the pieces are drawn (${shown.length})`);
  assert.ok(!shown.includes(PIECES[3].image), "a Collectors-only piece is never on Home");
  // New works: the pieces for sale (not sold, not the Children Benefit's, not Collectors-only), priced by the shop's
  // one rule (the sale price; none: Price on request).
  const cards = p.find((n) => n.props.className === "v2-card");
  const said = (n, cls) => p.text(p.find((x) => String(x.props.className || "").split(" ").includes(cls), n)[0]);
  assert.deepEqual(cards.map((c) => [said(c, "v2-card-title"), said(c, "v2-card-price")]), [["Test Tide", "$900"], ["Test Reef", "$950"], ["Test Ask", "Price on request"]]);
  cards[0].props.onClick();
  assert.deepEqual(viewed, [1], "the piece window opens on the piece");
  p.press("Shop the collection");
  p.press("Commission a piece →");
  assert.deepEqual(went, ["catalog", "special"]);
  p.close();
  // Before the art arrives: a resting frame in the hero's place, never an empty page.
  const empty = draw(Home, { data: { items: [], settings: {} }, setPage() {} });
  assert.equal(empty.find((n) => String(n.props.className).includes("v2-hero-art is-rest")).length, 1);
  empty.close();
});

test("V2's header: the shop's own menu button, cart and account; the main rooms as words, the page you are on marked", async () => {
  const src = read("src/constants.js");
  const NAV_ITEMS = [...src.slice(src.indexOf("export const NAV_ITEMS"), src.indexOf("];", src.indexOf("export const NAV_ITEMS"))).matchAll(/id: "(\w+)",\s+label: "([^"]+)"/g)].map(([, id, label]) => ({ id, label }));
  assert.ok(NAV_ITEMS.length >= 8, "the shop's rooms are read");
  const Header = (await part("src/looks/HeaderV2.jsx", { "../constants": { NAV_ITEMS } })).default;
  const went = [];
  const menuButton = { type: "button", props: { className: "hamburger", children: "Menu" } };
  const icons = { type: "button", props: { className: "topbar-cart", children: "Cart" } };
  const h = draw(Header, { page: "catalog", navVisible: { specials: false }, go: (x) => went.push(x), menuButton, icons, onShop() {} });
  assert.deepEqual(h.buttons(), ["Menu", "Fonkiart", "Original Art", "Collections", "Art Prints", "New Collections", "Past Works", "Partners", "Cart"], "Specials hidden by Admin stays hidden");
  assert.equal(h.button("Original Art").props["aria-current"], "page");
  assert.equal(h.button("Collections").props["aria-current"], undefined);
  h.press("Fonkiart"); h.press("Past Works");
  assert.deepEqual(went, ["home", "archive"]);
  h.close();
  const home = draw(Header, { page: "home", navVisible: {}, go() {}, menuButton, icons, onShop() {} });
  assert.ok(home.buttons().includes("Shop Now"), "Shop Now on Home, as in V1");
  home.close();
  // One copy: V1's header and V2's draw the same menu button, cart and account (src/App.jsx).
  const app = read("src/App.jsx");
  assert.match(app, /<look\.Header page=\{page\} navVisible=\{mergedData\.settings\.navVisible\} go=\{goToPage\} menuButton=\{menuButton\} icons=\{topIcons\}/);
  assert.equal((app.match(/className="hamburger"/g) || []).length, 1, "one menu button in the code");
  assert.equal((app.match(/topbar-icon-btn topbar-cart/g) || []).length, 1, "one cart button in the code");
  assert.match(app, /\{page === "home" {5}&& \(look\?\.Home \? <look\.Home setPage=\{goToPage\} data=\{mergedData\} onView=\{setDeepModal\} \/> : <HomePage setPage=\{goToPage\} data=\{mergedData\} \/>\)\}/);
});

// ── the pager ───────────────────────────────────────────────────────────────
test("the shop's pager: the page you are on reads ink on the gold, 5.97:1 (white read 2.9:1)", () => {
  const css = read("src/index.css");
  const rootVars = rulesOf(css).filter(([s]) => s === ":root").map(([, b]) => b).join(";");
  const hex = (v) => {
    const name = /^var\((--[\w-]+)\)$/.exec(v.trim())?.[1];
    const value = name ? (rootVars.match(new RegExp(`(?:^|;|\\s)${name}:\\s*(#[0-9a-fA-F]{3,6})\\b`)) || [])[1] : v.trim();
    return value?.toLowerCase() === "#fff" ? "#ffffff" : value?.toLowerCase();
  };
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const lum = (h) => [1, 3, 5].map((i) => lin(parseInt(h.slice(i, i + 2), 16) / 255)).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100; };
  assert.equal(ratio("#ffffff", "#b8923f"), 2.91, "the instrument: white on the gold is 2.9:1, as it was");
  const active = rulesOf(css).filter(([s]) => selsOf(s).includes(".page-btn.active"));
  assert.equal(active.length, 1, "one rule paints the page you are on");
  const body = active[0][1];
  const words = hex(body.match(/(?:^|;)\s*color\s*:\s*([^;]+)/)[1]), fill = hex(body.match(/(?:^|;)\s*background\s*:\s*([^;]+)/)[1]);
  assert.deepEqual([words, fill], ["#1c1a18", "#b8923f"], "ink words on the gold");
  assert.equal(ratio(words, fill), 5.97);
  // Under the pointer it is the pink with ink words, as every pager number.
  const hover = rulesOf(css).find(([s]) => s === ".page-btn:hover:not(:disabled)")[1];
  assert.match(hover, /background:var\(--sidebar-bg\);color:var\(--ink\)/);
});
