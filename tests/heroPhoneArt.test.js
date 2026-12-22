// On a phone (900px and under) the band of art sits right under the hero's two buttons, whose second is already "Shop
// the Collection": the white button over the pictures only covered the lower part of the middle piece (2026-12-21).
// Held here: under 900px it is gone and the art is whole; the pink band's own "Shop the Collection" stays, and so does
// the button over the art on a wider screen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { read } from "./parts/screen.js";

const css = read("src/index.css");
// The bodies of every @media block whose query is exactly `q`.
function media(q) {
  const bodies = [];
  for (let at = css.indexOf(`@media${q}{`); at >= 0; at = css.indexOf(`@media${q}{`, at + 1)) {
    const open = css.indexOf("{", at);
    let depth = 0;
    for (let i = open; i < css.length; i++) {
      if (css[i] === "{") depth++;
      else if (css[i] === "}" && --depth === 0) { bodies.push(css.slice(open + 1, i)); break; }
    }
  }
  assert.ok(bodies.length, `${q} is there`);
  return bodies;
}

test("a phone shows the art whole: no button over it, the band's own Shop the Collection right above", () => {
  const phone = media("(max-width:900px)").find((b) => b.includes(".hero-sub { display:none; }"));
  assert.ok(phone, "the phone block that stacks the hero");
  assert.match(phone, /\n\s*\.hero-shop-btn \{ display:none; \}/);
  assert.doesNotMatch(phone, /\.hero-buttons[^{]*\.btn-s[^{]*\{[^}]*display:none/, "the band's own button stays");
  const home = read("src/pages/HomePage.jsx");
  assert.match(home, /<button className="btn-s" onClick=\{\(\) => setPage\("catalog"\)\}[^>]*>Shop the Collection<\/button>/, "it leads to the whole collection too");
  // A wider screen keeps the one over the art: outside any @media it is shown.
  const outside = css.replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");
  assert.match(outside, /\.hero-shop-btn \{ position:absolute;bottom:20px;/);
  assert.doesNotMatch(outside, /\.hero-shop-btn \{[^}]*display:none/);
});
