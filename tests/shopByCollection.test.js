// The shop hangs each collection on its own wall under one title (the owner, 2026-12-09, on his phone: "Repeated
// categories instead of pilling all in one, fix it"). His screenshot: "Wild red hibiscus flower" and "Wild hibiscus
// flower" side by side in the shop, each with its own MINIS plaque. Now the shop's pieces are gathered collection by
// collection, the collection's name is a heading shown ONCE above its pieces, and the cards in the shop carry no
// plaque of their own. Collections follow the shop's own list (Admin -> Settings -> Categories, the tabs' order);
// one not in the list follows, by its newest piece; inside a collection the pieces keep their order. A page that
// begins in the middle of a collection begins with its title again.
// Control: the shop before this change (5b693f6) fails the drawn tests: no headings, a plaque on every card.
// Since 2026-12-09 (tests/shopOrder.test.js) the SHOP leads with the collections that have a piece for sale, and
// hangs the fully sold ones after them, each group in the list's order; byCollection by itself, and Past Works,
// keep the plain list order tested here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { React, component, draw, part, read } from "./parts/screen.js";

const Stub = () => null;
const Pic = (p) => ({ type: "img", props: { ...p } });
const MENU = ["The Ladies", "Ocean", "Mountain", "Windows", "Eat me not", "Minis"];
// The live shop's shape on 2026-12-09, newest first (titles made up where they repeat).
const piece = (id, category, title, more = {}) => ({ id, category, title, image: `https://img.example.test/${id}.jpg`, price: 100 * id, ...more });
const SHOP = [
  piece(1, "Eat me not", "Key lime pie"),
  piece(2, "Minis", "Wild red hibiscus flower"),
  piece(3, "Minis", "Wild hibiscus flower"),
  piece(4, "Eat me not", "Lemon tart", { isNew: true }),
  piece(5, "The Ladies", "Madame PurpleRosy", { isSold: true }),
  piece(6, "Nature", "Pink palms", { isSold: true }),
  piece(7, "Eat me not", "Mango sorbet", { isSold: true }),
  piece(8, "Fun flock", "Fruity sisters", { isSold: true }),
  piece(9, "The Ladies", "Madame Rosyrose", { isSold: true }),
  piece(10, "Ocean life", "Frida the manatee", { isSold: true }),
  piece(11, "Ocean life", "Miss Monroe manatee", { isSold: true }),
  piece(12, "The Ladies", "Madame Mango", { isSold: true }),
  piece(13, "The Ladies", "Flamingo Party", { isSold: true, isNew: true }),
];

const lib = () => part("src/lib/byCollection.js");
let paging = null;
const shop = async (props = {}) => {
  const Page = await component("src/pages/CatalogPage.jsx", { react: React, "../lib/a11y": await part("src/lib/a11y.js"), "../components/Pic": { default: Pic },
    "../components/Shine": { Stars: Stub }, "../components/ArtworkModal": { default: Stub }, "../components/PriceInquiryModal": { default: Stub },
    "../components/ShopButton": { default: Stub }, "../components/Pagination": { default: (p) => { paging = p; return null; } }, "../components/EmptyShelf": { default: Stub }, "../components/FrontRoom": { default: Stub } });
  return draw(Page, { data: { items: SHOP, settings: {}, categories: MENU }, cart: [], addToCart() {}, onCheckout() {}, onContact() {}, ...props });
};
const cls = (n) => String(n.props.className || "").split(" ");
// What the buyer sees, wall by wall: [title, [piece titles]]. A card's title is its picture's name.
const walls = (d) => d.find((n) => n.type === "section").map((s) => [
  d.find((n) => n.type === "h2", s).map((h) => d.text(h)).join(""),
  d.find((n) => cls(n).includes("card"), s).map((c) => d.find((n) => n.type === "img", c)[0].props.alt),
]);

test("the order: the shop's own list, then collections not in it by their newest piece; inside one, the same order", async () => {
  const { byCollection } = await lib();
  assert.deepEqual(byCollection(SHOP, MENU).map((p) => p.id), [5, 9, 12, 13, 1, 4, 7, 2, 3, 6, 8, 10, 11]);
  assert.equal(byCollection(SHOP, MENU).length, SHOP.length, "the same pieces, none lost, none twice");
  assert.deepEqual(byCollection(SHOP, []).map((p) => p.id), [1, 4, 7, 2, 3, 5, 9, 12, 13, 6, 8, 10, 11], "no list: by each collection's newest piece");
  // one collection, however its name was typed; a piece with no collection last
  const odd = [piece(1, "minis ", "a"), piece(2, null, "b"), piece(3, "Ocean", "c"), piece(4, "Minis", "d")];
  assert.deepEqual(byCollection(odd, MENU).map((p) => p.id), [3, 1, 4, 2]);
  // in price order, a collection not in the list still keeps its place by its newest piece
  const dearFirst = [...SHOP].sort((a, b) => b.price - a.price);
  assert.deepEqual(byCollection(dearFirst, MENU, SHOP).map((p) => p.id), [13, 12, 9, 5, 7, 4, 1, 3, 2, 6, 8, 11, 10]);
});

test("one page as its walls: a run of one collection is one wall, its name as in the shop's list", async () => {
  const { collectionWalls } = await lib();
  const odd = [piece(1, "minis ", "a"), piece(4, "Minis", "d"), piece(2, null, "b")];
  assert.deepEqual(collectionWalls(odd, MENU).map((w) => [w.name, w.items.map((p) => p.id)]), [["Minis", [1, 4]], ["", [2]]]);
});

test("the owner's screenshot: the two Minis pieces hang together under ONE Minis title, and no card repeats it", async () => {
  const d = await shop();
  const page = walls(d);
  assert.deepEqual(page.map(([t]) => t), ["Minis", "Eat me not", "The Ladies", "Nature", "Fun flock", "Ocean life"], "each collection once, in the shop's order (for sale first)");
  assert.deepEqual(page.find(([t]) => t === "Minis")[1], ["Wild red hibiscus flower", "Wild hibiscus flower"]);
  assert.deepEqual(page[2][1], ["Madame PurpleRosy", "Madame Rosyrose", "Madame Mango", "Flamingo Party"], "inside a collection: the same order");
  assert.equal(d.find((n) => cls(n).includes("card-cat")).length, 0, "no plaque on any card in the shop");
  assert.equal(d.find((n) => cls(n).includes("card")).length, 12, "12 pieces on the page, as before");
  // the card itself is as it was: its title, its price, its badges
  const minis = d.find((n) => n.type === "section")[0]; // Minis leads now (made after Eat me not)
  assert.deepEqual(d.find((n) => cls(n).includes("card-title"), minis).map((n) => d.text(n)), ["Wild red hibiscus flower", "Wild hibiscus flower"]);
  assert.deepEqual(d.find((n) => cls(n).includes("card-price"), minis).map((n) => d.text(n)), ["$200", "$300"]);
});

test("for a screen reader: real headings under the page's h1, each wall a region named by its own heading", async () => {
  const d = await shop();
  assert.deepEqual(d.find((n) => n.type === "h1").map((n) => d.text(n)), ["Original Art"]);
  const sections = d.find((n) => n.type === "section");
  for (const s of sections) {
    const [h] = d.find((n) => n.type === "h2", s);
    assert.ok(h?.props.id, "the heading has an id");
    assert.equal(s.props["aria-labelledby"], h.props.id, `${d.text(h)}: the wall is named by its heading`);
  }
  assert.equal(new Set(sections.map((s) => s.props["aria-labelledby"])).size, sections.length, "every id is its own");
});

test("one collection chosen: one title only, over its pieces", async () => {
  const d = await shop();
  d.press("Minis");
  assert.deepEqual(walls(d), [["Minis", ["Wild red hibiscus flower", "Wild hibiscus flower"]]]);
  const art = await shop({ initialCategory: "Eat me not" });
  assert.deepEqual(walls(art), [["Eat me not", ["Key lime pie", "Lemon tart", "Mango sorbet"]]]);
});

test("a search, and a price order: still one title per collection; the price order holds inside each", async () => {
  const d = await shop();
  d.type(d.find((n) => n.type === "input")[0], "hibiscus");
  assert.deepEqual(walls(d), [["Minis", ["Wild red hibiscus flower", "Wild hibiscus flower"]]]);
  d.type(d.find((n) => n.type === "input")[0], "");
  d.find((n) => n.type === "select")[0].props.onChange({ target: { value: "price-desc" } });
  const page = walls(d);
  assert.deepEqual(page.map(([t]) => t), ["Minis", "Eat me not", "The Ladies", "Nature", "Fun flock", "Ocean life"]);
  assert.deepEqual(page[2][1], ["Flamingo Party", "Madame Mango", "Madame Rosyrose", "Madame PurpleRosy"], "dearest first, inside The Ladies");
});

test("a page that begins in the middle of a collection begins with its title again", async () => {
  const d = await shop();
  assert.deepEqual(walls(d).at(-1), ["Ocean life", ["Frida the manatee"]], "page 1 ends with the first Ocean life piece");
  assert.equal(paging.totalPages, 2);
  paging.onChange(2);
  assert.deepEqual(walls(d), [["Ocean life", ["Miss Monroe manatee"]]], "page 2 opens with the Ocean life title");
});

// ── the look: the collection's name, larger, as the wall's title ──────────────────────
const css = read("src/index.css");
const rule = (sel, sheet = css) => sheet.match(new RegExp(`^${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{([^}]*)\\}`, "m"))?.[1] ?? "";
const prop = (r, name) => r.match(new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;]+)`))?.[1].trim();
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const over = ([r, g, b, a], under) => [r, g, b].map((c, i) => a * c + (1 - a) * under[i]);
const rgba = (s) => s?.match(/^rgba\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\)$/)?.slice(1).map(Number);
const WHITE = [255, 255, 255];

// The owner, 2026-12-09, on his phone: "We don't like tha black ... Find a better order / combo no black". The wall's
// name lost its dark plate: large spaced capitals straight on the white wall, between fine gold rules, in the rose of
// the collection's name on a card, which reads on the white by itself.
test("the title is the collection's name, larger than a card's: spaced capitals in the shop's rose between fine gold rules, centred, no plate", () => {
  const title = rule(".wall-title"), plaque = rule(".wall-plaque"), card = rule(".card-cat");
  assert.ok(title && plaque, "the wall's title and its name have rules");
  assert.equal(prop(title, "color").toLowerCase(), "#b0528a");
  assert.equal(prop(title, "color"), prop(card, "color"), "the same rose as the collection's name on a card");
  assert.equal(prop(title, "text-transform"), "uppercase");
  assert.equal(prop(title, "font-weight"), "600");
  assert.ok(parseFloat(prop(title, "font-size")) > parseFloat(prop(card, "font-size")), `larger than the card's name (${prop(title, "font-size")})`);
  assert.equal(prop(title, "text-align"), "center");
  assert.equal(prop(title, "background"), undefined, "the title has no fill");
  assert.equal(prop(plaque, "background"), undefined, "no plate behind the name");
  assert.equal(prop(plaque, "border"), undefined, "no frame round the name");
  assert.equal(prop(rule(".wall-title::before, .wall-title::after"), "border-top"), "1px solid #b8923f", "gold hairlines either side");
  const ls = prop(title, "letter-spacing");
  assert.equal(prop(plaque, "padding"), `0 0 0 ${ls}`, "the space after the last letter is given back on the left");
  assert.equal(prop(plaque, "overflow-wrap"), "anywhere", "a long name wraps inside the page");
});

test("on the white wall the brand pink alone is too faint (2.5:1), so the name is the deeper rose: 4.5:1 or more by itself", () => {
  const pink = lum(hex("#df88b7"));
  assert.ok(ratio(pink, lum(WHITE)) < 4.5, "control: pink straight on the page would fail");
  const rose = prop(rule(".wall-title"), "color");
  assert.match(rose, /^#[0-9a-f]{6}$/i, "the name has its own solid colour");
  const cr = ratio(lum(hex(rose)), lum(WHITE));
  assert.ok(cr >= 4.5, `the rose on the white page: ${cr.toFixed(2)}`);
  // control: the dark plate the owner turned down is caught by the no-plate check above
  const old = ".wall-plaque { min-width:0;max-width:100%;padding:10px 22px 10px calc(22px + .2em);background:rgba(10,8,6,.86);border:1px solid #b8923f;border-radius:2px; }";
  assert.ok(rgba(prop(rule(".wall-plaque", old), "background")), "control: the old plate had a fill");
  assert.ok(lum(over(rgba(prop(rule(".wall-plaque", old), "background")), WHITE)) < 0.05, "control: and it was near-black");
});

test("on a phone: still larger than the card's name, never under 16px; only the brand's colours, no black", () => {
  const phone = css.match(/@media\(max-width:900px\)\{\n {2}\.wall \+ \.wall[^]*?\n\}/)?.[0] ?? "";
  assert.ok(phone, "the phone rules for the walls");
  const size = parseFloat(prop(phone.match(/\.wall-title \{([^}]*)\}/)?.[1] ?? "", "font-size"));
  assert.ok(size > 24 && size >= 16, `phone title ${size}px`);
  const block = [".wall + .wall", ".wall-title", ".wall-title::before, .wall-title::after", ".wall-plaque"].map((s) => rule(s)).join(";") + phone;
  const colours = block.match(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi) ?? [];
  assert.ok(colours.length >= 2, `control: the colours are read (${colours})`);
  for (const c of colours) assert.ok(/^(#b0528a|#b8923f)$/i.test(c), `unexpected colour ${c}`);
});

test("the other pages decide for themselves: New, Specials and the Cart keep the plaque on their cards", () => {
  for (const f of ["NewCollectionsPage", "SpecialsPage", "CartPage"]) assert.match(read(`src/pages/${f}.jsx`), /<div className="card-cat">\{item\.category\}<\/div>/, f);
  for (const f of ["CatalogPage", "SoldPage"]) assert.doesNotMatch(read(`src/pages/${f}.jsx`), /card-cat/, `${f}: its walls carry the names, its cards none`);
});

// Past Works, the sold archive (the owner's phone, 2026-12-09: a thin SOLD box over the face of "Madame PurpleRosy",
// her plaque and title on the art over a dark veil). It hangs like the shop now: one wall per collection, and every
// card is the shop's sold card. Control: the archive before (5b693f6) fails: no walls, a veil over every picture.
const archive = async (items = SHOP) => {
  const Page = await component("src/pages/SoldPage.jsx", { react: React, "../lib/a11y": await part("src/lib/a11y.js"), "../components/Pic": { default: Pic },
    "../components/ArtworkModal": { default: Stub }, "../components/EmptyShelf": { default: Stub }, "../components/RequestYours": { default: Stub } });
  return draw(Page, { data: { items, settings: {}, categories: MENU }, onShop() {} });
};
test("Past Works: one wall per collection, in the shop's order, only sold pieces, no plaque on any card", async () => {
  const d = await archive();
  assert.deepEqual(walls(d), [
    ["The Ladies", ["Madame PurpleRosy", "Madame Rosyrose", "Madame Mango", "Flamingo Party"]],
    ["Eat me not", ["Mango sorbet"]], ["Nature", ["Pink palms"]], ["Fun flock", ["Fruity sisters"]],
    ["Ocean life", ["Frida the manatee", "Miss Monroe manatee"]],
  ]);
  assert.equal(d.find((n) => cls(n).includes("card-cat")).length, 0, "the wall carries the name");
  const ids = d.find((n) => n.type === "h2").map((h) => h.props.id);
  assert.equal(new Set(ids).size, ids.length, "each heading its own id");
  assert.deepEqual(d.find((n) => n.type === "section").map((s) => s.props["aria-labelledby"]), ids, "each wall is named by its heading");
});
test("Past Works: the painting clean in its own colours, SOLD in the picture's corner, the words on the panel below", async () => {
  const d = await archive();
  const cards = d.find((n) => cls(n).includes("card"));
  assert.equal(cards.length, 9);
  for (const c of cards) {
    const kids = c.children.filter((k) => typeof k !== "string");
    assert.equal(kids[0].type, "img", "the picture first");
    assert.equal(kids[0].props.style, undefined, "no grey filter or other style on the art");
    const veils = d.find((n) => /absolute/.test(String(n.props?.style?.position)) && n.props?.style?.inset !== undefined, c);
    assert.equal(veils.length, 0, "nothing laid over the picture");
    const badge = d.find((n) => cls(n).includes("card-badge"), c);
    assert.deepEqual(badge.map((b) => d.text(b)), ["Sold"], "the SOLD badge, as on the shop's sold cards");
    assert.equal(badge[0].props.style.top, 10, "in the picture's top corner");
    const panel = d.find((n) => cls(n).includes("card-over"), c);
    assert.equal(panel.length, 1);
    assert.equal(d.find((n) => cls(n).includes("card-title"), panel[0]).length, 1, "the title on the panel");
  }
});
