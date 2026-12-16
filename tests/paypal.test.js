// PayPal as a way to pay (Andy, 2026-12-14: "just enable paypal we'll provide the customer with the information"):
// exactly as Venmo and Cash App. The collector sends the money in their own PayPal app to the shop's PayPal, and
// Aliana marks the order Paid by hand. No PayPal account is signed in to and no key is kept: only the shop's PayPal
// email or paypal.me name, saved in Admin -> Settings -> PayPal. Until it is saved PayPal shows nowhere.
// The other half of it lives with the ways it joins: tests/payswitch.test.js (the switch and the note),
// tests/payWays.test.js (the checkout's rows and the footer's badge), tests/invoice.test.js, tests/card.test.js.
// FAKE data only: every name, email and handle here is made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { component, draw, read, load, part, settle } from "./parts/screen.js";
import { fakeDb, quiet } from "./parts/newArtDb.js";

const NOTE = "pay-ways.json";
const db = (note, tables = {}) => fakeDb(tables, note === undefined ? {} : { [NOTE]: JSON.stringify(note) });

// ── the shop's PayPal, as typed ─────────────────────────────────────

test("the shop's PayPal: an email as typed, or a paypal.me name in any of its shapes kept as @name; anything else refused", async () => {
  const { payPalOf, PAYPAL_ASK } = await load("src/lib/payWays.js");
  for (const [typed, kept] of [
    ["shop-paypal@example.test", "shop-paypal@example.test"],
    ["  Shop.PayPal+art@example.test ", "Shop.PayPal+art@example.test"],
    ["paypal.me/TestShop", "@TestShop"],
    ["https://paypal.me/TestShop/", "@TestShop"],
    ["https://www.paypal.com/paypalme/TestShop", "@TestShop"],
    ["@TestShop", "@TestShop"],
    ["TestShop2026", "@TestShop2026"],
    ["", ""],
    ["   ", ""],
  ]) assert.equal(payPalOf(typed), kept, JSON.stringify(typed));
  for (const bad of ["test shop", "@test-shop", "paypal.me/", "a@b", "<script>", "x".repeat(21), `${"x".repeat(250)}@example.test`, null, undefined, 7, ["@TestShop"]]) {
    assert.equal(payPalOf(bad), null, JSON.stringify(bad));
  }
  assert.match(PAYPAL_ASK, /e\.g\. paypal\.me\/yourname/, "the ask carries an example");
});

// ── the server ──────────────────────────────────────────────────────

test("server: Admin saves the shop's PayPal into the switches' note; the switches stay; a wrong one, or a note that can't be read, writes nothing", async () => {
  const { adminPayPalSet, opPayWays } = await load("api/_lib/payOn.js");
  const d = db({ off: ["venmo"] });
  assert.deepEqual(await adminPayPalSet(d, { paypal: "paypal.me/TestShop" }), { off: ["venmo"], paypal: "@TestShop" });
  assert.deepEqual(JSON.parse(d.files[NOTE]), { off: ["venmo"], paypal: "@TestShop" });
  assert.deepEqual(await opPayWays(d), { off: ["venmo"], paypal: "@TestShop" }, "the shop reads it at once");
  assert.deepEqual(await adminPayPalSet(d, { paypal: "" }), { off: ["venmo"], paypal: "" }, "emptied: PayPal hidden again");
  const e = db({ off: [] });
  for (const bad of ["test shop", undefined, null, 5]) {
    await assert.rejects(adminPayPalSet(e, { paypal: bad }), (err) => err.status === 400 && /PayPal email, or the paypal\.me name/.test(err.message), JSON.stringify(bad));
  }
  assert.deepEqual(e.writes(), [], "nothing written for a wrong one");
  const f = db({ off: ["zelle"] }); f.down = "storage is down";
  await assert.rejects(adminPayPalSet(f, { paypal: "@TestShop" }));
  assert.deepEqual(f.writes(), [], "a note that can't be read is never written over: the switches survive");
  const admin = read("api/admin.js");
  const gate = admin.indexOf('return res.status(401).json({ error: { message: "Admin login required" } });');
  assert.ok(gate > 0 && admin.indexOf('body.kind === "pay-paypal-set"') > gate, "behind Admin's sign-in");
});

test("server: the invoice page gets the shop's PayPal only for an invoice that offers PayPal; a note that can't be read offers none", async () => {
  const { opInvoice } = await load("api/_lib/storeOps.js");
  const TOKEN = "5c1d9a7e-1111-4222-8333-444455556666";
  const order = (payment_methods) => ({ Orders: [{ id: 7, invoice_token: TOKEN, status: "confirmed", payment_methods }], Settings: [{ id: 1, venmoHandle: "@test-shop" }] });
  const ticked = await opInvoice(db({ off: [], paypal: "@TestShop" }, order("zelle,paypal")), { token: TOKEN });
  assert.equal(ticked.settings.paypalHandle, "@TestShop");
  assert.equal(ticked.settings.venmoHandle, "@test-shop", "control: the rest of Settings as before");
  const other = db({ off: [], paypal: "@TestShop" }, order("zelle"));
  assert.equal((await opInvoice(other, { token: TOKEN })).settings.paypalHandle, "", "not ticked: not sent");
  assert.equal(other.log.some((l) => /pay-ways/.test(l)), false, "and the note is not even read");
  assert.equal((await opInvoice(db({ off: [], paypal: "@TestShop" }, order(null)), { token: TOKEN })).settings.paypalHandle, "", "an old invoice never gains PayPal");
  const down = db({ off: [], paypal: "@TestShop" }, order("paypal")); down.down = "storage is down";
  const r = await quiet(() => opInvoice(down, { token: TOKEN }));
  assert.equal(r.settings.paypalHandle, "", "can't be read: PayPal simply isn't offered, the invoice still opens");
});

test("server: Mark paid takes PayPal; an order or card order paid by PayPal reads 'Paying by PayPal'; a PayPal switched off is refused", async () => {
  const { PAID_METHODS } = await load("api/_lib/adminOps.js");
  assert.equal(PAID_METHODS.has("paypal"), true);
  const { ENDING_RE } = await load("api/_lib/cartCheckout.js");
  assert.match(" · Paying by PayPal", ENDING_RE);
  const { refuseOff } = await load("api/_lib/payOn.js");
  await assert.rejects(refuseOff(db({ off: ["paypal"], paypal: "@TestShop" }), "paypal", "order"), { status: 409 });
  await refuseOff(db({ off: [], paypal: "@TestShop" }), "paypal", "order");
});

// ── what the collector sees ─────────────────────────────────────────

test("the checkout: Send via PayPal with the shop's PayPal, the amount, Goods and services, the order's memo; never Friends and family", () => {
  const modal = read("src/components/CheckoutModal.jsx");
  const steps = modal.slice(modal.indexOf('{method === "paypal" && sendVia("PayPal",'), modal.indexOf('{method==="zelle"  && <button'));
  assert.ok(steps.length > 100, "control: the PayPal steps are found");
  assert.match(steps, /Open PayPal → Send to <strong><Handle text=\{paypalHandle\} \/><\/strong>/);
  assert.match(steps, /Send <strong>\$\{Number\(amountDue\|\|0\)\.toLocaleString\(\)\}<\/strong>/);
  assert.match(steps, /Choose <strong>Goods and services<\/strong>/);
  assert.match(steps, /write <strong>\{memo\}<\/strong> in the PayPal note/);
  assert.match(modal, /const paypalHandle\s+= shopName\(settings\.paypalHandle\);/, "the shop's own PayPal, never a made-up one");
  assert.match(steps, /sendVia\("PayPal",\s*payee\(paypalHandle\),/, "the shop's PayPal, large");
  assert.match(modal, /const payee = \(handle\) => \(\s*<div className="pay-to"><div className="zelle-contact"><Handle text=\{handle\} \/><\/div><CopyButton text=\{handle\} label=\{`Copy \$\{handle\}`\} word \/><\/div>/,
    "an email wraps after its @ on a phone, never mid-word; a paypal.me name (@name) is left whole (Handle.jsx; tests/checkout-flow.test.js, THE NAME TO SEND TO), with a quiet Copy");
  assert.doesNotMatch(modal, /atBreak/, "one way to part a name, Handle.jsx, for every way to pay");
  assert.match(modal, /\(picked === "paypal" && !shopWays\.paypal\)/, "not offered: never picked");
  for (const f of ["src/components/CheckoutModal.jsx", "src/pages/InvoicePage.jsx", "src/lib/payWays.js"]) {
    assert.doesNotMatch(read(f), /friends (and|&) family/i, `${f}: a buyer is never pointed to Friends and family`);
  }
  assert.doesNotMatch(steps, /[\u{1F300}-\u{1FAFF}]/u, "no emoji in a collector's steps");
});

test("the invoice page: the PayPal row opens on the shop's PayPal, Goods and services, and the invoice number for the note", () => {
  const page = read("src/pages/InvoicePage.jsx");
  assert.match(page, /paypal: payPayPal/);
  assert.match(page, /payRows\(\{ zelle: !!payZelle, venmo: !!payVenmo, cashApp: !!payCashApp, paypal: !!payPayPal, card: payCard, ways \}\)/);
  assert.match(page, /id === "paypal" \? sendTo\(payPayPal, "note", <>Send it as <strong>Goods and services<\/strong>/);
  const orders = read("src/admin/OrdersTab.jsx");
  assert.match(orders, /\["zelle","venmo","cashapp","paypal","stripe"\]\.filter\(m => inv\[`pay_\$\{m\}`\]\)/, "Send Invoice saves PayPal with its ways");
  assert.match(orders, /checked=\{inv\.pay_paypal\} onChange=\{e=>iv\("pay_paypal",e\.target\.checked\)\}/);
});

// ── Admin -> Orders, the real screen (tests/parts/adminScreens.js) ──

const pressOn = async (screen, label) => { await screen.press(label); await settle(); };
const boxFor = (screen, placeholder) => screen.find((n) => n.type === "input" && n.props.placeholder === placeholder)[0];
const ticked = (screen, word) => {
  const [label] = screen.find((n) => n.type === "label" && screen.text(n).includes(word));
  assert.ok(label, `a ${word} tick box`);
  return screen.find((n) => n.type === "input" && n.props.type === "checkbox", label)[0];
};

test("Admin -> Orders: Send Invoice with PayPal ticked saves PayPal with the invoice's ways; left unticked, it isn't (control)", async () => {
  const { ordersTab, DATA } = await import("./parts/adminScreens.js");
  // The shop's PayPal saved (a made-up name): the PayPal tick shows only then (tests/invoicePaste.test.js).
  const data = { ...DATA, settings: { paypalHandle: "@TestShopPP" } };
  for (const tick of [true, false]) {
    const { db, screen } = await ordersTab({ Orders: [], Clients: [{ id: 1, name: "Ana Test", email: "ana@example.com" }] }, { data });
    await pressOn(screen, "✉ Send Invoice");
    const [sel] = screen.find((n) => n.type === "select" && screen.find((o) => o.type === "option" && o.props.value === "ana@example.com", n).length > 0);
    sel.props.onChange({ target: { value: "ana@example.com" } });
    screen.type(boxFor(screen, "Or type a custom item title"), "Test Piece");
    screen.type(screen.find((n) => n.type === "input" && n.props.type === "number")[0], "500");
    const pp = ticked(screen, "PayPal");
    assert.equal(pp.props.checked, false, "PayPal starts unticked, as Venmo and Cash App do");
    if (tick) pp.props.onChange({ target: { checked: true } });
    await settle();
    await quiet(() => pressOn(screen, "Send Invoice →"));
    assert.equal(db.rows.Orders.length, 1, "one invoice");
    assert.equal(db.rows.Orders[0].payment_methods, tick ? "zelle,paypal" : "zelle");
  }
});

test("Admin -> Orders: Mark paid on an invoice that offered PayPal asks 'Paid by:' with PayPal; picked, it saves paypal and the row says Paid by PayPal", async () => {
  const { ordersTab } = await import("./parts/adminScreens.js");
  const { order } = await import("./parts/adminFake.js");
  const { db, screen } = await ordersTab({ Orders: [order(31, "confirmed", { payment_methods: "zelle,paypal", client_name: "Ana Test" })], Clients: [] });
  assert.doesNotMatch(screen.text(), /Paid by PayPal/, "not paid yet: nothing said");
  await pressOn(screen, "✓ Mark paid");
  const chips = screen.find((n) => n.type === "button" && /mark-paid-yes/.test(n.props.className || "")).map((b) => screen.text(b));
  assert.deepEqual(chips, ["Zelle", "PayPal", "Cash", "Other"], "the ways the invoice offered, then Cash and Other");
  await quiet(() => pressOn(screen, "PayPal"));
  assert.equal(db.rows.Orders[0].status, "paid");
  assert.equal(db.rows.Orders[0].paid_method, "paypal");
  const said = screen.find((n) => /o-paid-by/.test(n.props?.className || "")).map((n) => screen.text(n));
  assert.deepEqual(said, ["Paid by PayPal"], "the row says how it was paid");
});

// ── Admin -> Settings -> PayPal ─────────────────────────────────────

async function payPalScreen(saved, { fail } = {}) {
  const asked = [], kept = [], switches = [];
  let now = saved;
  const adminAction = async (kind, payload = {}) => {
    asked.push([kind, payload]);
    if (fail?.[kind]) throw Object.assign(new Error("down"), fail[kind]);
    if (kind === "pay-ways") return { off: [], paypal: now };
    if (kind === "pay-paypal-set") { now = payload.paypal; return { off: [], paypal: now }; }
    throw new Error(`unexpected ${kind}`);
  };
  const Screen = await component("src/admin/PayPalSettings.jsx", {
    "../lib/adminDb": { adminAction }, "../lib/payOff": { keepPayPal: (p) => kept.push(p) }, "../lib/payWays": await load("src/lib/payWays.js"),
    "./PayOnSwitch": { default: (p) => { switches.push(p); return null; } }, "./InfoTip": await part("src/admin/InfoTip.jsx"),
  });
  const s = draw(Screen, {});
  await settle();
  return { s, asked, kept, switches };
}
const box = (s) => s.find((n) => n.type === "input" && n.props.id === "pay-paypal")[0];
// "Save PayPal" is the form's own button (Enter in the box saves too): pressing it sends the form.
const save = (s) => { s.button("Save PayPal"); s.find((n) => n.type === "form")[0].props.onSubmit({ preventDefault() {} }); };

test("Admin: nothing saved, the PayPal section says what to add; saving it reaches the shop in this tab at once; a wrong one is asked again, nothing sent", async () => {
  const { s, asked, kept, switches } = await payPalScreen("");
  assert.equal(box(s).props.value, "");
  assert.equal(box(s).props.placeholder, "e.g. paypal.me/yourname");
  assert.equal(switches.at(-1).way, "paypal");
  assert.equal(switches.at(-1).detail, "", "its switch knows nothing is saved, so it says what is missing");
  assert.equal(read("src/admin/PayOnSwitch.jsx").includes('"Add the PayPal email or paypal.me name collectors send to."'), true);
  s.type(box(s), "test shop");
  save(s);
  await settle();
  assert.deepEqual(s.alerts(), ["Please enter the PayPal email, or the paypal.me name (e.g. paypal.me/yourname)."]);
  assert.deepEqual(asked.map(([k]) => k), ["pay-ways"], "nothing sent for a wrong one");
  s.type(box(s), "https://paypal.me/TestShop");
  save(s);
  await settle();
  assert.deepEqual(asked.at(-1), ["pay-paypal-set", { paypal: "@TestShop" }]);
  assert.deepEqual(kept, ["@TestShop"], "the shop in this tab follows at once");
  assert.equal(box(s).props.value, "@TestShop");
  assert.match(s.text(), /✓ Saved\. Collectors send to @TestShop\./);
  assert.equal(switches.at(-1).detail, "@TestShop");
  s.close();
  const form = read("src/admin/SettingsForm.jsx");
  assert.match(form, /\["paypal", +"💙 PayPal"\]/, "its own section");
  assert.match(form, /section !== "paypal" && section !== "telegram" && <button className="btn-p"[^>]*>Save All Settings/, "its own Save: Save All Settings is not shown there");
});

test("Admin: the fee in one line, and Admin's own ? (as on Ship's insurance) that opens what, why, how much and up to how much under it", async () => {
  const { s } = await payPalScreen("@TestShop");
  const line = () => s.find((n) => n.props?.className === "pay-fee-line")[0];
  assert.ok(line(), "the fee line");
  assert.match(s.text(line()), /^PayPal keeps 2\.99% of each payment, e\.g\. \$14\.95 on a \$500 piece; 4\.49% from abroad; no cap\./);
  const q = () => s.find((n) => n.type === "button" && /info-q/.test(n.props.className || ""), line())[0];
  assert.ok(q(), "the ? sits on the fee line");
  assert.equal(q().props["aria-label"], "About PayPal's fee");
  assert.equal(q().props["aria-expanded"], false);
  assert.equal(s.find((n) => n.props?.className === "info-more").length, 0, "closed at first");
  q().props.onClick({});
  await settle();
  const [more] = s.find((n) => n.props?.className === "info-more", line());
  assert.ok(more, "the ? opens it, right under the line");
  const said = s.text(more).replace(/ ([;.:,)])/g, "$1"); // (this test's reader puts a space between the parts of a line)
  for (const re of [/What: PayPal's fee on a Goods and services payment, taken before the money reaches the shop's PayPal\. The collector pays nothing extra\./,
    /Why: it gives the collector PayPal's Purchase Protection, so the steps ask for Goods and services\./,
    /Friends and family is never offered: PayPal doesn't allow it for a sale, and the collector would have no protection\./,
    /How much: 2\.99%, no fixed fee; 4\.49% when the collector pays from abroad\./,
    /Up to: no cap\. A \$500 piece: \$14\.95 \(you receive \$485\.05\); from abroad \$22\.45\. A \$2,000 piece: \$59\.80\./,
    /From PayPal's US fee page, updated October 1, 2026\./]) assert.match(said, re);
  q().props.onClick({});
  await settle();
  assert.equal(s.find((n) => n.props?.className === "info-more").length, 0, "the ? closes it again");
  s.close();
  const css = read("src/seasons.css");
  assert.doesNotMatch(css, /\.pay-fee-pop/, "no second kind of ?: Admin's own (src/admin/InfoTip.jsx)");
  assert.match(read("src/admin/PayPalSettings.jsx"), /import InfoTip from "\.\/InfoTip";\nimport "\.\/adminTight\.css";/, "with its own look, wherever Settings opens first");
  assert.doesNotMatch(read("src/admin/PayPalSettings.jsx"), /\b(alert|confirm|prompt)\(/);
});

test("Admin: the shop's PayPal that can't be read says so, and a save that fails says so; nothing is ever filled in for her", async () => {
  const unread = await quiet(() => payPalScreen("", { fail: { "pay-ways": { status: 500 } } }));
  assert.deepEqual(unread.s.alerts(), ["The shop's PayPal couldn't be read just now. Reload the page, then try again."]);
  assert.equal(unread.s.find((n) => n.type === "input").length, 0, "no box to type over what can't be read");
  unread.s.close();
  const failing = await quiet(() => payPalScreen("", { fail: { "pay-paypal-set": { signedOut: true } } }));
  failing.s.type(box(failing.s), "shop-paypal@example.test");
  await quiet(async () => { save(failing.s); await settle(); });
  assert.deepEqual(failing.s.alerts(), ["Not saved: your Admin sign-in has ended. Sign in again in the box on the screen, then save again."]);
  assert.deepEqual(failing.kept, []);
  failing.s.close();
  const { DEFAULT_STATE } = await import("../src/constants.js");
  assert.equal("paypalHandle" in DEFAULT_STATE.settings, false, "no built-in PayPal");
});
