// The shop's front room on a phone (the owner, 2026-12-10, on his phone: "So if I would have 10 ladies, client would
// have to scroll down 10 paintings till they see next category / So make thumbnails in the phone , for example /
// Minis / 1. 2. / 3. 4. / Ladies / 1. 2. / 3. 4."). On a phone, the shop's "All" view with no search hangs each
// collection as a wall of four, in the shop's own order (pinned collections first), with "See all N works ->" under
// a collection of more than four, which opens it as its tab does. Aliana's chosen cover leads its wall ("And for the
// Folder/category aliana should be able to pick the cover"), and a collection of more than four turns its pieces
// through the wall ("A slide show of 4 , if there's more they switch classy tech but nice and useful").
// A computer and a search keep the full cards, unchanged. One collection on a phone hangs as the same tiles, two
// across, still (2026-12-10, "B · walls of four"; tests/shopBack.test.js).
// Control: the shop before this change (5da9f83) fails every test here but the computer's, which must hold on both.
import { test } from "node:test";
import assert from "node:assert/strict";
import { React, component, draw, part, read, motion } from "./parts/screen.js";

const Stub = () => null;
const Pic = (p) => ({ type: "img", props: { ...p } });
const Stars = (p) => ({ type: "stars", props: { ...p } });
const MENU = ["The Ladies", "Ocean", "Minis", "Eat me not"];
const piece = (id, category, title, more = {}) => ({ id, category, title, image: `https://img.example.test/${id}.jpg`, price: 50 + 10 * id, ...more });
// The shop, newest first. The Ladies: ten a buyer can see (two for sale) and one kept for the Collectors Room.
const LADIES = Array.from({ length: 10 }, (_, i) => piece(11 + i, "The Ladies", `Madame ${11 + i}`, i < 2 ? {} : { isSold: true }));
const SHOP = [
  ...Array.from({ length: 6 }, (_, i) => piece(1 + i, "Minis", `Mini ${1 + i}`)),
  ...LADIES,
  piece(21, "The Ladies", "Madame Private", { isCollectorsOnly: true }),
  piece(31, "Ocean", "Frida the manatee"),
  ...Array.from({ length: 4 }, (_, i) => piece(41 + i, "Eat me not", `Tart ${41 + i}`, { isSold: true })),
];
// Fine points on the tiles.
SHOP[0] = { ...SHOP[0], salePrice: 40 };                         // Mini 1: on sale, 40 (was 60)
SHOP[1] = { ...SHOP[1], isNew: true, isChildren: true };         // Mini 2: new, for the Children Benefit
SHOP[2] = { ...SHOP[2], price: null };                           // Mini 3: price on request
LADIES[2].images = [LADIES[2].image, "https://img.example.test/13b.jpg"]; // Madame 13 (sold): two photos
SHOP[8] = LADIES[2];

let covers = {};
let opened = [];
let paging = null;
let scrolled = [];
const wallPart = () => part("src/lib/frontWall.js");
const room = async () => part("src/components/FrontRoom.jsx", {
  react: React, "./Pic": { default: Pic }, "./Shine": { Stars }, "../lib/a11y": await part("src/lib/a11y.js"),
  "../lib/collectionCovers": { ...(await part("src/lib/collectionCovers.js")), knownCovers: () => covers, loadCovers: async () => covers },
  "../lib/frontWall": await wallPart(),
});
const page = async () => component("src/pages/CatalogPage.jsx", {
  react: React, "../lib/a11y": await part("src/lib/a11y.js"), "../components/Pic": { default: Pic }, "../components/Shine": { Stars },
  "../components/ArtworkModal": { default: ({ item }) => { opened.push(item.id); return null; } }, "../components/PriceInquiryModal": { default: Stub },
  "../components/ShopButton": { default: Stub }, "../components/Pagination": { default: (p) => { paging = p; return null; } },
  "../components/EmptyShelf": { default: Stub }, "../components/FrontRoom": await room(),
});

// The shop as a phone (or a computer) sees it: its width, the footer's Animations switch turned off (calm) or the
// device's Reduce Motion (device: it no longer counts), a hidden page, a screen that can say what
// is on it. Its timers are counted, never run by themselves; the screen is closed and the world put back after.
async function shop({ phone = true, calm = false, device = false, hidden = false, observer = null, props = {} } = {}, look) {
  const sw = await motion();
  const keep = { window: globalThis.window, document: globalThis.document, IO: globalThis.IntersectionObserver, set: globalThis.setTimeout, clear: globalThis.clearTimeout };
  const timers = [];
  opened = []; paging = null; scrolled = [];
  globalThis.window = {
    matchMedia: (q) => ({ matches: q === "(max-width:900px)" ? phone : /reduced-motion/.test(q) ? device : false, addEventListener() {}, removeEventListener() {} }),
    scrollTo: (o) => scrolled.push(o),
  };
  globalThis.document = { hidden, addEventListener() {}, removeEventListener() {} };
  if (observer) globalThis.IntersectionObserver = observer; else delete globalThis.IntersectionObserver;
  globalThis.setTimeout = (fn, ms) => { timers.push({ fn, ms, off: false }); return timers.length; };
  globalThis.clearTimeout = (id) => { if (timers[id - 1]) timers[id - 1].off = true; };
  const Page = await page();
  let d = null;
  sw.setMotion(!calm);
  try {
    d = draw(Page, { data: { items: SHOP, settings: {}, categories: MENU }, pins: [], cart: [], addToCart() {}, onCheckout() {}, onContact() {}, ...props });
    d.timers = () => timers.filter((t) => !t.off);
    d.tick = () => { const live = d.timers(); assert.equal(live.length, 1, "one timer for the one wall that turns"); live[0].off = true; live[0].fn(); };
    return await look(d);
  } finally {
    d?.close();
    sw.setMotion(true);
    globalThis.setTimeout = keep.set; globalThis.clearTimeout = keep.clear;
    for (const [k, v] of [["window", keep.window], ["document", keep.document], ["IntersectionObserver", keep.IO]]) if (v === undefined) delete globalThis[k]; else globalThis[k] = v;
  }
}
const cls = (n) => String(n?.props?.className || "").split(" ");
const has = (c) => (n) => cls(n).includes(c);
const walls = (d) => d.find(has("front-wall"));
const wallNamed = (d, name) => walls(d).find((w) => d.text(d.find((n) => n.type === "h2", w)[0]) === name);
const slots = (d, w) => d.find(has("front-slot"), w);
// The piece a tile holds: the one it shows, or the one it is turning to (its last layer; a picture that has not
// arrived yet waits beneath, unseen, until it can fade in). What it shows at this moment is its label.
const tileOf = (d, slot) => d.find(has("front-tile"), slot).at(-1);
const shows = (d, w) => slots(d, w).map((s) => d.find((n) => n.type === "img", tileOf(d, s))[0].props.alt);
const dots = (d, w) => d.find(has("front-dot"), w);
const setOn = (d, w) => dots(d, w).findIndex((b) => b.props["aria-current"] === "true");
const fade = (tile, what) => tile.props[what]({ target: tile, currentTarget: tile, animationName: "frontTileIn" });
const cards = (d) => d.find((n) => cls(n).includes("card") && !cls(n).includes("front-tile"));

test("on a phone, All: each collection's name once, then its first four, in the shop's order, pinned first, in one scroll", async () => {
  const { byCollection, collectionWalls } = await part("src/lib/byCollection.js");
  const seen = SHOP.filter((i) => !i.isCollectorsOnly);
  for (const pins of [[], ["Minis"]]) {
    await shop({ props: { pins } }, (d) => {
      const order = collectionWalls(byCollection(seen, MENU, SHOP, { pins, forSaleFirst: true }), MENU);
      assert.deepEqual(walls(d).map((w) => d.text(d.find((n) => n.type === "h2", w)[0])), order.map((w) => w.name), "every collection, in the shop's order");
      for (const [i, w] of walls(d).entries()) assert.deepEqual(shows(d, w), order[i].items.slice(0, 4).map((p) => p.title), `${order[i].name}: its first four`);
      assert.equal(paging, null, "no pages: every collection in one scroll");
      assert.equal(cards(d).length, 0, "no full cards on the front");
    });
  }
  await shop({ props: { pins: ["Minis"] } }, (d) => {
    assert.deepEqual(walls(d).map((w) => d.text(d.find((n) => n.type === "h2", w)[0])), ["Minis", "Ocean", "The Ladies", "Eat me not"], "pinned Minis leads; then the newest for sale (Ocean was made after The Ladies); sold-out last");
    assert.deepEqual(shows(d, walls(d)[0]), ["Mini 1", "Mini 2", "Mini 3", "Mini 4"]);
    assert.deepEqual(shows(d, wallNamed(d, "Ocean")), ["Frida the manatee"], "one piece: just the one");
  });
});

test("See all N works: only past four, the real count, opening the collection as its tab does", async () => {
  const { worksLine } = await wallPart();
  assert.equal(worksLine(10), "See all 10 works");
  assert.equal(worksLine(1), "See all 1 work", "one work, never 'works'");
  await shop({}, (d) => {
    const see = (name) => d.find(has("front-see-all"), wallNamed(d, name)).map((b) => d.text(b));
    assert.deepEqual(see("Minis"), ["See all 6 works →"]);
    assert.deepEqual(see("The Ladies"), ["See all 10 works →"], "ten a buyer can see; the Collectors Room's is not counted");
    assert.deepEqual(see("Eat me not"), [], "four: no button");
    assert.deepEqual(see("Ocean"), [], "one: no button");
    const [b] = d.find(has("front-see-all"), wallNamed(d, "The Ladies"));
    assert.equal(b.props["aria-label"], "See all 10 works in The Ladies");
    b.props.onClick();
    const tab = d.find((n) => has("cat-tab")(n) && d.text(n) === "The Ladies")[0];
    assert.equal(tab.props["aria-pressed"], true, "the tab lit");
    assert.deepEqual(scrolled.at(-1), { top: 0, behavior: "smooth" }, "back to the top of the shop, smoothly");
    assert.equal(walls(d).length, 0, "the collection opened: no wall that turns");
    assert.equal(d.find(has("front-slot")).length, 10, "its pieces, as tiles");
  });
  await shop({}, (d) => {
    const [name] = d.find(has("front-wall-name"), wallNamed(d, "Minis"));
    name.props.onClick();
    assert.equal(d.find((n) => has("cat-tab")(n) && d.text(n) === "Minis")[0].props["aria-pressed"], true, "the collection's name opens it too");
    assert.equal(d.find(has("front-slot")).length, 6);
  });
  await shop({ calm: true }, (d) => {
    d.find(has("front-see-all"), wallNamed(d, "Minis"))[0].props.onClick();
    assert.deepEqual(scrolled.at(-1), { top: 0, behavior: "auto" }, "Animations off: no smooth scroll");
  });
  await shop({ device: true }, (d) => {
    d.find(has("front-see-all"), wallNamed(d, "Minis"))[0].props.onClick();
    assert.deepEqual(scrolled.at(-1), { top: 0, behavior: "smooth" }, "on, the device's Reduce Motion or not: it glides (Andy, 12-10)");
  });
});

test("the tile: whole art, title and price, pills, the shine and the heart; no SHOP button; a tap opens the piece", async () => {
  await shop({ props: { cart: [{ id: 4 }] } }, (d) => {
    const w = wallNamed(d, "Minis");
    const [s1, s2, s3, s4] = slots(d, w);
    assert.equal(s1.props["aria-label"], "View Mini 1, $40, was $60");
    assert.equal(d.text(d.find(has("front-tile-price"), tileOf(d, s1))[0]), "$40 $60", "the sale price, then the old");
    assert.equal(d.text(d.find(has("front-tile-was"), tileOf(d, s1))[0]), "$60", "the old price, struck through");
    assert.deepEqual(d.find(has("card-badge"), tileOf(d, s1)).map((n) => d.text(n)), ["Sale"]);
    assert.equal(s2.props["aria-label"], "View Mini 2, $70");
    assert.deepEqual(d.find(has("card-badge"), tileOf(d, s2)).map((n) => d.text(n)), ["New"]);
    assert.equal(d.find(has("card-children"), tileOf(d, s2))[0].props["aria-label"], "Children Benefit");
    assert.equal(s3.props["aria-label"], "View Mini 3, Price on request");
    assert.equal(d.text(d.find(has("front-tile-ask"), tileOf(d, s3))[0]), "Price on request");
    assert.ok(has("is-mine")(tileOf(d, s4)) && d.find((n) => n.type === "stars", tileOf(d, s4)).length === 1, "in the cart: it shines");
    assert.equal(d.text(d.find(has("front-tile-title"), tileOf(d, s1))[0]), "Mini 1");
    assert.equal(s1.props.role, "button");
    assert.equal(s1.props.tabIndex, 0);
    s3.props.onClick();
    s4.props.onKeyDown({ key: "Enter", preventDefault() {} });
    assert.deepEqual(opened.slice(-2), [3, 4], "a tap, or Enter, opens that piece");
    const sold = slots(d, wallNamed(d, "Eat me not"))[0];
    assert.equal(sold.props["aria-label"], "View Tart 41, sold", "sold: no price said (Aliana, 2026-12-10, \"Option B please\")");
    assert.deepEqual(d.find(has("card-badge"), tileOf(d, sold)).map((n) => d.text(n)), ["Sold"]);
    assert.doesNotMatch(d.text(tileOf(d, sold)), /\$|Price on request/, "and none shown");
    assert.equal(d.find(has("front-tile-price"), tileOf(d, sold)).length, 1, "its line keeps its room, empty, so the wall never jumps");
  });
});

test("the art is never cropped, and the tile is a gallery's: white square, gold hairline, serif title, deep-gold price", () => {
  const css = read("src/shopGrid.css").replace(/\/\*[\s\S]*?\*\//g, "");
  const rule = (sel) => { const m = css.match(new RegExp(`(?:^|\\n)${sel.replace(/[.*+?^${}()|[\]\\>]/g, "\\$&")} \\{([^}]*)\\}`)); assert.ok(m, `${sel} is in src/shopGrid.css`); return m[1]; };
  assert.match(rule(".front-tile .front-tile-frame > img"), /object-fit:contain/);
  assert.doesNotMatch(css, /object-fit:\s*cover|scale\(/, "never cover, never a zoom");
  assert.match(rule(".front-tile-frame"), /aspect-ratio:1 \/ 1/);
  assert.match(rule(".front-tile-frame"), /background:#fff/);
  assert.match(rule(".front-tile-words"), /border-top:1px solid #b8923f/, "the cards' gold hairline");
  assert.match(rule(".front-tile-title"), /font-family:'Cormorant Garamond'/);
  assert.ok(Number(rule(".front-tile-title").match(/font-size:(\d+)px/)[1]) >= 17, "title at 17px or more");
  assert.match(rule(".front-tile-title"), /-webkit-line-clamp:2/, "two lines, then an ellipsis");
  assert.match(rule(".front-tile-price"), /color:#8a6a20/);
  assert.ok(Number(rule(".front-tile-price").match(/font-size:(\d+)px/)[1]) >= 16, "price at 16px or more");
  assert.match(rule(".front-tile-was"), /text-decoration:line-through/);
  for (const [, px] of css.matchAll(/font-size:(\d+)px/g)) assert.ok(Number(px) >= 14, `${px}px: nothing under 14px`);
  assert.match(rule(".front-tile .card-badge"), /font-size:14px/, "the pills a size down, at 14px");
  for (const [, sel, body] of css.matchAll(/(?:^|\n)([^{}\n]+) \{([^}]*)\}/g)) {
    const px = body.match(/font-size:(\d+)px/);
    if (px && !/card-badge|card-children/.test(sel)) assert.ok(Number(px[1]) >= 16, `${sel}: words at 16px or more`);
  }
  const code = read("src/components/FrontRoom.jsx");
  assert.doesNotMatch(code, /objectFit|ShopButton/, "no crop in the code, and no SHOP button on a tile");
});

test("a computer and a search keep the full cards, unchanged; one collection on a phone hangs as tiles (tests/shopBack.test.js)", async () => {
  await shop({ phone: false }, (d) => {
    assert.equal(walls(d).length, 0, "a computer: no walls of four");
    assert.equal(d.find((n) => cls(n).some((c) => c.startsWith("front-"))).length, 0);
    assert.equal(cards(d).length, 12, "twelve cards a page");
    assert.equal(paging?.totalPages, 2, "and the pages");
  });
  // No way to ask the width (an old browser): the computer's shop.
  const Page = await page();
  globalThis.window = { scrollTo() {} };
  try { const d = draw(Page, { data: { items: SHOP, settings: {}, categories: MENU }, cart: [], addToCart() {}, onCheckout() {}, onContact() {} }); assert.equal(cards(d).length, 12); d.close(); }
  finally { delete globalThis.window; }
  await shop({ props: { initialCategory: "The Ladies" } }, (d) => {
    assert.equal(walls(d).length, 0, "a phone, one collection: no wall of four that turns");
    assert.equal(cards(d).length, 0, "and no full cards: its tiles, two across (2026-12-10: \"B · walls of four\")");
    assert.equal(d.find((n) => cls(n).includes("front-slot")).length, 10);
  });
  await shop({}, (d) => {
    d.type(d.find((n) => n.props["aria-label"] === "Search artworks")[0], "Madame");
    assert.equal(walls(d).length, 0, "a phone, a search: the full cards");
    assert.equal(cards(d).length, 10);
    d.type(d.find((n) => n.props["aria-label"] === "Search artworks")[0], "  ");
    assert.ok(walls(d).length > 0, "an empty search is no search");
  });
});

test("the Collectors Room's pieces are never shown on a wall, nor counted, nor a cover", async () => {
  covers = { "The Ladies": "https://img.example.test/21.jpg" };
  try {
    await shop({ calm: true }, (d) => {
      const w = () => wallNamed(d, "The Ladies");
      const all = new Set();
      for (let k = 0; k < dots(d, w()).length; k++) { dots(d, w())[k].props.onClick(); shows(d, w()).forEach((t) => all.add(t)); }
      assert.ok(!all.has("Madame Private"), "never on the wall");
      assert.equal(all.size, 10, "every other Lady, turn by turn");
      assert.equal(d.text(d.find(has("front-see-all"), w())[0]), "See all 10 works →");
      dots(d, w())[0].props.onClick();
      assert.deepEqual(shows(d, w()), ["Madame 11", "Madame 12", "Madame 13", "Madame 14"], "a cover on a Collectors Room piece is ignored");
    });
  } finally { covers = {}; }
});

test("Aliana's chosen cover leads the wall, whole, top-left; never twice; none chosen or stale: the plain first four", async () => {
  covers = { "The Ladies": "https://img.example.test/13b.jpg" };
  try {
    await shop({ calm: true }, (d) => {
      const w = () => wallNamed(d, "The Ladies");
      const first = slots(d, w())[0];
      assert.equal(d.find((n) => n.type === "img", tileOf(d, first))[0].props.src, "https://img.example.test/13b.jpg", "that exact photo");
      assert.deepEqual(d.find(has("card-badge"), tileOf(d, first)).map((n) => d.text(n)), ["Sold"], "sold: it still leads, with its pill");
      assert.deepEqual(shows(d, w()), ["Madame 13", "Madame 11", "Madame 12", "Madame 14"], "then the shop's order, without it");
      first.props.onClick();
      assert.deepEqual(opened, [13], "a tap opens its piece");
      assert.equal(d.text(d.find(has("front-see-all"), w())[0]), "See all 10 works →", "the count unchanged");
      for (let k = 0; k < dots(d, w()).length; k++) {
        dots(d, w())[k].props.onClick();
        const now = shows(d, w());
        assert.equal(now[0], "Madame 13", `set ${k + 1}: the cover stays`);
        assert.ok(!now.slice(1).includes("Madame 13"), `set ${k + 1}: never twice`);
      }
    });
    covers = { "The Ladies": "https://img.example.test/gone.jpg" };
    await shop({}, (d) => assert.deepEqual(shows(d, wallNamed(d, "The Ladies")), ["Madame 11", "Madame 12", "Madame 13", "Madame 14"], "a stale cover: ignored"));
    covers = {};
    await shop({}, (d) => assert.deepEqual(shows(d, wallNamed(d, "The Ladies")), ["Madame 11", "Madame 12", "Madame 13", "Madame 14"], "none chosen: the first four"));
  } finally { covers = {}; }
  const { frontWall } = await wallPart();
  const auto = { src: LADIES[0].image, item: LADIES[0], chosen: false };
  assert.equal(frontWall(LADIES, auto).fixed, null, "the automatic cover never leads: only her own choice");
});

test("the turn: every piece in the shop's order, round the loop, none skipped; the cover fixed; nothing turns at four or fewer", async () => {
  const { frontWall, setAt, step } = await wallPart();
  const w = frontWall(LADIES);
  assert.equal(w.sets, 3);
  assert.deepEqual([0, 1, 2, 3].map((k) => setAt(w, k).map((p) => p.id)), [[11, 12, 13, 14], [15, 16, 17, 18], [19, 20, 11, 12], [11, 12, 13, 14]], "the last set runs on into the first, then loops");
  assert.deepEqual([...new Set([0, 1, 2].flatMap((k) => setAt(w, k).map((p) => p.id)))].sort((a, b) => a - b), LADIES.map((p) => p.id), "none skipped");
  const c = frontWall(LADIES, { src: "https://img.example.test/13b.jpg", item: LADIES[2], chosen: true });
  assert.equal(c.per, 3);
  assert.equal(c.sets, 3);
  assert.deepEqual(c.rest.map((p) => p.id), [11, 12, 14, 15, 16, 17, 18, 19, 20]);
  assert.equal(frontWall(LADIES.slice(0, 4)).sets, 1, "four: still");
  assert.equal(frontWall(LADIES.slice(0, 4), { src: LADIES[1].image, item: LADIES[1], chosen: true }).sets, 1, "four with a cover: still");
  assert.equal(frontWall(LADIES.slice(0, 5), { src: LADIES[1].image, item: LADIES[1], chosen: true }).sets, 2, "five with a cover: turns");
  assert.deepEqual([step(0, -1, 3), step(2, 1, 3), step(1, 1, 3)], [2, 0, 2]);
  await shop({}, (d) => {
    const still = wallNamed(d, "Eat me not");
    assert.equal(dots(d, still).length, 0, "four: no dots");
    assert.equal(still.props["aria-roledescription"], undefined, "four: not a carousel");
    assert.equal(d.find(has("is-waiting"), still).length, 0, "four: nothing waiting");
    assert.equal(d.timers().length, 2, "a timer for each wall that turns (Minis, The Ladies), none for the rest");
    assert.ok(d.timers().every((t) => t.ms === 4500), "a turn every 4.5 s");
  });
});

test("the slideshow: the next pieces wait, loaded and unseen; each tile fades in a moment after the one before; a tap opens what shows", async () => {
  await shop({ props: { pins: ["Minis"] } }, (d) => {
    const w = () => wallNamed(d, "Minis");
    assert.deepEqual(d.find(has("is-waiting"), w()).map((t) => d.find((n) => n.type === "img", t)[0].props.alt), ["Mini 5", "Mini 6", "Mini 1", "Mini 2"], "the next set, already loading, unseen");
    const live = d.timers();
    live.filter((t) => t !== live[0]).forEach((t) => { t.off = true; }); // only the Minis wall here
    live[0].off = true; live[0].fn();
    assert.equal(setOn(d, w()), 1, "the next set");
    const first = slots(d, w())[0];
    assert.equal(first.props["aria-label"], "View Mini 1, $40, was $60", "until the new picture is in, the tile shows, and opens, the one before");
    d.find((n) => n.type === "img" && n.props.alt === "Mini 5", first)[0].props.onLoad();
    const tiles = () => slots(d, w()).map((s) => d.find(has("is-entering"), s)[0]);
    d.find((n) => n.type === "img" && n.props.alt === "Mini 6", slots(d, w())[1])[0].props.onLoad();
    assert.deepEqual(tiles().slice(0, 2).map((t) => t.props.style.animationDelay), ["0ms", "150ms"], "staggered, 150ms apart");
    assert.equal(slots(d, w())[0].props["aria-label"], "View Mini 1, $40, was $60", "still the one before, until the fade begins");
    fade(tiles()[0], "onAnimationStart");
    assert.equal(slots(d, w())[0].props["aria-label"], "View Mini 5, $100");
    slots(d, w())[0].props.onClick();
    slots(d, w())[1].props.onClick();
    assert.deepEqual(opened, [5, 2], "a tap opens the piece showing: the new one fading in; beside it, the one before, still there");
    fade(d.find(has("is-entering"), slots(d, w())[0])[0], "onAnimationEnd");
    assert.equal(d.find(has("is-entering"), slots(d, w())[0]).length, 0, "the fade done: it is simply the tile");
    assert.equal(slots(d, w())[0].props["aria-label"], "View Mini 5, $100");
    assert.deepEqual(d.find(has("is-waiting"), slots(d, w())[0]).map((t) => d.find((n) => n.type === "img", t)[0].props.alt), ["Mini 1"], "and the set after it waits beneath");
    // A twinkle of the stars bubbling up is never the tile's own fade.
    const t1 = d.find(has("is-entering"), slots(d, w())[1])[0];
    t1.props.onAnimationEnd({ target: {}, currentTarget: t1, animationName: "shineTwinkle" });
    assert.equal(d.find(has("is-entering"), slots(d, w())[1]).length, 1);
  });
  const css = read("src/shopGrid.css");
  assert.match(css, /\.front-tile\.is-entering \{ animation:frontTileIn 700ms ease-in-out both; \}/, "a 700ms cross-fade, never a hard cut");
  assert.match(css, /@keyframes frontTileIn \{ from \{ opacity:0; \} to \{ opacity:1; \} \}/);
  assert.match(css, /\.front-tile\.is-waiting \{ opacity:0; \}/);
});

test("useful: the dots show the set and go to it; a swipe moves one set; a touch holds the wall 8 s", async () => {
  await shop({}, (d) => {
    const w = () => wallNamed(d, "The Ladies");
    assert.equal(w().props["aria-roledescription"], "carousel");
    assert.equal(d.find(has("front-grid"), w())[0].props["aria-live"], "off");
    assert.deepEqual(dots(d, w()).map((b) => b.props["aria-label"]), ["Set 1 of 3", "Set 2 of 3", "Set 3 of 3"]);
    assert.equal(setOn(d, w()), 0);
    dots(d, w())[2].props.onClick();
    assert.equal(setOn(d, w()), 2, "a dot goes to its set");
    const grid = () => d.find(has("front-grid"), w())[0];
    const swipe = (x0, y0, x1, y1) => { grid().props.onTouchStart({ touches: [{ clientX: x0, clientY: y0 }] }); grid().props.onTouchEnd({ changedTouches: [{ clientX: x1, clientY: y1 }] }); };
    swipe(300, 200, 200, 210);
    assert.equal(setOn(d, w()), 0, "to the left: the next set, round the loop");
    swipe(200, 200, 320, 190);
    assert.equal(setOn(d, w()), 2, "to the right: the one before");
    swipe(200, 200, 210, 60);
    assert.equal(setOn(d, w()), 2, "up the page: just a scroll");
    swipe(200, 200, 205, 202);
    assert.equal(setOn(d, w()), 2, "a tap: no turn");
    const mine = d.timers().filter((t) => t.ms > 4500);
    assert.equal(mine.length, 1, "touched: its timer waits");
    assert.ok(mine[0].ms >= 7900 && mine[0].ms <= 8000, `about 8 s (${mine[0].ms}ms)`);
  });
  const { swipeOf } = await wallPart();
  assert.deepEqual([swipeOf(-60, 5), swipeOf(60, 5), swipeOf(-30, 0), swipeOf(-60, 80)], [1, -1, 0, 0]);
  const css = read("src/shopGrid.css");
  const px = (sel, p) => Number(css.match(new RegExp(`${sel} \\{[^}]*?${p}:(\\d+)px`))[1]);
  assert.ok(px("\\.front-dot", "width") >= 24 && px("\\.front-dot", "height") >= 24, "each dot a 24px target or more");
  assert.match(css, /\.front-dot\.is-on::before \{[^}]*background:#df88b7/, "the set on the wall: pink");
  assert.match(css, /\.front-dot::before \{[^}]*border:1px solid #b8923f/, "the others: a gold hairline");
});

test("light on a phone: Animations off, a hidden page, a wall off the screen, the keyboard inside it: no timer", async () => {
  await shop({ device: true }, (d) => assert.equal(d.timers().length, 2, "control: on, each wall that turns has its timer, whatever the device's Reduce Motion says"));
  await shop({ calm: true }, (d) => {
    assert.equal(d.timers().length, 0, "Animations off: it never turns by itself");
    const w = () => wallNamed(d, "Minis");
    dots(d, w())[1].props.onClick();
    assert.equal(setOn(d, w()), 1, "the dots still work");
    const grid = d.find(has("front-grid"), w())[0];
    grid.props.onTouchStart({ touches: [{ clientX: 300, clientY: 0 }] });
    d.find(has("front-grid"), w())[0].props.onTouchEnd({ changedTouches: [{ clientX: 200, clientY: 0 }] });
    assert.equal(setOn(d, w()), 0, "and a swipe");
    assert.equal(d.timers().length, 0);
  });
  await shop({ hidden: true }, (d) => assert.equal(d.timers().length, 0, "the page hidden: still"));
  let told = [];
  class Seen { constructor(fn) { told.push(fn); } observe() {} disconnect() {} }
  await shop({ observer: Seen }, (d) => {
    assert.equal(d.timers().length, 0, "off the screen: still");
    assert.equal(told.length, 2, "one watcher for each wall that turns");
    told[0]([{ isIntersecting: true }]);
    assert.equal(d.timers().length, 1, "on the screen: that wall turns");
  });
  await shop({}, (d) => {
    wallNamed(d, "Minis").props.onFocus({ target: { matches: (q) => q === ":focus-visible" } });
    assert.equal(d.timers().length, 1, "the keyboard inside a wall holds it still");
    wallNamed(d, "Minis").props.onBlur({ currentTarget: { contains: () => false }, relatedTarget: null });
    assert.equal(d.timers().length, 2);
  });
  const code = read("src/components/FrontRoom.jsx");
  assert.doesNotMatch(code, /setInterval|<canvas|requestAnimationFrame/, "a single timer per wall; no canvas");
});

test("the phone is the shop's own phone width (src/index.css), measured, not invented", () => {
  const css = read("src/index.css");
  const at = css.indexOf(".mobile-bottom-nav { display:flex; }");
  assert.ok(at > 0);
  assert.match(css.slice(css.lastIndexOf("@media", at), at), /^@media\(max-width:900px\)\{/, "the phone's bottom bar shows at 900px and under");
  assert.match(read("src/pages/CatalogPage.jsx"), /const PHONE = "\(max-width:900px\)";/);
  assert.match(read("src/pages/CatalogPage.jsx"), /import "\.\.\/shopGrid\.css";/, "the walls' look in its own file");
});
