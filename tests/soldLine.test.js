// A sold piece's card: "Sold Out" and "Get first look at Aliana's next piece →" joined into ONE pink line
// (the owner, 2026-12-09, "Yes, fix it and push live"). The two lines made a sold card's caption so tall on a
// phone that the collection's plaque rose out of the shade onto the painting (over Madame Mango's eyes at
// 375px). Now the pink bar itself is the link: it says plainly that the piece is sold, invites a first look at
// Aliana's next piece, opens the piece's window at the email box like the old link did, and is exactly as tall
// as "Shop →" on a piece for sale, so the plaque sits where it sits on those cards.
// Control: on the code before this change (5b693f6) the first four tests fail (two buttons, the first one
// disabled, the old words, and no rule for the line); the fifth, the length, passes there too.
// Later the same day "Request yours" (tests/requestYours.test.js) took the pink bar for the request itself, a
// one-of-a-kind version of the sold piece; this one line stays, under it, as the quiet line: its words, its
// tap and its name as before, white words with a gold underline instead of the bar.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { component, draw, part } from "./parts/screen.js";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const SOLD = { id: 7, title: "Window at Dusk (test)", category: "Windows", image: "https://img.example.test/w.jpg", price: 640, isSold: true };
let fresh = 0;
async function soldCard() {
  const lib = await import(`${new URL("src/lib/firstLook.js", root).href}?t=${++fresh}`);
  const mod = await part("src/components/FirstLook.jsx", { "../lib/store": { storeCall: async () => ({ ok: true }) }, "../lib/firstLook": lib });
  const Button = await component("src/components/ShopButton.jsx", { "./FirstLook": mod, "./RequestYours": { default: () => null } });
  return { lib, card: draw(Button, { item: SOLD, inCart: false, onAdd() {}, onAsk() {}, onCheckout() {} }) };
}

test("a sold piece's card has ONE line for it, live, 'Sold · First look at Aliana's next piece →', quiet under 'Request yours'", async () => {
  const { card } = await soldCard();
  assert.deepEqual(card.buttons(), ["Sold · First look at Aliana's next piece →"], "one line, not 'Sold Out' plus a link under it ('Request yours' stands in as nothing here)");
  const [bar] = card.find((n) => n.type === "button");
  assert.equal(bar.props.type, "button");
  assert.ok(!bar.props.disabled, "it can be pressed");
  assert.equal(bar.props.style, undefined, "not faded out");
  assert.deepEqual(bar.props.className.split(" "), ["card-sold"], "the quiet line, not a second pink bar under the request's");
});

test("it goes where the old link went: the card opens the piece's window, which brings the first-look box into view", async () => {
  const { lib, card } = await soldCard();
  const [bar] = card.find((n) => n.type === "button");
  let stopped = false;
  bar.props.onClick({ stopPropagation() { stopped = true; }, preventDefault() {} });
  assert.equal(stopped, false, "the tap goes on to the card, which opens the piece's window");
  assert.equal(lib.tookFirstLook(), true, "and asks it to bring the box into view");
});

test("its name, as a screen reader says it: the words, without the arrow; plainly sold, and the first look", async () => {
  const { lib, card } = await soldCard();
  const [bar] = card.find((n) => n.type === "button");
  const arrows = card.find((n) => n.props["aria-hidden"] === "true");
  assert.deepEqual(arrows.map((n) => n.children.join("")), ["→"], "the arrow is not read out");
  const heard = bar.children.filter((x) => typeof x === "string").join("").trim();
  assert.equal(heard, lib.FIRST_LOOK_LINE);
  assert.match(heard, /^Sold · First look at Aliana's next piece$/);
  assert.equal(bar.props["aria-label"], undefined, "what is seen is what is heard");
});

const css = read("src/index.css"), lookCss = read("src/firstLook.css");
const body = (sheet, sel) => sheet.match(new RegExp(`(?:^|\\n)${sel.replace(/[.*+?^${}()|[\]\\:]/g, "\\$&")}\\s*\\{([^}]*)\\}`))?.[1] ?? null;
const prop = (b, name) => b?.match(new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;]+)`))?.[1].trim();
const rootVar = (name) => css.match(new RegExp(`${name}:(#[0-9a-fA-F]{6})\\b`))?.[1].toLowerCase();
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = (h) => [1, 3, 5].map((i) => lin(parseInt(h.slice(i, i + 2), 16))).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);

test("its look: the quiet line, ink words easy to read on the card's white label, a gold underline and a gold ring for the keyboard, the caption shown while it has the keyboard; a finger's height", () => {
  const line = body(lookCss, ".card-sold");
  assert.ok(line, "a rule for the line");
  assert.equal(prop(line, "color"), "var(--ink)", "ink on the white label (no black panel since the owner's \"no black\", 2026-12-09)");
  assert.equal(prop(line, "background"), "none", "not a second pink bar");
  assert.equal(prop(line, "font-size"), "16px", "16px");
  assert.equal(prop(line, "text-transform"), undefined, "sentence case: in capitals it would not fit a phone");
  assert.ok(parseFloat(prop(line, "letter-spacing")) <= 0.02);
  assert.equal(prop(line, "text-decoration"), "underline");
  assert.equal(prop(line, "text-decoration-color"), "var(--gold)");
  assert.ok(parseFloat(prop(line, "min-height")) >= 44, "a finger's height");
  const ink = rootVar("--ink");
  const label = prop(body(css, ".card-over"), "background");
  assert.equal(label, "#ffffff", "the card's label is white");
  assert.ok(ratio(ink, label) >= 4.5, `ink on the white label ${ratio(ink, label).toFixed(2)}`);
  const hover = prop(body(lookCss, ".card-sold:hover"), "color");
  assert.ok(ratio(hover, label) >= 4.5, `and the rose of its hover ${ratio(hover, label).toFixed(2)}`);
  assert.ok(ratio("#df88b7", label) < 4.5, "control: the brand pink itself would be too faint for words on white");
  assert.doesNotMatch(lookCss, /\.card-btn\.card-sold/, "no longer the pink bar");
  const ring = body(lookCss, ".card-sold:focus-visible");
  assert.match(prop(ring, "outline") || "", /^3px solid var\(--gold\)$/);
  assert.equal(prop(body(lookCss, ".card-over:has(.card-sold:focus-visible)"), "opacity"), "1", "on a computer the caption shows while the bar has the keyboard");
  assert.doesNotMatch(lookCss, /firstlook-link/, "the old link under it is gone");
});

test("it fits one line on a 375px phone: 40 letters or fewer in sentence case at 16px (measured in a real browser: one line at 375, 414, 768 and 1280)", async () => {
  const { lib } = await soldCard();
  assert.ok(`${lib.FIRST_LOOK_LINE} →`.length <= 42, `${lib.FIRST_LOOK_LINE.length} letters`);
});
