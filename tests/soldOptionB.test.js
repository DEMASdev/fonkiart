// How a SOLD piece looks: Option B, the painter's own choice (Aliana, 2026-12-10, 8:29 PM: "Option B please").
// The email offered her three looks; B reads, word for word: "the same as A, without the print line. "Request
// yours" is the only invitation." So on a sold piece: no price anywhere (it showed the old price, $778 on Madame
// Mango), no "Commission a similar original piece via the Contact page." line, no print line; the one pink
// "Request yours" button asks Aliana for a one-of-a-kind version of THAT piece, through the shop's own request
// window (PriceInquiryModal.jsx, "version") to Admin -> Requests and an email to the shop; the first-look box stays.
// Everywhere a sold piece shows: its window, the shop's cards, New Collections, Specials, Past Works, and the
// front room's tiles on a phone. A piece for sale is exactly as it was.
// FAKE data only: every piece, person and email here is made up, and nothing is sent anywhere.
// Control: on the shop before this change (1b3c559) the three sold-piece tests here fail (the price, the Contact
// line, the struck-out price on Past Works); the request test passes on both ("Request yours" already carried the
// piece), and so does the piece for sale, which must not change.
import { test } from "node:test";
import assert from "node:assert/strict";
import { React, component, draw, part, settle } from "./parts/screen.js";
import { opRequest } from "../api/_lib/storeOps.js";

const Stub = () => null;
const Pic = (p) => ({ type: "img", props: { ...p } });
const FirstLook = () => ({ type: "div", props: { className: "firstlook", children: "FIRST LOOK BOX" } });
const MANGO = { id: 12, title: "Madame Test Mango", category: "The Ladies", description: "Acrylic on canvas (test).", medium: "Acrylic", dimensions: "20x20", image: "https://img.example.test/mango.jpg", price: 778, isSold: true };
const TIDE = { id: 8, title: "Tide (test)", category: "Ocean", description: "A wave (test).", medium: "Acrylic", dimensions: "6x6", image: "https://img.example.test/tide.jpg", price: 450 };
// Every way a sold piece could have carried a price: its price, a sale price, none at all ("Price on request — contact us").
const SOLD_WAYS = [MANGO, { ...MANGO, salePrice: 600, isNew: true }, { ...MANGO, price: null }];
const PRICE = /\$|Price on request/;
const CONTACT = /Commission a similar|Contact page|contact us/i;
const PRINT = /print/i;
const cls = (n) => String(n?.props?.className || "").split(" ");
const has = (c) => (n) => cls(n).includes(c);

// The piece's window from the live file, with the live "Request yours" and the live request window in it.
async function pieceWindow(storeCall = async () => ({ ok: true })) {
  const a11y = await part("src/lib/a11y.js");
  const Inquiry = await component("src/components/PriceInquiryModal.jsx", { "../lib/store": { storeCall }, "../lib/a11y": a11y, "./Pic": { default: Pic } });
  const RequestYours = await component("src/components/RequestYours.jsx", { "react-dom": { createPortal: (node) => node }, "./PriceInquiryModal": { default: Inquiry },
    "../lib/requestYours": await part("src/lib/requestYours.js") });
  return component("src/components/ArtworkModal.jsx", { react: React, "../lib/a11y": a11y, "./Pic": { default: Pic }, "./KlarnaLine": { default: () => ({ type: "klarna", props: {} }) },
    "../lib/klarnaLine": { priceCents: (i) => Math.round((i.salePrice || i.price || 0) * 100) }, "./Shine": { Stars: Stub }, "./FirstLook": { default: FirstLook }, "./RequestYours": { default: RequestYours } });
}

test("a sold piece's window: no price, no Contact line, no print line; 'This piece has found its home', then 'Request yours', then the first-look box", async () => {
  const W = await pieceWindow();
  for (const item of SOLD_WAYS) {
    for (const props of [{ sold: true }, { sold: false }]) { // Past Works opens it with `sold`; a piece that is sold says so itself too
      const d = draw(W, { item, onClose() {}, ...props });
      const words = d.text();
      assert.doesNotMatch(words, PRICE, `no price: ${words}`);
      assert.doesNotMatch(words, CONTACT, "no Contact line");
      assert.doesNotMatch(words, PRINT, "no print line");
      assert.equal(d.find(has("modal-price")).length, 0);
      assert.equal(d.find((n) => n.type === "klarna").length, 0, "no pay-in-4 line");
      assert.match(words, /^✕ The Ladies Madame Test Mango Acrylic on canvas \(test\)\. Acrylic · 20 × 20 This piece has found its home Fell in love\? Aliana can paint a one-of-a-kind version, just for you\. Request yours → FIRST LOOK BOX$/, words);
      const asks = d.find((n) => n.type === "button" && /Request yours/.test(d.text(n)));
      assert.equal(asks.length, 1, "one invitation");
      assert.deepEqual(asks[0].props.className.split(" "), ["buy-btn", "request-yours-btn"], "the window's own full-width button, in the brand pink (requestYours.css)");
      assert.equal(d.find(has("buy-note")).length, 0, "nothing under the box");
      d.close();
    }
  }
});

test("'Request yours' carries the piece's title into the request: the window names it, the request goes for that piece, and Aliana reads its title", async () => {
  const keep = globalThis.document;
  globalThis.document = { body: { name: "the page" } };
  try {
    const calls = [];
    const W = await pieceWindow(async (...a) => { calls.push(a); return { ok: true }; });
    const d = draw(W, { item: MANGO, onClose() {}, sold: true });
    d.press("Request yours →");
    const [h] = d.find((n) => n.type === "h2" && d.text(n) === "Request yours");
    assert.ok(h, "the request window is open, over the piece's");
    assert.match(d.text(d.find(has("ry-piece"))[0]), /^A one-of-a-kind version of ?Madame Test Mango ?The Ladies$/, "the piece's title is already in it, never typed");
    const fields = d.find((n) => n.type === "input" && /^inquiry-/.test(n.props.id || "") || n.type === "textarea");
    d.type(fields.find((n) => n.props.id === "inquiry-name"), "Ana Test");
    d.type(fields.find((n) => n.props.id === "inquiry-email"), "ana@example.test");
    d.press("Send my request");
    await settle();
    assert.deepEqual(calls, [["request", { kind: "inquiry", version: true, artworkId: 12, name: "Ana Test", email: "ana@example.test", size: "", message: "" }]], "the shop's own request path, for THIS piece");
    assert.match(d.text(), /Your request for a one-of-a-kind version of ?Madame Test Mango ?is with Aliana\./);
    d.close();

    // ...and the shop turns that request into Aliana's own words, with the title in them (api/_lib/storeOps.js).
    const rows = [], sent = [];
    const db = { from: (t) => t === "Artworks"
      ? { select: () => ({ eq: (c, id) => ({ maybeSingle: async () => ({ data: String(id) === "12" ? MANGO : null, error: null }) }) }) }
      : { insert: async (v) => { rows.push(...v); return { error: null }; } } };
    await opRequest(db, { ...calls[0][1] }, { sender: "shop@example.test", send: async (m) => { sent.push(m); return {}; } });
    assert.equal(rows[0].message, 'A one-of-a-kind version of "Madame Test Mango" (The Ladies).', "kept under Admin -> Requests, the piece named");
    assert.equal(sent[0].subject, "A one-of-a-kind version of Madame Test Mango", "the email to the shop names it");
  } finally { if (keep === undefined) delete globalThis.document; else globalThis.document = keep; }
});

test("a piece for sale: its window exactly as before, the price, the pay-in-4 line, Add to Cart and 'Ships worldwide'; no 'Request yours'", async () => {
  const W = await pieceWindow();
  const cases = [
    [TIDE, /^✕ Ocean Tide \(test\) A wave \(test\)\. Acrylic · 6 × 6 \$ ?450 Add to Cart Ships worldwide · Secure payment$/],
    [{ ...TIDE, salePrice: 300 }, /^✕ Ocean Tide \(test\) A wave \(test\)\. Acrylic · 6 × 6 \$ ?300 Was \$ ?450 Add to Cart Ships worldwide · Secure payment$/],
    [{ ...TIDE, price: null }, /^✕ Ocean Tide \(test\) A wave \(test\)\. Acrylic · 6 × 6 Price on request — contact us Request Pricing Ships worldwide · Secure payment$/],
  ];
  for (const [item, want] of cases) {
    const d = draw(W, { item, onClose() {}, onBuy() {} });
    assert.match(d.text(), want, d.text());
    assert.equal(d.find((n) => n.type === "klarna").length, item.price || item.salePrice ? 1 : 0, "the pay-in-4 line under a price");
    assert.ok(!d.buttons().some((b) => /Request yours/.test(b)));
    d.close();
  }
  const cart = draw(W, { item: TIDE, onClose() {}, onBuy() {}, inCart: true, onCheckout() {} });
  assert.match(cart.text(), /\$ ?450 Checkout → Ships worldwide/, "in the cart: Checkout, as before");
  cart.close();
});

// ── the cards ───────────────────────────────────────────────────
const SHOP = [
  { ...TIDE, id: 1, title: "For sale (test)", isNew: true },
  { ...TIDE, id: 2, title: "On sale (test)", salePrice: 300, isNew: true },
  { ...TIDE, id: 3, title: "On request (test)", price: null, isNew: true },
  { ...MANGO, id: 4, isNew: true },
  { ...MANGO, id: 5, title: "Sold on sale (test)", salePrice: 600, isNew: true },
];
const ShopButton = ({ item }) => ({ type: "shop-button", props: { title: item.title } });
const PAGE_PARTS = async () => ({ react: React, "../lib/a11y": await part("src/lib/a11y.js"), "../components/Pic": { default: Pic }, "../components/Shine": { Stars: Stub },
  "../components/ArtworkModal": { default: Stub }, "../components/PriceInquiryModal": { default: Stub }, "../components/ShopButton": { default: ShopButton },
  "../components/EmptyShelf": { default: Stub }, "../components/Pagination": { default: Stub }, "../components/FrontRoom": { default: Stub, FrontShelf: Stub },
  "../components/RequestYours": { default: (p) => ({ type: "request-yours", props: { title: p.item.title } }) } });
// Each card: [its title, the words on it]. A card's title is its picture's name.
const cardsOf = (d) => d.find((n) => cls(n).includes("card") && n.type === "div").map((c) => [d.find((n) => n.type === "img", c)[0].props.alt, d.text(d.find(has("card-over"), c)[0])]);

test("the shop's cards, New Collections and Specials: a sold piece's card shows no price; a piece for sale shows its price as before", async () => {
  const parts = await PAGE_PARTS();
  const props = { data: { items: SHOP, settings: {}, categories: ["Ocean", "The Ladies"] }, cart: [], addToCart() {}, onCheckout() {}, onContact() {}, onShop() {} };
  const pages = {
    CatalogPage: [["For sale (test)", "For sale (test) $450"], ["On sale (test)", "On sale (test) $300 $450"], ["On request (test)", "On request (test) Price on request"],
      ["Madame Test Mango", "Madame Test Mango"], ["Sold on sale (test)", "Sold on sale (test)"]],
    NewCollectionsPage: [["For sale (test)", "Ocean For sale (test) $450"], ["On sale (test)", "Ocean On sale (test) $300 $450"], ["On request (test)", "Ocean On request (test) Price on request"],
      ["Madame Test Mango", "The Ladies Madame Test Mango"], ["Sold on sale (test)", "The Ladies Sold on sale (test)"]],
    SpecialsPage: [["On sale (test)", "Ocean On sale (test) $300 $450"], ["Sold on sale (test)", "The Ladies Sold on sale (test)"]],
  };
  for (const [name, want] of Object.entries(pages)) {
    const d = draw(await component(`src/pages/${name}.jsx`, parts), props);
    const got = cardsOf(d).map(([t, w]) => [t, w.replace(/\$ /g, "$")]);
    assert.deepEqual(got.sort(), [...want].sort(), name);
    for (const card of d.find((n) => cls(n).includes("card") && n.type === "div")) {
      const sold = d.find(has("card-badge-sold"), card).length === 1;
      assert.equal(d.find((n) => n.type === "shop-button", card).length, 1, `${name}: every card keeps its button (a sold one: "Request yours", ShopButton.jsx)`);
      if (sold) assert.equal(d.find((n) => cls(n).some((c) => c.startsWith("card-price")), card).length, 0, `${name}: no price tag on a sold card`);
    }
    d.close();
  }
});

test("Past Works: every card the piece's title and 'Request yours', no price, not even struck out", async () => {
  const d = draw(await component("src/pages/SoldPage.jsx", await PAGE_PARTS()), { data: { items: SHOP, settings: {}, categories: ["Ocean", "The Ladies"] }, onShop() {} });
  assert.deepEqual(cardsOf(d), [["Madame Test Mango", "Madame Test Mango"], ["Sold on sale (test)", "Sold on sale (test)"]]);
  assert.deepEqual(d.find((n) => n.type === "request-yours").map((n) => n.props.title), ["Madame Test Mango", "Sold on sale (test)"]);
  assert.equal(d.find((n) => cls(n).some((c) => c.startsWith("card-price"))).length, 0);
  assert.doesNotMatch(d.text(), PRICE);
  d.close();
});
