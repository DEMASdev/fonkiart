// The shop for a shopper who uses a screen reader, or only a keyboard (2026-12-02 check, WCAG 2.2 AA):
// every window says what it is, takes the keyboard as it opens, keeps it inside (Tab goes round),
// closes with Escape and gives the keyboard back to what opened it; every button and field says what
// it is; an error is said aloud; the menu closes with Escape and is off the keyboard while shut; the
// page has a way past the menu ("Skip to content") and its main part; a piece taken out of the cart is
// said aloud. Nothing here changes how the shop looks. Screens drawn from the live files with fake
// pieces and a fake page (no browser); the rest read from the source.
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { React, component, draw, part, read } from "./parts/screen.js";

const a11y = () => part("src/lib/a11y.js");
const PIECE = { id: "p1", title: "Test Tide", category: "Ocean", image: "https://img.example.test/tide.jpg", price: 950 };
const OTHER = { id: "p2", title: "Test Shell", category: "Ocean", image: "https://img.example.test/shell.jpg", price: 300 };
const MANY = { ...PIECE, images: ["https://img.example.test/1.jpg", "https://img.example.test/2.jpg", "https://img.example.test/3.jpg"] };
const Stub = () => null;
const Pic = ({ src, alt, className, onClick, ...rest }) => ({ type: "img", props: { src, alt, className, onClick, ...rest } });
const Field = (props) => ({ type: "input", props }); // PasswordInput: its box
const react = { ...React, useEffectEvent: (fn) => { const ref = React.useRef(fn); ref.current = fn; return (...a) => ref.current(...a); } };
const once = { useOnce: () => (fn) => fn() };
const store = { storeCall: async () => ({}) };

// ── what a screen reader is given ───────────────────────────
// A field's name: its own words, words it points to, or a <label> for it.
const fieldName = (d, n) => n.props["aria-label"]
  || (n.props["aria-labelledby"] && d.text(d.find((x) => x.props.id === n.props["aria-labelledby"])[0] || { type: "#", props: {}, children: [] }))
  || (n.props.id && d.find((x) => x.type === "label" && x.props.htmlFor === n.props.id).map((x) => d.text(x))[0])
  || "";
// A button's name: its own words, or its words on the screen if they are words (a lone ✕ is not).
const buttonName = (d, n) => n.props["aria-label"] || (/[\p{L}\p{N}]/u.test(d.text(n)) ? d.text(n) : "");
// A window: role, modal, focusable box, and a name that is there.
function windowsOf(d) {
  return d.find((n) => n.props.role === "dialog").map((n) => ({
    modal: n.props["aria-modal"], tabIndex: n.props.tabIndex,
    name: n.props["aria-label"] || d.text(d.find((x) => x.props.id && x.props.id === n.props["aria-labelledby"])[0] || { type: "#", props: {}, children: [] }),
  }));
}
function unnamed(d) {
  const fields = d.find((n) => ["input", "textarea", "select"].includes(n.type) && n.props.type !== "hidden").filter((n) => !fieldName(d, n));
  const buttons = d.find((n) => n.type === "button").filter((n) => !buttonName(d, n));
  return [...fields.map((n) => `${n.type} ${n.props.placeholder || ""}`), ...buttons.map((n) => `button "${d.text(n)}"`)];
}

// ── the keyboard inside a window (src/lib/a11y.js) ──────────
// A fake page: where the keyboard is, and the keys pressed.
function fakePage() {
  const heard = [];
  const page = {
    body: { name: "body", isConnected: true, focus() {} },
    addEventListener: (type, fn) => heard.push([type, fn]),
    removeEventListener: (type, fn) => { const at = heard.findIndex(([t, f]) => t === type && f === fn); if (at >= 0) heard.splice(at, 1); },
    press(key, shiftKey = false) {
      const e = { key, shiftKey, prevented: false, stopped: false, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; } };
      for (const [type, fn] of [...heard]) if (type === "keydown") fn(e);
      return e;
    },
    heard,
  };
  page.activeElement = page.body;
  return page;
}
// An element on it: focusable, inside a box or not.
function thing(page, name, inside = []) {
  const n = {
    name, isConnected: true, tabIndex: 0,
    focus() { page.activeElement = n; },
    contains: (x) => x === n || inside.some((c) => c === x || c.contains(x)),
    querySelectorAll: () => inside,
    checkVisibility: () => true,
  };
  return n;
}

test("a window, by the keyboard: Escape closes it; Tab on its last button goes round to the first, Shift+Tab on the first to the last, and from outside it back in", async () => {
  const { dialogKey } = await a11y();
  const page = fakePage();
  const first = thing(page, "first"), last = thing(page, "last"), outside = thing(page, "outside");
  const box = thing(page, "box", [first, last]);
  const key = (k, shift = false) => ({ key: k, shiftKey: shift, prevented: false, preventDefault() { this.prevented = true; } });
  assert.equal(dialogKey(key("Escape"), box, [first, last], first), "close");
  let e = key("Tab");
  assert.deepEqual([dialogKey(e, box, [first, last], last), e.prevented, page.activeElement.name], ["held", true, "first"], "round to the first");
  e = key("Tab", true);
  assert.deepEqual([dialogKey(e, box, [first, last], first), e.prevented, page.activeElement.name], ["held", true, "last"], "round to the last");
  e = key("Tab");
  assert.deepEqual([dialogKey(e, box, [first, last], outside), page.activeElement.name], ["held", "first"], "from outside: back in");
  e = key("Tab", true);
  assert.deepEqual([dialogKey(e, box, [first, last], box), page.activeElement.name], ["held", "last"], "Shift+Tab from the window itself: its last");
  e = key("Tab");
  assert.deepEqual([dialogKey(e, box, [first, last], first), e.prevented], [null, false], "in the middle: the browser's own Tab");
  assert.equal(dialogKey(key("a"), box, [first, last], first), null);
  const empty = thing(page, "empty", []);
  e = key("Tab");
  assert.deepEqual([dialogKey(e, empty, [], empty), e.prevented, page.activeElement.name], ["held", true, "empty"], "nothing to land on: it stays on the window");
});

test("a window opens with the keyboard in it, Escape closes it, and closed, the keyboard goes back to what opened it", async () => {
  const { useDialog } = await a11y();
  const page = fakePage();
  globalThis.document = page;
  try {
    const opener = thing(page, "Shop button");
    const button = thing(page, "Close");
    const box = thing(page, "window", [button]);
    opener.focus();
    let closed = 0;
    // The window's box, as React would attach it (ref={...}).
    function Win({ onClose, attach }) { attach(useDialog(onClose)); return null; }
    const at = (el) => (ref) => { ref.current = el; };
    const d = draw(Win, { onClose: () => { closed++; }, attach: at(box) });
    assert.equal(page.activeElement.name, "window", "the keyboard moved into it");
    button.focus();
    const e = page.press("Escape");
    assert.deepEqual([closed, e.prevented, e.stopped], [1, true, true], "Escape: closed, and nothing under it hears it");
    d.close();
    assert.equal(page.activeElement.name, "Shop button", "back where it was");
    assert.equal(page.heard.length, 0, "no key listener left behind");
    page.press("Escape");
    assert.equal(closed, 1, "closed: Escape does nothing more");

    // The shopper went somewhere else since (a tap on the page): left there.
    opener.focus();
    const d2 = draw(Win, { onClose() {}, attach: at(box) });
    const elsewhere = thing(page, "elsewhere");
    elsewhere.focus();
    d2.close();
    assert.equal(page.activeElement.name, "elsewhere");
  } finally { delete globalThis.document; }
});

test("a window over a window: only the top one hears Escape; closed, the keyboard goes back into the one under it, or, if what opened it is gone, to what opened that one", async () => {
  const { useDialog } = await a11y();
  const page = fakePage();
  globalThis.document = page;
  try {
    const opener = thing(page, "card");
    const inA = thing(page, "Request Pricing");
    const A = thing(page, "piece window", [inA]);
    const B = thing(page, "pricing window", [thing(page, "Send")]);
    function Win({ onClose, attach }) { attach(useDialog(onClose)); return null; }
    const at = (el) => (ref) => { ref.current = el; };
    const shut = [];
    opener.focus();
    const a = draw(Win, { onClose: () => shut.push("A"), attach: at(A) });
    inA.focus();
    const b = draw(Win, { onClose: () => shut.push("B"), attach: at(B) });
    assert.equal(page.activeElement.name, "pricing window");
    page.press("Escape");
    assert.deepEqual(shut, ["B"], "the top one only");
    b.close();
    assert.equal(page.activeElement.name, "Request Pricing", "back inside the piece's window");
    page.press("Escape");
    assert.deepEqual(shut, ["B", "A"], "now the piece's window hears it");

    // The piece's window closes as the pricing one opens (Request Pricing on a piece with no price).
    inA.focus();
    const b2 = draw(Win, { onClose() {}, attach: at(B) });
    a.close();
    inA.isConnected = false;
    b2.close();
    assert.equal(page.activeElement.name, "card", "what opened the piece's window");
  } finally { delete globalThis.document; }
});

test("a picture (or a title) that opens a piece: reached with Tab, opened with Enter or Space", async () => {
  const { keyPress } = await a11y();
  let opened = 0;
  const p = keyPress(() => { opened++; });
  assert.deepEqual([p.role, p.tabIndex], ["button", 0]);
  for (const key of ["Enter", " "]) { let prevented = false; p.onKeyDown({ key, preventDefault() { prevented = true; } }); assert.equal(prevented, true, key); }
  p.onKeyDown({ key: "a", preventDefault() { throw new Error("not this key"); } });
  assert.equal(opened, 2);
});

test("a piece taken out of the cart is said aloud: which one, and what is left", async () => {
  const { cartNews, say, NEWS_ID } = await a11y();
  const THIRD = { ...PIECE, id: "p3", title: "Test Wave" };
  assert.equal(cartNews([PIECE, OTHER, THIRD], ["p1"]), "Test Tide was taken out of your cart. 2 pieces left in your cart.");
  assert.equal(cartNews([PIECE, OTHER], ["p2"]), "Test Shell was taken out of your cart. 1 piece left in your cart.");
  assert.equal(cartNews([PIECE], ["p1"]), "Test Tide was taken out of your cart. Your cart is empty.");
  assert.equal(cartNews([PIECE, OTHER], ["p1", "p2"]), "2 pieces were taken out of your cart. Your cart is empty.", "Clear Cart");
  mock.timers.enable({ apis: ["setTimeout"] });
  const spot = { textContent: "Test Tide was taken out of your cart. Your cart is empty." };
  globalThis.document = { getElementById: (id) => (id === NEWS_ID ? spot : null) };
  try {
    say("Test Tide was taken out of your cart. Your cart is empty.");
    assert.equal(spot.textContent, "", "emptied first, so the same words are said again");
    mock.timers.tick(60);
    assert.equal(spot.textContent, "Test Tide was taken out of your cart. Your cart is empty.");
  } finally { mock.timers.reset(); delete globalThis.document; }
  const app = read("src/App.jsx");
  assert.match(app, /<p id=\{NEWS_ID\} className="sr-only" role="status" aria-live="polite" aria-atomic="true" \/>/, "the shop's one place for it, there from the start");
});

// ── the windows, drawn ──────────────────────────────────────
const WINDOWS = [
  ["the welcome pop-up", "src/components/WelcomeModal.jsx", { "../lib/store": store, "../lib/cartMemory": { remember() {} }, "./Pic": { default: Pic }, "./SignInLine": { default: Stub } },
    { onClose() {}, artworks: [PIECE] }, "Your Welcome Gift", ["Get My Coupon →", "Please enter a valid email."]],
  ["Request Access (Collectors)", "src/components/AuthModal.jsx", { "../lib/useOnce": once, "../lib/supabase": { supabase: {} }, "../lib/store": store, "./Pic": { default: Pic } },
    { onClose() {}, user: null }, "Exclusive Collectors Login Form", ["Send Request →", "Enter a valid email."]],
  ["Track My Order", "src/components/TrackOrderModal.jsx", { "../lib/store": store, "../lib/useOnce": once },
    { onClose() {} }, "Track My Order", ["Send", "Enter a valid email."]],
  ["a new password", "src/components/NewPasswordModal.jsx", { "./PasswordInput": { default: Field }, "./PasswordRules": { default: Stub }, "../lib/pwRules": { pwRulesMet: () => false }, "../lib/useOnce": once },
    { onClose() {}, onSubmit() {}, onDone() {}, title: "New Password", subtitle: "", submitLabel: "Save" }, "New Password", ["Save", "That password does not meet all the requirements yet."]],
  ["My Account (sign in)", "src/components/BuyerAuthModal.jsx", { "../lib/supabase": { supabase: { auth: {} } }, "../lib/adminAuth": { adminLogin() {}, requestAdminReset() {} }, "../lib/store": store,
    "./PasswordInput": { default: Field }, "./PasswordRules": { default: Stub }, "../lib/pwRules": { pwRulesMet: () => true }, "../lib/useOnce": once },
    { onClose() {}, onAdminLogin() {}, onClientLogin() {} }, "My Account", ["Sign In →", "Enter your email and password."]],
  ["Request Pricing", "src/components/PriceInquiryModal.jsx", { "../lib/store": store, "./Pic": { default: Pic } },
    { onClose() {}, item: PIECE }, "Request Pricing", null],
  ["Request yours (a sold piece)", "src/components/PriceInquiryModal.jsx", { "../lib/store": store, "./Pic": { default: Pic } },
    { onClose() {}, item: PIECE, version: true }, "Request yours", null],
  ["the 5-minute box", "src/components/CartEmailBox.jsx", { "../lib/store": store, "../lib/cartMemory": { remember() {}, toldEmail() {} }, "./Pic": { default: Pic }, "./SignInLine": { default: Stub } },
    { onClose() {}, cart: [PIECE], percent: 15, saving: false }, "Leave your email and get 15% off these pieces", null],
  ["a piece's window", "src/components/ArtworkModal.jsx", { "./Pic": { default: Pic }, "./KlarnaLine": { default: Stub }, "../lib/klarnaLine": { priceCents: () => 0 }, "./Shine": { Stars: Stub }, "./FirstLook": { default: Stub }, "./RequestYours": { default: Stub } },
    { onClose() {}, onBuy() {}, item: MANY }, "Test Tide", null],
  ["the cart's drawer", "src/components/FloatingCart.jsx", { "./Pic": { default: Pic }, "./Shine": { default: ({ children }) => children }, "../utils/hover": { mouseHover: () => ({}) } },
    { cart: [PIECE, OTHER], removeFromCart() {}, cartOpen: true, setCartOpen() {}, onView() {}, onViewCart() {} }, "Your Cart (2)", null],
];
for (const [what, file, given, props, name, error] of WINDOWS) {
  test(`${what}: a window a screen reader names ("${name}"), that takes the keyboard; every button and field in it says what it is${error ? "; its error is said aloud" : ""}`, async () => {
    const Win = await component(file, { react, "../lib/a11y": await a11y(), ...given });
    const d = draw(Win, props);
    assert.deepEqual(windowsOf(d), [{ modal: "true", tabIndex: -1, name }]);
    assert.deepEqual(unnamed(d), [], "nothing without a name");
    if (error) {
      const [button, words] = error;
      d.press(button);
      assert.deepEqual(d.alerts(), [words], "said aloud (role=alert), not only in red");
    }
    d.close();
  });
}

test("a piece's window: its pictures are named (Picture 2 of 3), its ✕ is 'Close', and the big picture opens larger by the keyboard too, in a window of its own", async () => {
  const Win = await component("src/components/ArtworkModal.jsx", { react, "../lib/a11y": await a11y(), "./Pic": { default: Pic }, "./KlarnaLine": { default: Stub }, "../lib/klarnaLine": { priceCents: () => 0 }, "./Shine": { Stars: Stub }, "./FirstLook": { default: Stub }, "./RequestYours": { default: Stub } });
  const d = draw(Win, { item: { ...MANY, salePrice: 800 }, onClose() {}, onBuy() {} });
  assert.deepEqual(d.find((n) => n.type === "button" && String(n.props.className).startsWith("modal-thumb")).map((n) => [n.props["aria-label"], n.props["aria-current"]]),
    [["Picture 1 of 3", "true"], ["Picture 2 of 3", undefined], ["Picture 3 of 3", undefined]]);
  assert.equal(d.find((n) => n.props.className === "modal-close")[0].props["aria-label"], "Close");
  assert.deepEqual(d.find((n) => n.props.className === "sr-only").map((n) => d.text(n)), ["Was"], "the struck-out price is said as the old price");
  const [big] = d.find((n) => n.type === "img" && n.props.className === "modal-img");
  assert.deepEqual([big.props.role, big.props.tabIndex, big.props.alt], ["button", 0, "Test Tide"]);
  big.props.onKeyDown({ key: "Enter", preventDefault() {} });
  assert.deepEqual(windowsOf(d).map((w) => w.name), ["Test Tide", "Test Tide, larger"]);
  assert.deepEqual(unnamed(d), []);
  d.close();
});

test("the cart's drawer: a piece taken out is said aloud, and the keyboard stays in the drawer", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const spot = { textContent: "" };
  globalThis.document = { getElementById: () => spot };
  try {
    const Drawer = await component("src/components/FloatingCart.jsx", { react, "../lib/a11y": await a11y(), "./Pic": { default: Pic }, "./Shine": { default: ({ children }) => children }, "../utils/hover": { mouseHover: () => ({}) } });
    const out = [];
    const d = draw(Drawer, { cart: [PIECE, OTHER], removeFromCart: (id) => out.push(id), cartOpen: true, setCartOpen() {}, onView() {}, onViewCart() {} });
    const remove = d.find((n) => n.type === "button" && n.props["aria-label"] === "Remove Test Shell from your cart");
    assert.equal(remove.length, 1);
    remove[0].props.onClick();
    mock.timers.tick(60);
    assert.deepEqual([out, spot.textContent], [["p2"], "Test Shell was taken out of your cart. 1 piece left in your cart."]);
    d.press("Clear Cart");
    mock.timers.tick(60);
    assert.deepEqual([out, spot.textContent], [["p2", "p1", "p2"], "2 pieces were taken out of your cart. Your cart is empty."]);
    const [title] = d.find((n) => n.props.className === "cart-drawer-title");
    assert.deepEqual([title.props.role, title.props.tabIndex], ["button", 0], "a piece in it opens by the keyboard too");
    d.close();
  } finally { mock.timers.reset(); delete globalThis.document; }
});

test("the shop's page: a heading, a named search and sort, tabs that say which is on, and every piece opens by the keyboard", async () => {
  const seen = [];
  const Page = await component("src/pages/CatalogPage.jsx", { react, "../lib/a11y": await a11y(), "../components/Pic": { default: Pic }, "../components/Shine": { Stars: Stub },
    "../components/ArtworkModal": { default: ({ item }) => { seen.push(item.title); return null; } }, "../components/PriceInquiryModal": { default: Stub },
    "../components/ShopButton": { default: Stub }, "../components/Pagination": { default: Stub }, "../components/EmptyShelf": { default: Stub }, "../components/FrontRoom": { default: Stub } });
  globalThis.window = { scrollTo() {} };
  try {
    const d = draw(Page, { data: { items: [PIECE, OTHER], settings: {}, categories: ["Ocean"] }, cart: [], addToCart() {}, onCheckout() {} });
    assert.deepEqual(d.find((n) => n.type === "h1").map((n) => d.text(n)), ["Original Art"]);
    assert.deepEqual(unnamed(d), [], "search and sort named");
    assert.deepEqual(d.find((n) => String(n.props.className).startsWith("cat-tab")).map((n) => [d.text(n), n.props["aria-pressed"]]), [["All", true], ["Ocean", false]]);
    const pics = d.find((n) => n.type === "img");
    assert.deepEqual(pics.map((n) => [n.props.alt, n.props.role, n.props.tabIndex, n.props["aria-label"]]), [["Test Tide", "button", 0, "View Test Tide"], ["Test Shell", "button", 0, "View Test Shell"]]);
    pics[1].props.onKeyDown({ key: "Enter", preventDefault() {} });
    assert.deepEqual(seen, ["Test Shell"]);
  } finally { delete globalThis.window; }
});

test("the shop's button says which piece: 'Shop Test Tide', 'Inquire about …'; once in the cart it says 'Checkout →' as shown", async () => {
  const ShopButton = await component("src/components/ShopButton.jsx", { react, "./FirstLook": { FirstLookLink: () => null }, "./RequestYours": { default: () => null } });
  const name = (item, inCart) => draw(ShopButton, { item, inCart, onAdd() {}, onAsk() {}, onCheckout() {} }).find((n) => n.type === "button")[0].props["aria-label"];
  assert.equal(name(PIECE, false), "Shop Test Tide");
  assert.equal(name({ ...PIECE, price: null }, false), "Inquire about Test Tide");
  assert.equal(name(PIECE, true), undefined);
});

// ── the rest, read from the source ──────────────────────────
const labelsOk = (file) => {
  const src = read(file);
  const bare = src.match(/<label(?![^>]*htmlFor)[^>]*>/g) || [];
  const fors = [...src.matchAll(/<label[^>]*htmlFor="([^"]+)"/g)].map((m) => m[1]);
  return { bare, missing: fors.filter((id) => !new RegExp(`\\bid="${id}"`).test(src)) };
};
test("every form a shopper fills in: each label belongs to its field (Checkout, Request Pricing, Contact, My Account, a new password)", () => {
  assert.deepEqual(labelsOk("src/admin/SettingsForm.jsx").bare.length > 0, true, "control: the scan sees a label with no field of its own");
  for (const file of ["src/components/CheckoutModal.jsx", "src/components/PriceInquiryModal.jsx", "src/pages/ContactPage.jsx", "src/components/BuyerAuthModal.jsx", "src/components/NewPasswordModal.jsx"]) {
    assert.deepEqual(labelsOk(file), { bare: [], missing: [] }, file);
  }
  assert.match(read("src/components/CheckoutModal.jsx"), /<p className="checkout-coupon-label">Coupon Code[\s\S]{0,400}<input className="checkout-coupon-input" aria-label="Coupon code \(optional\)"/, "the coupon code too");
});

test("the checkout: every error in red is said aloud (the coupon's too), and as a pop-up it is a window like the others", () => {
  const src = read("src/components/CheckoutModal.jsx");
  const red = src.match(/<(?:p|span)\b[^>]*color:"#c0392b"[^>]*>/g) || [];
  assert.ok(red.length >= 9, `the red words are found (${red.length})`);
  assert.deepEqual(red.filter((t) => !t.includes('role="alert"')), [], "none only in red");
  assert.match(src, /const box = useRef\(null\);\n\s*useDialog\(onClose, !fullPage, box\);/);
  assert.equal((src.match(/\{\.\.\.asWindow\}/g) || []).length, 3, "the steps, the thank-you, the paid thank-you");
  assert.match(src, /focusHeading\(box\.current, "\.checkout-q"\);/, "each step: the keyboard to its question");
  assert.match(src, /useEffect\(\(\) => \{ if \(done\) focusHeading\(box\.current\); \}, \[done\]\);/, "the thank-you: the keyboard to it");
});

test("the page: 'Skip to content' first, its main part, the menu button says open or shut and Escape closes the menu, the page it is on is marked, the cart button says how many", () => {
  const app = read("src/App.jsx");
  const layout = app.slice(app.indexOf('<div className="layout">'));
  assert.ok(layout.indexOf('className="skip-link"') > 0 && layout.indexOf('className="skip-link"') < layout.indexOf("<aside"), "Skip to content: the first thing Tab reaches");
  assert.match(layout, /<a href="#main" className="skip-link" onClick=\{\(e\) => \{ e\.preventDefault\(\); main\.current\?\.focus\(\); \}\}>Skip to content<\/a>/, "without a #main in the address (that is a page change here)");
  const main = layout.slice(layout.indexOf('<main id="main" ref={main} tabIndex={-1}>'), layout.indexOf("</main>"));
  for (const p of ["home", "catalog", "cart", "contact", "privacy", "unsubscribe"]) assert.match(main, new RegExp(`page === "${p}"`), `${p} is inside <main>`);
  assert.doesNotMatch(main, /<Footer|<MarqueeStrip|<aside/);
  assert.match(app, /className="hamburger" aria-label="Menu" aria-expanded=\{sidebarOpen\} aria-controls="site-menu"/);
  assert.match(app, /<aside id="site-menu" ref=\{menu\}/);
  assert.match(app, /if \(e\.key === "Escape"\) \{ menuBtn\.current\?\.focus\(\{ preventScroll: true \}\); setSidebarOpen\(false\); \}/);
  assert.match(app, /aria-current=\{page === id \? "page" : undefined\}/);
  assert.match(app, /aria-label=\{`Shopping Cart, \$\{cart\.length\} \$\{cart\.length === 1 \? "piece" : "pieces"\}`\} aria-expanded=\{cartOpen\}/);
  assert.match(app, /main\.current\?\.focus\(\{ preventScroll: true \}\);\n {2}\}, \[page\]\);/, "a new page: the keyboard to its start");
});

test("the menu, shut, is off the keyboard and off a screen reader (it only slid off the screen before), and shows as before when open or hovered", () => {
  const css = read("src/index.css").replace(/\/\*[\s\S]*?\*\//g, "");
  const rule = (sel) => css.match(new RegExp(`${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{([^}]*)\\}`))?.[1] || "";
  assert.match(rule(".sidebar"), /transform:translateX\(calc\(-1 \* var\(--sidebar-w\)\)\);\s*visibility:hidden;/);
  assert.match(rule(".sidebar"), /transition:transform \.3s ease, visibility 0s linear \.3s;/, "hidden only once it has slid away");
  assert.match(rule(".sidebar.open"), /transform:translateX\(0\);visibility:visible;transition-delay:0s;/);
  assert.match(rule(".layout:has(.hamburger:hover, .sidebar:hover) .sidebar"), /transform:translateX\(0\);visibility:visible;transition-delay:0s;/);
  assert.match(rule(".skip-link"), /transform:translateY\(-200%\);/, "Skip to content: off the screen until Tab reaches it");
  assert.match(rule(".skip-link:focus"), /transform:none;/);
  assert.match(rule(".sr-only"), /position:absolute;width:1px;height:1px;/);
});

test("the rest a screen reader hears: the moving strip once (not twice), the bottom bar and the pages of the shop named, and their marks", () => {
  assert.match(read("src/components/MarqueeStrip.jsx"), /aria-hidden=\{i >= msgs\.length \? "true" : undefined\}/);
  assert.match(read("src/components/MarqueeStrip.jsx"), /<span className="marquee-sep" aria-hidden="true"> ✦ <\/span>/);
  const bar = read("src/components/MobileBottomNav.jsx");
  assert.match(bar, /<nav className="mobile-bottom-nav" aria-label="Quick links">/);
  assert.match(bar, /aria-label=\{`Cart, \$\{cartCount\} \$\{cartCount === 1 \? "piece" : "pieces"\}`\}/);
  assert.match(read("src/components/Pagination.jsx"), /aria-label=\{`Page \$\{p\}`\} aria-current=\{page === p \? "page" : undefined\}/);
  for (const f of ["CatalogPage", "NewCollectionsPage", "SpecialsPage"]) assert.match(read(`src/pages/${f}.jsx`), /<div className="card-children" role="img" aria-label="Children Benefit">❤️<\/div>/, f);
  for (const f of ["NewCollectionsPage", "SpecialsPage", "SoldPage", "CartPage"]) assert.match(read(`src/pages/${f}.jsx`), /\{\.\.\.keyPress\(\(\) => setSelected\(item\)\)\}/, `${f}: a piece opens by the keyboard`);
  assert.match(read("src/pages/HomePage.jsx"), /onClick=\{\(\) => setPage\(c\.page\)\} \{\.\.\.keyPress\(\(\) => setPage\(c\.page\)\)\} className="quicklink-item"/, "the home page's four ways in");
});
