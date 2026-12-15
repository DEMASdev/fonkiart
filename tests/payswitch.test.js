// Aliana's "Offer at checkout" switches, one each for Zelle, Venmo and Cash App (Admin -> Settings). Andy, 2026-12-02:
// "if we have active the payment method and the information for it is entered in the admin it should show". So a way
// shows at the Cart's checkout (and in the footer's Accepted Payments) only switched ON AND filled in; a switch with
// nothing saved is ON, so what showed before the switches keeps showing until she turns it off; and the server
// refuses an order for a way that is off. Also: the marks beside the ways to pay read at 14px or more (2026-12-10).
// Every test here fails on the shop before (0bb2428): no switch, no note, no refusal, marks at 5 to 10px.
// PayPal joined them (Andy, 2026-12-14: "just enable paypal"): its own switch, and the shop's PayPal kept in the same
// note; with none saved PayPal shows nowhere.
// FAKE data only: every name, email and handle here is made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { component, draw, read, load, settle } from "./parts/screen.js";
import { fakeDb, quiet } from "./parts/newArtDb.js";

const NOTE = "pay-ways.json";
const ways = () => load("src/lib/payWays.js");
const server = () => load("api/_lib/payOn.js");
const db = (note) => fakeDb({}, note === undefined ? {} : { [NOTE]: typeof note === "string" ? note : JSON.stringify(note) });
const FILLED = { zelleContact: "shop-zelle@example.test", venmoHandle: "@test-shop", cashAppHandle: "$TestShop", paypalHandle: "@TestShopPayPal" };
const ALL_ON = { zelle: true, venmo: true, cashApp: true, paypal: true };

// ── what the checkout offers ─────────────────────────────────────────

test("a switch with nothing saved is ON: each way filled in shows, exactly as before the switches", async () => {
  const { cartWays, payRows } = await ways();
  for (const payOff of [undefined, null, [], "zelle", { zelle: true }]) {
    assert.deepEqual(cartWays({ ...FILLED, payOff }), ALL_ON, JSON.stringify(payOff ?? null));
  }
  assert.deepEqual(payRows({ ...cartWays(FILLED), ways: ["card"] }).map((r) => r.id), ["zelle", "venmo", "cashapp", "paypal", "card"]);
});

test("OFF hides a way even when it is filled in; the others stay", async () => {
  const { cartWays, payRows } = await ways();
  assert.deepEqual(cartWays({ ...FILLED, payOff: ["zelle"] }), { zelle: false, venmo: true, cashApp: true, paypal: true });
  assert.deepEqual(cartWays({ ...FILLED, payOff: ["venmo", "cashapp"] }), { zelle: true, venmo: false, cashApp: false, paypal: true });
  assert.deepEqual(cartWays({ ...FILLED, payOff: ["paypal"] }), { zelle: true, venmo: true, cashApp: true, paypal: false });
  assert.deepEqual(cartWays({ ...FILLED, payOff: ["zelle", "venmo", "cashapp", "paypal"] }), { zelle: false, venmo: false, cashApp: false, paypal: false });
  assert.deepEqual(cartWays({ ...FILLED, payOff: ["card", "nothing"] }), ALL_ON, "a name that is not one of the four changes nothing");
  assert.deepEqual(payRows({ ...cartWays({ ...FILLED, payOff: ["zelle"] }), ways: ["card"] }).map((r) => r.id), ["venmo", "cashapp", "paypal", "card"]);
});

test("ON with its box empty stays hidden: no way is ever offered without the shop's own details", async () => {
  const { cartWays } = await ways();
  for (const empty of ["", "   ", undefined, null]) {
    assert.deepEqual(cartWays({ zelleContact: empty, venmoHandle: empty, cashAppHandle: empty, paypalHandle: empty, payOff: [] }), { zelle: false, venmo: false, cashApp: false, paypal: false }, JSON.stringify(empty ?? null));
  }
  assert.deepEqual(cartWays({ ...FILLED, venmoHandle: "", payOff: [] }), { zelle: true, venmo: false, cashApp: true, paypal: true });
  assert.deepEqual(cartWays({ ...FILLED, paypalHandle: "", payOff: [] }), { zelle: true, venmo: true, cashApp: true, paypal: false }, "no PayPal saved: no PayPal");
});

test("the shop reads the switches once a visit; a read that fails offers what it did before, and Admin's save shows in this tab at once", async () => {
  const { loadPayOff, keepPayOff, keepPayPal, onPayOff, knownPayOff, knownPayPal } = await import(`../src/lib/payOff.js?fresh=${Date.now()}`);
  const asked = [];
  const down = (url) => { asked.push(url); return Promise.resolve({ ok: false, status: 503 }); };
  assert.equal(await quiet(() => loadPayOff(down)), null, "not known: none off");
  assert.equal(knownPayOff(), null);
  assert.equal(knownPayPal(), "", "not known: no PayPal");
  const up = (url) => { asked.push(url); return Promise.resolve({ ok: true, json: async () => ({ off: ["venmo", "x"], paypal: "paypal.me/TestShop" }) }); };
  assert.deepEqual(await loadPayOff(up), ["venmo"]);
  assert.equal(knownPayPal(), "@TestShop", "the shop's PayPal comes with it, cleaned");
  assert.deepEqual(await loadPayOff(up), ["venmo"], "asked once, then kept");
  assert.deepEqual(asked, ["/api/store?op=pay-ways", "/api/store?op=pay-ways"], "the failed read is asked again, the good one is not");
  const heard = [];
  const stop = onPayOff((off, paypal) => heard.push([off, paypal]));
  keepPayOff(["zelle"]);
  keepPayPal("shop-paypal@example.test");
  keepPayPal("not a paypal name!");
  stop();
  keepPayOff([]);
  assert.deepEqual([heard, knownPayOff()], [[[["zelle"], "@TestShop"], [["zelle"], "shop-paypal@example.test"], [["zelle"], ""]], []]);
});

test("App hands the switches to the shop with its settings, and Settings never saves them into its row", async () => {
  const app = read("src/App.jsx");
  assert.match(app, /loadPayOff\(\)\.then\(\(off\) => \{ if \(on && off\) \{ setPayOff\(off\); setPayPal\(knownPayPal\(\)\); \} \}\)/);
  assert.match(app, /onPayOff\(\(off, name\) => \{ if \(on\) \{ setPayOff\(off\); setPayPal\(name\); \} \}\)/, "Admin's save shows in this tab at once");
  assert.match(app, /useMemo\(\(\) => \(data \? \{ \.\.\.data\.settings, payOff, paypalHandle: paypal \} : null\), \[data, payOff, paypal\]\)/, "one settings object until any changes");
  assert.match(app, /const mergedData = data \? \{ \.\.\.data, settings: settingsNow,/);
  const { shopSettings } = await load("src/lib/shopSettings.js");
  const saved = [];
  const row = { id: 1, ...FILLED, couponDiscount: 15, categories: ["Prints"] };
  const reader = { from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: row, error: null }) }) }) }) };
  const admin = { from: () => ({ upsert: async (r) => { saved.push(r); return { error: null }; } }) };
  const shop = shopSettings({ db: reader, admin });
  const { settings } = await shop.load();
  await shop.save({ ...settings, payOff: ["zelle"], paypalHandle: "@TestShopPayPal" }, ["Prints"]);
  assert.equal("payOff" in saved[0], false, "never a column of the row");
  assert.equal("paypalHandle" in saved[0], false, "nor the shop's PayPal: it has no column");
  assert.equal(saved[0].zelleContact, FILLED.zelleContact, "control: the rest is saved");
});

// ── the server ──────────────────────────────────────────────────────

test("server: nothing saved is all on; a note is read cleaned; the shop and Admin read the same", async () => {
  const { opPayWays, adminPayWays } = await server();
  assert.deepEqual(await opPayWays(db()), { off: [], paypal: "" });
  assert.deepEqual(await opPayWays(db({ off: ["cashapp", "card", "x"], secret: 1 })), { off: ["cashapp"], paypal: "" });
  assert.deepEqual(await opPayWays(db({ off: [], paypal: "https://paypal.me/TestShop/" })), { off: [], paypal: "@TestShop" });
  assert.deepEqual(await opPayWays(db({ off: [], paypal: "<script>" })), { off: [], paypal: "" }, "a note that isn't a PayPal shows none");
  assert.deepEqual(await adminPayWays(db({ off: ["venmo"], paypal: "shop-paypal@example.test" })), { off: ["venmo"], paypal: "shop-paypal@example.test" });
  assert.deepEqual((await ways()).OWN_WAYS, ["zelle", "venmo", "cashapp", "paypal"]);
});

test("server: one switch saved at a time; a wrong ask is refused and writes nothing; one that can't be read is not written over", async () => {
  const { adminPayWaysSet } = await server();
  const d = db();
  assert.deepEqual(await adminPayWaysSet(d, { way: "venmo", on: false }), { off: ["venmo"], paypal: "" });
  assert.deepEqual(JSON.parse(d.files[NOTE]), { off: ["venmo"], paypal: "" });
  assert.deepEqual(await adminPayWaysSet(d, { way: "zelle", on: false }), { off: ["zelle", "venmo"], paypal: "" });
  assert.deepEqual(await adminPayWaysSet(d, { way: "venmo", on: true }), { off: ["zelle"], paypal: "" });
  const p = db({ off: [], paypal: "@TestShop" });
  assert.deepEqual(await adminPayWaysSet(p, { way: "paypal", on: false }), { off: ["paypal"], paypal: "@TestShop" }, "a switch keeps the shop's PayPal");
  const e = db();
  await assert.rejects(adminPayWaysSet(e, { way: "zelle" }), /On or off/);
  await assert.rejects(adminPayWaysSet(e, { way: "zelle", on: "no" }), /On or off/);
  await assert.rejects(adminPayWaysSet(e, { way: "card", on: false }), /Which way to pay/);
  assert.deepEqual(e.writes(), []);
  const f = db({ off: ["zelle"] }); f.down = "storage is down";
  await assert.rejects(adminPayWaysSet(f, { way: "venmo", on: false }));
  assert.deepEqual(f.writes(), []);
});

// Anything the order touches after the check: a held piece, a row, an email.
const watched = () => {
  const touched = [];
  const mail = new Proxy(function mail() {}, { get: (_, k) => { touched.push(`mail.${String(k)}`); return async () => ({}); }, apply: () => { touched.push("mail()"); return Promise.resolve({}); } });
  return { touched, mail };
};
const ORDER = { customer: { firstName: "Test", lastName: "Buyer", email: "buyer@example.test" }, items: [{ title: "Test Print Z", amount: 1111 }], total: 1111 };

test("server: an order for a way that is OFF is refused (409) before anything is saved, held or emailed", async () => {
  const { opOrder } = await load("api/_lib/storeOps.js");
  const { opCartOther } = await load("api/_lib/cartCheckout.js");
  const { wayOffLine } = await server();
  for (const method of ["zelle", "venmo", "cashapp", "paypal"]) {
    const d = db({ off: [method] });
    const { touched, mail } = watched();
    await assert.rejects(opOrder(d, { ...ORDER, method }, mail), (e) => e.status === 409 && e.message === wayOffLine(method), `order: ${method}`);
    await assert.rejects(opCartOther(d, { ref: "FA-1001", email: "buyer@example.test", method }, mail, async () => {}), (e) => e.status === 409 && e.message === wayOffLine(method), `cart-other: ${method}`);
    assert.deepEqual([d.log.filter((l) => !/^select/.test(l)), d.writes(), touched], [[], [], []], `${method}: nothing saved, held or sent`);
  }
  assert.match(wayOffLine("paypal"), /^PayPal isn't offered just now, so this order wasn't placed\./);
  assert.match(wayOffLine("cashapp"), /^Cash App isn't offered just now, so this order wasn't placed\. Please go back and choose another way to pay\./);
  assert.doesNotMatch(wayOffLine("zelle"), /undefined|null/);
});

test("server: the check refuses nothing else: a way that is on, a card, a page from before the switches, or a note that can't be read", async () => {
  const { refuseOff } = await server();
  await refuseOff(db({ off: ["venmo"] }), "zelle", "order");
  await refuseOff(db(), "zelle", "order");
  await refuseOff(db({ off: ["zelle"] }), "card", "order");
  await refuseOff(db({ off: ["zelle"] }), undefined, "order");
  const down = db({ off: ["zelle"] }); down.down = "storage is down";
  await quiet(() => refuseOff(down, "zelle", "order"));
  assert.match(quiet.said, /couldn't read the pay switches, so Zelle was not checked/, "the log says so");
  await assert.rejects(refuseOff(db({ off: ["zelle"] }), "zelle", "order"), { status: 409 }, "control: OFF is refused");
  // The order carries the way only for these three, and the order checks it first.
  assert.match(read("api/_lib/storeOps.js"), /export async function opOrder\(db, body, mail, \{ price, collector \} = \{\}\) \{\n {2}await refuseOff\(db, body\.method, "order"\);/);
  assert.match(read("src/components/CheckoutModal.jsx"), /storeCall\("order", \{ \.\.\.orderPayload\(\), method \}, \{ signedIn: true \}\)/);
});

test("doors: the shop reads by GET /api/store?op=pay-ways (no sign-in); Admin's two kinds sit behind its sign-in; no new function", async () => {
  const { STORE_OPS, GET_OPS } = await load("api/_lib/storeOps.js");
  assert.equal(GET_OPS.has("pay-ways"), true);
  assert.deepEqual(await STORE_OPS["pay-ways"](db({ off: ["zelle"] }), { body: {} }), { off: ["zelle"], paypal: "" });
  const admin = read("api/admin.js");
  const gate = admin.indexOf('return res.status(401).json({ error: { message: "Admin login required" } });');
  assert.ok(gate > 0, "control: the sign-in gate is found");
  for (const kind of ["pay-ways", "pay-ways-set", "pay-paypal-set"]) assert.ok(admin.indexOf(`body.kind === "${kind}"`) > gate, `${kind}: after the sign-in gate`);
  const { NOTES } = await load("api/_lib/erasePerson.js");
  assert.match(NOTES[NOTE], /^holds nobody/);
  assert.equal(read("api/_lib/payOn.js").includes("from(\"Settings\")"), false, "no database change: a note, as the seasons are");
});

// ── Admin -> Settings ───────────────────────────────────────────────

async function switchScreen(off, detail = FILLED.zelleContact, { fail } = {}) {
  const asked = [], kept = [];
  let now = off;
  const adminAction = async (kind, payload = {}) => {
    asked.push([kind, payload]);
    if (fail) throw Object.assign(new Error("down"), fail);
    if (kind === "pay-ways") return { off: now };
    if (kind === "pay-ways-set") { now = payload.on ? now.filter((w) => w !== payload.way) : [...now, payload.way]; return { off: now }; }
    throw new Error(`unexpected ${kind}`);
  };
  const real = await ways();
  const Switch = await component("src/admin/SeasonsSettings.jsx", { "../lib/adminDb": { adminAction }, "../lib/seasons": await load("src/lib/seasons.js") }, "Switch");
  const Screen = await component("src/admin/PayOnSwitch.jsx", { "../lib/adminDb": { adminAction }, "../lib/payOff": { keepPayOff: (o) => kept.push(o) }, "../lib/payWays": real, "./SeasonsSettings": { Switch } });
  const s = draw(Screen, { way: "zelle", detail });
  await settle();
  return { s, asked, kept };
}
const theSwitch = (s) => s.find((n) => n.props.role === "switch")[0];

test("Admin: each of the three has its own elegant switch; nothing saved reads On; a tap saves it at once and the shop in this tab follows", async () => {
  const { s, asked, kept } = await switchScreen([]);
  assert.deepEqual([theSwitch(s).props["aria-label"], theSwitch(s).props["aria-checked"], s.text(theSwitch(s))], ["Offer Zelle at checkout", true, "On"]);
  assert.match(s.text(), /Offer at checkout Off hides it from buyers; your details stay saved\./);
  theSwitch(s).props.onClick();
  await settle();
  assert.deepEqual(asked.at(-1), ["pay-ways-set", { way: "zelle", on: false }]);
  assert.deepEqual(kept.at(-1), ["zelle"]);
  assert.equal(theSwitch(s).props["aria-checked"], false);
  assert.match(s.text(), /✓ Zelle is hidden from buyers\. Your details stay saved\./);
  theSwitch(s).props.onClick();
  await settle();
  assert.deepEqual([asked.at(-1), kept.at(-1)], [["pay-ways-set", { way: "zelle", on: true }], []]);
  assert.match(s.text(), /✓ Zelle is offered at checkout\./);
  s.close();
  const form = read("src/admin/SettingsForm.jsx");
  for (const [way, box] of [["zelle", "zelleContact"], ["venmo", "venmoHandle"], ["cashapp", "cashAppHandle"]]) {
    assert.ok(form.includes(`<PayOnSwitch way="${way}" detail={s.${box}} />`), `${way}: its switch, with its own box`);
  }
});

test("Admin: On with the box empty says what is missing; a switch that can't be read can't be changed; a failed save says so", async () => {
  const empty = await switchScreen([], "");
  assert.match(empty.s.text(), /Buyers will see Zelle once your email or phone below is filled in and saved\./);
  empty.s.close();
  const full = await switchScreen([]);
  assert.doesNotMatch(full.s.text(), /Buyers will see/, "control: filled in, nothing to say");
  full.s.close();
  const unread = await quiet(() => switchScreen(null, FILLED.zelleContact, { fail: { status: 500 } }));
  assert.equal(theSwitch(unread.s).props.disabled, true);
  assert.deepEqual(unread.s.alerts(), ["This switch couldn't be read just now, so it can't be changed yet. Reload the page, then try again."]);
  unread.s.close();
  const css = read("src/seasons.css").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.deepEqual([...css.matchAll(/font-size:(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1])).filter((n) => n < 16), []);
  assert.doesNotMatch(read("src/admin/PayOnSwitch.jsx"), /\b(alert|confirm|prompt)\(/);
});

// ── the marks beside the ways to pay ────────────────────────────────

test("the marks beside the ways to pay: every word at 14px or more, each drawn one unit to one pixel, so 14 is what the eye reads", () => {
  const marks = read("src/components/PayMarks.jsx");
  const svgs = [...marks.matchAll(/const (\w+) = (<svg[\s\S]*?<\/svg>);/g)];
  assert.equal(svgs.length, 8, "control: the marks are read");
  const sizes = svgs.flatMap(([, , svg]) => [...svg.matchAll(/<text[^>]*fontSize="([\d.]+)"/g)].map((m) => Number(m[1])));
  assert.ok(sizes.length >= 6, `control: the words are read (${sizes.length})`);
  assert.deepEqual(sizes.filter((n) => n < 14), []);
  for (const [, name, svg] of svgs) {
    const [, w, h] = svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
    assert.ok(svg.includes(`width="${w}" height="${h}"`), `${name}: drawn at its own size (${w}×${h})`);
  }
  const rule = read("src/index.css").match(/\.pay-row-marks svg \{([^}]*)\}/)[1];
  assert.doesNotMatch(rule, /(^|;)\s*(width|height)\s*:/, "no squeezing it smaller");
  assert.match(read("src/components/PayRows.jsx"), /pay-row-marks/, "control: the rows use them");
});
