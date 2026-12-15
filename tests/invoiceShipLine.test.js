// The invoice EMAIL says what the invoice PAGE says under the total: "Shipping is included, with our compliments."
// (Andy, 2026-12-14: "for now we pay shipping ... first free for the client"). Round A put it on the page only, so a
// collector read it after tapping through, never in the email that brought them there. Now:
//   - the email has it right under its Total Due, in the page's own quiet italic, 16px or more;
//   - by the page's own rule: not on a pickup or hand delivery (src/lib/tracking.js isPickup), where nothing ships;
//   - from ONE sentence (src/lib/salesTerms.js shipFreeLine), so the page and the email can never say two things;
//   - Admin -> Orders' "Send Invoice" hands the order's pickup to the email;
//   - no charge is named anywhere: there is none.
// Control: on 9f7a494, before this change, the first, third and fourth tests fail. FAKE data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { invoiceEmail } from "../src/lib/adminEmails.js";
import { SHIP_FREE, shipFreeLine } from "../src/lib/salesTerms.js";
import { isPickup, PICKUP } from "../src/lib/tracking.js";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const BASE = { invNum: "FA-1752", invDate: "December 15, 2026", firstName: "Ana", itemTitle: "Tide Pool Study", notes: "", dueDate: "", amount: 950, link: "https://fonkiart.com/?invoice=x" };
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();

test("the invoice email says shipping is included, right under the Total Due, in quiet italic at 16px or more", () => {
  const { content } = invoiceEmail(BASE);
  assert.equal(SHIP_FREE, "Shipping is included, with our compliments.");
  assert.match(text(content), /Total Due \$950 Shipping is included, with our compliments\. You pay after you confirm\./, "under the total, before the ways to pay");
  assert.equal(content.split(SHIP_FREE).length - 1, 1, "once");
  const cell = content.match(/<td colspan="2" style="([^"]*)">Shipping is included/);
  assert.ok(cell, "its own row in the total's table, across both columns");
  assert.match(cell[1], /font-style:italic/);
  assert.match(cell[1], /text-align:right/, "under the amount, as on the page");
  assert.ok(Number(cell[1].match(/font-size:(\d+)px/)[1]) >= 16, "16px or more");
  assert.doesNotMatch(content, /shipping (fee|cost|charge)|\+ shipping|plus shipping/i, "no charge is named");
});

test("a pickup or hand delivery: the email says nothing of shipping, as the page", () => {
  const { content } = invoiceEmail({ ...BASE, pickup: true });
  assert.doesNotMatch(content, /Shipping/);
  assert.match(text(content), /Total Due \$950 You pay after you confirm\./, "control: the total is there, and the rest as before");
  assert.equal(shipFreeLine(true), "");
  assert.equal(shipFreeLine(false), SHIP_FREE);
  assert.equal(shipFreeLine(isPickup({ tracking_carrier: PICKUP })), "", "the page's own reading of a pickup");
  assert.equal(shipFreeLine(isPickup({ tracking_carrier: "usps" })), SHIP_FREE);
  assert.equal(shipFreeLine(isPickup({})), SHIP_FREE, "nothing chosen yet: it ships");
});

test("one sentence, one rule: the page and the email both read src/lib/salesTerms.js, and no other copy is kept", () => {
  const page = read("src/pages/InvoicePage.jsx");
  const email = read("src/lib/adminEmails.js");
  for (const [name, src] of [["the invoice page", page], ["the invoice email", email]]) {
    assert.match(src, /import \{[^}]*\bshipFreeLine\b[^}]*\} from "\.\.?\/(lib\/)?salesTerms(\.js)?";/, `${name} imports it`);
    assert.doesNotMatch(src, /with our compliments/, `${name} keeps no copy of its own`);
  }
  assert.match(page, /const shipLine = shipFreeLine\(isPickup\(order\)\);/, "the page: by the order's pickup");
  assert.equal((page.match(/\{shipLine && <(span|p) className="(inv-strip-ship|invoice-ship-free)">\{shipLine\}<\/\1>\}/g) || []).length, 2, "the computer's side and the phone's strip");
  assert.match(email, /const ship = shipFreeLine\(pickup\);/, "the email: by the pickup it is handed");
  // Control: the check sees a copy when there is one.
  assert.match('const SHIP_FREE = "Shipping is included, with our compliments.";', /with our compliments/);
});

test("Admin -> Orders' Send Invoice hands the order's pickup to the email", () => {
  const orders = read("src/admin/OrdersTab.jsx");
  const call = orders.slice(orders.indexOf("const buildInvoiceEmail = (order, link) => invoiceEmail({"), orders.indexOf("});", orders.indexOf("const buildInvoiceEmail")));
  assert.ok(call.length > 0, "the call is found");
  assert.match(call, /\n\s*pickup: isPickup\(order\),\n/);
  assert.match(orders, /import \{[^}]*\bisPickup\b[^}]*\} from "\.\.\/lib\/tracking";/);
});
