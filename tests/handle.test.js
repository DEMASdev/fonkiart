// The shop's name to send money to (src/components/Handle.jsx), on the checkout's payment step and the
// invoice page (2026-12-15): a long name wraps on a phone only where it naturally parts, after its "@", or
// before a dot in a part too long for one line; never in the middle of a word, never after a hyphen. A quiet
// "Copy" beside it (src/components/CopyButton.jsx, word). What a collector sees, every way, is drawn in
// tests/checkout-flow.test.js ("THE NAME TO SEND TO"); the parts and the CSS are pinned here. On the shop
// before (9f7a494) a long email broke anywhere (overflow-wrap:anywhere): "paypal@" / "example.com" only by luck.
import { test } from "node:test";
import assert from "node:assert/strict";
import { part, read } from "./parts/screen.js";

const css = read("src/index.css");
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const rule = (sel) => (css.match(new RegExp(`(?:^|\\n)\\s*${esc(sel)} \\{\\s*([^}]*)\\}`)) || [])[1] ?? null;
const lib = () => part("src/components/Handle.jsx");

test("the parts: an email after its @; a long part at its dots, the dot starting the next line; a name starting with @, a phone number, a short name: whole", async () => {
  const { handleParts, isLong, LONG, RUN } = await lib();
  assert.deepEqual([LONG, RUN], [22, 30]);
  for (const [name, parts] of [
    ["paypal@example.com", ["paypal@", "example.com"]],
    ["studio.fonkiart@gmail.com", ["studio.fonkiart@", "gmail.com"]],
    ["fonkiart.studio.payments@example-gallery.test", ["fonkiart", ".studio", ".payments@", "example-gallery.test"]],
    ["aliana@studio.payments.fonkiart-gallery.test", ["aliana@", "studio", ".payments", ".fonkiart-gallery", ".test"]],
    ["@Shop-Venmo-Test", ["@Shop-Venmo-Test"]],
    ["$Shop-Cash-Test", ["$Shop-Cash-Test"]],
    ["(305) 555-0142", ["(305) 555-0142"]],
    ["name@", ["name@"]],
    ["", []],
  ]) assert.deepEqual(handleParts(name), parts, name);
  for (const name of ["paypal@example.com", "fonkiart.studio.payments@example-gallery.test", "@Shop-Venmo-Test"]) assert.equal(handleParts(name).join(""), name, `${name}: every character kept, in order`);
  assert.equal(isLong("paypal@example.com"), false);
  assert.equal(isLong("fonkiart.studio.payments@example.com"), true, "a part over 22 characters: a little smaller");
  assert.equal(isLong("@a-very-long-venmo-name-for-the-shop"), true);
});

test("drawn: each part its own span, a place to wrap only between them; a part too long for any line free to break, the rest whole", async () => {
  const { default: Handle } = await lib();
  const kids = (el) => [].concat(el.props.children).filter(Boolean);
  const drawn = Handle({ text: "fonkiart.studio.payments@example-gallery.test" });
  assert.equal(drawn.props.className, "handle is-long");
  assert.deepEqual(kids(drawn).map((k) => k.type === "wbr" ? "|" : `${k.props.className}:${k.props.children}`),
    ["handle-part:fonkiart", "|", "handle-part:.studio", "|", "handle-part:.payments@", "|", "handle-part:example-gallery.test"]);
  const run = Handle({ text: "averyveryverylongnamewithnodotsatall@x.test" });
  assert.deepEqual(kids(run).map((k) => k.type === "wbr" ? "|" : k.props.className), ["handle-run", "|", "handle-part"], "37 characters with no dot: the last resort");
  assert.deepEqual(kids(Handle({ text: "@Shop-Venmo-Test" })).map((k) => k.props.className), ["handle-part"], "control: one part, no place to wrap");
});

test("the CSS: each part whole (never at a hyphen), the last resort free to break, a long name 18px; the quiet Copy 16px, a finger's 44px, gold underline, Copied in the site's own lilac, never green", () => {
  assert.match(rule(".handle-part") || "", /^white-space:nowrap; $/);
  assert.match(rule(".handle-run") || "", /^overflow-wrap:anywhere; $/);
  assert.match(rule(".checkout-gallery .zelle-contact") || "", /^font-size:20px;line-height:1\.35; $/, "the name 20px, nothing breaking it anywhere");
  assert.match(rule(".checkout-gallery .zelle-contact .handle.is-long") || "", /^font-size:18px; $/);
  assert.match(rule(".pay-row-more .invoice-pay-value .handle.is-long") || "", /font-size:calc\(var\(--inv-text\) \+ 1px\);/, "the invoice page: 18px (17 + 1)");
  assert.doesNotMatch(css, /\.pay-row-more \.invoice-pay-value \{ overflow-wrap:anywhere; \}/, "the invoice page no longer breaks a name anywhere");
  assert.match(rule(".pay-to") || "", /^display:flex;flex-wrap:wrap;align-items:center;gap:2px 14px; $/, "the Copy beside the name, or under it when the name takes the line");
  const word = rule(".copy-btn.copy-btn-word") || "";
  assert.match(word, /min-height:44px;/);
  assert.match(word, /font-size:16px;/);
  assert.match(word, /color:var\(--quiet\);/);
  assert.match(rule(".copy-btn.copy-btn-word > span") || "", /border-bottom:1px solid var\(--gold\);/);
  assert.match(rule(".copy-btn.copy-btn-word.is-copied") || "", /color:var\(--ok\);/, "the site's \"it worked\" colour (tests/noGreen.test.js)");
});

test("the Copy: says Copy, then Copied; what it copies in its name for a screen reader; the invoice number's own copy as it was", () => {
  const src = read("src/components/CopyButton.jsx");
  assert.match(src, /if \(word\) \{\s*return \(\s*<button type="button" className=\{`copy-btn copy-btn-word\$\{copied \? " is-copied" : ""\}`\} onClick=\{onClick\} aria-label=\{copied \? "Copied" : label\}>\s*\{icon\}<span>\{copied \? "Copied" : "Copy"\}<\/span>/);
  assert.match(src, /export default function CopyButton\(\{ text, label = "Copy invoice number", size = 14, caption = "", word = false \}\)/, "off unless asked: the Admin's and the invoice number's copies unchanged");
  assert.doesNotMatch(src, /\b(alert|confirm|prompt)\(/, "never a dialog");
  const invoice = read("src/pages/InvoicePage.jsx");
  assert.match(invoice, /<div className="pay-to"><div className="invoice-pay-value"><Handle text=\{value\} \/><\/div><CopyButton text=\{value\} label=\{`Copy \$\{value\}`\} word \/><\/div>/, "the invoice page: the same name, the same Copy");
  assert.match(invoice, /<CopyButton text=\{invNum\} size=\{13\} caption="Tap here to copy to your clipboard" \/>/, "control: the invoice number's copy as it was");
});
