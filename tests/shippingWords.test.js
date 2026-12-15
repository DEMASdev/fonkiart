// What the shop says about shipping and tax, against what Andy ruled (2026-12-02):
//   shipping: "for now yes we pay for shipping expenses for now but we don't say anything about it for now",
//             and "and yes keep worlwide !"
//   sales tax: "No, not yet" (checkout charges none).
// So no "Contact Us for Shipping Rates" on the strip at the top, no "Taxes and shipping calculated at
// checkout" in the Cart, and Admin's Pending Tasks no longer ask him to decide a flat rate or whether to ship
// abroad: both were decided. Fails on 02c85f1 (the strip, the Cart and the two tasks).
// api/_lib/emails.js is left out on purpose: the email branch owns it today; its "reach out about shipping
// within 24–48 hours" line waits for that push.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { part } from "./parts/screen.js";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const walk = (dir) => readdirSync(new URL(`${dir}/`, root), { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(`${dir}/${d.name}`) : [`${dir}/${d.name}`]));
const LEFT_OUT = new Set(["api/_lib/emails.js"]);
const files = [...walk("src"), ...walk("api")].filter((f) => /\.(jsx?|css|html)$/.test(f) && !LEFT_OUT.has(f)).concat("index.html");

const SAID = [
  ["shipping rates", /shipping\s+rates?\b/i],
  ["shipping calculated", /shipping\s+(?:is\s+|are\s+|costs?\s+)?calculated/i],
  ["taxes … calculated", /\btax(?:es)?\b[^.\n]{0,60}\bcalculated/i],
];
const hits = (text) => SAID.filter(([, re]) => re.test(text)).map(([name]) => name);

test("the scan's own controls: it sees the old words however they're put, and not ordinary ones", () => {
  assert.deepEqual(hits("Contact Us for Shipping Rates"), ["shipping rates"]);
  assert.deepEqual(hits("Taxes and shipping calculated at checkout"), ["shipping calculated", "taxes … calculated"]);
  assert.deepEqual(hits("Shipping is calculated at checkout"), ["shipping calculated"]);
  assert.deepEqual(hits("Tax will be calculated when you pay"), ["taxes … calculated"]);
  assert.deepEqual(hits("Ships Worldwide"), []);
  assert.deepEqual(hits("Have a coupon code? Add it at checkout."), []);
  assert.deepEqual(hits("Each piece's amount, what they add up to"), []);
  assert.ok(files.length > 100, `it reads the whole of src/ and api/: ${files.length} files`);
  assert.ok(files.includes("src/components/MarqueeStrip.jsx") && files.includes("src/pages/CartPage.jsx") && files.includes("api/_lib/cartEmails.js"));
  assert.ok(!files.includes("api/_lib/emails.js"), "the email branch's file, left out on purpose");
});

test("nowhere in src/ or api/: shipping rates, shipping calculated, taxes calculated", () => {
  const found = files.flatMap((f) => read(f).split("\n").map((line, i) => [f, i + 1, line]).filter(([, , line]) => hits(line).length)).map(([f, n, line]) => `${f}:${n}: ${line.trim().slice(0, 90)}`);
  assert.deepEqual(found, []);
});

test("the strip at the top: still Ships Worldwide, and not a word about what shipping costs", () => {
  const strip = read("src/components/MarqueeStrip.jsx");
  const msgs = JSON.parse(strip.match(/const msgs = (\[[^\]]*\]);/)[1]);
  assert.ok(msgs.includes("Ships Worldwide"), "worldwide stays (Andy's ruling)");
  for (const m of msgs) assert.doesNotMatch(m, /\$|\b(free|cost|costs|fee|fees|rate|rates|price|prices|charge|tax|taxes|shipping)\b/i, m);
});

test("the Cart: its line says only what is true at checkout, where the coupon box really is", () => {
  const cart = read("src/pages/CartPage.jsx");
  assert.match(cart, /<p className="cart-page-note">Have a coupon code\? Add it at checkout\.<\/p>/);
  assert.doesNotMatch(cart, /cart-page-tax-note/);
  assert.match(read("src/components/CheckoutModal.jsx"), /<p className="checkout-coupon-label">Coupon Code <span>\(optional\)<\/span><\/p>/, "the checkout's first step has the coupon box");
  assert.match(read("src/index.css"), /\n\.cart-page-note \{ font-size:16px;[^}]*\}/, "16px, as before");
});

test("Admin's Pending Tasks: the flat rate and shipping abroad are gone (both decided); the rest untouched", async () => {
  const icon = () => null;
  const c = await part("src/constants.js", { "lucide-react": { Home: icon, LayoutGrid: icon, Handshake: icon, Mail: icon, Heart: icon, Sparkles: icon, Tag: icon, Archive: icon, Layers: icon, Image: icon } });
  const ids = c.ADMIN_TASKS.map((t) => t.id);
  assert.deepEqual(ids, ["venmo", "cashapp", "paypal", "zelle", "stripe", "social", "photos", "about", "ship-tax", "ship-scope"]);
  for (const t of c.ADMIN_TASKS) assert.doesNotMatch(`${t.text} ${t.note || ""}`, /flat rate|ship internationally/i, t.text);
});
