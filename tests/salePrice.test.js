// A sale price counts only when it is above 0 AND lower than the price (when a price is set); otherwise the
// piece sells at its price. ONE rule (src/lib/salePrice.js) for the server, the cart and checkout totals, the
// prices the shop shows, and the Admin form. Before it: the server charged any sale price above 0 (a sale
// price HIGHER than the price was charged in full), the Admin form took any number, and the browser counted
// a negative sale price that the server ignored (a wrong total on screen). FAKE data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { artPrice } from "../api/_lib/artworks.js";
import { component, draw, load, part, settle } from "./parts/screen.js";

const rule = () => load("src/lib/salePrice.js");

test("the rule: a sale price lower than the price is the price; higher, equal, zero or negative is ignored", async () => {
  const { sellPrice, saleOf } = await rule();
  assert.equal(sellPrice({ price: 160, salePrice: 120 }), 120);
  assert.equal(sellPrice({ price: "160", salePrice: "120" }), 120, "typed text is the same as a number");
  assert.equal(sellPrice({ price: 160, salePrice: 250 }), 160, "higher than the price: sells at the price");
  assert.equal(sellPrice({ price: 160, salePrice: 160 }), 160, "equal is not a sale");
  assert.equal(sellPrice({ price: 160, salePrice: 0 }), 160);
  assert.equal(sellPrice({ price: 160, salePrice: -5 }), 160, "negative: ignored by the server AND the browser");
  assert.equal(sellPrice({ price: 160, salePrice: "" }), 160);
  assert.equal(sellPrice({ price: 160, salePrice: null }), 160);
  assert.equal(sellPrice({ price: 160, salePrice: "abc" }), 160);
  assert.equal(saleOf({ price: 160, salePrice: 250 }), null, "no 'Sale' badge for it");
  assert.equal(saleOf({ price: 160, salePrice: 120 }), 120);
});

test("the rule: no price set, a sale price above 0 still counts; nothing above zero is 'Price on request'", async () => {
  const { sellPrice } = await rule();
  assert.equal(sellPrice({ price: null, salePrice: 80 }), 80);
  assert.equal(sellPrice({ price: 0, salePrice: 80 }), 80);
  for (const none of [{}, { price: "" }, { price: 0 }, { price: -5 }, { price: -5, salePrice: -1 }, { price: "abc" }, null, undefined]) assert.equal(sellPrice(none), null);
});

test("the server charges by the same rule: artPrice is the one function, and a higher sale price is not charged", async () => {
  const { sellPrice } = await rule();
  assert.equal(artPrice, sellPrice, "the server's artPrice IS the shared rule, not a copy");
  assert.equal(artPrice({ price: 160, salePrice: 250 }), 160);
  assert.equal(artPrice({ price: 160, salePrice: 120 }), 120);
  assert.equal(artPrice({ price: 160, salePrice: -5 }), 160);
});

test("the Admin check: the words for a sale price that is 0, negative or not lower than the price, or a price that is 0 or negative", async () => {
  const { priceProblem } = await rule();
  assert.equal(priceProblem({ price: 160, salePrice: 250 }), "The sale price must be lower than the price.");
  assert.equal(priceProblem({ price: "160", salePrice: "160" }), "The sale price must be lower than the price.");
  assert.match(priceProblem({ price: 160, salePrice: "0" }), /sale price must be more than 0/);
  assert.match(priceProblem({ price: 160, salePrice: "-5" }), /sale price must be more than 0/);
  assert.match(priceProblem({ price: "0", salePrice: "" }), /price must be more than 0/);
  assert.match(priceProblem({ price: "-3", salePrice: "" }), /price must be more than 0/);
  assert.match(priceProblem({ price: "", salePrice: "50" }), /Enter the price first/);
  for (const fine of [{ price: 160, salePrice: 120 }, { price: "160", salePrice: "" }, { price: "", salePrice: "" }, { price: 160, salePrice: null }, { price: 160, salePrice: 0 }, {}]) assert.equal(priceProblem(fine), null, JSON.stringify(fine));
});

// The Add form, drawn by itself. It must not save while the prices break the rule, and says why.
const nothing = { default: () => null };
async function addForm() {
  const Form = await component("src/admin/ItemForm.jsx", { "../lib/useOnce": await part("src/lib/useOnce.js"), "../lib/adminDb": { adminDb: null },
    "../utils/hover": { mouseHover: () => ({}) }, "../components/Pic": nothing, "../lib/salePrice": await rule() });
  const added = [];
  const screen = draw(Form, { data: { categories: ["Art"], items: [] }, updateData: async () => {}, addArtwork: async (e) => { added.push(e); }, editArtwork: async () => {},
    editItem: null, setEditItem: () => {}, onUnsaved: () => {} });
  await settle();
  return { screen, added };
}
const field = (screen, label) => screen.find(x => x.type === "div" && /fld/.test(x.props.className || "") && screen.text(x).startsWith(label))[0];
const box = (screen, label) => screen.find(x => x.type === "input", field(screen, label))[0];
const saveButton = (screen) => screen.find(x => x.type === "button" && /btn-p/.test(x.props.className || ""))[0];

test("Admin form: price 160 and sale price 250 shows the message and Add to Gallery cannot be pressed", async () => {
  const { screen, added } = await addForm();
  screen.type(box(screen, "Price (USD)"), "160");
  screen.type(box(screen, "Sale Price"), "250"); await settle();
  assert.match(screen.text(), /The sale price must be lower than the price\./);
  assert.equal(saveButton(screen).props.disabled, true, "blocked");
  assert.equal(added.length, 0);
});

test("Admin form: price 160 and sale price 120 shows no message", async () => {
  const { screen } = await addForm();
  screen.type(box(screen, "Price (USD)"), "160");
  screen.type(box(screen, "Sale Price"), "120"); await settle();
  assert.doesNotMatch(screen.text(), /must be lower than the price|must be more than 0|Enter the price first/);
});

// Nothing in the shop works out a sale price its own way any more: every place that picked "the sale price
// or the price" now asks the one rule. Read from the live files, with a control that must catch the old way.
const files = (dir) => readdirSync(dir).flatMap(n => { const p = `${dir}/${n}`; return statSync(p).isDirectory() ? files(p) : /\.jsx?$/.test(n) ? [p] : []; });
const OWN = ["src", "api"].flatMap(d => files(new URL(`../${d}`, import.meta.url).pathname)).filter(p => !/src\/lib\/salePrice\.js$/.test(p))
  .filter(p => !/src\/admin\/Item(Form|List)\.jsx$/.test(p)); // the Admin list and form show and edit the figure AS TYPED (the form checks it with priceProblem)
const OLD_WAY = /(?:\.salePrice\s*\|\||\bsalePrice\s*\|\|\s*\w*\.?price|\.price\s*\|\|\s*\w+\.salePrice|\.salePrice\s*\?\s*[`$"'])/;
test("no file picks a price from salePrice by itself any more", () => {
  assert.ok(OLD_WAY.test("Number(i.salePrice || i.price || 0)"), "control: the old browser sum is caught");
  assert.ok(OLD_WAY.test("item.salePrice ? `$${item.salePrice}`"), "control: the old display is caught");
  assert.ok(OWN.length > 100, `control: the scan reads the shop (${OWN.length} files)`);
  const bad = OWN.filter(p => OLD_WAY.test(readFileSync(p, "utf8")));
  assert.deepEqual(bad, []);
});
