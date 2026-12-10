// Every card's words go under its picture, on every screen. First for wide pieces (the owner, 2026-12-02:
// "we need the art to be shown either way !"): over a wide piece the words and their shade covered most
// of the picture. Then for every card (the owner, 2026-12-09, holding a sold card beside a for-sale one:
// "This / not on top of the picture looks better than ... That on top of the picture"): the painting
// hangs clean in its frame and a panel under it carries the collection's name, the title, the price and
// SHOP or the sold lines. One card for sold and for-sale pieces. Since the owner's "no black" the same
// day ("We don't like tha black ... Find a better order / combo no black") the panel is a white gallery
// wall label under a gold hairline, every word on it readable (tests/noBlackCards.test.js holds the
// black out). Pic still says the picture's shape once it has loaded (data-shape), which these first tests
// keep. The panel tests fail on the shop before (5b693f6).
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

const PAGES = ["CatalogPage", "NewCollectionsPage", "SpecialsPage", "SoldPage", "CartPage", "CollectionsPage"];

test("every card: the words on a white label under the picture, on every screen, always shown, every word readable on it", () => {
  const all = everyScreen(css);
  const card = rules(all, ".card"), band = rules(all, ".card-over");
  assert.ok(card.length && band.length, ".card and its panel hold on every screen (outside any @media)");
  assert.equal(prop(card, "flex-direction"), "column", "picture above, words below");
  assert.equal(prop(rules(all, ".card > img"), "margin"), "auto 0", "the picture sits in the middle of the room above the panel");
  assert.equal(prop(band, "position"), "relative", "the panel is in the card's flow, not laid over the picture");
  assert.equal(prop(band, "flex"), "none");
  const bg = prop(band, "background");
  assert.ok(bg, "the panel has its own background");
  if (PAGES.map(p => read(`src/pages/${p}.jsx`)).some(code => /className="card-over"\s+style=\{\{[^}]*background/.test(code))) {
    assert.match(bg, /!important$/, "a page sets its own shade inline on a card's words: the panel must win over it");
  }
  const ground = colour(bg);
  assert.match(ground, /^#[0-9a-f]{6}$/i, `the panel is one solid colour (${ground})`);
  assert.equal(ground.toLowerCase(), "#ffffff", "a white wall label");
  assert.equal(prop(band, "border-top"), "1px solid #b8923f", "a fine gold hairline between the picture and the words");
  // every word on the label, read from its own rule: 4.5:1 or more on the white
  const words = { ".card-title": 7, ".card-price": 4.5, ".card-price-was": 4.5, ".card-cat": 4.5 };
  for (const [sel, need] of Object.entries(words)) {
    const ink = colour(prop(rules(all, sel), "color") || "");
    assert.match(ink, /^#[0-9a-f]{6}$/i, `${sel} has one solid colour (${ink})`);
    assert.ok(contrast(ink, ground) >= need, `${sel} on the label: ${contrast(ink, ground).toFixed(2)} (${need} needed)`);
  }
  // control: the shop's own gold, kept for lines and frames, would be too faint for the price on white
  assert.ok(contrast(prop([root], "--gold"), ground) < 4.5, "control: the gold #b8923f is under 4.5:1 on white");
});

test("the panel reaches the card's edges: past its 10px padding, and 4px inside the glowing frame of a piece in the cart", () => {
  const px = (v) => Number.parseFloat(v);
  const pad = px(prop(rules(everyScreen(css), ".card"), "padding"));
  const band = (prop(rules(everyScreen(css), ".card-over"), "margin") || "").split(/\s+/).map(px);
  assert.deepEqual(band, [pad, -pad, -pad], `the panel: margin ${pad}px -${pad}px -${pad}px`);
  const minePad = px(prop(rules(css, ".card.is-mine"), "padding"));
  const mine = (prop(rules(css, ".card.is-mine > .card-over"), "margin") || "").split(/\s+/).map(px);
  const side = 4 - minePad;
  assert.deepEqual(mine, [minePad, side, side], `in the cart: margin ${minePad}px ${side}px ${side}px`);
});

// The owner, 2026-12-09: "This / not on top of the picture looks better than ... That on top of the
// picture". Nothing may lay the words or a shade over the art again, on any screen: this fails on the
// shop before (5b693f6), where a tall or square piece wore a dark fade under its words.
test("nothing lies over the art: no card's words sit on the picture, wait for a hover, or bring a shade, at any screen size", () => {
  const over = rules(css, ".card-over");
  assert.ok(over.length >= 2, "the panel's rules are found (every screen, and the phone's)");
  for (const body of over) {
    assert.doesNotMatch(body, /position:\s*absolute/, `a card's words laid over the picture: ${body}`);
    assert.doesNotMatch(body, /gradient\(/, `a shade over the picture: ${body}`);
    assert.doesNotMatch(body, /opacity:\s*0(?![.\d])/, `words hidden until a hover: ${body}`);
  }
  assert.deepEqual(rules(css, ".card:hover .card-over"), [], "no hover rule for the words");
  assert.doesNotMatch(css, /data-shape="wide"/, "no wide-only rule: every card is the same card");
});

test("every shop card puts its picture straight inside the card, so the picture sits above the panel", () => {
  for (const page of PAGES) {
    const code = read(`src/pages/${page}.jsx`);
    // From each card's class, the next element written: its picture (a conditional "{preview ? " may stand before it).
    const cards = [...code.matchAll(/className=(?:"card"|\{`card(?:\$\{[^`]*\})?`\})/g)].map(m => (code.slice(m.index + m[0].length).match(/<([A-Za-z]\w*)/) || [])[1]);
    assert.ok(cards.length > 0, `${page}: a card is found`);
    for (const first of cards) assert.equal(first, "Pic", `${page}: the card's first thing is its picture`);
  }
});
