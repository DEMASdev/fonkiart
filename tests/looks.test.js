// The shop's three looks on ONE shop (Andy, 2026-12-09, "255bm A"): the same pieces, the same cart and checkout;
// V1 the default and official look. Held here:
//   - the look is chosen before the first paint by the first script in index.html: ?look= first, then the look this
//     browser chose (fonkiart-look), then v1; anything else is v1 (the script itself, lifted from the live file);
//   - V1's bundle carries none of V2: nothing the shop loads at the start reaches V2's files except by a dynamic
//     import (the import graph of the live files, walked from src/main.jsx);
//   - the V1 · V2 · V3 switcher: on since V3 was built (2026-12-10), a line at the top of the page (never over the art),
//     the look you are in marked, the choice kept, and one empty place beside it for the next job's vote;
//   - V3 is built: its own header, Home and sheet, loaded only for V3, on today's rules, its taller bar (--topbar)
//     carried by everything that sits under the shop's bars;
//   - the checkout's ✕ never covers the step's heading ("Purchase · Step 2 of 3"), on a phone or a computer;
//   - V2 is written for V2 alone, on today's rules: every rule of its sheet is under html[data-look="v2"], its words
//     at 16px or more, the art never cut; its Home says IslaMorada, never shows a Collectors-only piece, and opens
//     the shop's own piece window;
//   - the shop's pager: the page you are on reads ink on the gold, 5.97:1 (it was white, 2.9:1).
// Control: on the shop before this change (33f047c) every test here fails; the V3, switcher and ✕ tests fail on the
// shop before V3 (d19be7d).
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
  // V1 has no parts of its own and draws the shop at once; V2 and V3 load their own first.
  assert.equal(looks.loadLook("v1"), null);
  assert.equal(looks.loadLook("constructor"), null);
  assert.deepEqual(["v1", "v2", "v3"].map(looks.lookBuilt), [true, true, true]);
  // Their parts cannot load (here they cannot: the test has no files to give them, as a dropped network would):
  // the page falls back to V1, never a blank page.
  for (const look of ["v2", "v3"]) {
    const html = { look, setAttribute(name, value) { if (name === "data-look") this.look = value; } };
    const loading = looks.loadLook(look, html);
    assert.ok(loading && typeof loading.then === "function", `${look} waits for its own parts`);
    await loading;
    assert.deepEqual([html.look, looks.lookLoaded()], ["v1", null], `${look}: V1, never a blank page`);
  }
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
const V3_FILES = ["src/looks/v3.js", "src/looks/v3.css", "src/looks/HeaderV3.jsx", "src/looks/HomeV3.jsx"];
const SWITCHER_FILES = ["src/looks/LookSwitcher.jsx", "src/looks/switcher.css"];

test("V1's bundle carries none of V2 or V3: the shop reaches their files only by a dynamic import; it carries the switcher, and the switcher carries no look", () => {
  for (const f of [...V2_FILES, ...V3_FILES, ...SWITCHER_FILES]) assert.ok(existsSync(new URL(f, root)), `${f} is there`);
  const v1 = staticGraph("src/main.jsx");
  // The instrument reads the shop: the pages, the sheet and the looks' engine are all reached.
  for (const f of ["src/App.jsx", "src/pages/HomePage.jsx", "src/pages/CatalogPage.jsx", "src/index.css", "src/looks/looks.js", "src/lib/heroSlides.js"]) {
    assert.ok(v1.has(f), `${f} is reached from src/main.jsx (${v1.size} files)`);
  }
  for (const f of [...V2_FILES, ...V3_FILES]) assert.ok(!v1.has(f), `${f} is NOT in V1's bundle`);
  // The switcher is in the shop's first file (its line is there with the page), and it brings only itself.
  for (const f of SWITCHER_FILES) assert.ok(v1.has(f), `${f} comes with the shop`);
  assert.deepEqual([...staticGraph("src/looks/LookSwitcher.jsx")].filter((f) => f.startsWith("src/looks/")).sort(), ["src/looks/LookSwitcher.jsx", "src/looks/looks.js", "src/looks/switcher.css"], "the switcher's own sheet and the looks' engine, nothing of a look");
  // And it can see them: from each look's own entry, all of that look is reached, and none of the other's.
  const v2 = staticGraph("src/looks/v2.js"), v3 = staticGraph("src/looks/v3.js");
  for (const f of V2_FILES) assert.ok(v2.has(f) && !v3.has(f), `${f} is reached from V2's entry only`);
  for (const f of V3_FILES) assert.ok(v3.has(f) && !v2.has(f), `${f} is reached from V3's entry only`);
  // The only ways in: a dynamic import each.
  assert.match(read("src/looks/looks.js"), /const PARTS = \{ v2: \(\) => import\("\.\/v2\.js"\), v3: \(\) => import\("\.\/v3\.js"\) \};/);
  assert.doesNotMatch(read("src/App.jsx"), /looks\/(?:v[23]|HeaderV[23]|HomeV[23])/, "the shop never names a look's own files");
  const main = read("src/main.jsx");
  assert.match(main, /const loading = loadLook\(lookNow\(\)\)\nif \(loading\) loading\.then\(draw\)\nelse draw\(\)/, "V1 is drawn at once, as before");
});

// ── the switcher ────────────────────────────────────────────────────────────
const switcher = async (looks) => (await part("src/looks/LookSwitcher.jsx", { "./looks": looks })).default;

test("the V1 · V2 · V3 switcher is on: \"Choose your look\", the look you are in marked, one empty place for the vote; it keeps the choice", async () => {
  const kept = [];
  const looks = await looksModule(kept);
  assert.equal(looks.LOOK_SWITCHER_ON, true, "the flag is on: V3 is built");
  const Switcher = await switcher(looks);
  // The flag still rules it: off, nothing on the page (the instrument: the same switcher, on, below, draws).
  const hidden = draw(Switcher, { on: false, current: "v1", choose() {} });
  assert.deepEqual([hidden.buttons(), hidden.text()], [[], ""], "flag off: nothing on the page");
  hidden.close();
  // The shop draws it behind the flag, once, at the top of the page itself (in <main>, before the first page): never
  // laid over the art. Not in the Cart (and its checkout), nor on a page opened from an email.
  const app = read("src/App.jsx");
  const line = "{LOOK_SWITCHER_ON && page !== \"cart\" && !LINK_PAGES.has(page) && <LookSwitcher />}";
  assert.equal((app.match(/<LookSwitcher\b/g) || []).length, 1, "drawn in one place only");
  const at = app.indexOf(line), main = app.indexOf('<main id="main"'), first = app.indexOf('{page === "home"', main);
  assert.ok(at > main && at < first, "in <main>, before the first page");
  assert.match(app.slice(main, at), /^<main id="main" ref=\{main\} tabIndex=\{-1\}>\n\s*\{\/\*[^\n]*\*\/\}\n\s*$/, "the first thing in it");
  assert.doesNotMatch(read("src/looks/switcher.css"), /position\s*:\s*(?:fixed|absolute|sticky)/, "in the page's own flow: it never lies over a piece");
  // On: the three, the look you are in marked (pressed, and drawn ink on the gold), every look built choosable.
  for (const current of ["v1", "v2", "v3"]) {
    const chosen = [];
    const on = draw(Switcher, { on: true, current, choose: (l) => chosen.push(l) });
    assert.match(on.text(), /^Choose your look\s*V1\s*·\s*V2\s*·\s*V3$/, "in the gallery's words");
    assert.deepEqual(on.buttons(), ["V1", "V2", "V3"]);
    const btn = (l) => on.button(l).props;
    assert.deepEqual(["V1", "V2", "V3"].map((l) => [btn(l)["aria-pressed"], /\bactive\b/.test(btn(l).className), !!btn(l).disabled]),
      ["v1", "v2", "v3"].map((l) => [l === current, l === current, false]), `${current} is marked`);
    for (const l of ["V1", "V2", "V3"]) on.press(l);
    assert.deepEqual(chosen, ["v1", "v2", "v3"].filter((l) => l !== current), "the look you are in does nothing; another is chosen");
    // The next job's place: one, beside the looks, empty (no vote, no form, no giveaway yet).
    const vote = on.find((n) => n.props.className === "look-switcher-vote");
    assert.equal(vote.length, 1);
    assert.equal(vote[0].props.children, undefined, "empty until the next job");
    on.close();
  }
  assert.doesNotMatch(strip(read("src/looks/LookSwitcher.jsx")).replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/^\s*\/\/.*$/gm, ""), /[Gg]iveaway|[Rr]affle|Vote|[Ee]mail|<input|<form/, "no vote, no email, no giveaway yet");
  const sheet = rulesOf(read("src/looks/switcher.css"));
  for (const [sels, body] of sheet) for (const [, size] of body.matchAll(/font-size\s*:\s*([\d.]+)px/g)) assert.ok(+size >= 16, `${sels}: ${size}px`);
  assert.match(sheet.find(([s]) => s === ".look-switcher-btn.active")[1], /background:var\(--gold\);color:var\(--ink\)/, "the look you are in: ink on the gold, 5.97:1");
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

// ── V3, on today's rules ────────────────────────────────────────────────────
test("V3: ?look=v3 opens it; its sheet is written for V3 alone, on today's rules; its taller bar moves everything under it", () => {
  assert.equal(lookOf({ query: "?look=v3" }), "v3");
  assert.equal(lookOf({ stored: "v3" }), "v3", "and a browser that chose it");
  const css = read("src/looks/v3.css");
  const rules = rulesOf(css);
  assert.ok(rules.length > 80, `the sheet is read (${rules.length} rules)`);
  for (const [sels] of rules) for (const sel of selsOf(sels)) assert.ok(sel.startsWith('html[data-look="v3"]'), `"${sel}" is under html[data-look="v3"]`);
  for (const [sels, body] of rules) {
    for (const [, size] of body.matchAll(/font-size\s*:\s*([\d.]+)px/g)) assert.ok(+size >= 16, `${sels}: ${size}px`);
    assert.doesNotMatch(body, /object-fit\s*:\s*cover/, `${sels}: the art is never cut`);
    assert.doesNotMatch(body, /(?:^|;)\s*color\s*:\s*(?:#fff\b|#ffffff|white)/i, `${sels}: no white words (on the gold they read 2.9:1)`);
    assert.doesNotMatch(body, /background(?:-color)?\s*:\s*(?:var\(--ink\)|#1c1a18|#000\b|black)/i, `${sels}: no black fills`);
  }
  const words = rules.flatMap(([s2, b]) => [...b.matchAll(/(?:^|;)\s*color\s*:\s*([^;]+)/g)].map((m) => [s2, m[1].trim().toLowerCase()]));
  assert.ok(words.length > 15, "the words' colours are read");
  for (const [s2, c] of words) assert.ok(!["#b8923f", "var(--gold)", "#b3a2b4"].includes(c), `${s2}: words in ${c} (the bright gold reads 2.9:1, the pale lilac 2.3:1)`);
  const fill = (sel) => rules.find(([s2]) => selsOf(s2).includes(sel))?.[1] || "";
  for (const sel of ['html[data-look="v3"] .v3-btn', 'html[data-look="v3"] .collectors-submit']) {
    assert.match(fill(sel), /background:var\(--gold\);color:var\(--ink\)/, `${sel}: the gold with ink words, 5.97:1`);
  }
  for (const sel of ['html[data-look="v3"] .v3-frame img', 'html[data-look="v3"] .v3-card-img img']) assert.match(fill(sel), /object-fit:contain/, `${sel}: the whole piece`);
  // The bar: 113px (the boxed name over the rooms), 72px on a tablet, 64px on a phone. Everything under the shop's bars
  // reads --topbar (index.css), none of it a fixed number.
  assert.match(css, /html\[data-look="v3"\] \{[^}]*--topbar:113px;/);
  assert.match(css, /@media \(max-width:1100px\) \{ html\[data-look="v3"\] \{ --topbar:72px; \} \}/);
  assert.match(css, /@media \(max-width:900px\) \{ html\[data-look="v3"\] \{ --topbar:64px; \} \}/);
  const shop = strip(read("src/index.css"));
  for (const sel of [".content", ".topbar", ".inv-side-art", ".checkout-gallery.checkout-fullpage .checkout-wall"]) {
    const body = rulesOf(shop).filter(([s2]) => selsOf(s2).includes(sel)).map(([, b]) => b).join(";");
    assert.match(body, /var\(--topbar\)/, `${sel} follows the bar's height`);
    assert.doesNotMatch(body, /\b58px\b/, `${sel}: no fixed bar height`);
  }
  // The rooms menu stays at every width: nothing in V3 hides the menu button.
  assert.doesNotMatch(strip(css), /\.hamburger[^{]*\{[^}]*display\s*:\s*none/, "the menu button is never hidden");
  // The shop's cards change only on a computer: every V3 rule for them sits inside @media (min-width:901px).
  const outside = strip(css).replace(/@media \(min-width:901px\) \{(?:[^{}]*\{[^{}]*\})*\s*\}/g, "");
  assert.doesNotMatch(outside, /\.gallery-grid|\.card-(?:over|title|btn)/, "the phone's front room and tiles stay as they are");
});

const homeV3 = async () => (await part("src/looks/HomeV3.jsx", {
  react: React, "../components/CollectorsSection": { default: () => null }, "../components/Pic": { default: Pic },
  "../lib/heroSlides": await load("src/lib/heroSlides.js"),
})).default;

test("V3's Home: IslaMorada, no Collectors-only piece, the shop's prices, and a tap opens the shop's own piece window", async () => {
  const Home = await homeV3();
  const viewed = [], went = [];
  const p = draw(Home, { data: { items: PIECES, settings: {} }, setPage: (x) => went.push(x), onView: (i) => viewed.push(i.id) });
  const text = p.text();
  assert.match(text, /IslaMorada · Florida Keys/);
  assert.doesNotMatch(text, /Isla\s+Morada/);
  const shown = p.find((n) => n.type === "img").map((n) => n.props.src);
  assert.ok(shown.length >= 5, `the pieces are drawn (${shown.length})`);
  assert.ok(!shown.includes(PIECES[3].image), "a Collectors-only piece is never on Home");
  // The latest works: the pieces for sale, newest first, priced by the shop's one rule.
  assert.deepEqual(p.find((n) => String(n.props.className || "").startsWith("v3-latest-title")).map((n) => p.text(n)), ["Test Tide", "Test Reef", "Test Ask"]);
  assert.match(p.text(p.find((n) => String(n.props.className || "").startsWith("v3-price"))[0]), /^\$900$/);
  p.press("Test Reef");
  assert.match(p.text(p.find((n) => String(n.props.className || "").startsWith("v3-price"))[0]), /^\$950$/, "the sale price");
  p.press("Test Ask");
  assert.match(p.text(p.find((n) => String(n.props.className || "").startsWith("v3-price"))[0]), /^Price on request$/);
  p.press("View this piece");
  const cards = p.find((n) => n.props.className === "v3-card");
  assert.ok(cards.length >= 3, `the collection's grid (${cards.length})`);
  cards[0].props.onClick();
  p.find((n) => n.props.className === "v3-frame")[0].props.onClick();
  assert.equal(viewed.length, 3, "the piece window opens, from the list, a card and a frame");
  assert.equal(viewed[0], 3);
  p.press("Shop the collection");
  p.press("Commission a piece →");
  assert.deepEqual(went.slice(0, 2), ["catalog", "special"]);
  p.close();
  // Before the art arrives: resting frames at their size, never an empty page.
  const empty = draw(Home, { data: { items: [], settings: {} }, setPage() {} });
  assert.ok(empty.find((n) => String(n.props.className).includes("v3-frame is-rest")).length >= 2);
  empty.close();
});

test("V3's header: the shop's own menu button (every width), cart and account; the name in its gold box goes Home; the rooms, the page you are on marked", async () => {
  const src = read("src/constants.js");
  const NAV_ITEMS = [...src.slice(src.indexOf("export const NAV_ITEMS"), src.indexOf("];", src.indexOf("export const NAV_ITEMS"))).matchAll(/id: "(\w+)",\s+label: "([^"]+)"/g)].map(([, id, label]) => ({ id, label }));
  const Header = (await part("src/looks/HeaderV3.jsx", { "../constants": { NAV_ITEMS } })).default;
  const went = [];
  const menuButton = { type: "button", props: { className: "hamburger", children: "Menu" } };
  const icons = { type: "button", props: { className: "topbar-cart", children: "Cart" } };
  const h = draw(Header, { page: "catalog", navVisible: { specials: false }, go: (x) => went.push(x), menuButton, icons });
  const all = h.buttons();
  assert.equal(all[0], "Menu", "the shop's own menu button first");
  assert.deepEqual(all.slice(2), ["Cart", "Home", "Original Art", "Collections", "Art Prints", "New Collections", "Contact Us"], "Specials hidden by Admin stays hidden");
  const [logo] = h.find((n) => n.props.className === "v3-logo");
  assert.equal(logo.props["aria-label"], "Fonkiart, Home");
  assert.match(h.text(logo), /^Fonkiart\s*IslaMorada · Florida Keys$/);
  assert.equal(h.button("Original Art").props["aria-current"], "page");
  assert.equal(h.button("Home").props["aria-current"], undefined);
  logo.props.onClick(); h.press("Contact Us");
  assert.deepEqual(went, ["home", "contact"]);
  h.close();
});

// ── the checkout's ✕ and the step's heading ─────────────────────────────────
test("the checkout's ✕ never covers \"Purchase · Step 2 of 3\": the heading keeps the ✕'s corner free, on a phone and a computer", () => {
  const css = strip(read("src/index.css"));
  const all = rulesOf(css);
  const px = (body, prop) => { const m = body.match(new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`)); return m ? m[1].trim() : null; };
  const gutter = all.filter(([s2]) => s2 === ".checkout-gallery .checkout-eyebrow").map(([, b]) => parseFloat(px(b, "padding-right")));
  assert.equal(gutter.length, 1, "one rule gives the heading its room");
  const room = gutter[0];
  // The ✕: 44px on a phone and a tablet (.modal-close), at most 44px on a computer; 10px from the edge in the phone's
  // pop-up (it stays on the screen), 12px in the page, 18px on a computer.
  const x44 = all.some(([s2, b]) => s2 === ".modal-close" && /width:44px;height:44px/.test(b));
  assert.ok(x44, "the ✕ is 44px on a phone");
  const right = (sel) => all.filter(([s2]) => s2 === sel).map(([, b]) => parseFloat(px(b, "right"))).filter((n) => !Number.isNaN(n));
  const [popRight] = right(".checkout-gallery-bg > .checkout-gallery > .checkout-x");
  const [pageRight, computerRight] = right(".checkout-gallery > .checkout-x");
  assert.deepEqual([popRight, pageRight, computerRight], [10, 12, 18], "the instrument reads the ✕'s rules");
  // The step's own right edge: beside the art on a phone 14px, alone 20px, on a computer 56px.
  const pad = (sel) => all.filter(([s2]) => s2 === sel).map(([, b]) => px(b, "padding")).filter(Boolean);
  const rightPad = (v) => parseFloat(v.split(/\s+/)[1]);
  assert.deepEqual([rightPad(pad(".checkout-side .checkout-steps")[0]), rightPad(pad(".checkout-steps")[0]), rightPad(pad(".checkout-steps")[1])], [14, 20, 56]);
  // The words end at least 6px short of the ✕, in every place it is drawn.
  for (const [where, stepRight, xRight] of [["phone, beside the art, pop-up", 14, popRight], ["phone, beside the art, the Cart's page", 14, pageRight],
    ["phone, alone, pop-up", 20, popRight], ["computer", 56, computerRight]]) {
    assert.ok(stepRight + room >= xRight + 44 + 6, `${where}: the heading ends ${stepRight + room - xRight - 44}px clear of the ✕`);
  }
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
