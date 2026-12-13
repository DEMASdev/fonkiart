// Care & Delivery (Andy, 2026-12-02: "110bm ! add something very elegant saying we take care of our customer
// with lots of care etc etc and use the highest standarts when shipping art etc etc !! DO SOMETHIN EXTRA
// professional !"). One page, written the way a gallery would, linked at the bottom of the site.
//  1. The site around it: the link beside Privacy opens it, it has its own title, and a reload stays on it.
//  2. The page: its headings, the damage promise he picked ("110bm") word for word with the shop's one
//     email, and "All sales are final." right beside it.
//  3. Nothing that can bring trouble: no word about what shipping costs (the shop pays it and says nothing,
//     his ruling), and none of the claims the shop can't prove (insured, tracking, museum-grade, a delivery
//     time...). The scan's own controls show it sees them.
//  4. Every word 16px or more.
// Fails before (6aa3172): there is no such page and no such link.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { transformWithOxc } from "vite";
import * as payWays from "../src/lib/payWays.js";
import * as shopEmail from "../src/lib/shopEmail.js";
import * as salesTerms from "../src/lib/salesTerms.js";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");

const FRAGMENT = Symbol("Fragment");
const jsx = (type, props) => ({ type, props: props || {} });
async function component(file, given = {}) {
  assert.ok(existsSync(new URL(file, root)), `${file} is there`);
  const { code: js } = await transformWithOxc(read(file), file, { lang: "jsx", jsx: { runtime: "automatic" } });
  globalThis.__careTest = { "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: FRAGMENT }, ...given };
  const body = js.replace(/^import\s+\{([^}]*)\}\s+from\s+"([^"]+)";?[ \t]*$/gm, (line, names, from) => `const {${names.replace(/\s+as\s+/g, ": ")}} = globalThis.__careTest[${JSON.stringify(from)}];`);
  assert.doesNotMatch(body, /^import /m, "every import has a stand-in");
  return (await import(`data:text/javascript;charset=utf-8,${encodeURIComponent(`${body}\n// ${Math.random()}`)}`)).default;
}
const BLOCK = /^(p|div|h1|h2|h3|li|ul|section|#)$/;
function draw(Component, props) {
  const flat = (n) => n == null || typeof n === "boolean" ? [] : Array.isArray(n) ? n.flatMap(flat) : typeof n === "object"
    ? typeof n.type === "function" ? flat(n.type(n.props)) : n.type === FRAGMENT ? flat(n.props.children) : [{ type: n.type, props: n.props, children: flat(n.props.children) }]
    : [String(n)];
  const tree = { type: "#", props: {}, children: flat(Component(props)) };
  const find = (want, n = tree) => typeof n === "string" ? [] : [...(want(n) ? [n] : []), ...n.children.flatMap((x) => find(want, x))];
  // A link inside a sentence reads as part of it ("at support@fonkiart.com, or"); a block stands apart.
  const text = (n) => typeof n === "string" ? n : (BLOCK.test(n.type) ? " " : "") + n.children.map(text).join("") + (BLOCK.test(n.type) ? " " : "");
  const words = (n = tree) => text(n).replace(/\s+/g, " ").trim();
  return { find, words, press: (label) => { const b = find((n) => n.type === "button" && words(n) === label); assert.equal(b.length, 1, label); b[0].props.onClick(); } };
}
const care = async (props = {}) => draw(await component("src/pages/CarePage.jsx", { "../lib/shopEmail": shopEmail, "../lib/salesTerms": salesTerms }), props);

const NAME = "Care & Delivery";
// Andy, 2026-12-08: "228bm yes, always tracked !" The one tracking sentence the page may carry (part II).
const TRACKING = "Every order ships with a tracking number, so you can follow your piece to your door.";
const DAMAGE = "If your piece arrives damaged, email support@fonkiart.com with photos within 48 hours of delivery and we'll replace it or refund you.";

// ── 1. the site around it ───────────────────────────────────────

test("the bottom of the site: Care & Delivery, between Track my order and Privacy, each doing its own thing", async () => {
  const taps = [];
  // The Animations switch has its own test (tests/motionSwitch.test.js): here it is simply on.
  const Footer = await component("src/components/Footer.jsx", { "../lib/payWays": payWays, "../lib/motion": { useMotion: () => true, setMotion() {} } });
  const f = draw(Footer, { settings: {}, onTrackOrder: () => taps.push("track"), onCare: () => taps.push("care"), onPrivacy: () => taps.push("privacy") });
  const [links] = f.find((n) => n.props.className === "footer-links");
  assert.deepEqual(links.children.map((b) => [b.type, f.words(b)]), [["button", "Track my order"], ["button", NAME], ["button", "Privacy"]], "real buttons, each with a clear name");
  f.press("Track my order"); f.press(NAME); f.press("Privacy");
  assert.deepEqual(taps, ["track", "care", "privacy"]);
});

test("the site: the link opens the page, it has its own title and top-bar name, and a reload stays on it", () => {
  const app = read("src/App.jsx");
  assert.match(app, /^import CarePage from "\.\/pages\/CarePage";$/m);
  assert.match(app, /<Footer [^\n]*onCare=\{\(\) => goToPage\("care"\)\}[^\n]*\/>/);
  assert.match(app, /\{page === "care"\s+&& <CarePage setPage=\{goToPage\} \/>\}/);
  assert.match(app, /care:"Care & Delivery — Fonkiart"/);
  assert.match(app, /page === "care" \? \{ label: "Care", Icon: Package \}/, "short: the phone's top bar cut \"Care & Delivery\" to \"Care & Delive…\"");
  assert.doesNotMatch(app.match(/const LINK_PAGES = .*/)[0], /care/, "remembered, as any page is");
});

// ── 2. the page ─────────────────────────────────────────────────

test("the page: one title, four parts with real headings, and Write to us goes to Contact", async () => {
  const went = [];
  const p = await care({ setPage: (x) => went.push(x) });
  assert.deepEqual(p.find((n) => n.type === "h1").map((n) => p.words(n)), [NAME], "the same name as the footer's link");
  assert.deepEqual(p.find((n) => n.type === "h2").map((n) => p.words(n)), ["Every piece, every collector", "How your art travels", "Our promise", "We're here for you"]);
  assert.deepEqual(p.find((n) => n.type === "h3").map((n) => p.words(n)), ["Chosen with care", "And if something goes wrong"]);
  for (const n of p.find((x) => x.props.className === "care-num")) assert.equal(n.props["aria-hidden"], "true", "the numerals are decoration: a screen reader reads the headings");
  assert.match(p.words(), /We pack every piece with the same care it was created with, so it is protected for its journey\. From the Florida Keys, we ship worldwide\./);
  p.press("Write to us");
  assert.deepEqual(went, ["contact"], "to the Contact page");
  assert.ok(p.words().split(" ").length < 260, `short, as a gallery writes it: ${p.words().split(" ").length} words`);
  assert.doesNotMatch(p.words(), /—/, "plain words, no long dashes");
});

test("the damage promise Andy picked (110bm), word for word, with the shop's one email as a mail link", async () => {
  assert.equal(shopEmail.SHOP_EMAIL, "support@fonkiart.com");
  const p = await care();
  assert.ok(p.words().includes(DAMAGE), "the sentence, exactly");
  assert.equal(p.words().split(DAMAGE).length, 2, "once");
  const mails = p.find((n) => n.type === "a").map((a) => [a.props.href, p.words(a)]);
  assert.ok(mails.length >= 1);
  for (const m of mails) assert.deepEqual(m, ["mailto:support@fonkiart.com", "support@fonkiart.com"]);
  assert.match(p.words(), /Write to us at support@fonkiart\.com, or use the button below\./, "the contact line");
  assert.match(read("src/pages/CarePage.jsx"), /\$\{SHOP_EMAIL\}/, "the email comes from the one constant, never typed in");
  assert.doesNotMatch(read("src/pages/CarePage.jsx").replace(/^\/\/.*$/gm, ""), /@fonkiart\.com|@gmail\.com/, "no second copy of an address");
});

test("All sales are final, said gracefully, with the damage promise right beside it", async () => {
  const p = await care();
  const [promise] = p.find((n) => n.props.className === "care-promise");
  assert.ok(promise, "the promise box");
  const [final, damage] = promise.children;
  assert.match(p.words(final), /^Chosen with care All sales are final\. /);
  assert.equal(p.words(damage), `And if something goes wrong ${DAMAGE}`);
  assert.equal(p.words().split("All sales are final.").length, 2, "said once");
});

// ── 3. nothing that can bring trouble ───────────────────────────

const COST = /\$|\b(free|cost|costs|fee|fees|charge|charges|charged|rate|rates|price|prices|priced|paid|pay|pays|included|complimentary|surcharge|postage)\b/i;
const UNPROVEN = /insur|\btrack|museum|archival|\bacid|white.?glove|certif|authentic|signature|\bcrate|guarantee|warrant|\b\d+\s*(business\s+)?(day|days|week|weeks)\b|overnight|\bexpress|expedited|same.day|next.day/i;

test("the scan's own controls: it sees cost words and unproven claims however they're put, and not ordinary words", () => {
  for (const s of ["Free shipping worldwide", "Shipping costs $15", "a small fee", "no charge for delivery", "flat rate", "shipping is included", "we pay the shipping", "complimentary delivery", "postage"]) assert.match(s, COST, s);
  for (const s of ["fully insured", "with a tracking number", "museum-grade framing", "archival paper", "acid-free tissue", "white glove delivery", "a certificate of authenticity", "signature on delivery", "custom crates", "ships in 3 days", "within 5 business days", "arrives in 2 weeks", "express shipping", "next-day"]) assert.match(s, UNPROVEN, s);
  for (const s of ["grateful", "separate", "protected for its journey", "within 48 hours of delivery", "attracted", "replace it or refund you"]) { assert.doesNotMatch(s, COST, s); assert.doesNotMatch(s, UNPROVEN, s); }
});

test("no word about what shipping costs, and no claim the shop can't prove", async () => {
  const p = await care();
  const all = p.words();
  assert.doesNotMatch(all, COST, "the shop pays shipping and says nothing about it");
  assert.equal(all.split(TRACKING).length, 2, "the approved tracking sentence, once, word for word");
  assert.doesNotMatch(all.replace(DAMAGE, "").replace(TRACKING, ""), UNPROVEN, "only what the shop keeps, or a promise of care");
  assert.doesNotMatch(all, /free shipping/i);
  assert.match(all, /\bwe ship worldwide\b/, "ships worldwide (Andy's ruling)");
  // The footer's link says no more than the page's name.
  assert.doesNotMatch(read("src/components/Footer.jsx"), /Free Shipping|Shipping Cost|Shipping Rates/i);
});

// ── 4. readable ─────────────────────────────────────────────────

test("the page's words are 16px or more", () => {
  const css = read("src/index.css").split("\n").filter((l) => /^\s*(\.page-hero )?\.care/.test(l));
  assert.ok(css.length > 15, `its rules are there: ${css.length}`);
  for (const l of css) for (const [, px] of l.matchAll(/font-size:([\d.]+)px/g)) assert.ok(Number(px) >= 16, l);
  for (const sel of [".care p {", ".care h2 {", ".care h3 {", ".care .care-lead {", ".care-reach .btn-p {"]) assert.ok(css.some((l) => l.startsWith(sel) && /font-size:/.test(l)), sel);
  assert.doesNotMatch(css.join("\n"), /--cream/, "no cream (tests/noCream.test.js checks every colour)");
});
