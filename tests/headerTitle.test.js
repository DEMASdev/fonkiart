// The page's name in the phone header, whole (2026-12-10). Since the look medallion (44px) joined the header row
// (65150d2), V1's inner pages on a phone cut their name short: the Shop read "Origina…" at 390 wide. Now, at 360, 390
// and 430 wide, the name of every room a buyer reaches from the menu fits whole beside the menu button, with the
// medallion, the cart and the account still there, each 44px to a finger. On a phone the words "← Home" step aside
// (the bar along the bottom carries Home on every page), and on the narrowest phones the name is 16px, never less.
//
// How: the header row's own sizes are lifted from the live files (src/index.css and src/looks/switcher.css, read as
// the browser reads them at that width; the menu and page icons' sizes from src/App.jsx), and the room left for the
// name is set against the name's width, measured in Chrome on 2026-12-10 in the header's own type (Cormorant Garamond
// 300, .06em apart, at 18px; at another size, in proportion). The same was measured on the page itself, in V1, V2 and
// V3, at all three widths (the job's picture, 444au). V2 and V3 show the shop's name there, never cut (134px and 122px
// at 360 wide).
// Since 2026-12-21 the shop's boxed name sits in the middle of every page's header (src/components/ShopTitle.jsx,
// tests/shopTitle.test.js), and the page's name shows beside the menu only from 1200px wide; the room counted here is
// the room that box has on a phone.
// Control: on 65150d2, before this change, the three tests by width fail (at 390, "Original Art" had 79px of room for
// its 102px; at 360, 49px; at 430, "New Collections" had 119px for its 133px). Those numbers are what Chrome measured.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const app = read("src/App.jsx");

// ── the browser's reading of the two sheets at a width (just what this header needs) ──
function rulesOf(css) {
  css = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const out = [];
  const walk = (text, conds) => {
    for (let i = 0; i < text.length;) {
      const open = text.indexOf("{", i);
      if (open < 0) break;
      let depth = 0, j = open;
      for (; j < text.length; j++) { if (text[j] === "{") depth++; else if (text[j] === "}" && --depth === 0) break; }
      const head = text.slice(i, open).trim(), body = text.slice(open + 1, j);
      if (head.startsWith("@media")) walk(body, [...conds, head.slice(6).trim()]);
      else if (!head.startsWith("@")) {
        const decls = body.split(";").map((d) => d.trim()).filter(Boolean).map((d) => {
          const k = d.indexOf(":"), v = d.slice(k + 1).trim();
          return { prop: d.slice(0, k).trim(), value: v.replace(/\s*!important$/, ""), important: /!important$/.test(v) };
        });
        out.push({ sels: head.split(",").map((s) => s.trim()), decls, conds });
      }
      i = j + 1;
    }
  };
  walk(css, []);
  return out;
}
const RULES = [...rulesOf(read("src/index.css")), ...rulesOf(read("src/looks/switcher.css"))];
// A phone, upright: a width, no hover, motion as it comes. A condition this reader does not know never applies.
const applies = (cond, width) => cond.split(/\s+and\s+/).every((part) => {
  const m = /^\(\s*(max|min)-width\s*:\s*(\d+)px\s*\)$/.exec(part.trim());
  if (m) return m[1] === "max" ? width <= Number(m[2]) : width >= Number(m[2]);
  return /^\(\s*hover\s*:\s*none\s*\)$/.test(part.trim());
});
// The declaration the browser uses for one selector's property at a width: the last that applies, !important first.
function win(sel, prop, width) {
  let best = null;
  for (const r of RULES) {
    if (!r.sels.includes(sel) || !r.conds.every((c) => applies(c, width))) continue;
    for (const d of r.decls) {
      const v = d.prop === prop ? d.value : d.prop === "padding" && /^padding-(left|right)$/.test(prop) ? side(d.value, prop) : null;
      if (v != null && (d.important || !best?.important)) best = { value: v, important: d.important };
    }
  }
  return best;
}
const value = (sel, prop, width) => win(sel, prop, width)?.value ?? null;
// "padding:0 16px" -> its left or right part.
const side = (v, prop) => { const p = v.split(/\s+(?![^(]*\))/); return p[{ 1: 0, 2: 1, 3: 1, 4: prop === "padding-left" ? 3 : 1 }[p.length]]; };
// "16px", "max(16px, env(safe-area-inset-left, 0px))" (an upright phone has no side inset), "-10px".
const px = (v) => { const m = /^(?:max\(\s*)?(-?\d+(?:\.\d+)?)px/.exec(v || ""); assert.ok(m, `a size this test can read: ${v}`); return Number(m[1]); };

// ── what is in the row, from src/App.jsx ──
const iconSize = (re) => Number((re.exec(app) || [])[1]);
const MENU_ICON = iconSize(/className="hamburger".*?><Menu size=\{(\d+)\}/);
const PAGE_ICON = iconSize(/className="topbar-title"><currentNav\.Icon size=\{(\d+)\}/);
// "← Home" carries display:flex in its own style, so only an !important rule can set it aside.
const homeInline = /className="topbar-home-btn".*? style=\{\{[^}]*display:"flex"/.test(app);
// Measured in Chrome, 2026-12-10: "← Home" (DM Sans 16px, .1em apart) is 74px wide; the names at 18px:
const HOME_WORDS = 74;
const NAME_AT_18 = { "Original Art": 102, Collections: 92, "New Collections": 133, "Contact Us": 91, "Children Benefit": 135 }; // rounded up

// The room the name has in V1's header on an inner page, beside the medallion, the cart and the account.
function room(width) {
  const pad = px(value(".topbar", "padding-left", width)) + px(value(".topbar", "padding-right", width));
  const touch = (sel) => Math.max(px(value(sel, "min-width", width) ?? "0px"), 24); // a 24px icon, or its touch size
  const home = win(".topbar-home-btn", "display", width);
  const homeShown = !(home?.value === "none" && (home.important || !homeInline));
  const right = [touch(".look-icon"), touch(".topbar-icon-btn"), touch(".topbar-icon-btn"), ...(homeShown ? [HOME_WORDS] : [])];
  const rightW = right.reduce((a, b) => a + b, 0) + (right.length - 1) * px(value(".topbar-right", "gap", width));
  const menuPad = px(value(".hamburger", "padding", width));
  const menuW = MENU_ICON + 2 * menuPad + px(value(".hamburger", "margin-left", width) ?? "0px");
  const leftW = menuW + px(value(".topbar-left", "gap", width)) + PAGE_ICON + px(value(".topbar-title", "gap", width));
  const size = px(value(".topbar-title span", "font-size", width) ?? value(".topbar-title", "font-size", width));
  return { room: width - pad - rightW - leftW, size, homeShown, right };
}

test("the header's own type is the type the names were measured in", () => {
  const base = RULES.find((r) => r.sels.includes(".topbar-title") && r.conds.length === 0 && r.decls.some((d) => d.prop === "font-family"));
  const get = (p) => base.decls.find((d) => d.prop === p)?.value;
  assert.match(get("font-family"), /^'Cormorant Garamond'/);
  assert.equal(get("font-weight"), "300");
  assert.equal(get("letter-spacing"), ".06em");
  assert.ok(MENU_ICON === 24 && PAGE_ICON === 19, `the menu icon (${MENU_ICON}) and the page's icon (${PAGE_ICON}) read from src/App.jsx`);
  assert.ok(homeInline, "\"← Home\" read from src/App.jsx");
  // Positive control: the reader sees the phone's own rules (16px at the sides, 44px buttons) and a computer's.
  assert.equal(px(value(".topbar", "padding-left", 390)), 16);
  assert.equal(px(value(".topbar", "padding-left", 1280)), 40);
  assert.equal(px(value(".topbar-icon-btn", "min-width", 390)), 44);
  assert.equal(value(".topbar-icon-btn", "min-width", 1280), null);
});

for (const width of [390, 360, 430]) {
  test(`at ${width} wide, V1's page names fit whole beside the medallion, the cart and the account`, (t) => {
    const r = room(width);
    t.diagnostic(`${width}px: ${r.room}px of room for the name, at ${r.size}px`);
    assert.ok(r.size >= 16, `the name at ${r.size}px, never under 16px`);
    for (const [name, at18] of Object.entries(NAME_AT_18)) {
      const need = Math.ceil((at18 * r.size) / 18) + 1;
      assert.ok(r.room >= need, `${width}px: "${name}" needs ${need}px at ${r.size}px and has ${r.room}px`);
    }
  });
}

test("on a phone the medallion, the cart and the account stay, 44px each; on a computer \"← Home\" stays too", () => {
  for (const width of [360, 390, 430]) {
    const { right } = room(width);
    assert.deepEqual(right.slice(0, 3), [44, 44, 44], `${width}: the medallion, the cart, the account`);
    for (const sel of [".look-icon", ".topbar-cart", ".topbar-account", ".topbar-icon-btn"]) assert.notEqual(value(sel, "display", width), "none", `${sel} at ${width}`);
  }
  assert.equal(room(1280).homeShown, true, "\"← Home\" on a computer");
  assert.equal(room(768).homeShown, true, "and on a tablet");
  assert.match(app, /\{LOOK_SWITCHER_ON && page !== "cart" && !LINK_PAGES\.has\(page\) && <LookSwitcher \/>\}/, "the medallion in the row");
  // The bar along the bottom, on every phone page, carries Home.
  assert.match(read("src/components/MobileBottomNav.jsx"), /onClick=\{\(\) => setPage\("home"\)\}>\s*<Home size=\{24\} \/>\s*Home/);
  assert.match(app, /\n\s*<MobileBottomNav page=\{page\}/);
});
