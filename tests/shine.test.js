// The buyer's own art, shining (Andy, 2026-11-24: "any art that is added to a cart should display the pic
// nicely exciting even as the customer goes through checkout paying and finally paid and in their email ...
// it's theirs is their baby should be booming shimmering glossy glamorous sparkly fun unique elegant").
// The rules: the art is never cut or covered; nothing that shines takes a tap; all of it holds still with
// Animations off (the footer's switch); a piece shines from the tap that adds it (never a cart that came
// back, never a sold piece) to the email; the stars fall only once it is paid. Screens drawn from the
// live files, fake pieces, no browser.
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { React, component, draw, part, read, root } from "./parts/screen.js";
import * as invoiceView from "../src/lib/invoiceView.js";
import * as T from "../api/_lib/emails.js";
import * as CE from "../api/_lib/cartEmails.js";
import * as AE from "../src/lib/adminEmails.js";
import { withArt } from "../api/_lib/emailArt.js";

const PIECE = { id: "p1", title: "Test Tide", category: "Ocean", image: "https://img.example.test/tide.jpg", price: 950 };
const OTHER = { id: "p2", title: "Test Shell", category: "Ocean", image: "https://img.example.test/shell.jpg", price: 300 };
const GONE = { id: "p3", title: "Test Sold", category: "Ocean", image: "https://img.example.test/sold.jpg", price: 700, isSold: true };
const Pic = ({ src, w, alt, className, onClick }) => ({ type: "img", props: { src, w, alt, className, onClick } });
// useEffectEvent: always the latest function (the stand-in React has none of its own).
const react = { ...React, useEffectEvent: (fn) => { const ref = React.useRef(fn); ref.current = fn; return (...a) => ref.current(...a); } };
const shine = () => part("src/components/Shine.jsx");
const classes = (n) => String(n.props.className || "").split(" ");
const has = (c) => (n) => classes(n).includes(c);
const imgs = (n, d) => d.find((x) => x.type === "img", n);

// ── the styles ──────────────────────────────────────────────
const css = read("src/index.css").replace(/\/\*[\s\S]*?\*\//g, "");
// Every rule: [the @media it stands in, its selectors, its declarations].
function rules(text) {
  const out = [];
  let at = 0, media = "";
  const stack = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "{") { const head = text.slice(at, i).trim(); stack.push({ head, start: i + 1 }); if (head.startsWith("@")) media = head; at = i + 1; }
    else if (text[i] === "}") {
      const { head, start } = stack.pop();
      if (head.startsWith("@")) media = stack.find((s) => s.head.startsWith("@"))?.head || "";
      else out.push([media, head.split(",").map((s) => s.trim()), text.slice(start, i)]);
      at = i + 1;
    }
  }
  return out;
}
const all = rules(css);
const OURS = /\.(shine|star|star-fall|star-fall-one|cart-joy[\w-]*|own-art[\w-]*|is-mine|cart-drawer-art|cart-page-art|inv-strip-frame|inv-strip-pic|checkout-frame|checkout-piece-pic|pay-art-pic)\b/;
const ours = all.filter(([m, sels]) => !m.startsWith("@keyframes") && sels.some((s) => OURS.test(s)));
const decl = (body, name) => body.match(new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;]+)`))?.[1].trim();
const of = (sel, media = "") => ours.filter(([m, sels]) => m === media && sels.includes(sel)).map(([, , b]) => b).join(";");

test("the art is never cut, covered or recoloured: its frame takes its own shape", () => {
  assert.ok(ours.length > 40, `the rules are read (${ours.length})`);
  for (const [, sels, body] of ours) {
    assert.doesNotMatch(body, /object-fit:\s*(cover|fill)|clip-path|mix-blend-mode|(^|;)\s*filter:/, sels.join(", "));
    if (/overflow:\s*hidden/.test(body)) assert.ok(sels.every((s) => /^\.(shine-light|shine-edge|cart-joy|star-fall)$/.test(s)), `${sels}: only what passes over the page or the glass is held in`);
  }
  for (const sel of [".cart-drawer-item img", ".cart-page-item img", ".own-art .pay-art-pic", ".cart-joy-pic", ".inv-side-pic img"]) {
    const body = all.filter(([m, sels]) => m === "" && sels.includes(sel)).map(([, , b]) => b).join(";");
    assert.equal(decl(body, "width"), "auto", sel);
    assert.equal(decl(body, "height"), "auto", `${sel}: its height follows the picture`);
    assert.ok(decl(body, "max-width"), `${sel}: never wider than its place`);
  }
  // Control: the same check catches a picture that is cut.
  const [, , cut] = rules(".own-art .pay-art-pic { object-fit:cover; }")[0];
  assert.match(cut, /object-fit:\s*(cover|fill)/);
});

test("nothing that shines takes a tap: the art under it is what is tapped", () => {
  for (const sel of [".star", ".shine-light", ".shine-edge", ".shine::before", ".cart-joy", ".star-fall"]) assert.equal(decl(of(sel), "pointer-events"), "none", sel);
});

test("what moves, moves by transform and opacity alone: a phone paints nothing again and again", () => {
  const names = [...css.matchAll(/@keyframes ((?:shine|joy|star)\w*) \{((?:[^{}]*\{[^}]*\})+)\s*\}/g)];
  assert.deepEqual(names.map((m) => m[1]).sort(), ["joyCalm", "joyGlow", "joyPiece", "joyStar", "shineEdge", "shineGlow", "shineSweep", "shineTwinkle", "starFall"]);
  for (const [, name, body] of names) for (const [, prop] of body.matchAll(/[{;]\s*([\w-]+)\s*:/g)) assert.match(prop, /^(transform|opacity)$/, `${name}: ${prop}`);
});

test("Animations off (the footer's switch): every moving part holds still, the stars and the frame still there", () => {
  // The calm rules hang on <html data-motion="off"> (src/lib/motion.js), never on the device's Reduce Motion.
  const OFF = 'html[data-motion="off"] ';
  const isOff = (sels) => sels.every((s) => s.startsWith(OFF));
  const moving = ours.filter(([, sels, b]) => !isOff(sels) && /animation\s*:/.test(b)).flatMap(([, sels]) => sels).filter((s) => OURS.test(s));
  assert.ok(moving.length >= 8, moving.join(" "));
  const calm = all.filter(([m, sels]) => m === "" && isOff(sels)).map(([m, sels, b]) => [m, sels.map((s) => s.slice(OFF.length)), b]).filter(([, sels]) => sels.some((s) => OURS.test(s)));
  assert.ok(!all.some(([m, sels]) => /prefers-reduced-motion/.test(m) && sels.some((s) => OURS.test(s))), "the device's Reduce Motion stops none of it (Andy, 12-10)");
  // Still: its animation off (or the short fade), or it isn't shown, or what holds it isn't.
  const still = (sel) => calm.some(([, sels, b]) => sels.some((s) => (s === sel && (/animation:\s*(none|joyCalm)/.test(b) || /display:\s*none/.test(b)))
    || (/display:\s*none/.test(b) && sel.startsWith(`${s}::`)) || (s === ".star-fall" && /display:\s*none/.test(b) && sel.startsWith(".star-fall"))
    || (s === ".shine-star" && /animation:\s*none/.test(b) && /\.shine-star/.test(sel))));
  for (const sel of moving) assert.ok(still(sel), `${sel} still moves`);
  assert.equal(decl(calm.filter(([, sels]) => sels.includes(".shine-star")).map(([, , body]) => body).join(";"), "opacity"), "1", "the stars stay");
  assert.ok(!calm.some(([, sels, b]) => sels.includes(".shine") && /display:\s*none/.test(b)), "and the frame");
  assert.ok(!still(".no-such-part"), "control: a part nobody held still is caught");
});

test("the cart page on a tablet or a phone: the art across its place, its words and its × under it", () => {
  const at = (sel) => all.filter(([m, sels]) => m === "@media (max-width:1000px)" && sels.includes(sel)).map(([, , b]) => b).join(";");
  assert.equal(decl(at(".cart-page-art"), "grid-column"), "1 / -1");
  assert.equal(decl(at(".cart-page-item"), "grid-template-columns"), "minmax(0,1fr) auto");
});

// ── the parts ───────────────────────────────────────────────
test("the frame: the art once, whole, inside it; a gleam and stars that a screen reader never hears", async () => {
  const { default: Shine } = await shine();
  const d = draw(Shine, { stars: 4, className: "checkout-frame", children: { type: "img", props: { src: "a.jpg", alt: "Test Tide" } } });
  const [frame] = d.find(has("shine"));
  assert.deepEqual(classes(frame), ["shine", "checkout-frame"]);
  assert.deepEqual(imgs(frame, d).map((n) => n.props.alt), ["Test Tide"]);
  const stars = d.find(has("shine-star"));
  assert.deepEqual(stars.map((n) => classes(n).at(-1)), ["shine-star-1", "shine-star-2", "shine-star-3", "shine-star-4"]);
  assert.equal(d.find(has("shine-edge")).length, 1);
  for (const n of [...stars, ...d.find(has("shine-light")), ...d.find(has("shine-edge"))]) assert.equal(String(n.props["aria-hidden"]), "true");
  // Every star a frame can ask for has its place.
  for (let n = 1; n <= 8; n++) assert.ok(decl(of(`.shine-star-${n}`), "left"), `star ${n}`);
});

test("the stars fall over the whole page for six seconds, then are gone", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  globalThis.document = { body: "the page" };
  try {
    const onto = [];
    const StarFall = await component("src/components/StarFall.jsx", { react, "react-dom": { createPortal: (kids, to) => { onto.push(to); return kids; } }, "./Shine": await shine() });
    const d = draw(StarFall);
    assert.deepEqual(new Set(onto), new Set(["the page"]), "over the page, not inside the card");
    const [fall] = d.find(has("star-fall"));
    assert.equal(String(fall.props["aria-hidden"]), "true");
    assert.equal(d.find(has("star-fall-one")).length, 36);
    mock.timers.tick(5999);
    assert.equal(d.find(has("star-fall-one")).length, 36);
    mock.timers.tick(1);
    assert.equal(d.find(has("star-fall-one")).length, 0, "gone, so nothing is left over the page");
  } finally { mock.timers.reset(); delete globalThis.document; }
});

test("the moment it goes in the cart: the piece, 'is in your cart' said aloud, it flies to the cart at the top, gone in two seconds", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const at = { left: 330, width: 20, top: 40, height: 20 };
  globalThis.document = { querySelector: (sel) => (sel === ".topbar-cart" ? { getBoundingClientRect: () => at } : null) };
  globalThis.window = { innerWidth: 400, innerHeight: 800 };
  try {
    const CartJoy = await component("src/components/CartJoy.jsx", { react, "./Pic": { default: Pic }, "./Shine": await shine() });
    let over = 0;
    const d = draw(CartJoy, { item: PIECE, onDone: () => { over++; } });
    const [joy] = d.find(has("cart-joy"));
    assert.deepEqual(joy.props.style, { "--to-x": "140px", "--to-y": "-350px" }, "from the middle of the screen to the middle of the cart");
    assert.deepEqual(imgs(joy, d).map((n) => [n.props.src, n.props.alt]), [[PIECE.image, ""]], "its title is said in the words");
    const [words] = d.find((n) => n.props.role === "status");
    assert.equal(d.text(words), "Test Tide is in your cart");
    mock.timers.tick(1999); assert.equal(over, 0);
    mock.timers.tick(1); assert.equal(over, 1);
    // A page without the cart at the top, or one that hides it: it goes up and away.
    at.width = 0;
    assert.deepEqual(draw(CartJoy, { item: PIECE, onDone() {} }).find(has("cart-joy"))[0].props.style, { "--to-x": "0px", "--to-y": "-260px" });
    // No picture: the words still say it.
    const bare = draw(CartJoy, { item: { ...PIECE, image: null }, onDone() {} });
    assert.deepEqual([imgs(bare.tree, bare).length, bare.find((n) => n.props.role === "status").length], [0, 1]);
  } finally { mock.timers.reset(); delete globalThis.document; delete globalThis.window; }
});

test("it comes up only for a tap that adds the piece: never for one that is there already, nor for a cart that comes back", () => {
  const app = read("src/App.jsx");
  const add = app.match(/const addToCart = (\(item\) => \{[\s\S]*?\n {2}\});/)[1];
  const tap = (cart, item, was = null) => {
    const log = { cart, joy: was };
    new Function("cart", "setCart", "setJoy", `(${add})(arguments[3])`)(cart, (f) => { log.cart = f(log.cart); }, (f) => { log.joy = f(log.joy); }, item);
    return log;
  };
  const first = tap([], PIECE);
  assert.deepEqual([first.cart, first.joy], [[PIECE], { n: 1, item: PIECE }]);
  assert.deepEqual(tap([PIECE], OTHER, first.joy).joy, { n: 2, item: OTHER }, "a second piece: a moment of its own");
  assert.deepEqual([tap([PIECE], PIECE).cart, tap([PIECE], PIECE).joy], [[PIECE], null], "there already: nothing");
  assert.equal((app.match(/setJoy\(/g) || []).length, 2, "set by the tap, cleared when it is over, and nowhere else");
  assert.match(app, /\{joy && <CartJoy key=\{joy\.n\} item=\{joy\.item\} onDone=\{\(\) => setJoy\(null\)\} \/>\}/);
});

// ── the shop, the cart, the checkout, the thank-you ─────────
test("the shop: a piece in the cart shines on its card and in its window; one that isn't, or was sold meanwhile, doesn't", async () => {
  const Stub = () => null;
  const given = { "./Pic": { default: Pic }, "../components/Pic": { default: Pic }, "../components/ArtworkModal": { default: Stub }, "../components/PriceInquiryModal": { default: Stub },
    "../components/ShopButton": { default: Stub }, "../components/Pagination": { default: Stub }, "../components/Shine": await shine(), "../lib/a11y": await part("src/lib/a11y.js"), "../components/EmptyShelf": { default: Stub }, "../components/FrontRoom": { default: Stub }, react };
  const items = [PIECE, OTHER, GONE].map((i) => ({ ...i, isNew: true, salePrice: i.price - 10 }));
  globalThis.window = { scrollTo() {} };
  try {
    for (const page of ["CatalogPage", "NewCollectionsPage", "SpecialsPage"]) {
      const Page = await component(`src/pages/${page}.jsx`, given);
      const d = draw(Page, { data: { items, settings: {}, categories: ["Ocean"] }, cart: [PIECE, GONE], addToCart() {}, onCheckout() {} });
      const cards = d.find(has("card")).map((n) => [imgs(n, d)[0].props.alt, classes(n).includes("is-mine"), d.find(has("shine-edge"), n).length, d.find(has("shine-star"), n).length]).sort((a, b) => a[0].localeCompare(b[0]));
      assert.deepEqual(cards, [["Test Shell", false, 0, 0], ["Test Sold", false, 0, 0], ["Test Tide", true, 1, 5]], page);
    }
  } finally { delete globalThis.window; }
  const Window = await component("src/components/ArtworkModal.jsx", { react, "./Pic": { default: Pic }, "./KlarnaLine": { default: Stub }, "../lib/klarnaLine": { priceCents: () => 0 }, "./Shine": await shine(), "../lib/a11y": await part("src/lib/a11y.js"), "./FirstLook": { default: Stub }, "./RequestYours": { default: Stub } });
  const lit = (props) => { const d = draw(Window, { item: PIECE, onClose() {}, onBuy() {}, onCheckout() {}, ...props }); return [d.find(has("modal"))[0] && classes(d.find(has("modal"))[0]).includes("is-mine"), d.find(has("shine-star")).length, d.find(has("shine-edge")).length]; }; // its own frame stands still: no second one
  assert.deepEqual(lit({ inCart: true }), [true, 8, 0]);
  assert.deepEqual(lit({ inCart: false }), [false, 0, 0]);
  assert.deepEqual(lit({ inCart: true, sold: true }), [false, 0, 0]);
});

test("the cart's drawer and the cart: every piece big in its frame, its picture still opens it; one with no picture has no empty frame", async () => {
  const bare = { ...OTHER, id: "p4", title: "No picture yet", image: null };
  const Drawer = await component("src/components/FloatingCart.jsx", { react, "./Pic": { default: Pic }, "./Shine": await shine(), "../utils/hover": { mouseHover: () => ({}) }, "../lib/a11y": await part("src/lib/a11y.js") });
  const seen = [];
  const d = draw(Drawer, { cart: [PIECE, bare], removeFromCart() {}, cartOpen: true, setCartOpen() {}, onView: (i) => seen.push(i.id), onViewCart() {} });
  const frames = d.find(has("shine"));
  assert.deepEqual(frames.map((n) => imgs(n, d).map((i) => i.props.alt)), [["Test Tide"]]);
  imgs(frames[0], d)[0].props.onClick();
  assert.deepEqual(seen, ["p1"]);
  assert.match(read("src/pages/CartPage.jsx"), /<div className="cart-page-art">\{item\.image && <Shine><Pic src=\{item\.image\} w=\{640\} alt=\{item\.title\} onClick=\{\(\) => setSelected\(item\)\} \/><\/Shine>\}<\/div>/);
});

test("the checkout: every piece on the wall in its frame, and after Zelle, Venmo or Cash App their art, not a painter's palette", () => {
  const src = read("src/components/CheckoutModal.jsx");
  assert.match(src, /\{i\.image && <Shine className="checkout-frame" stars=\{8\}><Pic src=\{i\.image\} w=\{1080\} alt=\{i\.title\} className="checkout-piece-pic" \/><\/Shine>\}/);
  const done = src.slice(src.indexOf("if (done) return ("), src.indexOf("const wall ="));
  assert.ok(done.length > 400 && done.length < 4000, `the thank-you is read (${done.length})`);
  assert.match(done, /<OwnArt pieces=\{items\.map\(i => \(\{ title: i\.title, image: i\.image \}\)\)\} \/>/);
  assert.doesNotMatch(done, /🎨/);
});

test("the pieces that are theirs: each whole in its frame with its title and price; no picture, no frame; no price, none said", async () => {
  const OwnArt = await component("src/components/OwnArt.jsx", { react, "./Pic": { default: Pic }, "./Shine": await shine() });
  const d = draw(OwnArt, { pieces: [{ title: "Test Tide", image: PIECE.image, price: 1950 }, { title: "Test Shell", image: null, price: 0 }, { title: "Test Sand", image: OTHER.image }] });
  assert.deepEqual(d.find((n) => n.type === "li").map((n) => [imgs(n, d).map((i) => [i.props.alt, i.props.w]), d.find(has("shine"), n).length, d.text(n).replace("$ ", "$")]),
    [[[["Test Tide", 1080]], 1, "Test Tide $1,950"], [[], 0, "Test Shell $0"], [[["Test Sand", 1080]], 1, "Test Sand"]]);
  assert.deepEqual(classes(d.find((n) => n.type === "ul")[0]), ["pay-art-list", "own-art", "is-many"]);
  assert.ok(!classes(draw(OwnArt, { pieces: [{ title: "x" }] }).find((n) => n.type === "ul")[0]).includes("is-many"), "one piece: as big as it gets");
});

test("while paying, the pieces are as they were; paid, they are theirs and the stars fall; a bank payment still clearing: theirs, no stars yet", async () => {
  const Own = ({ pieces }) => ({ type: "own", props: { pieces } });
  const PayArt = await component("src/components/PayArt.jsx", { react, "./Pic": { default: Pic }, "./OwnArt": { default: Own }, "../lib/invoiceView": invoiceView });
  const lines = [{ title: "Test Tide", amount: 950 }, { title: "Not in the shop", amount: 50 }];
  const paying = draw(PayArt, { lines, total: 1000, artworks: [PIECE] });
  assert.deepEqual([paying.find((n) => n.type === "own").length, paying.find((n) => n.type === "img").length], [0, 1]);
  const own = draw(PayArt, { lines, total: 1000, artworks: [PIECE], own: true });
  assert.deepEqual(own.find((n) => n.type === "own")[0].props.pieces, [{ title: "Test Tide", image: PIECE.image, price: 950 }, { title: "Not in the shop", image: undefined, price: 50 }]);
  assert.equal(own.find((n) => n.type === "img").length, 0, "shown once, not twice");

  const Thanks = await component("src/components/PaidThanks.jsx", { react, "./PayArt": { default: (p) => ({ type: "payart", props: p }) }, "./StarFall": { default: () => ({ type: "fall", props: {} }) }, "../lib/invoiceView": invoiceView });
  for (const [view, falls] of [[{}, 1], [{ method: "klarna" }, 1], [{ method: "bank" }, 1], [{ processing: true }, 0], [{ processing: true, method: "bank" }, 0]]) {
    const d = draw(Thanks, { view: { ref: "FA-1752", name: "Ana", lines, total: 1000, ...view }, artworks: [PIECE], action: null });
    assert.deepEqual([d.find((n) => n.type === "fall").length, d.find((n) => n.type === "payart")[0].props.own], [falls, true], JSON.stringify(view));
  }
});

// ── the emails ──────────────────────────────────────────────
const ART = [{ id: 11, title: "Test Tide", image: "https://img.example.test/tide.jpg" }, { id: 12, title: "Test Shell", image: "https://img.example.test/shell.jpg" }];
const db = { from: () => { const f = []; const b = { select: () => b, eq: (k, v) => { f.push([k, v]); return b; }, limit: () => b, then: (ok, no) => Promise.resolve({ data: ART.filter((a) => f.every(([k, v]) => String(a[k]) === String(v))), error: null }).then(ok, no) }; return b; } };
const ORDER = { id: 5, client_name: "Ana Test", client_email: "ana@example.com", item_title: "Test Tide", amount: 950, created_at: "2026-11-24T20:18:00.000Z", status: "pending", paid_method: "card" };
const view = (titles) => ({ ref: "FA-1752", name: "Ana", method: "card", total: 950, lines: titles.map((title) => ({ title, amount: 950 })) });
const status = (s) => { const m = AE.statusEmailFor({ status: s, order: ORDER, name: "Ana", sender: "shop@fonkiart.com" }); return T.adminFrame(m.heading, m.content, { big: ["Test Tide"] }); };

test("the buyer's emails: the frame around each piece, white inside it, a plain gold one for Outlook, the stars above and below, nothing laid on the art", async () => {
  for (const titles of [["Test Tide"], ["Test Tide", "Test Shell"]]) {
    const html = await withArt(db, CE.cartReceived(view(titles)));
    const n = titles.length;
    assert.equal((html.match(/background:#b8923f;background-image:linear-gradient\(115deg,#b8923f,/g) || []).length, n, "gold first, for a mail app that draws no gradient");
    assert.equal((html.match(/<div style="padding:(12|8)px;background:#ffffff;"><a href="https:\/\/fonkiart\.com\/\?artwork=\d+"[^>]*><img src="[^"]+_vercel\/image[^"]*"[^>]*height:auto;border:0;margin:0 auto;"><\/a><\/div><\/div>/g) || []).length, n, "each in its own white mat, whole, a link to the piece");
    assert.equal((html.match(/<!--\[if mso\]><table role="presentation" cellpadding="10" cellspacing="0" align="center" style="border:5px solid #b8923f;"><tr><td><!\[endif\]-->/g) || []).length, n, "Outlook");
    assert.equal((html.match(/<!--\[if mso\]>/g) || []).length, (html.match(/<!\[endif\]-->/g) || []).length, "every one closed");
    const stars = [...html.matchAll(/<img src="https:\/\/fonkiart\.com\/email-stars\.gif" alt=""[^>]*>/g)].map((m) => m.index);
    const art = html.indexOf("_vercel/image");
    assert.ok(stars.length === 2 && stars[0] < art && stars[1] > html.lastIndexOf("_vercel/image") && stars[1] < html.indexOf("<h1"), "above the art, and under it before the message");
    assert.doesNotMatch(html, /<style|<script|position:absolute|object-fit/, "nothing a mail app would strip, and nothing over the art");
  }
  // No piece of theirs can be found: no empty frame and no ribbon.
  const none = await withArt(db, CE.cartReceived(view(["Not in the shop"])));
  assert.doesNotMatch(none, /email-stars|linear-gradient|<!--ART/);
});

test("paid, in the email: the paid page's own words, in the buyer's receipt and in Admin's Paid email, and in no email before it", () => {
  const { title } = invoiceView.paidCongrats("paid");
  const says = (html) => html.replaceAll("<br>", " ").includes(`>${title}</p>`);
  for (const [name, html] of [["cart", CE.cartReceived(view(["Test Tide"]))], ["invoice", T.paymentReceived({ order: ORDER, invNum: "FA-1" })], ["Admin: paid", status("paid")]]) assert.ok(says(html), name);
  const buyer = T.orderBuyer({ firstName: "Ana", orderRef: "FA-1", items: [{ title: "Test Tide", amount: 950 }], total: 950, applied: "", addr: "", sender: "shop@fonkiart.com" });
  for (const [name, html] of [["order received", buyer], ["bank failed", CE.bankFailed(view(["Test Tide"]))], ["Admin: confirmed", status("confirmed")], ["Admin: shipped", status("shipped")],
    ["shop: paid", CE.cartPaidShop({ ...view(["Test Tide"]), who: "Ana", email: "ana@example.com" })]]) assert.ok(!says(html) && !/made it yours/.test(html), name);
});

test("the ribbon of stars is in the shop's own files: a small moving GIF, twice as sharp as it is shown", () => {
  const file = new URL("public/email-stars.gif", root);
  assert.ok(existsSync(file));
  const gif = readFileSync(file);
  assert.equal(gif.subarray(0, 6).toString("latin1"), "GIF89a");
  assert.deepEqual([gif.readUInt16LE(6), gif.readUInt16LE(8)], [1072, 84]);
  assert.ok(gif.includes("NETSCAPE2.0"), "it goes on moving");
  assert.ok(gif.length < 60000, `${gif.length} bytes`);
});
