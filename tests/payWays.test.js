// The ways to pay, as rows (src/lib/payWays.js, src/components/PayRows.jsx, PayMarks.jsx), on the
// Cart's checkout and the invoice page. Andy, 2026-11-21: "also paying options look what strip
// offers .. klarma , Secure Link (https://link.com/) , bank transfer / ACH". The shop's own ways
// first (Zelle, Venmo, Cash App), then Stripe's, each only when the server can open it right now:
// its card-setup answer names them in `ways` ("card", "link", "klarna", "bank"). A server that names
// none (one from before `ways`) opens cards and Klarna, never a bank transfer. A row must never
// promise a way the server can't open. What the buyer sees and taps: tests/checkout-flow.test.js
// ("WAYS"); where it sits: tests/checkout-layout.test.js. Venmo and Cash App show at the Cart's
// checkout only with the shop's own name for each in Settings, and no name is ever made up for
// one ("NO MADE-UP NAME", below and in tests/checkout-flow.test.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { payRows, stripeRows, isStripe, serverWays, STRIPE_WAYS, WAYS_BEFORE } from "../src/lib/payWays.js";
import * as payWays from "../src/lib/payWays.js";
import { component, draw } from "./parts/screen.js";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const ids = (rows) => rows.map(r => r.id);
const labels = (rows) => rows.map(r => r.label);
const ALL = ["card", "link", "klarna", "bank"];

test("every way the server names gets a row, always in the same order, each with its own line", () => {
  assert.deepEqual(payRows({ ways: ALL }), [
    { id: "zelle", label: "Zelle", sub: "Instant · Free" },
    { id: "venmo", label: "Venmo", sub: "Instant · Free" },
    { id: "cashapp", label: "Cash App", sub: "Instant · Free" },
    { id: "card", label: "Card or Link", sub: "Stripe · Secure" },
    { id: "klarna", label: "Klarna", sub: "Pay over time" },
    { id: "bank", label: "Bank transfer (ACH)", sub: "Clears in about 4 business days" },
  ]);
  assert.deepEqual(ids(stripeRows(["bank", "klarna", "link", "card"])), ["card", "klarna", "bank"], "the server's order does not move the rows");
  for (const way of ["card", "klarna", "bank"]) assert.deepEqual(ids(stripeRows([way])), [way], `${way} alone: its row alone`);
  assert.deepEqual(ids(stripeRows([])), [], "the server opens none: no Stripe row");
  assert.deepEqual(ids(stripeRows(["link"])), [], "Link rides inside the card form: without cards, no row for it");
});

test("'Card or Link' only when the server names Link; otherwise just 'Card'", () => {
  assert.deepEqual(labels(stripeRows(["card", "link"])), ["Card or Link"]);
  assert.deepEqual(labels(stripeRows(["card"])), ["Card"]);
  assert.deepEqual(labels(stripeRows(["card", "klarna", "bank"])), ["Card", "Klarna", "Bank transfer (ACH)"]);
});

test("no bank row unless the server names a bank transfer; a server that names no ways: cards and Klarna, never a bank row", () => {
  for (const ways of [undefined, null, "bank", { bank: true }]) {
    assert.deepEqual(ids(stripeRows(ways)), ["card", "klarna"], `ways ${JSON.stringify(ways)}`);
    assert.deepEqual(labels(stripeRows(ways)), ["Card", "Klarna"]);
  }
  assert.deepEqual(WAYS_BEFORE, ["card", "klarna"]);
  assert.equal(ids(payRows()).includes("bank"), false);
  assert.equal(ids(stripeRows(["card", "klarna"])).includes("bank"), false);
  assert.ok(ids(stripeRows(["card", "klarna", "bank"])).includes("bank"), "control: named, it shows");
});

test("the invoice page offers only what the shop ticked on it; no card ticked: no Stripe row at all", () => {
  assert.deepEqual(ids(payRows({ zelle: false, venmo: false, ways: ALL })), ["cashapp", "card", "klarna", "bank"]);
  assert.deepEqual(ids(payRows({ card: false, ways: ALL })), ["zelle", "venmo", "cashapp"]);
  assert.deepEqual(ids(payRows({ zelle: false, venmo: false, cashApp: false, ways: ["card"] })), ["card"]);
});

test("the server's ways from its card-setup answer: a list of words, or null (an older server, or none reached)", () => {
  assert.deepEqual(serverWays({ card: true, form: true, why: null, ways: ["card", "klarna"] }), ["card", "klarna"]);
  assert.deepEqual(serverWays({ ways: ["card", 3, null, "bank"] }), ["card", "bank"], "only words");
  assert.deepEqual(serverWays({ ways: [] }), []);
  for (const answer of [{ card: true, form: true, why: null }, { ways: "bank" }, null, undefined, "card"]) assert.equal(serverWays(answer), null, JSON.stringify(answer));
});

test("which ways are paid in Stripe's form (the server is told which: way)", () => {
  assert.deepEqual(STRIPE_WAYS, ["card", "klarna", "bank"]);
  for (const way of STRIPE_WAYS) assert.equal(isStripe(way), true, way);
  for (const way of ["zelle", "venmo", "cashapp", "link", null, undefined]) assert.equal(isStripe(way), false, String(way));
});

test("no emoji on the rows: the words (the small marks are the footer's own badges, below)", () => {
  const words = payRows({ ways: ALL }).flatMap(r => [r.label, r.sub]).join(" ");
  assert.doesNotMatch(words, /\p{Extended_Pictographic}/u, "no emoji");
  assert.match("💳", /\p{Extended_Pictographic}/u, "control: the scan sees one");
  // Klarna chooses pay-in-4 or monthly by the amount (on a large one maybe no pay-in-4 at all), so
  // its row names no plan.
  assert.doesNotMatch(words, /interest-free|\b4 (interest|payments)|\/ ?month/i, "Klarna's row promises no plan");
  assert.match("Klarna 4 interest-free payments", /interest-free|\b4 (interest|payments)|\/ ?month/i, "control: the check sees a promise");
});

test("each mark beside a way is the footer's own badge: its colours and its words, drawn for reading (one look for each way, everywhere)", () => {
  const marks = read("src/components/PayMarks.jsx");
  const footer = read("src/components/Footer.jsx");
  const svgs = [...marks.matchAll(/const (\w+) = (<svg[\s\S]*?<\/svg>);/g)];
  assert.deepEqual(svgs.map(m => m[1]), ["visa", "mastercard", "klarna", "bank", "zelle", "venmo", "cashApp", "paypal"]);
  // A badge, as the eye knows it: the name it says, every colour in it, and its words in order.
  const look = (svg) => ({
    name: svg.match(/aria-label="([^"]+)"/)?.[1],
    colours: [...new Set([...svg.matchAll(/(?:fill|stroke)="(#[0-9A-Fa-f]{3,6})"/g)].map(m => m[1].toUpperCase()))].sort(),
    words: [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map(m => m[1]).join(" "),
  });
  const footers = [...footer.matchAll(/<svg[\s\S]*?<\/svg>/g)].map(m => look(m[0]));
  for (const [, name, svg] of svgs) {
    const mine = look(svg);
    assert.deepEqual(footers.find(f => f.name === mine.name), mine, `${name}: the footer's own colours and words`);
  }
  assert.notDeepEqual(look(svgs[0][2].replace("#1A1F71", "#1A1F72")), footers.find(f => f.name === "Visa"), "control: a changed colour is not the footer's");
  assert.match(marks, /const MARKS = \{\s*zelle,\s*venmo,\s*cashapp: cashApp,\s*paypal,\s*card: <>\{visa\}\{mastercard\}<\/>,[^\n]*\n\s*klarna,\s*bank,\s*\};/, "each way's marks, by its row's id");
});

test("the server is asked which ways it opens, and told the way chosen: the Cart's checkout (cart-card, cart-again) and the invoice page (card-checkout)", () => {
  const modal = read("src/components/CheckoutModal.jsx");
  assert.match(modal, /storeCall\("card-setup"\)\.then\(\(r\) => \{\s*const can = serverWays\(r\);/);
  assert.match(modal, /storeCall\("cart-again", \{ \.\.\.cardOrderBody\(keepTyped\(\), items\), customer, embedded: true, way: method \}, \{ signedIn: true \}\)/);
  assert.match(modal, /storeCall\("cart-card", \{ \.\.\.orderPayload\(\), embedded: true, way: method \}, \{ signedIn: true \}\)/);
  const invoice = read("src/pages/InvoicePage.jsx");
  assert.match(invoice, /storeCall\("card-setup"\)\.then\(\(r\) => \{\s*const can = serverWays\(r\);/);
  assert.match(invoice, /storeCall\("card-checkout", \{ token, embedded: true, way, /);
  assert.match(invoice, /const handleCard = \(way = "card"\) => \{/, "Try Again and an older call: a card, as before");
});

// ── no made-up name ─────────────────────────────────────────
// Measured on the live shop 2026-12-02: no Venmo name in Settings, and the Cart's checkout still
// offered Venmo, telling buyers to pay "@fonkiart", a name nobody entered (CheckoutModal.jsx had
// `settings.venmoHandle || "@fonkiart"`, and the same for Cash App). Settings promises: "Leave blank
// to hide Venmo as a payment option on checkout and invoices."
test("NO MADE-UP NAME: the Cart's checkout offers Venmo and Cash App only with the shop's own name for each in Settings; blank, spaces or none: not offered", () => {
  const { cartWays, shopName } = payWays;
  assert.equal(typeof cartWays, "function", "cartWays");
  assert.equal(typeof shopName, "function", "shopName");
  for (const none of ["", "   ", undefined, null, 0, {}]) {
    assert.deepEqual(cartWays({ zelleContact: none, venmoHandle: none, cashAppHandle: none, paypalHandle: none }), { zelle: false, venmo: false, cashApp: false, paypal: false }, String(JSON.stringify(none)));
    assert.equal(shopName(none), "", String(JSON.stringify(none)));
  }
  for (const settings of [undefined, null, {}]) assert.deepEqual(cartWays(settings), { zelle: false, venmo: false, cashApp: false, paypal: false }, String(JSON.stringify(settings)));
  assert.deepEqual(cartWays({ zelleContact: "z@example.com", venmoHandle: "", cashAppHandle: "$Shop-Cash-Test" }), { zelle: true, venmo: false, cashApp: true, paypal: false }, "as the live shop is: Cash App only");
  assert.deepEqual(cartWays({ zelleContact: "z@example.com", venmoHandle: " @Shop-Venmo-Test ", cashAppHandle: "" }), { zelle: true, venmo: true, cashApp: false, paypal: false });
  assert.deepEqual(cartWays({ paypalHandle: "@Shop-PayPal-Test" }), { zelle: false, venmo: false, cashApp: false, paypal: true }, "PayPal: only with the shop's own PayPal");
  assert.equal(shopName("  @Shop-Venmo-Test "), "@Shop-Venmo-Test", "trimmed, nothing added");
  assert.deepEqual(ids(payRows({ ...cartWays({ zelleContact: "z@example.com", venmoHandle: "", cashAppHandle: "" }), ways: ALL })), ["zelle", "card", "klarna", "bank"]);
  assert.deepEqual(ids(payRows({ ...cartWays({ zelleContact: "z@example.com", venmoHandle: "@V", cashAppHandle: "$C" }), ways: ALL })), ["zelle", "venmo", "cashapp", "card", "klarna", "bank"], "control: with both names, both rows");
});

test("NO MADE-UP NAME: nowhere in src/ or api/ is a Venmo or Cash App name written in, nor anything put in place of the shop's own when it is blank", () => {
  const files = ["src", "api"].flatMap(dir => readdirSync(new URL(`../${dir}`, import.meta.url), { recursive: true })
    .filter(f => /\.(js|jsx)$/.test(f)).map(f => `${dir}/${f}`));
  assert.ok(files.includes("src/components/CheckoutModal.jsx") && files.includes("src/admin/SettingsForm.jsx") && files.includes("api/_lib/cartCheckout.js") && files.length > 50, `control: the scan reads the shop (${files.length} files)`);
  const MADE_UP = /["'`][@$]fonkiart["'`]/;                                          // a name written in, as a whole
  const STAND_IN = /(venmoHandle|cashAppHandle|paypalHandle)\s*(\|\||\?\?)\s*(["'`])(?!\3)/;       // the shop's name, or some other
  for (const f of files) {
    const text = read(f);
    assert.doesNotMatch(text, MADE_UP, `${f}: a payment name written in`);
    assert.doesNotMatch(text, STAND_IN, `${f}: a stand-in for the shop's own name`);
  }
  assert.match('const venmoHandle   = settings.venmoHandle   || "@fonkiart";', STAND_IN, "control: the scan sees a stand-in");
  assert.match('settings.cashAppHandle ?? `$fonkiart`', STAND_IN, "control: and with ??");
  assert.match('settings.paypalHandle || "@fonkiart"', STAND_IN, "control: and for PayPal");
  assert.match('placeholder="$fonkiart"', MADE_UP, "control: the scan sees a name written in");
  assert.doesNotMatch('value={s.venmoHandle||""}', STAND_IN, "control: an empty box for an empty name is not a stand-in");
  assert.doesNotMatch('placeholder="https://tiktok.com/@fonkiart"', MADE_UP, "control: a social link is not a payment name");
});

// THE FOOTER. Its Accepted Payments row said "Venmo" while the Cart's checkout, since 1f60725, offers
// Venmo only with the shop's name for it in Settings, and the live shop had none (2026-12-02). The row
// now follows the checkout's own rule, cartWays: Venmo and Cash App only with a name; every other badge
// always. No settings yet (still loading): neither, so a badge never shows for a way that may not exist.
test("THE FOOTER: Accepted Payments shows Venmo and Cash App exactly when the Cart's checkout offers them; still loading: neither", async () => {
  const Footer = await component("src/components/Footer.jsx", { "../lib/payWays": payWays });
  const badges = (settings) => {
    const f = draw(Footer, { settings, onTrackOrder() {}, onPrivacy() {} });
    return f.find((n) => n.type === "svg" && n.props["aria-label"]).map((n) => n.props["aria-label"]);
  };
  const ALWAYS = ["Visa", "Mastercard", "American Express", "Discover", "UnionPay", "Klarna", "Bank"];
  const Z = { zelleContact: "z@example.com" }; // Zelle shows only with its email or phone in Settings (2026-12-08)
  const SETTINGS = [
    [{ ...Z, venmoHandle: "", cashAppHandle: "$Shop-Cash-Test" }, ["Zelle", "Cash App"], "as the live shop is: no Venmo name, a Cash App one"],
    [{ ...Z, venmoHandle: " @Shop-Venmo-Test ", cashAppHandle: "  " }, ["Zelle", "Venmo"], "Venmo only"],
    [{ ...Z, venmoHandle: "", cashAppHandle: "" }, ["Zelle"], "no names: neither"],
    [{ zelleContact: "", venmoHandle: "@V", cashAppHandle: "$C" }, ["Venmo", "Cash App"], "Zelle box EMPTY: no Zelle badge, the rest as before"],
    [{ zelleContact: "  ", venmoHandle: "", cashAppHandle: "" }, [], "Zelle box blank: nothing of the shop's own"],
    [{ ...Z, venmoHandle: "@V", cashAppHandle: "$C" }, ["Zelle", "Venmo", "Cash App"], "control: with all three, all three badges"],
    [{ ...Z, venmoHandle: "@V", cashAppHandle: "$C", paypalHandle: "@P" }, ["Zelle", "Venmo", "Cash App", "PayPal"], "the shop's PayPal saved: its badge too"],
    [{ ...Z, paypalHandle: "@P", payOff: ["paypal"] }, ["Zelle"], "PayPal saved but switched off: no badge"],
    [undefined, [], "still loading: neither"],
    [null, [], "still loading: neither"],
  ];
  for (const [settings, own, why] of SETTINGS) {
    const shown = badges(settings);
    assert.deepEqual(shown, [...ALWAYS, ...own], why);
    const shops = (l) => l === "Zelle" || l === "Venmo" || l === "Cash App" || l === "PayPal";
    const checkout = payRows({ ...payWays.cartWays(settings), card: false }).map((r) => r.label).filter(shops);
    assert.deepEqual(shown.filter(shops), checkout, `${why}: the same as the checkout's rows`);
  }
});

// Zelle follows the same rule (Andy, 2026-12-02): shown only with its email or phone in Admin -> Settings.
// The built-in settings no longer carry one, so an emptied box hides Zelle everywhere.
test("ZELLE: offered only with its contact in Settings (checkout rows and footer); the built-in settings have none", async () => {
  const { DEFAULT_STATE } = await import("../src/constants.js");
  assert.equal(payWays.shopName(DEFAULT_STATE.settings.zelleContact), "", "no built-in Zelle contact to fall back on");
  const rows = (s) => ids(payRows({ ...payWays.cartWays(s), card: false }));
  assert.deepEqual(rows({ zelleContact: "z@example.com" }), ["zelle"], "filled: shows");
  assert.deepEqual(rows({ zelleContact: "" }), [], "empty: hidden");
  assert.deepEqual(rows(DEFAULT_STATE.settings), [], "built-in settings: hidden");
  assert.notDeepEqual(rows({ zelleContact: "z@example.com" }), rows({ zelleContact: "" }), "positive control: the two states differ");
});
