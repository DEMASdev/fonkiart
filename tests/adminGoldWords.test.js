// The Admin: gold words that read (2026-12-10). Ten words and marks in Admin were still drawn in the bright gold
// #b8923f, 2.91:1 on white: the login's "Forgot password?", the tasks' "Go →", the client card's ✓ and its "Collectors
// Room", the art form's "+", the covers' empty frame, the orders' empty frame, the pins' numbers, a season's Preview
// under the pointer, and the conversations' "← Back". They now take the shop's deep gold #8a6a20 (5.04:1), as the
// buyer's pages did the same day (tests/readableGold.test.js). The bright gold stays on the lines and borders.
// Control: Admin before this change (0075748) fails the first test, ten times; the second holds on both.
import { test } from "node:test";
import assert from "node:assert/strict";
import { read } from "./parts/screen.js";

const strip = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "");
const rulesOf = (css) => [...strip(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, sels, body]) => [sels.trim().replace(/\s+/g, " "), body]);
const selsOf = (s) => s.split(/,(?![^()]*\))/).map((x) => x.trim());
const body = (css, sel) => rulesOf(css).filter(([s]) => selsOf(s).includes(sel)).map(([, b]) => b).join(";");
const prop = (b, name) => [...b.matchAll(new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;]+)`, "g"))].map((m) => m[1].trim()).at(-1);
const ROOT = rulesOf(read("src/index.css")).filter(([s]) => s === ":root").map(([, b]) => b).join(";");
// A colour as the browser takes it: var(--x) from :root, var(--x, fallback) by its fallback when :root has none.
function rgbOf(value) {
  const v = String(value || "").trim()
    .replace(/var\((--[\w-]+)\s*(?:,\s*([^)]+))?\)/g, (all, name, fb) => (ROOT.match(new RegExp(`(?:^|;|\\s)${name}:([^;]+)`)) || [])[1]?.trim() ?? fb?.trim() ?? all);
  const m = v.match(/^#([0-9a-f]{6})$/i);
  return m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) : null;
}
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const DEEP = [138, 106, 32], GOLD = [184, 146, 63], WHITE = [255, 255, 255];
const sameRgb = (a, b) => !!a && !!b && a.every((v, i) => v === b[i]);

// The ten, each where it is written, with the ground it stands on in Admin.
const css = (file, sel, ground = WHITE) => ({ where: `${file} ${sel}`, value: () => prop(body(read(file), sel), "color"), ground: typeof ground === "function" ? ground : () => ground });
const jsx = (file, what, re) => ({ where: `${file} ${what}`, value: () => (read(file).match(re) || [])[1], ground: () => WHITE });
const TEN = [
  jsx("src/admin/AdminPage.jsx", "linkBtn (Forgot password?)", /const linkBtn = \{[^\n]*?\bcolor:"([^"]+)"/),
  jsx("src/admin/AdminTasksWidget.jsx", "Go →", /style=\{\{ color:"([^"]+)"[^}]*\}\}>Go →<\/span>/),
  jsx("src/admin/ClientsTab.jsx", "✓", /<span style=\{\{color:"([^"]+)"\}\}>✓<\/span>/),
  jsx("src/admin/ClientsTab.jsx", "Collectors Room", /\bcolor:"([^"]+)",marginBottom:6\}\}>Collectors Room<\/p>/),
  css("src/admin/artForm.css", ".art-photos .photo-add-plus"),
  css("src/covers.css", ".covers-thumb-none"),
  css("src/index.css", ".order-art-none", () => rgbOf(prop(body(read("src/index.css"), ".order-art-none"), "background"))),
  css("src/pins.css", ".pins-n"),
  css("src/seasons.css", ".seasons-preview:hover"),
  css("src/threads.css", ".rq-back"),
];

test("Admin's ten gold words take the deep gold #8a6a20, 4.5:1 or more on their ground", () => {
  const faults = [];
  for (const spot of TEN) {
    const value = spot.value(), c = rgbOf(value), g = spot.ground();
    assert.ok(value, `${spot.where}: found`);
    assert.ok(g, `${spot.where}: its ground is known`);
    if (!sameRgb(c, DEEP)) faults.push(`${spot.where}: ${value}`);
    else if (ratio(c, g) < 4.5) faults.push(`${spot.where}: ${ratio(c, g).toFixed(2)}:1`);
  }
  assert.deepEqual(faults, []);
  assert.equal(ratio(DEEP, WHITE).toFixed(2), "5.04");
  assert.equal(ratio(GOLD, WHITE).toFixed(2), "2.91", "the bright gold on white, as it was");
});

test("the bright gold stays on the lines and borders, and the instrument reads it", () => {
  assert.match(ROOT, /--gold:#b8923f/i, "the gold itself is unchanged");
  for (const [file, sel, p] of [["src/covers.css", ".covers-thumb", "border"], ["src/pins.css", ".pins-arrow", "border"],
    ["src/seasons.css", ".seasons-master", "border"], ["src/threads.css", ".rq-card.active", "border-color"]]) {
    const v = prop(body(read(file), sel), p) || "";
    assert.ok(sameRgb(rgbOf(v.match(/#[0-9a-f]{6}|var\([^)]+\)/i)?.[0]), GOLD), `${file} ${sel}: the bright gold line stays (${v})`);
  }
  assert.match(read("src/admin/ClientsTab.jsx"), /borderTop:"3px solid var\(--gold\)"/, "the client card's gold rule stays");
  // Positive control: the instrument tells the bright gold from the deep one, through a var() and its fallback.
  assert.ok(sameRgb(rgbOf("var(--gold)"), GOLD));
  assert.ok(sameRgb(rgbOf("var(--nothing, #8a6a20)"), DEEP));
  assert.ok(!sameRgb(rgbOf("#b8923f"), DEEP));
});
