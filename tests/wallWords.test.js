// The wall's words never overlap mid-turn (2026-12-10). When a wall of four turned, each tile's new picture
// cross-faded in over the old one, words and all: for a moment two titles and two prices sat one through the other.
// The pictures keep their cross-fade exactly (700ms, each tile 150ms after the one before, a set every 4.5 s); only
// the words change: the old title, price and pill (Sold, Sale, New) fade out over the first half, the new ones in
// over the second half, each tile at its own moment. Two titles are never visible at once, and nothing moves.
// Control: the shop before this change (0075748) fails both tests; the pictures' own fade is the same on both.
import { test } from "node:test";
import assert from "node:assert/strict";
import { React, component, draw, part, read } from "./parts/screen.js";

const CSS = read("src/shopGrid.css").replace(/\/\*[\s\S]*?\*\//g, "");
// A @keyframes as its stops: [[at (0..1), opacity], ...], in order.
function stops(name) {
  const m = CSS.match(new RegExp(`@keyframes ${name} \\{([\\s\\S]*?\\})\\s*\\}`));
  assert.ok(m, `@keyframes ${name} is there`);
  const out = [];
  for (const [, at, body] of m[1].matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const o = +(body.match(/opacity:\s*([\d.]+)/) || [])[1];
    for (const a of at.split(",").map((x) => x.trim())) out.push([a === "from" ? 0 : a === "to" ? 1 : parseFloat(a) / 100, o]);
  }
  return out.sort((x, y) => x[0] - y[0]);
}
// Where a keyframe's opacity is zero: a stretch between two stops at zero stays zero whatever the easing (an easing
// only moves a value between its two ends); between a zero and a non-zero it is above zero inside.
const at = (s, t) => {
  if (t <= s[0][0]) return s[0][1];
  for (let i = 1; i < s.length; i++) if (t <= s[i][0]) { const [a, x] = s[i - 1], [b, y] = s[i]; return x === y ? x : x + (y - x) * ((t - a) / (b - a)); }
  return s.at(-1)[1];
};
const rule = (sel) => (CSS.match(new RegExp(`(?:^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{([^}]*)\\}`)) || [])[1];

test("the words: the old fade out over the first half, the new in over the second; never two at once; the pictures as they were", async () => {
  const out = stops("frontWordsOut"), inn = stops("frontWordsIn"), tile = stops("frontTileIn");
  for (let k = 0; k <= 1000; k++) {
    const t = k / 1000;
    assert.equal(Math.min(at(out, t), at(inn, t) * at(tile, t)), 0, `at ${(t * 700).toFixed(1)}ms both words would show`);
  }
  assert.equal(at(out, 0), 1, "the old words begin whole");
  assert.equal(at(out, 0.5), 0, "and are gone by the half");
  assert.equal(at(inn, 0.5), 0, "the new ones wait for the half");
  assert.equal(at(inn, 1), 1, "and end whole");
  for (const [sel, name] of [[".front-tile.is-leaving :is(.front-tile-title,.front-tile-price,.card-badge)", "frontWordsOut"], [".front-tile.is-entering :is(.front-tile-title,.front-tile-price,.card-badge)", "frontWordsIn"]]) {
    const r = rule(sel);
    assert.ok(r, `${sel}: a rule`);
    assert.match(r, new RegExp(`animation:${name} 700ms ease-in-out both;`), `${sel}: the same 700ms as the pictures`);
    assert.match(r, /animation-delay:var\(--front-delay,0ms\);/, `${sel}: at its tile's own moment`);
  }
  assert.doesNotMatch(CSS, /front-tile-words[^{]*\{[^}]*animation/, "the white box and its gold hairline stay still: only the words fade");
  // The pictures' own cross-fade, exactly as it was.
  assert.match(CSS, /\.front-tile\.is-entering \{ animation:frontTileIn 700ms ease-in-out both; \}/);
  assert.match(CSS, /@keyframes frontTileIn \{ from \{ opacity:0; \} to \{ opacity:1; \} \}/);
  assert.match(CSS, /\.front-tile\.is-waiting \{ opacity:0; \}/);
  const wall = await part("src/lib/frontWall.js");
  assert.deepEqual([wall.FADE_MS, wall.STAGGER_MS, wall.TURN_MS], [700, 150, 4500]);
  // Less motion, asked for: the words change at once too.
  assert.match(CSS, /@media \(prefers-reduced-motion:reduce\) \{[^@]*\.front-tile:is\(\.is-entering,\.is-leaving\) :is\(\.front-tile-title,\.front-tile-price,\.card-badge\) \{ animation-duration:1ms;animation-delay:0ms !important; \}/);
});

test("on the wall: while a tile's new piece fades in, the old one is leaving, at the same moment; done, nothing is left leaving", async () => {
  const Pic = (p) => ({ type: "img", props: { ...p } });
  const Room = await component("src/components/FrontRoom.jsx", {
    react: React, "./Pic": { default: Pic }, "./Shine": { Stars: () => null }, "../lib/a11y": await part("src/lib/a11y.js"),
    "../lib/collectionCovers": { ...(await part("src/lib/collectionCovers.js")), knownCovers: () => ({}), loadCovers: async () => ({}) },
    "../lib/frontWall": await part("src/lib/frontWall.js"),
  });
  const items = Array.from({ length: 6 }, (_, i) => ({ id: 1 + i, category: "Minis", title: `Mini ${1 + i}`, image: `https://img.example.test/${1 + i}.jpg`, price: 100 }));
  const keep = { set: globalThis.setTimeout, clear: globalThis.clearTimeout };
  const timers = [];
  globalThis.setTimeout = (fn) => { timers.push(fn); return timers.length; };
  globalThis.clearTimeout = () => {};
  try {
    const d = draw(Room, { walls: [{ key: "minis", name: "Minis", items }], categories: ["Minis"], items, mine: () => false, onOpen() {}, onEnter() {} });
    const cls = (n) => String(n?.props?.className || "").split(" ");
    const slots = () => d.find((n) => cls(n).includes("front-slot"));
    const tiles = (s, c) => d.find((n) => cls(n).includes(c), s);
    const title = (t) => d.text(d.find((n) => cls(n).includes("front-tile-title"), t)[0]);
    assert.equal(d.find((n) => cls(n).includes("is-leaving")).length, 0, "at rest: nothing leaving");
    timers.at(-1)();                                               // the turn
    assert.equal(d.find((n) => cls(n).includes("is-leaving")).length, 0, "the new pictures not in yet: the old words stay");
    for (const [i, s] of slots().entries()) {
      d.find((n) => n.type === "img" && n.props.alt === `Mini ${5 + i > 6 ? i - 1 : 5 + i}`, s)[0].props.onLoad();
      const [inn] = tiles(slots()[i], "is-entering"), [out] = tiles(slots()[i], "is-leaving");
      assert.ok(inn && out, `tile ${i + 1}: one fading in, one leaving`);
      assert.notEqual(title(inn), title(out));
      assert.equal(out.props.style["--front-delay"], `${i * 150}ms`, `tile ${i + 1}: its words leave at its own moment`);
      assert.equal(inn.props.style["--front-delay"], `${i * 150}ms`);
      assert.equal(inn.props.style.animationDelay, `${i * 150}ms`, "the picture's own moment, as before");
    }
    const [inn] = tiles(slots()[0], "is-entering");
    inn.props.onAnimationEnd({ target: inn, currentTarget: inn, animationName: "frontTileIn" });
    assert.equal(tiles(slots()[0], "is-leaving").length, 0, "done: the new piece is simply the tile, nothing leaving");
    assert.equal(tiles(slots()[0], "is-entering").length, 0);
    d.close();
  } finally { globalThis.setTimeout = keep.set; globalThis.clearTimeout = keep.clear; }
});
