// The line under the home page's title, as Andy chose it (2026-12-03, "171bm"): "Curated works available for
// purchase, shipped worldwide." The old line said "Each piece is original", and the shop sells fine art
// prints too (Andy: "YES WE SELL ! right now we are selling we just haven't put them in the website").
// It still says the shop ships worldwide, and it shows on screens wider than 900px (index.css hides it
// on phones and tablets, as it always has).
import { test } from "node:test";
import assert from "node:assert/strict";
import { read } from "./parts/screen.js";

test("the home page's line: Curated works available for purchase, shipped worldwide.", () => {
  const home = read("src/pages/HomePage.jsx");
  const lines = [...home.matchAll(/<p className="hero-sub">([^<]*)<\/p>/g)].map((m) => m[1]);
  assert.deepEqual(lines, ["Curated works available for purchase, shipped worldwide."]);
  assert.doesNotMatch(home, /Each piece is original/);
});

test("where it shows: computers, not phones (unchanged)", () => {
  const css = read("src/index.css");
  assert.match(css, /^\.hero-sub \{ font-size:17px;color:#fff;/m, "17px, white on the dark hero");
  const phone = css.slice(css.indexOf("@media(max-width:900px){"));
  assert.match(phone.slice(0, phone.indexOf("\n}")), /\.hero-sub \{ display:none; \}/, "hidden at 900px and below");
});
