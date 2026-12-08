// Andy, 2026-12-08: the moving strip at the top has 16px words, stops while the mouse is over it or a finger
// is on it or it holds focus, and keeps the shop's pink. Each test fails on the code before (11px, no pause).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const css = read("src/index.css");
const rule = (sel) => (css.match(new RegExp(`(?:^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{([^}]*)\\}`)) || [])[1] ?? null;

test("the strip's words are 16px, with the same spacing, capitals and gap", () => {
  const r = rule(".marquee-item");
  assert.match(r, /font-size:16px;/);
  assert.match(r, /letter-spacing:\.14em;/);
  assert.match(r, /text-transform:uppercase;/);
});

test("the strip stops under the mouse, under a finger and with focus; it has no Pause button", () => {
  assert.match(css, /\.marquee-wrap:hover \.marquee-track,[^{]*\.marquee-wrap:focus-within \.marquee-track,[^{]*\.marquee-wrap\.is-held \.marquee-track \{ animation-play-state:paused; \}/);
  const jsx = read("src/components/MarqueeStrip.jsx");
  assert.match(jsx, /onTouchStart=\{\(\) => setHeld\(true\)\}/);
  assert.match(jsx, /onTouchEnd=\{\(\) => setHeld\(false\)\}/);
  assert.match(jsx, /onTouchCancel=\{\(\) => setHeld\(false\)\}/);
  assert.doesNotMatch(jsx, /<button/i);
});

test("the strip's pink and the shop's pink and gold are unchanged", () => {
  assert.match(rule(".marquee-wrap"), /background:var\(--sidebar-bg\);/);
  assert.match(css, /--sidebar-bg:#DF88B7;/);
  assert.match(css, /--gold:#b8923f;/);
  assert.match(css, /--marquee:38px;/);
});
