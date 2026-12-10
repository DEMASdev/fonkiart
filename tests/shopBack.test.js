// The shop's own Back (2026-12-10). Opening one collection from the shop's "All" view (its tab, a wall's name, or
// "See all") added nothing to the browser's history, so Back from inside it left the shop:
//   (a) a visit that began in the shop: open a collection, Back, and the site was gone (about:blank);
//   (b) Home, Shop the Collection, See all, Back: Home, not the shop's All.
// Now it adds ONE entry of its own; Back comes off it to All, at the spot the buyer left it, each wall on the set it
// was showing; another collection's tab takes that entry's place and "All" by its tab takes it off, so the shop never
// stacks a second. On a phone and a computer alike. The checkout's own Back (src/lib/backInside.js) is unchanged.
// Run from the live files: App.jsx's own history lines (as tests/wayBack.test.js runs them), backInside.js, and the
// shop page drawn (src/pages/CatalogPage.jsx, src/components/FrontRoom.jsx, src/lib/shopBack.js).
// Inside one collection on a phone (the owner, 2026-12-10: "B · walls of four"), its pieces hang as the front room's
// tiles, two across, still, under the shop's pager of twelve; a computer and a search keep the full cards.
// Control: the shop before this change (0075748) fails (a), (b), the spot, the walls, the double entries and the
// tiles inside a collection; the checkout opened from All passes on both (its Back is the same, entry for entry).
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { React, component, draw, part, read, root } from "./parts/screen.js";

// ── a browser: its history (a new entry drops the ones ahead; Back and Forward move, then tell the page), its
// scroll, its width ─────────────────────────────────────────────────────────────────────────────────────────────
function browser(entries = [null], at = entries.length - 1, { phone = true } = {}) {
  const listeners = new Set();
  const b = { entries, at, listeners, left: 0, scrolled: [],
    go(by) { if (b.at + by < 0 || b.at + by >= b.entries.length) { b.left++; return; } b.at += by; for (const fn of [...listeners]) fn({ state: b.entries[b.at] }); } };
  globalThis.window = {
    scrollY: 0,
    addEventListener: (type, fn) => { if (type === "popstate") listeners.add(fn); }, removeEventListener: (type, fn) => listeners.delete(fn),
    history: { get state() { return b.entries[b.at]; }, pushState(s) { b.entries.splice(b.at + 1, Infinity, s); b.at++; }, replaceState(s) { b.entries[b.at] = s; }, back() { b.go(-1); } },
    matchMedia: (q) => ({ matches: q === "(max-width:900px)" ? phone : false, addEventListener() {}, removeEventListener() {} }),
    scrollTo: (x, y) => { const top = typeof x === "object" ? x.top : y; b.scrolled.push(top); globalThis.window.scrollY = top; },
  };
  globalThis.document = { hidden: false, addEventListener() {}, removeEventListener() {} };
  return b;
}
// A wall's timer is counted, never run by itself (the walls are turned by their dots here).
const keep = { set: globalThis.setTimeout, clear: globalThis.clearTimeout };
function still() { globalThis.setTimeout = () => 0; globalThis.clearTimeout = () => {}; }
function world() {
  globalThis.setTimeout = keep.set; globalThis.clearTimeout = keep.clear;
  delete globalThis.window; delete globalThis.document;
}

// App.jsx, as it keeps the history: run from its own lines (the same as tests/wayBack.test.js).
let fresh = 0;
const inside = () => import(`${new URL("src/lib/backInside.js", root).href}?shopBack${++fresh}`);
function appHistory({ firstEntry, newEntry, samePageAgain }) {
  const src = read("src/App.jsx");
  const pop = src.match(/const onPopState = \(e\) => \{([\s\S]*?)\n {4}\};/);
  const push = src.match(/useLayoutEffect\(\(\) => \{\n( {4}shown\.current = \{ page, adminTab \};[\s\S]*?)\n {2}\}, \[page, adminTab\]\);/);
  assert.ok(pop && push, "App.jsx keeps the history in a layout effect and a popstate listener");
  const app = { page: "home", adminTab: "dashboard" };
  const refs = { shown: { current: null }, isFirstRender: { current: true }, fromPopState: { current: false } };
  const given = ["page", "adminTab", "shown", "isFirstRender", "fromPopState", "firstEntry", "newEntry", "samePageAgain", "history", "window"];
  const effect = new Function(...given, push[1]);
  const drawn = () => effect(app.page, app.adminTab, refs.shown, refs.isFirstRender, refs.fromPopState, firstEntry, newEntry, samePageAgain, window.history, { location: { href: "" } });
  const set = (what) => (v) => { if (Object.is(app[what], v)) return; app[what] = v; drawn(); };
  const onPopState = new Function("e", "shown", "fromPopState", "samePageAgain", "history", "setPage", "setAdminTabState", pop[1]);
  window.addEventListener("popstate", (e) => onPopState(e, refs.shown, refs.fromPopState, samePageAgain, window.history, set("page"), set("adminTab")));
  app.start = (page) => { app.page = page; drawn(); };
  app.go = set("page");
  return app;
}

// ── the shop ───────────────────────────────────────────────────────────────────────────────────────────────────
const Pic = (p) => ({ type: "img", props: { ...p } });
const Stub = () => null;
const MENU = ["Minis", "The Ladies", "Ocean"];
const piece = (id, category, title) => ({ id, category, title, image: `https://img.example.test/${id}.jpg`, price: 100 + id });
const SHOP = [
  ...Array.from({ length: 6 }, (_, i) => piece(1 + i, "Minis", `Mini ${1 + i}`)),
  ...Array.from({ length: 10 }, (_, i) => piece(11 + i, "The Ladies", `Madame ${11 + i}`)),
  piece(31, "Ocean", "Frida the manatee"),
];
async function shopPage() {
  const room = await part("src/components/FrontRoom.jsx", {
    react: React, "./Pic": { default: Pic }, "./Shine": { Stars: Stub }, "../lib/a11y": await part("src/lib/a11y.js"),
    "../lib/collectionCovers": { ...(await part("src/lib/collectionCovers.js")), knownCovers: () => ({}), loadCovers: async () => ({}) },
    "../lib/frontWall": await part("src/lib/frontWall.js"),
  });
  return component("src/pages/CatalogPage.jsx", {
    react: React, "../lib/a11y": await part("src/lib/a11y.js"), "../components/Pic": { default: Pic }, "../components/Shine": { Stars: Stub },
    "../components/ArtworkModal": { default: Stub }, "../components/PriceInquiryModal": { default: Stub }, "../components/ShopButton": { default: Stub },
    "../components/Pagination": { default: Stub }, "../components/EmptyShelf": { default: Stub }, "../components/FrontRoom": room,
    // The shop before this change has no such file, and does not ask for it: the control runs the same steps.
    ...(existsSync(new URL("src/lib/shopBack.js", root)) ? { "../lib/shopBack": await part("src/lib/shopBack.js") } : {}),
  });
}
// The site as App.jsx draws it: the shop's page while App's page is "catalog" (key: the collection it was opened on,
// as App.jsx keys it), nothing on any other page. reload: App.jsx starts its first entry as the page opens (its
// layout effect runs between the page's drawing and the page's own effects, as React runs them).
async function site(b, app, { reload = false } = {}) {
  const Page = await shopPage();
  const s = { opened: null };
  if (reload) app.page = "catalog";                                // App.jsx opens on the page it was on
  function Site({ show, opened }) {
    React.useEffect(() => { if (reload) app.start("catalog"); }, []);
    return show ? { type: Page, props: { key: opened || "all", data: { items: SHOP, settings: {}, categories: MENU }, pins: [], cart: [], addToCart() {}, onCheckout() {}, onContact() {}, initialCategory: opened, pageName: "catalog" } } : null;
  }
  const d = draw(Site, { show: app.page === "catalog", opened: null });
  s.d = d;
  s.sync = () => d.give({ show: app.page === "catalog" });
  s.open = (opened) => d.give({ opened }); // App.jsx's pendingCategory: the Collections page, or the menu's "Shop"
  s.go = (by) => { b.go(by); s.sync(); };
  return s;
}
const cls = (n) => String(n?.props?.className || "").split(" ");
const has = (c) => (n) => cls(n).includes(c);
const tab = (d, name) => d.find((n) => has("cat-tab")(n) && d.text(n) === name)[0];
const lit = (d) => d.text(d.find((n) => has("cat-tab")(n) && n.props["aria-pressed"] === true)[0]);
const walls = (d) => d.find(has("front-wall"));
const wallNamed = (d, name) => walls(d).find((w) => d.text(d.find((n) => n.type === "h2", w)[0]) === name);
const setOn = (d, name) => d.find(has("front-dot"), wallNamed(d, name)).findIndex((x) => x.props["aria-current"] === "true");
const seeAll = (d, name) => d.find(has("front-see-all"), wallNamed(d, name))[0].props.onClick();
const pages = (b) => b.entries.map((e) => e?.page ?? null);

test("(a) a visit that began in the shop: open a collection, Back: the shop's All, never off the site", async () => {
  const b = browser([null], 0);
  still();
  try {
    const app = appHistory(await inside());
    app.start("catalog");
    const s = await site(b, app);
    tab(s.d, "The Ladies").props.onClick();
    assert.equal(lit(s.d), "The Ladies");
    s.go(-1);
    assert.equal(b.left, 0, "Back stayed on the site");
    assert.deepEqual([app.page, lit(s.d)], ["catalog", "All"], "the shop's All");
    assert.ok(walls(s.d).length > 0, "the front room again");
    s.go(-1);
    assert.equal(b.left, 1, "and from All, Back leaves as it always has: nothing stacked under it");
    s.d.close();
  } finally { world(); }
});

test("(b) Home, Shop the Collection, See all, Back: the shop's All, the walls as they were, at the spot left", async () => {
  const b = browser([null], 0);
  still();
  try {
    const app = appHistory(await inside());
    app.start("home");
    const s = await site(b, app);
    app.go("catalog"); s.sync();                                   // Home: Shop the Collection
    assert.deepEqual(pages(b), ["home", "catalog"]);
    s.d.find((n) => n.props["aria-label"] === "Set 2 of 2", wallNamed(s.d, "Minis"))[0].props.onClick(); // the Minis wall turned
    assert.equal(setOn(s.d, "Minis"), 1);
    window.scrollTo(0, 1480);                                      // down the room
    seeAll(s.d, "The Ladies");
    assert.deepEqual([lit(s.d), window.scrollY], ["The Ladies", 0], "inside The Ladies, at the top");
    assert.deepEqual(pages(b), ["home", "catalog", "catalog"], "ONE entry of its own");
    s.go(-1);
    assert.deepEqual([app.page, lit(s.d), b.at], ["catalog", "All", 1], "Back: the shop's All, not Home");
    assert.equal(window.scrollY, 1480, "at the spot the buyer left");
    assert.equal(setOn(s.d, "Minis"), 1, "the Minis wall on the set it was showing");
    s.go(-1);
    assert.equal(app.page, "home", "and Back once more: Home");
    s.d.close();
  } finally { world(); }
});

test("no double entries: another tab takes the entry's place; All by its tab takes it off; the same tab adds nothing", async () => {
  for (const phone of [true, false]) {
    const b = browser([null], 0, { phone });
    still();
    try {
      const app = appHistory(await inside());
      app.start("home");
      const s = await site(b, app);
      app.go("catalog"); s.sync();
      const base = b.entries.length;
      tab(s.d, "Minis").props.onClick();
      tab(s.d, "Minis").props.onClick();
      tab(s.d, "The Ladies").props.onClick();
      tab(s.d, "Ocean").props.onClick();
      assert.deepEqual([b.entries.length, b.at, lit(s.d)], [base + 1, base, "Ocean"], `${phone ? "phone" : "computer"}: one entry for the collections, however many`);
      tab(s.d, "All").props.onClick();
      tab(s.d, "All").props.onClick();                             // a quick second tap: still one step
      assert.deepEqual([b.at, lit(s.d), app.page], [base - 1, "All", "catalog"], "All by its tab: off the entry, back on All's");
      tab(s.d, "Minis").props.onClick();
      assert.deepEqual([b.entries.length, b.at], [base + 1, base], "a collection again: its one entry, nothing stacked");
      s.go(-1);
      assert.deepEqual([lit(s.d), b.at], ["All", base - 1]);
      s.go(-1);
      assert.equal(app.page, "home", "Back from All: where the buyer came from, never a second All");
      s.d.close();
    } finally { world(); }
  }
});

test("a computer: Back to All lands on the page of the shop the buyer was on, at the spot", async () => {
  const b = browser([null], 0, { phone: false });
  still();
  try {
    const app = appHistory(await inside());
    app.start("catalog");
    const s = await site(b, app);
    const pager = () => s.d.find((n) => n.type === "img").length;
    assert.equal(pager(), 12, "twelve a page");
    window.scrollTo(0, 900);
    tab(s.d, "Minis").props.onClick();
    assert.equal(pager(), 6);
    window.scrollTo(0, 200);                                       // down the collection
    s.go(-1);
    assert.deepEqual([lit(s.d), pager(), window.scrollY, b.left], ["All", 12, 900, 0]);
    s.d.close();
  } finally { world(); }
});

test("a reload inside a collection keeps it, and Back still comes off it to All", async () => {
  const b = browser([{ page: "catalog", adminTab: "dashboard", shopCat: "All", shopAt: { y: 640, page: 1, sets: {} } },
    { page: "catalog", adminTab: "dashboard", shopCat: "Minis", shopOwn: true }], 1);
  still();
  try {
    const app = appHistory(await inside());
    const s = await site(b, app, { reload: true });
    assert.equal(lit(s.d), "Minis", "the collection it was on");
    assert.equal(b.entries[1].shopOwn, true, "its entry is still the shop's own");
    s.go(-1);
    assert.deepEqual([lit(s.d), window.scrollY, b.left], ["All", 640, 0]);
    s.d.close();
  } finally { world(); }
});

test("opened from the Collections page, then the menu's Shop from inside a collection: All, with nothing stacked", async () => {
  const b = browser([null], 0);
  still();
  try {
    const app = appHistory(await inside());
    app.start("collections");
    const s = await site(b, app);
    s.open("Ocean"); app.go("catalog"); s.sync();                   // Collections: Ocean
    assert.equal(lit(s.d), "Ocean");
    tab(s.d, "All").props.onClick();
    seeAll(s.d, "Minis");
    assert.deepEqual(pages(b), ["collections", "catalog", "catalog"]);
    s.open(null);                                                  // the menu's Shop
    assert.deepEqual([lit(s.d), b.at], ["All", 1], "All, back on All's entry");
    s.go(-1);
    assert.equal(app.page, "collections", "Back: where the buyer came from");
    s.d.close();
  } finally { world(); }
});

test("negative control: a checkout opened from the shop's All steps back exactly as before (the same on 0075748)", async () => {
  const b = browser([null], 0);
  still();
  try {
    const back = await inside();
    const app = appHistory(back);
    app.start("catalog");
    const s = await site(b, app);
    app.go("cart"); s.sync();                                      // the piece's Checkout
    let steps = 0;
    const close = back.holdBack(() => { steps++; return steps < 2; });
    assert.deepEqual(b.entries.map((e) => [e.page, !!e.inside]), [["catalog", false], ["cart", false], ["cart", true]]);
    s.go(-1);
    assert.deepEqual([steps, app.page, b.at], [1, "cart", 2], "a step back inside the checkout");
    s.go(-1);
    close();
    assert.deepEqual([steps, app.page, b.at], [2, "cart", 1], "out to the cart");
    s.go(-1);
    assert.deepEqual([app.page, b.at, b.left, lit(s.d)], ["catalog", 0, 0, "All"], "Back: the shop");
    app.go("cart"); s.sync();
    const x = back.holdBack(() => true);
    x();                                                           // the ✕
    s.go(-1);
    assert.deepEqual([app.page, b.at], ["catalog", 0], "one Back goes past the checkout's own entry and the cart's");
    s.d.close();
  } finally { world(); }
});

test("the checkout's own Back is unchanged: inside it a step, closed it goes past, and the shop's entries are left alone", async () => {
  const b = browser([null], 0);
  still();
  try {
    const back = await inside();
    const app = appHistory(back);
    app.start("catalog");
    const s = await site(b, app);
    tab(s.d, "Minis").props.onClick();                             // the shop's own entry
    app.go("cart"); s.sync();                                      // the piece's Checkout
    let steps = 0;
    const close = back.holdBack(() => { steps++; return steps < 2; });
    assert.deepEqual(b.entries.map((e) => [e.page, !!e.inside, e.shopCat ?? null]),
      [["catalog", false, "All"], ["catalog", false, "Minis"], ["cart", false, null], ["cart", true, null]], "the checkout's entry, on its page");
    s.go(-1);
    assert.deepEqual([steps, app.page, b.at], [1, "cart", 3], "a step back inside the checkout");
    s.go(-1);
    close();
    assert.deepEqual([steps, app.page, b.at], [2, "cart", 2], "out to the cart");
    s.go(-1);
    assert.deepEqual([app.page, lit(s.d)], ["catalog", "Minis"], "Back: the collection the buyer came from");
    s.go(-1);
    assert.deepEqual([app.page, lit(s.d), b.left], ["catalog", "All", 0], "and then All");

    // The ✕: no press of Back after it seems to do nothing (App.jsx with backInside.js, as before).
    app.go("cart"); s.sync();
    const x = back.holdBack(() => true);
    x();
    const at = b.at;
    s.go(-1);
    assert.deepEqual([app.page, b.at], ["catalog", at - 2], "one Back goes past the checkout's own entry and the cart's");
    s.d.close();
  } finally { world(); }
});

test("src/lib/shopBack.js: one entry from All, its place taken by another collection, off again by All's tab", async () => {
  const { pick, landed, opening, catOf, ownEntry } = await part("src/lib/shopBack.js");
  const all = { page: "catalog", adminTab: "dashboard" };
  const at = { y: 300, page: 2, sets: { minis: 1 } };
  const open = pick(all, "catalog", "All", "Minis", () => at);
  assert.deepEqual(open, { replace: { ...all, shopCat: "All", shopAt: at }, push: { ...all, shopCat: "Minis", shopOwn: true } });
  assert.deepEqual(pick(open.push, "catalog", "Minis", "Ocean"), { replace: { ...open.push, shopCat: "Ocean" } }, "another collection: the same entry");
  assert.deepEqual(pick(open.push, "catalog", "Minis", "All"), { back: true }, "All by its tab: off the entry");
  assert.deepEqual(pick({ ...all, shopCat: "Ocean" }, "catalog", "Ocean", "All"), { replace: { ...all, shopCat: "All" } }, "opened on a collection (no entry of its own): its word changed");
  assert.deepEqual(pick(all, "catalog", "Minis", "Minis"), {}, "the same: nothing");
  assert.deepEqual(pick({ page: "cart", inside: true }, "catalog", "All", "Minis"), {}, "never a checkout's entry, nor another page's");
  assert.deepEqual(pick({ ...all, inside: true }, "catalog", "All", "Minis"), {});
  assert.deepEqual(pick(all, undefined, "All", "Minis"), {}, "a page with no name: no history at all");
  assert.deepEqual(landed(open.replace, "catalog"), { cat: "All", at });
  assert.deepEqual(landed(open.push, "catalog"), { cat: "Minis", at: null });
  assert.deepEqual(landed(all, "catalog", "Ocean"), { cat: "Ocean", at: null }, "an entry the shop never spoke in: the page's start");
  assert.equal(landed({ page: "home" }, "catalog"), null);
  assert.equal(landed({ ...open.push, inside: true }, "catalog"), null);
  assert.equal(catOf(open.push, "catalog"), "Minis");
  assert.equal(catOf(open.push, "artprints"), null);
  assert.equal(ownEntry(null, "catalog"), null);
  // As the page opens: a reload puts the shop's word back; opened again by the menu, off its own entry.
  assert.deepEqual(opening(open.push, all, "catalog"), { replace: { ...all, shopCat: "Minis", shopOwn: true } });
  assert.deepEqual(opening({ page: "home" }, all, "catalog"), {}, "from another page: nothing to put back");
  assert.deepEqual(opening(null, open.push, "catalog", "All", true), { back: true });
  assert.deepEqual(opening(null, { ...all, shopCat: "Minis" }, "catalog", "All", true), { replace: { ...all, shopCat: "All" } });
  assert.deepEqual(opening(null, all, "catalog", "All", true), {});
});

// ── inside one collection on a phone ─────────────────────────────────────────────────────────────────────────────
const Marked = (type) => (p) => ({ type, props: { ...p } });
const SHELF = [
  piece(1, "Minis", "Mini 1"), piece(2, "Minis", "Mini 2"), piece(3, "Minis", "Mini 3"),
  piece(4, "Minis", "Mini 4"), piece(5, "Minis", "Mini 5"), piece(6, "Minis", "Mini 6"),
  ...Array.from({ length: 14 }, (_, i) => piece(11 + i, "The Ladies", `Madame ${11 + i}`)),
];
SHELF[0] = { ...SHELF[0], salePrice: 60 };                         // Mini 1: on sale, 60 (was 101)
SHELF[1] = { ...SHELF[1], isNew: true, isChildren: true };         // Mini 2: new, for the Children Benefit
SHELF[2] = { ...SHELF[2], price: null };                           // Mini 3: price on request
SHELF[4] = { ...SHELF[4], isSold: true };                          // Mini 5: sold
async function shelf({ phone = true, open = "Minis", cart = [{ id: 4 }] } = {}, look) {
  browser([null], 0, { phone });                                   // its width; no page name, so no history here
  const timers = [], opened = [];
  let paging = null;
  globalThis.setTimeout = (fn, ms) => { timers.push({ fn, ms }); return timers.length; };
  globalThis.clearTimeout = () => {};
  try {
    const room = await part("src/components/FrontRoom.jsx", {
      react: React, "./Pic": { default: Pic }, "./Shine": { Stars: Marked("stars") }, "../lib/a11y": await part("src/lib/a11y.js"),
      "../lib/collectionCovers": { ...(await part("src/lib/collectionCovers.js")), knownCovers: () => ({}), loadCovers: async () => ({}) },
      "../lib/frontWall": await part("src/lib/frontWall.js"),
    });
    const Page = await component("src/pages/CatalogPage.jsx", {
      react: React, "../lib/a11y": await part("src/lib/a11y.js"), "../components/Pic": { default: Pic }, "../components/Shine": { Stars: Marked("stars") },
      "../components/ArtworkModal": { default: ({ item }) => { opened.push(item.id); return null; } }, "../components/PriceInquiryModal": { default: Stub },
      "../components/ShopButton": { default: Marked("shop-button") }, "../components/Pagination": { default: (p) => { paging = p; return null; } },
      "../components/EmptyShelf": { default: Stub }, "../components/FrontRoom": room,
      ...(existsSync(new URL("src/lib/shopBack.js", root)) ? { "../lib/shopBack": await part("src/lib/shopBack.js") } : {}),
    });
    const d = draw(Page, { data: { items: SHELF, settings: {}, categories: MENU }, pins: [], cart, addToCart() {}, onCheckout() {}, onContact() {}, initialCategory: open });
    d.opened = opened; d.paging = () => paging; d.timers = timers;
    try { return await look(d); } finally { d.close(); }
  } finally { world(); }
}
const slotsOf = (d) => d.find(has("front-slot"));
const tileIn = (d, s) => d.find(has("front-tile"), s)[0];
const fullCards = (d) => d.find((n) => has("card")(n) && !has("front-tile")(n));

test("inside one collection on a phone: every piece as the front room's tile, two across, still; a tap opens it", async () => {
  await shelf({}, (d) => {
    const s = slotsOf(d);
    assert.equal(d.find(has("front-shelf")).length, 1, "one shelf of tiles");
    assert.ok(has("front-grid")(d.find(has("front-shelf"))[0]), "the front room's grid: two across");
    assert.deepEqual(s.map((x) => d.text(d.find(has("front-tile-title"), x)[0])).sort(), ["Mini 1", "Mini 2", "Mini 3", "Mini 4", "Mini 5", "Mini 6"], "every piece in the collection, each once");
    assert.equal(fullCards(d).length, 0, "no full cards");
    assert.equal(d.find((n) => n.type === "shop-button").length, 0, "no SHOP button on a tile: the piece's window has it");
    assert.equal(d.timers.length, 0, "no timer: nothing turns inside a collection");
    assert.equal(d.find((n) => ["front-dot", "front-see-all", "front-wall", "is-entering", "is-waiting", "is-leaving"].some((c) => has(c)(n))).length, 0, "no dots, no See all, no slideshow");
    const by = (t) => s.find((x) => d.text(d.find(has("front-tile-title"), x)[0]) === t);
    assert.equal(by("Mini 1").props["aria-label"], "View Mini 1, $60, was $101");
    assert.deepEqual(d.find(has("card-badge"), tileIn(d, by("Mini 1"))).map((n) => d.text(n)), ["Sale"]);
    assert.deepEqual(d.find(has("card-badge"), tileIn(d, by("Mini 2"))).map((n) => d.text(n)), ["New"]);
    assert.equal(d.find(has("card-children"), tileIn(d, by("Mini 2"))).length, 1, "the Children Benefit heart");
    assert.equal(d.text(d.find(has("front-tile-ask"), tileIn(d, by("Mini 3")))[0]), "Price on request");
    assert.deepEqual(d.find(has("card-badge"), tileIn(d, by("Mini 5"))).map((n) => d.text(n)), ["Sold"]);
    assert.ok(has("is-mine")(tileIn(d, by("Mini 4"))) && d.find((n) => n.type === "stars", tileIn(d, by("Mini 4"))).length === 1, "in the cart: it shines");
    assert.equal(d.find((n) => n.type === "img", tileIn(d, by("Mini 1")))[0].props.src, "https://img.example.test/1.jpg", "the piece's own picture");
    assert.deepEqual([by("Mini 6").props.role, by("Mini 6").props.tabIndex], ["button", 0]);
    by("Mini 3").props.onClick();
    by("Mini 6").props.onKeyDown({ key: "Enter", preventDefault() {} });
    assert.deepEqual(d.opened, [3, 6], "a tap, or Enter, opens that piece");
  });
  await shelf({ open: "The Ladies" }, (d) => {
    assert.equal(slotsOf(d).length, 12, "the pager keeps its twelve");
    assert.equal(d.paging()?.totalPages, 2);
    d.paging().onChange(2);
    assert.deepEqual(slotsOf(d).map((x) => d.text(d.find(has("front-tile-title"), x)[0])).sort(), ["Madame 23", "Madame 24"], "the second page: the last two");
    assert.equal(d.timers.length, 0);
  });
});

test("a computer, and a search on a phone, keep the full cards inside a collection, as before", async () => {
  await shelf({ phone: false }, (d) => {
    assert.equal(d.find((n) => cls(n).some((c) => c.startsWith("front-"))).length, 0, "a computer: no tile at all");
    assert.equal(fullCards(d).length, 6, "its full cards");
    assert.equal(d.find((n) => n.type === "shop-button").length, 6, "each with its SHOP button");
  });
  await shelf({}, (d) => {
    d.type(d.find((n) => n.props["aria-label"] === "Search artworks")[0], "Mini");
    assert.equal(slotsOf(d).length, 0, "a search: no tiles");
    assert.equal(fullCards(d).length, 6, "the full cards, as before");
  });
});
