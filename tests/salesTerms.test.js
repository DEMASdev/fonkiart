// All sales are final (Andy, 2026-12-02: "all sales are final"), and what to do if a piece arrives
// damaged (the words he picked the same day, 110bm). Said before any money moves, on the checkout's
// payment step and on the invoice page (tests/checkout-flow.test.js, "ALL SALES ARE FINAL"), and again in
// the emails a buyer gets once they have paid, Admin's own Paid email too, under the order's details: here. Written once (src/lib/salesTerms.js), with the shop's
// email from src/lib/shopEmail.js. Nothing about shipping costs (Andy: the shop pays it, and says nothing).
// FAKE data only: every person and email is made up, and nothing is sent anywhere.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const load = async (p) => { assert.ok(existsSync(new URL(p, root)), `${p} is there`); return import(new URL(p, root).href); };
const walk = (dir) => readdirSync(new URL(`${dir}/`, root), { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(`${dir}/${d.name}`) : [`${dir}/${d.name}`]));
const WORDS = "All sales are final. If your piece arrives damaged, email support@fonkiart.com with photos within 48 hours of delivery and we'll replace it or refund you.";
// As the emails write it: escaped, the apostrophe too.
const IN_EMAIL = WORDS.replace("we'll", "we&#39;ll");

test("the words: Andy's, written once, with the shop's own email, and nothing about shipping costs", async () => {
  const { SALES_FINAL, DAMAGED, SALES_TERMS } = await load("src/lib/salesTerms.js");
  assert.equal(SALES_FINAL, "All sales are final.");
  assert.equal(DAMAGED, "If your piece arrives damaged, email support@fonkiart.com with photos within 48 hours of delivery and we'll replace it or refund you.");
  assert.equal(SALES_TERMS, WORDS);
  assert.match(read("src/lib/salesTerms.js"), /\$\{SHOP_EMAIL\}/, "the email from src/lib/shopEmail.js, never a second copy");
  assert.doesNotMatch(WORDS, /shipping|postage|cost|free/i);
  const code = [...walk("src"), ...walk("api")].filter((f) => /\.jsx?$/.test(f));
  assert.deepEqual(code.filter((f) => /All sales are final|arrives damaged/.test(read(f))), ["src/lib/salesTerms.js"], "said everywhere from that one place");
});

const ORDER_BUYER = { firstName: "Ana", orderRef: "FA-1752", items: [{ title: "Test Tide", amount: 950 }], total: 950, applied: "", addr: "1 Test St, Testville, FL 33000" };

test("the buyer's emails after paying say it, once, right under the order's details", async () => {
  const T = await load("api/_lib/emails.js");
  const CE = await load("api/_lib/cartEmails.js");
  const built = {
    "Zelle, Venmo or Cash App: Order Received": [T.orderBuyer(ORDER_BUYER), "Ship to:</strong> 1 Test St, Testville, FL 33000</p></div>"],
    "a Cart paid by card: Payment received": [CE.cartReceived({ ref: "FA-1739", lines: [{ title: "Test Tide", amount: 950 }], total: 950, name: "Ana Test", method: "card" }), "<strong>Paid with:</strong> Card</p></div>"],
    "an invoice paid by card: Payment received": [T.paymentReceived({ order: { client_name: "Ana Test", amount: 950, item_title: "Test Tide", paid_method: "card" }, invNum: "FA-1752" }), "<strong>Paid with:</strong> Card</p></div>"],
  };
  for (const [what, [html, details]] of Object.entries(built)) {
    const at = html.indexOf(IN_EMAIL);
    assert.ok(at > 0, `${what}: said`);
    assert.equal(html.indexOf(IN_EMAIL, at + 1), -1, `${what}: once`);
    const end = html.indexOf(details);
    assert.ok(end > 0, `${what}: the order's details are there`);
    assert.match(html.slice(end + details.length, at), /^<p style="[^"]*font-size:16px;[^"]*">$/, `${what}: the very next line, in the emails' own small words`);
  }
});

test("the emails that are not a paid order don't say it", async () => {
  const T = await load("api/_lib/emails.js");
  for (const [what, html] of [["price inquiry", T.inquiryBuyer({ name: "Ana Test", artTitle: "Test Tide" })], ["contact form", T.contactBuyer({ name: "Ana Test", message: "hi" })]]) {
    assert.ok(!html.includes(IN_EMAIL) && !/All sales are final/.test(html), what);
  }
});

test("Admin's Paid email (an order marked paid by hand) says it too, once, right under the message about the order; Admin's other emails to a buyer don't", async () => {
  const AE = await load("src/lib/adminEmails.js");
  const ORDER = { item_title: "Test Tide", tracking_carrier: "usps", tracking_number: "9400100000000000000000" };
  const paid = AE.statusEmailFor({ status: "paid", order: ORDER, name: "Ana Test" }).content;
  const at = paid.indexOf(IN_EMAIL);
  assert.ok(at > 0, "said");
  assert.equal(paid.indexOf(IN_EMAIL, at + 1), -1, "once");
  const message = "We received your payment for <strong>Test Tide</strong>. We will be sending you a tracking number or delivery updates if shipping is needed.</p>";
  const end = paid.indexOf(message);
  assert.ok(end > 0, "the message about the order is there");
  assert.match(paid.slice(end + message.length, at), /^<p style="[^"]*font-size:16px;[^"]*">$/, "the very next line, in the emails' own small words");
  for (const status of ["confirmed", "shipped", "delivered"]) {
    const html = AE.statusEmailFor({ status, order: ORDER, name: "Ana Test" }).content;
    assert.ok(!html.includes(IN_EMAIL) && !/All sales are final/.test(html), status);
  }
});
