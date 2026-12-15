// The shop's email (Andy, 2026-12-02: "support@fonkiart.com which should go to fonkiart@gmail.com !"):
// every place a buyer sees the shop's email shows support@fonkiart.com, written ONCE (src/lib/shopEmail.js).
// Before, the Privacy and Contact pages showed Settings' "Zelle Email or Phone" (a phone there showed no
// email at all), and the checkout, the invoice page and the buyers' emails showed the address the emails
// are sent from. Two things keep their own address on purpose:
//  - the Zelle line: money goes wherever Zelle has it registered, so it keeps Settings' zelleContact;
//  - the shop's insides: ADMIN_EMAIL (its own notices, who may sign in as Admin) and Admin's screens.
// FAKE data only: every person and email is made up, and nothing is sent anywhere.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const load = async (p) => { assert.ok(existsSync(new URL(p, root)), `${p} is there`); return import(new URL(p, root).href); };
const walk = (dir) => readdirSync(new URL(`${dir}/`, root), { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(`${dir}/${d.name}`) : [`${dir}/${d.name}`]));
const code = [...walk("src"), ...walk("api")].filter((f) => /\.jsx?$/.test(f)).concat("index.html");
// Admin's own screens: only the people who run Fonkiart see them.
const buyerSide = code.filter((f) => !f.startsWith("src/admin/"));
// The file that sets it names what it is not, so the scans below leave it out.
const others = buyerSide.filter((f) => f !== "src/lib/shopEmail.js");
const SHOP = "support@fonkiart.com";
const GMAIL = "fonkiart@gmail.com";
const PHONE = "305-555-0100";

test("one place: the shop's email is written once, in src/lib/shopEmail.js", async () => {
  const { SHOP_EMAIL } = await load("src/lib/shopEmail.js");
  assert.equal(SHOP_EMAIL, SHOP);
  assert.ok(code.length > 100, "the code was read");
  assert.deepEqual(code.filter((f) => read(f).includes(SHOP)), ["src/lib/shopEmail.js"], "everywhere else reads SHOP_EMAIL");
});

test("no buyer-facing file shows the shop's Gmail address: only the shop's insides keep it", () => {
  // Each line that may still name it, and why.
  const INSIDE = {
    "api/_lib/adminSecret.js": /^export const ADMIN_EMAIL = "fonkiart@gmail\.com";$/, // where the shop's own notices go
    "src/lib/adminAuth.js": /^export const ADMIN_EMAIL = "fonkiart@gmail\.com";$/, // the browser's copy, to know Admin
    "src/components/BuyerAuthModal.jsx": /^const ADMIN_EMAIL = "fonkiart@gmail\.com";$/, // Admin signs in at the same window
    "src/App.jsx": /isAdmin=\{user\?\.email\?\.toLowerCase\(\) === "fonkiart@gmail\.com"\}/, // the Collectors Room knows Admin
    "api/_lib/reminders.js": /^\/\/ fonkiart@gmail\.com whenever/, // a note in the code: the daily reminder goes to the shop
    "src/lib/shopEmail.js": /"support@fonkiart\.com which should go to fonkiart@gmail\.com !"/, // Andy's own words, where it is set
  };
  const found = buyerSide.flatMap((f) => read(f).split("\n").filter((l) => l.includes(GMAIL)).map((l) => [f, l.trim()]));
  assert.ok(found.length >= Object.keys(INSIDE).length, "control: the scan finds the ones kept on purpose");
  for (const [f, l] of found) assert.ok(INSIDE[f]?.test(l), `${f} shows ${GMAIL}: ${l.slice(0, 160)}`);
});

test("the Zelle payee is read only to pay by Zelle", () => {
  const reads = others.filter((f) => /zelleContact/.test(read(f)));
  assert.deepEqual(reads.sort(), ["src/components/CheckoutModal.jsx", "src/constants.js", "src/lib/invoiceView.js", "src/lib/payWays.js"], "not the Privacy or Contact page");
  // payee(...) draws the big zelle-contact line, with its Copy (src/components/CheckoutModal.jsx).
  for (const l of read("src/components/CheckoutModal.jsx").split("\n").filter((x) => x.includes("zelleContact"))) assert.match(l, /zelle-contact|→ Zelle|payee\(settings\.zelleContact\)/, l.trim().slice(0, 160));
  assert.match(read("src/lib/invoiceView.js"), /const zelle {3}= allowed\("zelle"\) {3}\? \(val\(order\.zelle_contact\) \|\| val\(settings\.zelleContact\)\) : null;/);
});

test("the Zelle line still shows Settings' Zelle email or phone, whatever it is", async () => {
  const { paymentOptions } = await load("src/lib/invoiceView.js");
  for (const zelle of [PHONE, "zelle-payee@example.com"]) assert.equal(paymentOptions({}, { zelleContact: zelle }).zelle, zelle);
  assert.match(read("src/components/CheckoutModal.jsx"), /Send to this \{settings\.zelleLabel\}:<\/div>\{payee\(settings\.zelleContact\)\}/, "the address to send the money to");
  assert.match(read("src/components/CheckoutModal.jsx"), /const payee = \(handle\) => \(\s*<div className="pay-to"><div className="zelle-contact"><Handle text=\{handle\} \/>/, "large, as it is");
  assert.match(read("src/components/CheckoutModal.jsx"), /Send <strong>\$\{Number\(amountDue\|\|0\)\.toLocaleString\(\)\}<\/strong> to <strong><Handle text=\{settings\.zelleContact\} \/><\/strong>/);
});

test("the address the emails are sent from is never shown to a buyer on the site", () => {
  const shows = others.filter((f) => f !== "src/lib/supabase.js" && /BREVO_SENDER/.test(read(f)) && f.startsWith("src/"));
  assert.deepEqual(shows, [], "the checkout and the invoice page say support@ instead");
  for (const f of ["src/components/CheckoutModal.jsx", "src/pages/InvoicePage.jsx", "src/pages/ContactPage.jsx", "src/pages/PrivacyPage.jsx", "src/pages/BuyerDashboard.jsx"]) {
    assert.match(read(f), /^import \{ SHOP_EMAIL \} from "\.\.\/lib\/shopEmail";$/m, f);
  }
});

test("the buyers' emails say support@fonkiart.com, whatever address they are sent from", async () => {
  const T = await load("api/_lib/emails.js");
  const AE = await load("src/lib/adminEmails.js");
  const ORDER = { id: 7, client_name: "Ana Test", item_title: "Test Tide", amount: 950, status: "shipped", tracking_carrier: "usps", tracking_number: "9400100000000000000000" };
  const built = {
    "order received": T.orderBuyer({ firstName: "Ana", orderRef: "FA-1752", items: [{ title: "Test Tide", amount: 950 }], total: 950, applied: "", addr: "", sender: GMAIL }),
    "price inquiry": T.inquiryBuyer({ name: "Ana Test", artTitle: "Test Tide", sender: GMAIL }),
    "contact form": T.contactBuyer({ name: "Ana Test", message: "hi", sender: GMAIL }),
    "invoice, from Admin": AE.invoiceEmail({ invNum: "FA-1752", invDate: "December 2, 2026", firstName: "Ana", itemTitle: "Test Tide", notes: "", dueDate: "", amount: 950, link: "https://fonkiart.com/?invoice=x", sender: GMAIL }).content,
    "order status, from Admin": AE.statusEmailFor({ status: "shipped", order: ORDER, name: "Ana", sender: GMAIL }).content,
  };
  for (const [what, html] of Object.entries(built)) {
    assert.ok(html.includes(`href="mailto:${SHOP}"`) && html.includes(`>${SHOP}</a>`), `${what}: support@ to write to`);
    assert.ok(!html.includes(GMAIL), `${what}: never the Gmail inbox`);
  }
});

test("the contact form: the buyer's copy says support@, and the shop's own copy still goes to the shop's inbox", async () => {
  const { opRequest } = await load("api/_lib/storeOps.js");
  const sent = [];
  const mail = { sender: GMAIL, send: async (m) => { sent.push(m); return {}; } };
  const db = { from: () => ({ insert: async () => ({ error: null }) }) };
  const keep = console.log; console.log = () => {};
  try { await opRequest(db, { kind: "contact", name: "Ana Test", email: "ana@example.com", message: "Please erase what you keep about me." }, mail); } finally { console.log = keep; }
  assert.deepEqual(sent.map((m) => m.to), [GMAIL, "ana@example.com"], "the shop is told first, at its own inbox");
  const buyer = sent[1].htmlContent;
  assert.ok(buyer.includes(`href="mailto:${SHOP}"`) && !buyer.includes(GMAIL));
});
