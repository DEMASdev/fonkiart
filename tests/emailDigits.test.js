// Numbers that are easy to read and to type: in an email, a coupon code and a total are never in Georgia,
// whose numbers are the old kind (small, and hanging below the line). FAKE data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { load, read } from "./parts/screen.js";

const NUMBERS = /font-family:([^;"]+);[^"]*"[^>]*>(?:[^<]*?)(\$[\d,.]+|FK-[\w-]+)/g;
test("every code and every big total in the shop's emails is in Arial, whose numbers stand level", async () => {
  const T = await load("api/_lib/emails.js");
  const code = T.welcomeCoupon({ code: "FK-7QMR-K2PD", discount: 15, verifyLink: "https://fonkiart.com/", unsubscribe: "https://fonkiart.com/?unsubscribe=x" });
  assert.match(code, /font-family:Arial[^"]*"[^>]*>FK-7QMR-K2PD</, "the code");
  assert.doesNotMatch(code, /font-family:Georgia[^"]*"[^>]*>FK-/);
  const order = T.orderBuyer({ firstName: "Ana", orderRef: "FA-1752", items: [{ title: "Ocean", amount: 950 }], total: 950, applied: "", addr: "", sender: "shop@fonkiart.com" });
  assert.match(order, /font-family:Arial[^"]*"[^>]*>Total: \$950/);
  const { invoiceEmail } = await load("src/lib/adminEmails.js");
  const invoice = invoiceEmail({ invNum: "FA-1752", invDate: "Nov 24, 2026", firstName: "Ana", itemTitle: "Ocean", notes: "", dueDate: "", amount: 950, link: "https://fonkiart.com/?invoice=x", sender: "shop@fonkiart.com" }).content;
  assert.match(invoice, /Total Due<\/td><td style="[^"]*font-family:Arial[^"]*">\$950/);
  for (const html of [code, order, invoice]) for (const [, face, what] of html.matchAll(NUMBERS)) assert.doesNotMatch(face, /Georgia/, what);
  assert.ok([...'<div style="font-family:Georgia,serif;font-size:31px;">FK-AAAA-BBBB</div>'.matchAll(NUMBERS)].some(([, face]) => /Georgia/.test(face)), "control: it sees one in Georgia");
});
test("the code fits one line on a phone at its size, and is as big as 31px whenever it fits", async () => {
  const { codePx, CODE_PX } = await load("src/lib/couponCode.js");
  assert.equal(CODE_PX, 31);
  const src = read("src/lib/couponCode.js");
  const em = Object.fromEntries([...src.slice(src.indexOf("const EM = {"), src.indexOf("};", src.indexOf("const EM = {"))).matchAll(/"?([A-Z0-9-])"?: ([\d.]+)/g)].map(([, k, v]) => [k, Number(v)]));
  assert.equal(Object.keys(em).length, 37, "every letter, every number and the dash");
  const wide = (code, px) => [...code].reduce((sum, c) => sum + em[c] * px + 1, 0);
  for (const code of ["FK-7QMR-K2PD", "FK-WMWX-WGQM", "FK-WWWW-WWWW", "FK-1111-1111", "FK-IIII-IIII"]) {
    const px = codePx(code);
    assert.ok(wide(code, px) <= 272 || px === 20, `${code} at ${px}`);
    assert.ok(px === 31 || wide(code, px + 1) > 272, `${code}: no bigger size fits`);
  }
  assert.equal(codePx("FK-7QMR-K2PD"), 31);
});
test("15% of $950 is $142 off on the screen and in the order: the same sums, imported, never copied", async () => {
  const { couponPrices } = await load("src/lib/couponSize.js");
  const cut = couponPrices([950], [{ percent: 15 }]);
  assert.deepEqual([cut.amounts, cut.total, cut.off], [[808], 808, 142]);
  for (const f of ["src/components/CheckoutModal.jsx", "api/_lib/storeOps.js", "api/_lib/cartCheckout.js"]) assert.match(read(f), /import \{[^}]*couponPrices[^}]*\} from "[^"]*couponSize/, f);
});
