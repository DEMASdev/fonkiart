// The checkout as a gallery wall (src/components/CheckoutModal.jsx, src/index.css), for the Cart's
// checkout page and the Collectors Room's Purchase window alike. Andy, 2026-11-21: "rethink that page
// if you haven't , make it nicer simpler more intuitive and artsy without making the art the person is
// buying small and 2nd page/hand". The art being bought is the biggest thing on the screen at every
// step, framed, with its label; on a computer it is the left half and the steps the right; on a phone
// the left column beside the step for where to send it and how to pay, and on the payment step a small
// header over the steps, which have the whole width (2026-12-15); the steps ask one thing each.
// What is drawn is checked in tests/checkout-flow.test.js ("GALLERY"); WHERE it sits is CSS, pinned
// here. Measured in a browser at 375 and 1280 wide when it was made. Each test but the first fails
// on the checkout before (7587d64: the shop counter, the order one tapped line on a phone) and on the
// live one (8d85f29: a small picture beside the title, four boxed tiles with emoji). The phone's art
// on the left (2026-11-22) fails on 3d36fc7, the checkout before it, where a phone stacked them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const css = read("src/index.css");
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// The body of the first `@media <query> {` block, as written in src/index.css (null if missing).
function media(query) {
  const at = css.indexOf(`@media ${query} {`);
  if (at < 0) return null;
  let depth = 0;
  for (let i = css.indexOf("{", at); i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}" && --depth === 0) return css.slice(css.indexOf("{", at) + 1, i);
  }
  return null;
}
// One rule's body inside a block of CSS: "sel { ... }" (null if missing).
const rule = (block, sel) => ((block || "").match(new RegExp(`(?:^|\\n)\\s*${esc(sel)} \\{\\s*([^}]*)\\}`)) || [])[1] ?? null;
// The gallery's own part of src/index.css: from its heading to the next section.
const gallery = (() => {
  const a = css.indexOf("/* The checkout as a gallery wall");
  const b = css.indexOf("/* Admin -> Settings -> Stripe", a);
  return a < 0 || b < 0 ? "" : css.slice(a, b);
})();

// The ways to pay's own part of src/index.css (the Cart's checkout and the invoice page share it).
const payRowsCss = (() => {
  const a = css.indexOf("/* The ways to pay, as rows");
  const b = css.indexOf("/* Admin -> Settings -> Stripe", a);
  return a < 0 || b < 0 ? "" : css.slice(a, b);
})();
// Contrast of two #rrggbb colours (WCAG): 4.5 or more reads as body text.
function contrast(a, b) {
  const lum = (h) => {
    const [r, g, bl] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

test("the rule readers themselves: they find a rule in a block, and say null when it is missing", () => {
  const block = "\n  .a { color:red; }\n  .a .b { color:blue; }\n";
  assert.equal(rule(block, ".a"), "color:red; ");
  assert.equal(rule(block, ".a .b"), "color:blue; ");
  assert.equal(rule(block, ".c"), null);
  assert.equal(rule(null, ".a"), null);
});

test("a computer (900px and wider): two halves, the art on the left (one piece kept in view), a thin gold line, the steps on the right", () => {
  const wide = media("(min-width:900px)");
  assert.ok(wide, "the computer's block is in src/index.css");
  const box = rule(wide, ".checkout.checkout-gallery");
  assert.ok(box, "the checkout (the Cart's page and the Purchase window) is the gallery");
  assert.match(box, /max-width:1100px;display:grid;grid-template-columns:minmax\(0,1fr\) minmax\(0,1fr\);/, "the art half, the steps half");
  assert.match(box, /background:linear-gradient\(90deg, var\(--wall\) 50%, var\(--line\) 50%, var\(--line\) calc\(50% \+ 1px\), #fff calc\(50% \+ 1px\)\);/, "the wall, a thin gold line, the steps on white");
  assert.match(rule(wide, ".checkout-wall") || "", /position:sticky;top:0;/, "the art stays in view while the steps scroll (the pop-up scrolls in its own box)");
  assert.match(rule(wide, ".checkout-gallery.checkout-fullpage .checkout-wall") || "", /top:calc\(var\(--marquee\) \+ var\(--topbar\) \+ 16px\);/, "on the Cart's page, below the shop's bars");
  assert.match(rule(gallery, ".checkout-gallery.checkout-fullpage") || "", /max-height:none;overflow:visible;/, "the Cart's checkout is a page, not a box with its own scroll: else the art could not stay in view, and a pop-up's 90vh would cut the wall short");
  assert.match(rule(wide, ".checkout-wall.is-many") || "", /position:static;/, "several pieces stack, each big, and scroll with the page");
  assert.match(rule(wide, ".checkout-piece-pic") || "", /max-height:min\(calc\(90vh - 300px\), 560px\);/, "the picture as big as the window allows");
  assert.match(rule(wide, ".checkout-wall.is-many .checkout-piece-pic") || "", /max-height:min\(46vh, 440px\);/, "several: each still big");
});

test("a tablet (under 900px), and a phone beside Stripe's own form: the art first, full width; several pieces side by side, to swipe; on a phone the Purchase window is the whole screen", () => {
  assert.match(rule(gallery, ".checkout-wall") || "", /background:var\(--wall\);padding:58px 20px 28px;/, "the art first, on the wall, with room above it for the ✕");
  assert.match(rule(gallery, ".checkout-piece-pic") || "", /max-width:100%;max-height:44vh;/, "full width, never more than about half the screen tall");
  assert.match(rule(gallery, ".checkout-steps") || "", /border-top:1px solid var\(--line\);/, "a thin gold line, then the steps");
  const narrow = media("(max-width:899px)");
  assert.ok(narrow, "the phone's block is in src/index.css");
  const row = rule(narrow, ".checkout-wall.is-many .checkout-wall-list") || "";
  assert.match(row, /display:grid;grid-auto-flow:column;grid-auto-columns:84%;/, "side by side, each nearly the width of the screen (the next one peeks in)");
  assert.match(row, /overflow-x:auto;/);
  assert.match(row, /scroll-snap-type:x mandatory;/, "a swipe lands on a piece");
  const phone = media("(max-width:640px)");
  assert.ok(phone, "the small phone's block is in src/index.css");
  assert.match(rule(phone, ".checkout-gallery-bg") || "", /padding:0;/);
  assert.match(rule(phone, ".checkout-gallery-bg > .checkout-gallery") || "", /max-width:none;min-height:100%;max-height:none;overflow:visible;/, "the Purchase window: the whole screen");
  assert.match(rule(phone, ".checkout-gallery-bg > .checkout-gallery > .checkout-x") || "", /position:fixed;/, "its ✕ stays in the corner");
  assert.match(rule(phone, ".checkout-gallery-page") || "", /padding:0;/, "the Cart's checkout: edge to edge");
  assert.doesNotMatch(css, /checkout-order-line/, "no one tapped line in place of the art");
});

test("a phone (640px and under): the art on the left, the step on the right, for where to send it and how to pay; several pieces one above the other, each whole; the art kept in view (never sticky until measured)", () => {
  // Andy, 2026-11-22: "i would like the image to the left and the options to the right".
  const phone = media("(max-width:640px)");
  assert.ok(phone, "the small phone's block is in src/index.css");
  const box = rule(phone, ".checkout.checkout-gallery.checkout-side") || "";
  assert.match(box, /display:grid;grid-template-columns:minmax\(0,2fr\) minmax\(0,3fr\);align-items:start;/, "two fifths for the art, three for the step");
  assert.match(box, /background:linear-gradient\(90deg, var\(--wall\) 40%, var\(--line\) 40%, var\(--line\) calc\(40% \+ 1px\), #fff calc\(40% \+ 1px\)\);/, "a thin gold line between them");
  assert.match(rule(phone, ".checkout-side .checkout-wall.is-many .checkout-wall-list") || "", /^display:block;overflow:visible;margin:0;padding:0; $/, "several pieces: one above the other, none to swipe, none cut");
  assert.doesNotMatch(rule(phone, ".checkout-side .checkout-wall") || "", /position:sticky/, "not measured yet: it never sticks, so it can never be trapped");
  assert.match(rule(phone, ".checkout-side .checkout-wall.is-measured") || "", /^position:sticky;top:min\(0px, calc\(100dvh - var\(--wall-h\) - 16px\)\); $/, "the Purchase window: at its top, or held with its end 16px above the screen's bottom");
  assert.match(rule(phone, ".checkout-gallery.checkout-fullpage.checkout-side .checkout-wall.is-measured") || "", /^position:static; $/, "the Cart's page, on a phone too old for overflow clip: in the page's own flow");
  const clip = phone.slice(phone.indexOf("@supports (overflow:clip) {"));
  assert.ok(phone.includes("@supports (overflow:clip) {"), "the Cart's page keeps the art in view only where the page can be clipped without a box of its own");
  assert.match(rule(clip, ".content:has(.checkout-fullpage.checkout-side)") || "", /^overflow-x:clip; $/, "the shop's overflow-x hidden would make the page a box, and the art would sit lower by its whole top");
  assert.match(rule(clip, ".checkout-gallery.checkout-fullpage.checkout-side .checkout-wall.is-measured") || "", /^position:sticky;top:min\(calc\(var\(--marquee\) \+ var\(--topbar\)\), calc\(100dvh - var\(--wall-h\) - 80px - env\(safe-area-inset-bottom, 0px\)\)\); $/, "the Cart's page: under the shop's bars, or held with its end above the bottom bar");
  assert.match(rule(phone, ".checkout-side .checkout-two") || "", /^grid-template-columns:minmax\(0,1fr\); $/, "in the narrow column, one field to a line");
  assert.match(rule(phone, ".checkout-side .pay-row") || "", /grid-template-areas:"dot label" "dot sub" "dot marks";/, "each way's marks under its words");
  assert.match(rule(phone, ".checkout-side .checkout-piece-title, .checkout-side .checkout-piece-meta") || "", /^text-wrap:balance; $/, "a piece's label in even lines (\"canvas ·\" then \"20 × 40 in\", never a lone \"in\")");
  const modal = read("src/components/CheckoutModal.jsx");
  assert.match(modal, /const side = step !== 3;/, "beside the art for where to send it and how to pay");
  assert.match(modal, /const paying = step === 3;/, "the payment step, whichever way, has its own layout");
  assert.match(modal, /className=\{`checkout checkout-buy checkout-gallery\$\{fullPage \? " checkout-fullpage" : ""\}\$\{side \? " checkout-side" : ""\}\$\{paying \? " checkout-paying" : ""\}`\}/);
  assert.match(modal, /const measure = \(\) => setWallH\(el\.offsetHeight\);/, "the art's own height, measured");
  assert.match(modal, /className=\{`checkout-wall\$\{many \? " is-many" : ""\}\$\{wallH \? " is-measured" : ""\}`\} style=\{wallH \? \{ "--wall-h": `\$\{wallH\}px` \} : undefined\}/, "sticky only once measured, with its height");
});

// The payment step on a phone (checkout-paying; 2026-12-15): at 390 wide, beside the art, the step had
// ~208px, a PayPal email came in two pieces and the steps folded line by line (518au). Now the steps have
// the whole width, whichever way (Zelle, Venmo, Cash App, PayPal, and Stripe's form, which had it already),
// and the piece comes first as a small header: its picture whole beside its title, what it is and its
// price. A computer and a tablet keep their own layout. Measured in a browser at 390 and 360 wide.
test("a phone's payment step: the steps the whole width, the piece a small header over them, its picture whole beside its label; a computer and a tablet as they were", () => {
  const phone = media("(max-width:640px)");
  assert.match(rule(phone, ".checkout.checkout-paying > .checkout-wall") || "", /^padding:58px 20px 18px; $/, "the header: across the width, the ✕'s corner kept when there is no way back above it");
  assert.match(rule(phone, ".checkout.checkout-paying > .way-back + .checkout-wall") || "", /^padding-top:12px; $/, "under the way back, close to it");
  assert.match(rule(phone, ".checkout-paying .checkout-piece") || "", /^flex-direction:row;align-items:center;gap:16px;text-align:left; $/, "the picture beside its label");
  const pic = rule(phone, ".checkout-paying .checkout-piece-pic, .checkout-paying .checkout-wall.is-many .checkout-piece-pic") || "";
  assert.match(pic, /^max-width:92px;max-height:116px; $/, "small, at its own shape");
  assert.doesNotMatch(pic, /object-fit|(?:^|;)width:|(?:^|;)height:/, "never cropped: only a largest size, its own shape kept");
  assert.match(rule(gallery, ".checkout-piece-pic") || "", /width:auto;height:auto;/, "control: the picture keeps its shape");
  assert.match(rule(phone, ".checkout-paying .checkout-frame") || "", /--edge:2px;--mat:3px;--star:14px;flex:0 0 auto;/, "a fine frame, never squeezed");
  assert.match(rule(phone, ".checkout-paying .checkout-piece-label") || "", /flex:1 1 auto;min-width:0;margin-top:0;/);
  assert.match(rule(phone, ".checkout-paying .checkout-piece-label::before") || "", /^margin:0 0 10px; $/, "the gold line over the label, at its left");
  assert.match(rule(phone, ".checkout-paying .checkout-piece-title") || "", /^font-size:22px; $/);
  assert.match(rule(phone, ".checkout-paying .checkout-piece-price") || "", /^font-size:22px;margin-top:4px; $/);
  assert.match(rule(phone, ".checkout-paying .checkout-wall.is-many .checkout-wall-list") || "", /^display:block;overflow:visible;margin:0;padding:0; $/, "several pieces one under another, none to swipe");
  assert.match(rule(phone, ".checkout-paying .checkout-wall-total") || "", /justify-content:space-between;/, "the total on one line under them");
  // Only a phone: the computer's and the tablet's blocks never name it.
  for (const q of ["(min-width:900px)", "(max-width:899px)"]) assert.doesNotMatch(media(q) || "x", /checkout-paying/, `${q}: as it was`);
  assert.ok((media("(min-width:900px)") || "").length > 500, "control: the computer's block is read");
});

test("the art's label and the money: titles in Cormorant Garamond, prices in Cormorant Garamond 600 with lining figures; all text 16px or more, the fields 17px", () => {
  assert.match(rule(gallery, ".checkout-piece-title") || "", /font-family:'Cormorant Garamond',serif;font-size:27px;font-weight:500;/);
  for (const sel of [".checkout-piece-price", ".checkout-wall-total-sum"]) {
    const r = rule(gallery, sel) || "";
    assert.match(r, /font-family:'Cormorant Garamond',serif;/, `${sel}: Cormorant Garamond`);
    assert.match(r, /font-weight:600;/, `${sel}: 600`);
    assert.match(r, /font-variant-numeric:lining-nums;/, `${sel}: lining figures`);
  }
  assert.match(rule(gallery, ".checkout-piece-label::before") || "", /width:40px;height:1px;background:var\(--gold\);/, "a thin gold line over each label");
  const sizes = [...gallery.matchAll(/font-size:(\d+(?:\.\d+)?)px/g)].map(m => Number(m[1]));
  assert.ok(sizes.length >= 15, `found ${sizes.length} sizes`);
  assert.deepEqual(sizes.filter(n => n < 16), [], "nothing under 16px");
  assert.match(rule(gallery, ".checkout-gallery .fld input, .checkout-coupon-input") || "", /font-size:17px;/, "what the buyer types: 17px");
  assert.deepEqual([..."font-size:12px;x font-size:16px".matchAll(/font-size:(\d+(?:\.\d+)?)px/g)].map(m => Number(m[1])).filter(n => n < 16), [12], "control: the scan sees a small size");
});

test("how to pay: rows, the words first (no emoji), a quiet line under each, the footer's own small marks, and the one chosen plain to see: a pale pink and a gold bar, its words easy to read", () => {
  const rows = read("src/components/PayRows.jsx");
  assert.match(rows, /role="radiogroup" aria-label="How to pay"/);
  assert.match(rows, /role="radio" aria-checked=\{chosen\} className=\{`pay-row\$\{chosen \? " sel" : ""\}`\}/, "a screen reader hears which one is chosen");
  assert.match(rows, /<span className="pay-row-marks" aria-hidden="true"><PayMarks way=\{id\} \/><\/span>/, "the marks: pictures of the words beside them, heard once");
  const modal = read("src/components/CheckoutModal.jsx");
  const invoice = read("src/pages/InvoicePage.jsx");
  for (const [name, file, use] of [["the Cart's checkout", modal, "<PayRows rows={rows} value={method}"], ["the invoice page", invoice, "<PayRows rows={payChoices} value={chosenWay}"]]) {
    assert.ok(file.includes(use), `${name}: the same rows`);
    assert.doesNotMatch(file, /💚|🔵|💵|💳|pay-opt/, `${name}: no emoji boxes left`);
  }
  assert.match(rule(payRowsCss, ".pay-row.sel") || "", /background:#fff0fb;color:var\(--ink\);box-shadow:inset 3px 0 0 var\(--gold\);/, "chosen: a pale pink and a gold bar");
  assert.match(rule(payRowsCss, ".pay-row.sel .pay-row-dot::after") || "", /background:var\(--gold\);/, "and its circle filled in gold");
  assert.match(rule(payRowsCss, ".pay-row-sub") || "", /font-size:16px;line-height:1\.4;color:var\(--quiet\);/, "the line under each name, quiet");
  assert.match(rule(payRowsCss, ".pay-rows") || "", /--quiet:#6b6b6b;/);
  const ink = (css.match(/--ink:(#[0-9a-f]{6});/) || [])[1];
  for (const [what, fg] of [["the names", ink], ["the quiet lines", "#6b6b6b"]]) {
    for (const bg of ["#ffffff", "#fff0fb", "#fff7fd"]) assert.ok(contrast(fg, bg) >= 4.5, `${what} on ${bg}: ${contrast(fg, bg).toFixed(2)}`);
  }
  assert.ok(contrast("#9e7fa0", "#ffffff") < 4.5, "control: the site's pale --muted would not pass");
  const sizes = [...payRowsCss.matchAll(/font-size:(\d+(?:\.\d+)?)px/g)].map(m => Number(m[1]));
  assert.ok(sizes.length >= 5, `found ${sizes.length} sizes`);
  assert.deepEqual(sizes.filter(n => n < 16), [], "nothing under 16px");
});

test("the steps column on a computer: it stays in view while the art scrolls; taller than the window, it scrolls until its end shows, then holds (never trapped: no sticking until it is measured)", () => {
  const wide = media("(min-width:900px)");
  assert.doesNotMatch(rule(wide, ".checkout-steps") || "", /position:sticky/, "not measured yet: it never sticks, so it can never be trapped");
  assert.match(rule(wide, ".checkout-steps.is-measured") || "", /^position:sticky;top:min\(0px, calc\(90dvh - var\(--steps-h\) - 16px\)\); $/, "the Purchase window: at its top, or held with its end 16px above the window's bottom");
  assert.match(rule(wide, ".checkout-gallery.checkout-fullpage .checkout-steps.is-measured") || "", /^top:min\(calc\(var\(--marquee\) \+ var\(--topbar\) \+ 16px\), calc\(100vh - var\(--steps-h\) - 16px\)\); $/, "the Cart's page: below the shop's bars, or held with its end in view");
  const modal = read("src/components/CheckoutModal.jsx");
  assert.match(modal, /const measure = \(\) => setStepsH\(el\.offsetHeight\);/, "its own height, measured");
  assert.match(modal, /new ResizeObserver\(measure\)/, "and again whenever it changes (a step, a message, the card form)");
  assert.match(modal, /className=\{`checkout-steps\$\{stepsH \? " is-measured" : ""\}`\} style=\{stepsH \? \{ "--steps-h": `\$\{stepsH\}px` \} : undefined\}/, "sticky only once measured, with its height");
});

// "All sales are final" and Andy's words for a damaged piece (2026-12-02), before the money moves: once, in
// the step, at every width. On a phone the payment step has the whole width (2026-12-15), so the copy
// that once ran across a phone's width over the art (the step's column beside the art took 7 lines for
// them) is gone, with its rules (tests/checkout-flow.test.js, ALL SALES ARE FINAL: once, every way).
test("the terms: once, in the step, at every width; no second copy across a phone's width", () => {
  const phone = media("(max-width:640px)");
  assert.ok(phone, "control: the phone's block is read");
  assert.doesNotMatch(css, /checkout-terms-wide/, "no rule for a second copy");
  assert.doesNotMatch(read("src/components/CheckoutModal.jsx"), /checkout-terms-wide|termsWide/, "and none drawn");
  assert.doesNotMatch(phone, /\.checkout-terms \{[^}]*display:none/, "the step's own copy shown on a phone");
  assert.match(rule(gallery, ".checkout-gallery .checkout-terms") || "", /margin:0 0 20px;/, "control: the step's own copy has its rule");
  const final = rule(gallery, ".checkout-terms-final") || "";
  assert.match(final, /display:block;font-weight:500;/, "\"All sales are final.\" its own line, a little heavier");
  assert.doesNotMatch(final, /color|font-size/, "in the line's own colour and size");
});

test("the checkout draws the art once, before the steps; three steps, one question each; the card form without its own pictures", () => {
  const modal = read("src/components/CheckoutModal.jsx");
  const view = modal.slice(modal.lastIndexOf("  return ("));
  assert.match(view, /<button className="modal-close checkout-x"[^>]*>✕<\/button>\s*\{wayBack\}\s*\{wall\}\s*<div ref=\{stepsBox\} className=\{`checkout-steps/, "the ✕, the way back (while a payment is open: tests/wayBack.test.js), the art, then the steps");
  assert.match(view, /checkout checkout-buy checkout-gallery/);
  for (const [n, q] of [[1, "Where should we send it?"], [2, "How would you like to pay?"]]) {
    assert.ok(view.includes(`{step === ${n} && (`) && view.includes(`<h2 className="checkout-q">${q}</h2>`), `step ${n}: ${q}`);
  }
  assert.ok(view.includes("{step === 3 && ("), "step 3: the payment");
  assert.match(modal, /<CardCheckout pay=\{pay\} artworks=\{items\} art=\{false\}/, "the card form: no pictures of its own");
  const card = read("src/components/CardCheckout.jsx");
  assert.match(card, /\{art && <PayArt /, "PayArt only when asked for");
  assert.match(card, /art = true \}\) \{/, "the invoice page keeps its pictures (art defaults to true)");
});
