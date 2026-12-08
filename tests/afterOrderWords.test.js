// What the buyer reads after ordering (Andy, 2026-12-08): the shop confirms within 24–48 hours, packs the piece
// with care and sends a tracking number. No "reach out about shipping" (it sounded like a shipping talk or a
// charge; the shop pays shipping and says nothing about it, and every piece ships tracked). Two places: the
// order email (api/_lib/emails.js) and the "Thank you!" screen (src/components/CheckoutModal.jsx).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { orderBuyer } from "../api/_lib/emails.js";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");

const ONE = "We will confirm your order within 24–48 hours, then carefully pack your piece so it arrives as beautifully as it left the studio. Your tracking number will follow as soon as it ships.";
const MANY = "We will confirm your order within 24–48 hours, then carefully pack your pieces so they arrive as beautifully as they left the studio. Your tracking number will follow as soon as they ship.";
const OLD = /reach out about shipping/i;
const order = (n) => ({ firstName: "Ana", orderRef: "FA-1", items: Array.from({ length: n }, (_, i) => ({ title: `Piece ${i + 1}`, amount: 100 })), total: 100 * n, applied: "", addr: "" });
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");

test("positive control: the old words are caught by the check", () => {
  assert.match("Fonkiart will confirm and reach out about shipping within 24–48 hours.", OLD);
  assert.ok(!text("<p>Your tracking number will follow</p>").match(OLD));
});

test("the order email: the new words, one piece", () => {
  const t = text(orderBuyer(order(1)));
  assert.ok(t.includes(`Your order has been received. ${ONE}`), t);
  assert.doesNotMatch(t, OLD);
});

test("the order email: the new words, several pieces", () => {
  const t = text(orderBuyer(order(3)));
  assert.ok(t.includes(`Your order has been received. ${MANY}`), t);
  assert.doesNotMatch(t, OLD);
});

test("the Thank you! screen: the new words in the source, singular and plural, and not the old", () => {
  const src = read("src/components/CheckoutModal.jsx");
  const m = src.match(/Your order for <strong>\{itemsLabel\}<\/strong> has been received\.<br \/>\s*(We will confirm[^\n]*)\n/);
  assert.ok(m, "the second line sits under the first");
  // Evaluate the line's {…} pieces for 1 and for 3 items, exactly as the screen would.
  const line = (items) => m[1].replace(/\{([^}]*)\}/g, (_, js) => new Function("items", `return ${js}`)(items));
  assert.equal(line([{}]), ONE);
  assert.equal(line([{}, {}, {}]), MANY);
  assert.doesNotMatch(src, OLD);
});

test("nowhere in src/ or api/ (not the built copies): reach out about shipping", () => {
  for (const f of ["api/_lib/emails.js", "src/components/CheckoutModal.jsx"]) assert.doesNotMatch(read(f), OLD, f);
});
