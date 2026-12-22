// The shop's name, one title on every look and every page (Andy, 2026-12-21: "the title / Fonkiart / IslaMorada ·
// Florida Keys / in version 3 should be the global tittle in all versions !" and "it should maintain through the
// browsing of the site at the top"). Aliana's mark, traced from her drawing (public/fonkiart-mark.svg), sits beside the
// name on Andy's word (below). The measures below were taken with the mark beside the name.
//
// MEASURED in Chrome on the built shop, 2026-12-21 (the picture guard on: 0 full-size pictures in every run):
//   V1 1440, Home and the Shop: the box 248 x 61, dead centre (596-844), inside the 76px bar; the page's name
//   "Original Art" still beside the menu (199-328), nothing overlapping. V1 1024: the box alone in the middle.
//   V1 390 and 360: the name only, 144 x 32, between the menu and the medallion, nothing overlapping.
//   V2 1440 and 1600: the box on the left (78-326). V3 1440: the box centred above the rooms. V2 390, V3 360: name only.
//   No sideways scroll at any of those sizes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { part, draw } from "./parts/screen.js";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("every look draws the one boxed title, on every page", () => {
  const app = read("src/App.jsx");
  const at = app.indexOf('<ShopTitle go={goToPage} className="topbar-logo" />');
  assert.ok(at > 0, "V1's header draws the shared title");
  const line = app.slice(app.lastIndexOf("\n", at - 1) + 1, app.indexOf("\n", at));
  assert.doesNotMatch(line, /page === "home"/, "on every page, not only Home");
  assert.doesNotMatch(app.slice(at - 200, at), /\{page === "home" && \($/, "not wrapped in a Home-only block");
  for (const f of ["src/looks/HeaderV2.jsx", "src/looks/HeaderV3.jsx"]) {
    assert.match(read(f), /import ShopTitle from "\.\.\/components\/ShopTitle";/, f);
    assert.match(read(f), /<ShopTitle go=\{go\} className="v[23]-logo" \/>/, f);
  }
  for (const f of ["src/looks/HeaderV2.jsx", "src/looks/HeaderV3.jsx", "src/looks/v2.css", "src/looks/v3.css"]) {
    assert.doesNotMatch(read(f), /v2-logo-dot|v3-logo-name|v3-logo-sub/, `${f}: no second copy of the name`);
  }
});

// Andy, 2026-12-21: "Do not pull up anything with the logo until you verify with me". He saw the mark on the site
// (fonkiart-previews/2026-12-21/logo-on-site) and answered "306a": put it live as shown. Exactly one mark, the traced one.
test("the title: Aliana's mark, then FONKIART, IslaMorada · Florida Keys; it takes you Home", async () => {
  const ShopTitle = (await part("src/components/ShopTitle.jsx")).default;
  const went = [];
  const h = draw(ShopTitle, { go: (p) => went.push(p), className: "topbar-logo" });
  const [button] = h.find((n) => n.type === "button");
  assert.equal(button.props.className, "shop-title topbar-logo");
  assert.equal(button.props["aria-label"], "Fonkiart, Home");
  assert.match(h.text(button), /^Fonkiart\s*IslaMorada · Florida Keys$/, "IslaMorada, spelled as she spells it");
  const imgs = h.find((n) => n.type === "img");
  assert.equal(imgs.length, 1, "one mark, the one Andy saw and said yes to");
  assert.equal(imgs[0].props.src, "/fonkiart-mark.svg");
  assert.equal(imgs[0].props.className, "shop-title-mark");
  assert.equal(imgs[0].props.alt, "", "the button already says Fonkiart, Home");
  const src = read("src/components/ShopTitle.jsx").replace(/^\s*\/\/.*$/gm, "");
  assert.ok(src.indexOf('className="shop-title-mark"') < src.indexOf('className="shop-title-words"'), "the mark comes first, then the name");
  button.props.onClick();
  assert.deepEqual(went, ["home"]);
  h.close();
});

test("the mark is small, clean and on a clear ground", () => {
  const svg = read("public/fonkiart-mark.svg");
  assert.ok(statSync(new URL("../public/fonkiart-mark.svg", import.meta.url)).size <= 25000, "light enough for every page (17 KB)");
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="285" height="508" viewBox="0 0 285 508">/);
  assert.doesNotMatch(svg, /<rect|fill="#fff|fill="white/i, "no white box behind the drawing");
  assert.match(svg, /fill="#1c1a18"/, "in the shop's ink");
});

test("room for it: a 76px bar on a computer, the name alone on a phone, the page's name only where both fit", () => {
  const css = read("src/index.css");
  assert.match(css, /@media \(min-width:901px\) \{ :root \{ --topbar:76px; \} \}/);
  assert.match(css, /@media \(max-width:1199px\) \{ \.topbar-title \{ display:none; \} \}/);
  assert.match(css, /\.shop-title-sub, \.shop-title-mark \{ display:none; \}/);
  assert.match(css, /\.shop-title-name \{[^}]*font-size:25px/);
  assert.match(css, /\.shop-title-sub \{[^}]*font-size:17px/, "never under 16px");
  assert.match(read("src/looks/v2.css"), /@media \(max-width:1519px\) \{ html\[data-look="v2"\] \.v2-nav \{ display:none; \} \}/, "V2's rooms show only where they clear the box");
  assert.match(read("src/looks/v3.css"), /html\[data-look="v3"\] \.v3-logo \{ justify-self:center; \}/);
});
