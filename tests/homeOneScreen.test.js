// V1 Home on one screen. Andy, 2026-12-21: "there's also vertical scroll in the main page in v1 , please elegantly
// compact it more from the area i am attaching" (his picture: the four rooms, the Collectors Club, the white gap and
// the footer). On a computer those take only what they need and the art window takes the rest of the screen, so Home
// ends with the footer at the foot of the screen. V2, V3, phones and the other pages are as they were.
//
// MEASURED in Chrome on the built shop, 2026-12-21 (the picture guard on: 0 full-size pictures in every run), V1 Home,
// page height against the screen (before -> after):
//   1440 x 900:  1259 -> 900   (no scroll; it scrolled 359px)      1920 x 1000: 1177 -> 1000 (no scroll; was 177px)
//   1536 x 864:  -> 864 (no scroll)   1680 x 950 and 1905 x 947: no scroll
//   1366 x 768: scrolls 72px · 1280 x 800: 81px · 1200 x 900: 39px · 1024 x 768: 437px (smaller screens: still less)
//   Sideways scroll: none at any of them. Phone 390: 1749, the same as before to the pixel. V2 Home 3281, the same.
//   V3 Home: 5242 against 5256, inside its own run-to-run spread (the live build alone read 5256 and 5271: its shop
//   band changes height between loads), so V3 is unchanged.
//   1440 x 900 after: the bars end at 114, the art window 114-543, the four rooms 543-625 (82, was 139), the Club
//   625-783 (158, was 277), the footer 783-900 (117 in two lines, was 203, and the 48px white gap above it is gone).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const css = read("src/index.css");
const block = css.slice(css.indexOf("/* ── V1 HOME ON ONE SCREEN"));
const rules = (text) => [...text.matchAll(/^\s*([^@{}\n/][^{}\n]*)\{[^}]*\}/gm)].map((m) => m[1].trim());

test("the one-screen rules touch V1 only: every rule starts with html[data-look=\"v1\"]", () => {
  assert.ok(block.length > 200, "the block is there");
  const sels = rules(block);
  assert.ok(sels.length >= 20, `${sels.length} rules`);
  for (const sel of sels) for (const one of sel.split(/,\s*/)) assert.match(one, /^html\[data-look="v1"\] /, one);
});

test("on a computer Home fills the screen: the art window takes the rest, the footer sits at the foot with no gap", () => {
  const computer = block.slice(block.indexOf("@media (min-width:901px)"), block.indexOf("@media (min-width:1200px)"));
  assert.match(computer, /html\[data-look="v1"\] \.content:has\(> main > \.home-page\) \{ display:flex;flex-direction:column; \}/);
  assert.match(computer, /html\[data-look="v1"\] \.home-page > \.hero \{ flex:1 0 auto;max-height:640px; \}/, "never less than its words, never over 640");
  assert.match(computer, /html\[data-look="v1"\] main:has\(> \.home-page\) ~ \.footer \{ margin-top:0; \}/, "Home only: other pages keep their air");
  assert.match(computer, /\.quicklink-item \{ display:flex;flex-wrap:wrap;align-items:baseline;column-gap:12px;padding:12px 24px; \}/, "each room: its name, then its line and Explore");
  assert.match(read("src/pages/HomePage.jsx"), /return \(\n {4}<div className="home-page">\n {6}<div className="hero">/);
});

test("from 1200px: the Club in one band and the footer in two lines; narrower the Club keeps its stacked form (no sideways slip)", () => {
  const wide = block.slice(block.indexOf("@media (min-width:1200px)"));
  assert.match(wide, /\.home-page \.collectors-section \{ grid-template-columns:minmax\(0,1fr\) auto;/);
  assert.match(wide, /\.home-page \.collectors-title br \{ display:none; \}/, "its two lines read as one");
  assert.match(wide, /\.home-page \.collectors-submit \{ grid-column:2;grid-row:2;white-space:nowrap; \}/, "the email and Join side by side");
  assert.match(wide, /grid-template-areas:"logo \. links links social" "pay pay pay motion copy"/);
  const computer = block.slice(0, block.indexOf("@media (min-width:1200px)"));
  assert.doesNotMatch(computer, /collectors|footer\.footer/, "at 901-1199 the Club's form pushed 12px past the screen: kept for 1200 up");
  assert.match(read("src/components/CollectorsSection.jsx"), /Join the mailing list\.<br \/> Get the key to the collection\./, "on one line: \"list. Get\", never \"list.Get\"");
});

test("the footer's layout moved from inline styles to classes with the same values, so a look can arrange it", () => {
  const footer = read("src/components/Footer.jsx");
  assert.match(footer, /<footer className="footer">/);
  assert.doesNotMatch(footer, /<footer[^>]*style=/);
  assert.match(footer, /<div className="footer-row footer-top">/);
  assert.match(footer, /<div className="footer-row footer-main">\n\s*<div className="footer-pay">\n\s*<div className="footer-pay-label">Accepted Payments<\/div>/);
  assert.match(css, /\nfooter\.footer \{ flex-direction:column;align-items:flex-start;gap:20px; \}\n/);
  assert.match(css, /\n\.footer-row \{ width:100%;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:16px; \}\n/);
  assert.match(css, /\n\.footer-main \{ gap:12px; \}\n/);
  assert.match(css, /\n\.footer-pay-label \{ font-size:16px;letter-spacing:\.1em;text-transform:uppercase;color:var\(--muted\);margin-bottom:10px; \}\n/);
});

// V1 Home on a laptop, the same order finished (2026-12-21). The pass above left Home scrolling between 901 and 1439px
// wide. MEASURED the same way (built shop, picture guard on, 0 full-size pictures in all 14 runs), scroll before -> after:
//   1024 x 768: 437 -> 0 · 1100 x 800: 415 -> 0 · 1200 x 900: 39 -> 0 · 1280 x 800: 81 -> 0 · 1366 x 768: 72 -> 0
//   1440 x 900, 1536 x 864, 1680 x 950, 1920 x 1000, 1905 x 947: 0 before and after. Sideways scroll: none.
//   Phone 390: 1749 before and after, the white button still hidden. V2 Home: 3281 before and after.
//   1280 x 720 (not asked): 151 -> 15. The art keeps the rest of the screen: 1366 x 768 art window 114-444.
const mediaBody = (text, head) => {
  const at = text.indexOf(head);
  if (at < 0) return "";
  let depth = 0;
  for (let i = text.indexOf("{", at); i < text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}" && --depth === 0) return text.slice(at, i + 1);
  }
  return "";
};
const LAPTOP = "@media (min-width:901px) and (max-width:1439px)";
const MID = "@media (min-width:1200px) and (max-width:1439px)";
const SMALL = "@media (min-width:901px) and (max-width:1199px)";
const has = (body, rule) => body.includes(`html[data-look="v1"] ${rule}`);
const laptopProblems = (text) => {
  const lap = mediaBody(text, LAPTOP), mid = mediaBody(text, MID), small = mediaBody(text, SMALL);
  const out = [];
  if (!has(lap, '.home-page .hero-buttons .btn-s { display:none; }')) out.push("the band's second Shop the Collection still shows");
  if (/hero-shop-btn/.test(lap + mid + small)) out.push("the white Shop the Collection over the art is touched");
  if (!has(lap, '.home-page .hero-title { font-size:clamp(30px,min(3.4vw,5.4vh),58px);margin-bottom:8px; }')) out.push("the title can leave \"soul\" alone on a third line");
  if (!has(mid, '.footer-pay .payment-logos { flex-wrap:nowrap; }') || !mid.includes('grid-template-areas:"logo links motion social" "pay pay copy copy"')) out.push("1200-1439: the payments wrap or run into Animations");
  if (!has(small, '.home-page .hero-sub { display:none; }') || !has(small, '.home-page .collectors-form > p:last-child { display:none; }')) out.push("901-1199: the band or the Club keep their extra lines");
  if (!small.includes('grid-template-areas:"logo links links social" "pay pay pay pay" "motion motion copy copy"')) out.push("901-1199: the footer is not in three lines");
  if (/collectors-(submit|input)/.test(small)) out.push("901-1199: the Join button beside the email slipped 12px past the screen");
  for (const body of [lap, mid, small]) for (const m of body.matchAll(/font-size:(\d+)px/g)) if (+m[1] < 16) out.push(`a ${m[1]}px font`);
  return out;
};

test("901-1439px: V1 Home fits a laptop screen, the art takes what the words give back", () => {
  assert.deepEqual(laptopProblems(css), []);
  for (const b of [mediaBody(css, LAPTOP), mediaBody(css, MID), mediaBody(css, SMALL)]) {
    assert.ok(b.length > 80, "the block is there");
    for (const sel of rules(b.slice(b.indexOf("{") + 1))) for (const one of sel.split(/,\s*/)) assert.match(one, /^html\[data-look="v1"\] /, one);
  }
  assert.ok(css.indexOf(LAPTOP) > css.indexOf("/* ── V1 HOME ON ONE SCREEN"), "after the one-screen pass, so it wins at these widths");
  const home = read("src/pages/HomePage.jsx");
  assert.match(home, /className="btn-s" onClick=\{\(\) => setPage\("catalog"\)\}[^>]*>Shop the Collection<\/button>/, "the band's button and...");
  assert.match(home, /className="hero-shop-btn" onClick=\{\(\) => setPage\("catalog"\)\}>Shop the Collection →<\/button>/, "...the white one over the art are the same door");
  const club = read("src/components/CollectorsSection.jsx");
  assert.match(club, /No spam, ever\.<\/p>/, "the Club still says No spam once at 901-1199");
  assert.match(club, /Unsubscribe anytime\.<\/p>\n\s*<\/>/, "the line hidden at 901-1199 is the form's last one");
});

test("control: without each laptop rule the check turns red (the instrument reads)", () => {
  const drop = (rule) => { assert.ok(css.includes(rule), rule); return css.replace(rule, ""); };
  assert.notDeepEqual(laptopProblems(drop('html[data-look="v1"] .home-page .hero-buttons .btn-s { display:none; }')), []);
  assert.notDeepEqual(laptopProblems(drop('html[data-look="v1"] .footer-pay .payment-logos { flex-wrap:nowrap; }')), []);
  assert.notDeepEqual(laptopProblems(drop('html[data-look="v1"] .home-page .collectors-form > p:last-child { display:none; }')), []);
  assert.notDeepEqual(laptopProblems(css.replace('html[data-look="v1"] .home-page .hero-eyebrow { font-size:16px;', 'html[data-look="v1"] .home-page .hero-eyebrow { font-size:15px;')), []);
  assert.notDeepEqual(laptopProblems(css.replace(`${LAPTOP} {`, `${LAPTOP} {\n  html[data-look="v1"] .hero-shop-btn { display:none; }`)), []);
});
