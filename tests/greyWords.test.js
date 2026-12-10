// The soft grey and mauve words, a little darker (2026-12-08, Andy picked the right-hand option of each
// of 7 rows). Same colour family, only darker, so every one passes WCAG AA (4.5:1) for small words.
// The pink (#df88b7) and the gold (#b8923f) are NOT touched here. Read from the live files.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../src/index.css", import.meta.url), "utf8");
const collectors = readFileSync(new URL("../src/components/CollectorsSection.jsx", import.meta.url), "utf8");
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const lum = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const mix = (fg, bg, a) => bg.map((v, i) => Math.round(v + (fg[i] - v) * a)); // fg at opacity a over bg
const rule = sel => (css.match(new RegExp("^" + sel.replace(/[.]/g, "\\.") + " \\{([^}]*)\\}", "m")) || [])[1] || "";
const WHITE = rgb("#ffffff"), PINK = rgb("#ffcdf4"), INK = rgb("#1c1a18");

test("the 7 grey and mauve words now pass 4.5:1, and the old values would not (control)", () => {
  const muted = (css.match(/--muted:(#[0-9a-f]{6});/) || [])[1];
  assert.equal(muted, "#8b698d", "mauve token: under the logo, small words under the links, the cart X");
  assert.ok(contrast(rgb(muted), WHITE) >= 4.5, "mauve on white " + contrast(rgb(muted), WHITE));
  assert.ok(contrast(rgb("#9e7fa0"), WHITE) < 4.5, "control: the old mauve fails");

  assert.match(css, /^\.mobile-bottom-nav-btn \{[^}]*;color:#757575;/m);
  assert.ok(contrast(rgb("#757575"), WHITE) >= 4.5, "phone bottom bar");
  assert.ok(contrast(rgb("#bbbbbb"), WHITE) < 4.5, "control: the old bar grey fails");

  const sub = Number((rule(".collectors-sub").match(/opacity:([\d.]+);/) || [])[1]);
  assert.equal(sub, 0.64, "Become a Fonkiart Collector");
  assert.ok(contrast(mix(INK, PINK, sub), PINK) >= 4.5, "collectors words on the pink box");
  assert.ok(contrast(mix(INK, PINK, 0.55), PINK) < 4.5, "control: the old .55 fails");

  assert.match(collectors, /opacity:\.64, letterSpacing:"\.03em" \}\}>No spam\. Unsubscribe anytime\./);
  assert.ok(contrast(mix(INK, PINK, 0.64), PINK) >= 4.5, "No spam line on the pink box");
  assert.ok(contrast(mix(INK, PINK, 0.45), PINK) < 4.5, "control: the old .45 fails");

  // Shop the Collection: since the owner's "no black" (2026-12-09) a white label with ink words, not the grey glass
  assert.match(rule(".hero-shop-btn"), /;background:#fff;border:1px solid #b8923f;color:var\(--ink\);/);
  assert.ok(contrast(INK, WHITE) >= 4.5, "ink words on the white button");
  assert.ok(contrast(INK, rgb("#df88b7")) >= 4.5, "and on its pink hover");
  assert.match(rule(".hero-shop-btn:hover"), /^ background:#df88b7;border-color:#df88b7; $/);
  assert.ok(contrast(WHITE, mix([10, 8, 6], WHITE, 0.55)) < 4.5, "control: the old .55 grey with white words fails");
});

test("the pink and the gold stay exactly as they are", () => {
  assert.match(css, /--accent:#b8923f;/);
  assert.match(css, /--gold:#b8923f;/);
  assert.match(css, /--sidebar-bg:#DF88B7;/);
});
