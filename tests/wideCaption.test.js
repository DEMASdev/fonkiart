// A wide piece's words go under its picture, on every screen. Andy, 2026-12-02, picking that way:
// "we need the art to be shown either way !". Over a wide piece the words and their shade covered most
// of the picture, and on a phone the top of the words rose past the shade onto the bright art, so the
// gold price could not be read. Now the picture says its own shape once it has loaded (Pic, from the
// picture's real size: nothing is stored), and a wide piece's card stacks the picture over a dark band
// of words. Tall and square pieces keep their words over the picture exactly as on the live shop.
// Measured in a browser (Catalog at 390 and 1280, hover included, and the Cart): see the commit.
// The first four tests fail on the shop before (3026a27); the last two guard what must not change.
import { test } from "node:test";
import assert from "node:assert/strict";
import { component, draw, load, read } from "./parts/screen.js";

const css = read("src/index.css").replace(/\/\*[\s\S]*?\*\//g, "");
// The sheet with every @media block taken out: what holds on every screen.
function everyScreen(sheet) {
  let out = "", i = 0;
  while (i < sheet.length) {
    const at = sheet.indexOf("@media", i);
    if (at < 0) { out += sheet.slice(i); break; }
    out += sheet.slice(i, at);
    let j = sheet.indexOf("{", at) + 1, depth = 1;
    while (depth > 0 && j < sheet.length) { if (sheet[j] === "{") depth++; else if (sheet[j] === "}") depth--; j++; }
    i = j;
  }
  return out;
}
// Every rule (inside @media too, unless the sheet has them taken out) whose selector list names `sel`.
function rules(sheet, sel) {
  const out = [];
  for (const [, sels, body] of sheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (sels.split(",").map(s => s.trim().replace(/\s+/g, " ")).includes(sel)) out.push(body);
  }
  return out;
}
const prop = (bodies, name) => bodies.map(b => (b.match(new RegExp(`(?:^|;|\\s)${name}:([^;]+)`)) || [])[1]).filter(Boolean).map(v => v.trim()).at(-1);
const root = rules(css, ":root").join(";");
const colour = (v) => { const m = v.match(/^var\((--[\w-]+)\)/); return m ? prop([root], m[1]) : v.replace(/\s*!important$/, ""); };
// WCAG contrast of two #rrggbb colours.
const lum = (hex) => { const [r, g, b] = [1, 3, 5].map(k => parseInt(hex.slice(k, k + 2), 16) / 255).map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

const WIDE_CARD = '.card:has(> img[data-shape="wide"])';
const BAND = `${WIDE_CARD} > .card-over`;
const MINE_BAND = '.card.is-mine:has(> img[data-shape="wide"]) > .card-over';

test("the instruments: @media blocks come out whole, a rule is found by its exact selector, and the contrast sum is WCAG's", () => {
  const sheet = ".a{x:1}\n@media (max-width:9px){ .a{x:2} .b{y:1} }\n.c{z:1}";
  assert.equal(everyScreen(sheet).replace(/\s+/g, ""), ".a{x:1}.c{z:1}");
  assert.deepEqual(rules(sheet, ".a"), ["x:1", "x:2"]);
  assert.deepEqual(rules(everyScreen(sheet), ".b"), []);
  assert.equal(contrast("#ffffff", "#000000").toFixed(1), "21.0");
  assert.equal(contrast("#777777", "#ffffff").toFixed(2), "4.48");
});

test("the picture's shape: wide from 6:5 across, tall the other way, square between, nothing before it has a size", async () => {
  const img = await load("src/lib/img.js");
  assert.equal(typeof img.shapeOf, "function", "src/lib/img.js has shapeOf");
  const { shapeOf } = img;
  assert.equal(shapeOf(2010, 1000), "wide", "Flamingo Party, 2.01 across");
  assert.equal(shapeOf(1390, 1000), "wide", "Key Lime pie, 1.39");
  assert.equal(shapeOf(1200, 1000), "wide", "exactly 6:5");
  assert.equal(shapeOf(1190, 1000), "square", "just under 6:5");
  assert.equal(shapeOf(980, 1000), "square", "Madame Mango, 0.98");
  assert.equal(shapeOf(740, 1000), "tall", "Miss Monroe, 0.74");
  assert.equal(shapeOf(0, 0), null, "not loaded yet");
  assert.equal(shapeOf(undefined, 500), null);
});

test("Pic says the picture's shape once it has loaded, from the picture's own size, and still calls the caller's onLoad", async () => {
  const Pic = await component("src/components/Pic.jsx", { "../lib/img": await load("src/lib/img.js") });
  const told = [];
  const shapes = {};
  for (const [name, w, h] of [["wide", 2010, 1000], ["tall", 740, 1000], ["square", 980, 1000]]) {
    const screen = draw(Pic, { src: "https://art.example/p.jpg", alt: "a piece", onLoad: () => told.push(name) });
    const img = () => screen.find(n => n.type === "img")[0];
    assert.equal(img().props["data-shape"], undefined, `${name}: no shape before it loads`);
    assert.equal(img().props.alt, "a piece", "the caller's own attributes are still there");
    img().props.onLoad({ currentTarget: { naturalWidth: w, naturalHeight: h } });
    shapes[name] = img().props["data-shape"];
    screen.close();
  }
  assert.deepEqual(shapes, { wide: "wide", tall: "tall", square: "square" });
  assert.deepEqual(told, ["wide", "tall", "square"], "the caller's onLoad ran each time");
});

test("a wide piece's card: words on a dark band under the picture, on every screen, always shown, the gold price readable", () => {
  const all = everyScreen(css);
  const card = rules(all, WIDE_CARD), band = rules(all, BAND);
  assert.ok(card.length && band.length, `${WIDE_CARD} and its band hold on every screen (outside any @media)`);
  assert.equal(prop(card, "flex-direction"), "column", "picture above, words below");
  assert.equal(prop(band, "position"), "relative", "the band is in the card's flow, not laid over the picture");
  assert.equal(prop(band, "opacity"), "1", "shown at rest too: a computer shows the words without a hover");
  const bg = prop(band, "background");
  assert.ok(bg, "the band has its own background");
  const pages = ["CatalogPage", "NewCollectionsPage", "SpecialsPage", "SoldPage", "CartPage", "CollectionsPage"].map(p => read(`src/pages/${p}.jsx`));
  if (pages.some(code => /className="card-over"\s+style=\{\{[^}]*background/.test(code))) {
    assert.match(bg, /!important$/, "a page sets its own shade inline on a card's words (Collections): the band must win over it");
  }
  const ground = colour(bg);
  assert.match(ground, /^#[0-9a-f]{6}$/i, `the band is one solid colour (${ground})`);
  const gold = prop([root], "--gold");
  assert.ok(contrast(gold, ground) >= 4.5, `the gold price on the band: ${contrast(gold, ground).toFixed(2)} (4.5 needed)`);
  assert.ok(contrast("#ffffff", ground) >= 7, `the white title on the band: ${contrast("#ffffff", ground).toFixed(2)}`);
});

test("the band reaches the card's edges: past its 10px padding, and inside the frame of a piece in the cart", () => {
  const px = (v) => Number.parseFloat(v);
  const pad = px(prop(rules(everyScreen(css), ".card"), "padding"));
  const band = (prop(rules(everyScreen(css), BAND), "margin") || "").split(/\s+/).map(px);
  assert.deepEqual(band, [pad, -pad, -pad], `the band: margin ${pad}px -${pad}px -${pad}px`);
  const minePad = px(prop(rules(css, ".card.is-mine"), "padding"));
  const mineInset = px(prop(rules(css, ".card.is-mine > .card-over"), "inset"));
  const mine = (prop(rules(css, MINE_BAND), "margin") || "").split(/\s+/).map(px);
  const side = mineInset - minePad;
  assert.deepEqual(mine, [minePad, side, side], `in the cart: margin ${minePad}px ${side}px ${side}px, ${mineInset}px inside the frame as the words were`);
});

// What must not change: the live shop's shade over a tall or a square piece (3026a27), so no art is
// darker than it is today. This passes on 3026a27 too, on purpose.
test("tall and square pieces keep the live shop's shade, exactly: half the card on a computer's hover, 55% on a phone", () => {
  const top = rules(everyScreen(css), ".card-over");
  assert.equal(prop(top, "background"), "linear-gradient(to top,rgba(10,8,6,.86) 0%,rgba(10,8,6,.62) 20%,rgba(10,8,6,.3) 34%,transparent 50%)");
  assert.equal(prop(top, "position"), "absolute");
  assert.equal(prop(top, "inset"), "0");
  assert.equal(prop(top, "opacity"), "0", "hidden at rest on a computer");
  assert.equal(prop(rules(css, ".card:hover .card-over"), "opacity"), "1");
  const phone = rules(css, ".card-over").filter(b => /background:/.test(b) && !top.includes(b));
  assert.deepEqual(phone.map(b => prop([b], "background")), ["linear-gradient(to top,rgba(10,8,6,.86) 0%,rgba(10,8,6,.62) 22%,rgba(10,8,6,.3) 38%,transparent 55%)"]);
  assert.match(read("src/pages/CollectionsPage.jsx"), /background:"linear-gradient\(to top,rgba\(10,8,6,\.75\) 0%,transparent 60%\)"/, "Collections keeps its own lighter shade");
});

test("every shop card puts its picture straight inside the card, so the card can see the picture's shape", () => {
  for (const page of ["CatalogPage", "NewCollectionsPage", "SpecialsPage", "SoldPage", "CartPage", "CollectionsPage"]) {
    const code = read(`src/pages/${page}.jsx`);
    // From each card's class, the next element written: its picture (a conditional "{preview ? " may stand before it).
    const cards = [...code.matchAll(/className=(?:"card"|\{`card(?:\$\{[^`]*\})?`\})/g)].map(m => (code.slice(m.index + m[0].length).match(/<([A-Za-z]\w*)/) || [])[1]);
    assert.ok(cards.length > 0, `${page}: a card is found`);
    for (const first of cards) assert.equal(first, "Pic", `${page}: the card's first thing is its picture`);
  }
});
