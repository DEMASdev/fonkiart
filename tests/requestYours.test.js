// "Request yours" on every sold piece (the owner, 2026-12-09, of a sold card on Past Works: "Sold ... But if you
// would like it .. Enquire to get a unique version for you! ... You want it"). A sold piece was a dead end; now
// its card, its Past Works card and its window invite the collector to ask Aliana for a one-of-a-kind version of
// their own, in the shop's own price-inquiry window, so the request lands where every inquiry lands: Admin ->
// Requests, and an email to the shop, with a copy to them. The first-look line stays, quieter, under it.
// FAKE data only: every person and email is made up, and nothing is sent anywhere.
// Control: on the code before this change (da0b951) every test here fails but the price-inquiry control, which must
// pass on both (no such words, no such files, a version request saved as a plain price inquiry).
import { test } from "node:test";
import assert from "node:assert/strict";
import { component, draw, part, read, root, settle } from "./parts/screen.js";
import { opRequest } from "../api/_lib/storeOps.js";
import * as T from "../api/_lib/emails.js";

const lib = () => import(new URL("src/lib/requestYours.js", root).href);
let fresh = 0;
const firstLookLib = () => import(`${new URL("src/lib/firstLook.js", root).href}?t=${++fresh}`);
const SHOP = "shop@example.test";
const ROSY = { id: 7, title: "Madame Test Rosy", category: "The Ladies", image: "https://img.example.test/rosy.jpg", medium: "Acrylic on canvas", dimensions: "24 × 36 in", price: 640, isSold: true };
const FOR_SALE = { ...ROSY, id: 8, title: "Tide (test)", isSold: false };
const ASK = { kind: "inquiry", version: true, artworkId: 7, name: "Ana Test", email: "ana@example.test", size: "30 x 40 in", message: "For our bedroom, in her pinks." };
const EMOJI = /\p{Extended_Pictographic}/u;
const Pic = (p) => ({ type: "img", props: p });
const Stub = () => null;

// ── the shop: where the request goes ───────────────────────────
const fakeDb = () => {
  const rows = [];
  return { rows, from: (table) => table === "Artworks"
    ? { select: () => ({ eq: (col, id) => ({ maybeSingle: async () => ({ data: String(id) === String(ROSY.id) ? ROSY : null, error: null }) }) }) }
    : { insert: async (v) => { rows.push(...v); return { error: null }; } } };
};
const mailer = () => { const sent = []; return { sender: SHOP, sent, send: async (m) => { sent.push(m); return {}; } }; };

test("the request is kept under Admin -> Requests in plain words, the piece named, its collection, the size wished for and the note; the shop is emailed, the collector gets a copy", async () => {
  const db = fakeDb(), mail = mailer();
  assert.deepEqual(await opRequest(db, { ...ASK }, mail), { ok: true });
  assert.deepEqual(db.rows, [{ name: "Ana Test", email: "ana@example.test", status: "new",
    message: 'A one-of-a-kind version of "Madame Test Rosy" (The Ladies). Size wish: 30 x 40 in. Note: For our bedroom, in her pinks.' }]);
  assert.equal(T.inquiryTitle(db.rows[0].message), "Madame Test Rosy", "its emails and its conversation show that piece");
  assert.deepEqual(mail.sent.map((m) => [m.to, m.subject]), [[SHOP, "A one-of-a-kind version of Madame Test Rosy"], ["ana@example.test", "Your request — Madame Test Rosy · Fonkiart"]]);
  const [shop, theirs] = mail.sent.map((m) => m.htmlContent);
  assert.match(shop, /A One-of-a-Kind Version/);
  assert.match(shop, /asks for a one-of-a-kind version of their own/);
  assert.match(shop, /<strong>Size wish:<\/strong> 30 x 40 in/);
  assert.match(shop, /<strong>Note:<\/strong> For our bedroom, in her pinks\./);
  assert.match(theirs, /Your request for a one-of-a-kind version of <strong>Madame Test Rosy<\/strong> is with Aliana, and she will write to you shortly\./);
  assert.doesNotMatch(theirs, /pricing and availability/, "not the price inquiry's words");

  const bare = fakeDb();
  await opRequest(bare, { ...ASK, size: "", message: "" }, mailer());
  assert.equal(bare.rows[0].message, 'A one-of-a-kind version of "Madame Test Rosy" (The Ladies).', "no size, no note: only the piece");
  assert.equal(T.inquiryTitle(bare.rows[0].message), "Madame Test Rosy");
  const dot = fakeDb();
  await opRequest(dot, { ...ASK, size: "30 x 40 in.", message: "" }, mailer());
  assert.equal(dot.rows[0].message, 'A one-of-a-kind version of "Madame Test Rosy" (The Ladies). Size wish: 30 x 40 in.', "one full stop, not two");
});

test("the same guards as every inquiry: a real piece, a name, a real email, and a size of a sensible length; nothing is kept or sent otherwise", async () => {
  for (const [wrong, said] of [[{ artworkId: "7; drop" }, /Bad artwork/], [{ artworkId: 99 }, /Artwork not found/], [{ name: "" }, /Missing name/], [{ email: "ana@example" }, /Invalid email/], [{ size: "x".repeat(101) }, /size is too long/], [{ size: 30 }, /Bad size/]]) {
    const db = fakeDb(), mail = mailer();
    await assert.rejects(opRequest(db, { ...ASK, ...wrong }, mail), said, JSON.stringify(wrong));
    assert.deepEqual([db.rows.length, mail.sent.length], [0, 0], JSON.stringify(wrong));
  }
  const plain = fakeDb();
  await opRequest(plain, { ...ASK, version: undefined, phone: "305 555 0100", size: "ignored" }, mailer());
  assert.equal(plain.rows[0].message, 'Price inquiry for "Madame Test Rosy" — For our bedroom, in her pinks.. Phone: 305 555 0100.', "control: a price inquiry is as it was");
  const asText = fakeDb();
  await opRequest(asText, { ...ASK, version: "true" }, mailer());
  assert.match(asText.rows[0].message, /^Price inquiry for /, "only a real true asks for a version");
});

test("the title is read back from a version request only where it is certain; a quote that could end it twice is no guess", () => {
  const line = (title, rest = "") => `A one-of-a-kind version of "${title}" (The Ladies).${rest}`;
  assert.equal(T.inquiryTitle(line('The "Blue" Fish')), 'The "Blue" Fish');
  assert.equal(T.inquiryTitle(line('"Hope"', " Note: hi")), '"Hope"');
  assert.equal(T.inquiryTitle('A one-of-a-kind version of "Tide".'), "Tide", "a piece with no collection");
  assert.equal(T.inquiryTitle(line('A" (x). B')), "", "two places to cut: no guess");
  assert.equal(T.inquiryTitle('A one-of-a-kind version of "unfinished'), "");
});

// ── the request window ─────────────────────────────────────────
async function requestWindow(storeCall, props = {}) {
  const Win = await component("src/components/PriceInquiryModal.jsx", { "../lib/store": { storeCall }, "../lib/a11y": await part("src/lib/a11y.js"), "./Pic": { default: Pic } });
  return draw(Win, { item: ROSY, version: true, onClose() {}, ...props });
}
const fields = (w) => w.find((n) => n.type === "input" || n.type === "textarea");
const fill = (w, ...values) => values.forEach((v, i) => w.type(fields(w)[i], v));
// The harness reads a line made of several pieces ("Thank you, ", name, ".") with a space between them; a browser does not.
const said = (s) => s.replace(/\s+([.,])/g, "$1");

test("one tap opens the request with the piece already in it: its picture whole, its title and collection; a name, an email, and, if they like, a size and a note", async () => {
  const w = await requestWindow(async () => ({ ok: true }));
  assert.equal(w.text(w.find((n) => n.type === "h2")[0]), "Request yours");
  const [pic] = w.find((n) => n.type === "img");
  assert.deepEqual([pic.props.src, pic.props.className, pic.props.alt], [ROSY.image, "ry-piece-pic", ""], "the piece's picture, its name beside it");
  assert.match(w.text(), /A one-of-a-kind version of Madame Test Rosy The Ladies/);
  assert.match(w.text(), /Painted by Aliana, just for you\./);
  assert.deepEqual(w.find((n) => n.type === "label").map((n) => w.text(n)), ["Name *", "Email *", "Size you have in mind (optional)", "A note for Aliana (optional)"]);
  assert.deepEqual(fields(w).map((n) => n.props.id), ["inquiry-name", "inquiry-email", "inquiry-size", "inquiry-message"], "no phone: what the owner asked for");
  assert.equal(fields(w)[2].props.maxLength, 100, "as long as the shop keeps");
  assert.deepEqual(w.buttons(), ["✕", "Send my request"]);
  assert.doesNotMatch(w.text(), EMOJI, "no emoji in a buyer's words");
  w.close();
});

test("sent: the request goes to the shop as a version of THAT piece, and a gracious thank-you says so, by their first name", async () => {
  const calls = [];
  const w = await requestWindow(async (...a) => { calls.push(a); return { ok: true }; });
  fill(w, ASK.name, ` ${ASK.email} `, ASK.size, ASK.message);
  w.press("Send my request");
  await settle();
  assert.deepEqual(calls, [["request", { kind: "inquiry", version: true, artworkId: 7, name: ASK.name, email: ` ${ASK.email} `, size: ASK.size, message: ASK.message }]]);
  assert.equal(said(w.text(w.find((n) => n.type === "h2")[0])), "Thank you, Ana.");
  assert.match(said(w.text()), /Your request for a one-of-a-kind version of Madame Test Rosy is with Aliana\. ?She will write to ana@example\.test shortly\./);
  assert.deepEqual(w.buttons(), ["Close"]);
  assert.doesNotMatch(w.text(), EMOJI);
  w.close();
});

test("not sent: it says so aloud and keeps what they wrote; a half email is said before anything is sent", async () => {
  let answers = [false, true];
  const calls = [];
  const w = await requestWindow(async (...a) => { calls.push(a); if (!answers.shift()) throw new Error("Something went wrong"); return { ok: true }; });
  fill(w, ASK.name, "ana@example", "", "");
  w.press("Send my request");
  await settle();
  assert.deepEqual([w.alerts(), calls.length], [["Please enter a valid email address."], 0]);
  fill(w, ASK.name, ASK.email, ASK.size, ASK.message);
  const keep = console.warn; console.warn = () => {};
  try { w.press("Send my request"); await settle(); } finally { console.warn = keep; }
  assert.deepEqual(w.alerts(), ["That didn't go through. Please try again."]);
  assert.deepEqual(fields(w).map((n) => n.props.value), [ASK.name, ASK.email, ASK.size, ASK.message]);
  w.press("Send my request");
  await settle();
  assert.match(said(w.text()), /Thank you, Ana\./);
  w.close();
});

test("control: without 'version' it is the price inquiry, word for word as before", async () => {
  const w = await requestWindow(async () => ({ ok: true }), { version: undefined });
  assert.equal(w.text(w.find((n) => n.type === "h2")[0]), "Request Pricing");
  assert.deepEqual(w.buttons(), ["✕", "Send Inquiry"]);
  assert.equal(w.find((n) => n.type === "img").length, 0);
  w.close();
});

// ── where it shows ─────────────────────────────────────────────
async function soldCard(item = ROSY) {
  const opened = [];
  const Request = (p) => { opened.push(p); return { type: "aside", props: { className: "request-stand-in" } }; };
  const RequestYours = await component("src/components/RequestYours.jsx", {
    "react-dom": { createPortal: (node, where) => { assert.equal(where, globalThis.document.body, "drawn on the page itself"); return node; } },
    "./PriceInquiryModal": { default: Request }, "../lib/requestYours": await lib() });
  const FirstLook = await part("src/components/FirstLook.jsx", { "../lib/store": { storeCall: async () => ({ ok: true }) }, "../lib/firstLook": await firstLookLib() });
  const Button = await component("src/components/ShopButton.jsx", { "./FirstLook": FirstLook, "./RequestYours": { default: RequestYours } });
  return { opened, card: draw(Button, { item, inCart: false, onAdd() {}, onAsk() {}, onCheckout() {} }) };
}

test("a sold piece's card: the invitation, then the pink 'Request yours →', then the quiet first-look line; a piece for sale has none of it", async () => {
  const { REQUEST_LINE, REQUEST_BUTTON } = await lib();
  assert.equal(REQUEST_LINE, "Fell in love? Aliana can paint a one-of-a-kind version, just for you.");
  assert.equal(REQUEST_BUTTON, "Request yours");
  const { card } = await soldCard();
  assert.deepEqual(card.buttons(), ["Request yours →", "Sold · First look at Aliana's next piece →"], "the request first, the first look kept, under it");
  assert.equal(card.text(card.find((n) => n.props.className === "request-yours-line")[0]), REQUEST_LINE);
  const ask = card.button("Request yours →");
  assert.deepEqual([ask.props.type, ask.props.className, ask.props["aria-label"]], ["button", "card-btn card-request", "Request yours: a one-of-a-kind version of Madame Test Rosy"],
    "the shop's pink bar; its name says which piece and begins with the words on it");
  assert.deepEqual(card.find((n) => n.props["aria-hidden"] === "true").map((n) => card.text(n)), ["→", "→"], "the arrows are not read out");
  for (const item of [FOR_SALE, { ...FOR_SALE, price: null }]) {
    const { card: other } = await soldCard(item);
    assert.ok(!other.buttons().some((b) => /Request yours|First look/.test(b)), `not on a piece for sale: ${other.buttons()}`);
  }
});

test("its tap opens the request right there, over the page, and the card under it stays shut; closing it brings the card back as it was", async () => {
  globalThis.document = { body: { name: "the page" } };
  try {
    const { opened, card } = await soldCard();
    let stopped = false;
    card.button("Request yours →").props.onClick({ stopPropagation() { stopped = true; } });
    assert.equal(stopped, true, "the card's own tap (the piece's window) does not open too");
    const [layer] = card.find((n) => n.props.className === "request-yours-layer");
    assert.ok(layer, "the request is open");
    assert.deepEqual([opened.at(-1).item, opened.at(-1).version], [ROSY, true], "the version form, for THIS piece");
    let through = true;
    layer.props.onClick({ stopPropagation() { through = false; } });
    assert.equal(through, false, "a tap inside it never reaches the card or the window behind it");
    opened.at(-1).onClose();
    assert.equal(card.find((n) => n.props.className === "request-yours-layer").length, 0, "closed");
  } finally { delete globalThis.document; }
});

test("Past Works: every card carries the invitation and 'Request yours →'", async () => {
  const asked = [];
  const Page = await component("src/pages/SoldPage.jsx", { "../components/ArtworkModal": { default: Stub }, "../components/Pic": { default: Pic }, "../lib/a11y": await part("src/lib/a11y.js"),
    "../components/EmptyShelf": { default: Stub }, "../components/RequestYours": { default: (p) => { asked.push(p.item.title); return { type: "request-yours", props: { inWindow: p.inWindow } }; } } });
  const page = draw(Page, { data: { items: [ROSY, FOR_SALE, { ...ROSY, id: 9, title: "Señora Test" }], categories: ["The Ladies"], settings: {} }, onShop() {} });
  assert.deepEqual(asked, ["Madame Test Rosy", "Señora Test"], "each sold piece, never one for sale");
  const over = page.find((n) => n.props.className === "card-over");
  assert.deepEqual(over.map((n) => n.children.some((c) => c.type === "request-yours" && c.props.inWindow === undefined)), [true, true], "in the card's caption, the card's own size");
});

test("a sold piece's window: under 'This piece has found its home', the invitation and its button; the first-look box after it; nothing of it for a piece for sale", async () => {
  const Window = await component("src/components/ArtworkModal.jsx", { "./Pic": { default: Stub }, "./KlarnaLine": { default: Stub }, "../lib/klarnaLine": { priceCents: () => 0 },
    "./Shine": { Stars: Stub }, "./FirstLook": { default: () => ({ type: "first-look", props: {} }) }, "../lib/a11y": await part("src/lib/a11y.js"),
    "./RequestYours": { default: (p) => ({ type: "request-yours", props: { item: p.item, inWindow: p.inWindow } }) } });
  const sold = draw(Window, { item: ROSY, onClose() {}, sold: true });
  const order = sold.find((n) => n.type === "request-yours" || n.type === "first-look" || /found its home/.test(sold.text(n)) && n.type === "span").map((n) => n.type);
  assert.deepEqual(order, ["span", "request-yours", "first-look"], "home, then the request, then the first look");
  const [ask] = sold.find((n) => n.type === "request-yours");
  assert.deepEqual([ask.props.item, ask.props.inWindow], [ROSY, true]);
  assert.doesNotMatch(sold.text(), /Commission a similar original piece|Contact page/, "Option B (Aliana, 2026-12-10): 'Request yours' is the one invitation");
  const open = draw(Window, { item: FOR_SALE, onClose() {}, onBuy() {} });
  assert.equal(open.find((n) => n.type === "request-yours").length, 0);
});

// ── its look ───────────────────────────────────────────────────
let css = "";
const rule = (sel) => css.match(new RegExp(`(?:^|\\n)${sel.replace(/[.*+?^${}()|[\]\\:]/g, "\\$&")}\\s*\\{([^}]*)\\}`))?.[1] ?? null;
const prop = (b, name) => b?.match(new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;]+)`))?.[1].trim();
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = (h) => [1, 3, 5].map((i) => lin(parseInt(h.slice(i, i + 2), 16))).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);

test("its look: the brand pink with ink words, gold hairlines and a gold ring for the keyboard; nothing under 16px; no cream, sand, beige, ivory or green; the piece's picture never cropped", () => {
  css = read("src/requestYours.css");
  const ink = read("src/index.css").match(/--ink:(#[0-9a-fA-F]{6})/)[1];
  assert.equal(prop(rule(".card-btn.card-request"), "color"), "var(--ink)", "on the card: the shop's own pink bar, ink words");
  assert.equal(prop(rule(".buy-btn.request-yours-btn"), "background"), "#df88b7", "in the window: the brand pink");
  assert.equal(prop(rule(".buy-btn.request-yours-btn"), "color"), "var(--ink)");
  assert.equal(prop(rule(".ry-send"), "background"), "#df88b7");
  assert.ok(ratio(ink, "#df88b7") >= 4.5, `ink on the pink ${ratio(ink, "#df88b7").toFixed(2)}`);
  assert.ok(ratio("#5b4a5c", "#ffffff") >= 4.5, "the quiet words on white");
  for (const sel of [".request-yours.is-window", ".ry-piece", ".ry-thanks-rule"]) assert.match(rule(sel), /1px solid #b8923f/, `${sel}: a gold hairline`);
  for (const sel of [".card-btn.card-request:focus-visible", ".buy-btn.request-yours-btn:focus-visible", ".ry-send:focus-visible"]) assert.equal(prop(rule(sel), "outline"), "3px solid var(--gold)", sel);
  assert.equal(prop(rule(".card-over:has(.card-request:focus-visible)"), "opacity"), "1", "on a computer the caption shows while the button has the keyboard");
  const sizes = [...css.matchAll(/font-size:\s*(\d+)px/g)].map((m) => +m[1]);
  assert.ok(sizes.length >= 6 && sizes.every((n) => n >= 16), `every size 16px or more: ${sizes}`);
  const colours = [...new Set([...css.matchAll(/#[0-9a-fA-F]{3,6}\b/g)].map((m) => m[0].toLowerCase()))].sort();
  assert.deepEqual(colours, ["#5b4a5c", "#b8923f", "#df88b7", "#fff"], "only the site's own colours");
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ""), /cream|sand|beige|ivory|green/i);
  assert.equal(prop(rule(".ry-piece-pic"), "object-fit"), "contain", "the whole piece, never cropped");
});
