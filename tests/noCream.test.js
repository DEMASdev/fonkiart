// No cream or sand on the shop (Andy, 2026-11-21: "i do not like the sand , creme colors !! do not
// use any of those colors"; and 2026-12-09, for the last ones, in Admin and on the invoice page: "white
// for now"). A warm off-white is a colour whose every channel is 0xd8 or more, red at least green at
// least blue, and red at least 4 above blue: #fdfcf8, #fffdf8, #faf6ee, #f8f4ed, #fbf3e1, #e8e2d9,
// #fff8ec... None may be used anywhere: not in any stylesheet under src, not written in the code of any
// page, part or Admin tab under src, and not in the emails (api/). There are no exceptions.
// White, neutral greys (#f4f4f4, #eeeeee) and the site's pink (#ffcdf4 and its pale tints #fff0fb,
// #fff7fd) are not warm. A see-through colour is judged as it shows on white: in a stylesheet, a fill
// (a background) of rgba(201,169,110,.05) shows as #fcfbf8, a cream; a line or a ring (a border, a
// shadow, the gold focus ring) is an accent, not a fill. In code, every colour is judged both ways.
// On the files before (b19f006) the scan fails and names the ten that were left: Admin's status
// colours and notice boxes, and the invoice page's two boxes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
// A colour's red, green and blue (null if it is not one).
function channels(token) {
  const t = token.toLowerCase();
  if (t.startsWith("#")) {
    let h = t.slice(1);
    if (h.length === 3 || h.length === 4) h = [...h.slice(0, 3)].map(c => c + c).join("");
    else if (h.length === 6 || h.length === 8) h = h.slice(0, 6);
    else return null;
    return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
  }
  const m = t.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  return m ? m.slice(1, 4).map(Number) : null;
}
// How see-through a colour is: 1 is solid.
function alpha(token) {
  const t = token.toLowerCase();
  if (t.startsWith("#")) {
    const h = t.slice(1);
    return h.length === 8 ? parseInt(h.slice(6), 16) / 255 : h.length === 4 ? parseInt(h[3] + h[3], 16) / 255 : 1;
  }
  const m = t.match(/^rgba?\([^,]+,[^,]+,[^,]+,\s*([\d.]+)(%?)\s*\)/);
  return m ? Number(m[1]) / (m[2] ? 100 : 1) : 1;
}
// A colour as it shows on white.
const onWhite = (token) => {
  const c = channels(token), a = alpha(token);
  return c && `rgb(${c.map(v => Math.round(255 - a * (255 - v))).join(",")})`;
};
const warm = (token) => {
  const c = channels(token);
  return !!c && Math.min(...c) >= 0xd8 && c[0] >= c[1] && c[1] >= c[2] && c[0] - c[2] >= 4;
};
// Every colour used in a stylesheet, with the rule and the property it is in (comments are not CSS).
const TOKEN = /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/g;
function colours(css) {
  const code = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const out = [];
  for (const [, sel, body] of code.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    for (const decl of body.split(";")) {
      const prop = decl.slice(0, decl.indexOf(":")).trim().toLowerCase();
      for (const [token] of decl.matchAll(TOKEN)) out.push({ sel: sel.trim().replace(/\s+/g, " "), prop, colour: token.toLowerCase() });
    }
  }
  return out;
}
// Cream or sand: a warm colour anywhere, or a see-through one that shows warm as a fill.
const cream = (f) => warm(f.colour) || (/^background(-color|-image)?$/.test(f.prop) && warm(onWhite(f.colour)));
// Every file under a folder (its path from the shop's root).
const walk = (dir) => readdirSync(new URL(`../${dir}/`, import.meta.url), { withFileTypes: true })
  .flatMap(d => (d.isDirectory() ? walk(`${dir}/${d.name}`) : `${dir}/${d.name}`));

test("the scan's own controls: it sees cream and sand, and not white, grey or the site's pink", () => {
  assert.equal(onWhite("rgba(201,169,110,.05)"), "rgb(252,251,248)", "a faint gold, as it shows on white");
  assert.equal(onWhite("#000000ff"), "rgb(0,0,0)");
  const tints = colours(".t td { background:rgba(201,169,110,.05); }\n.f:focus { border-color:var(--gold);box-shadow:0 0 0 3px rgba(184,146,63,.2); }\n.g { background:rgba(0,0,0,.05); }\n.h { background:linear-gradient(transparent,rgba(10,8,6,.78)); }");
  assert.deepEqual(tints.filter(cream).map(f => `${f.sel} ${f.prop}`), [".t td background"], "a see-through cream fill is seen; a gold ring, a grey and a dark shade are not");
  for (const c of ["#fbf3e1", "#fffdf8", "#fdfcf8", "#faf6ee", "#f8f4ed", "#e8e2d9", "#fffbf5", "#FFFDF8", "rgb(253,252,248)"]) assert.equal(warm(c), true, `${c} is warm`);
  for (const c of ["#fff", "#ffffff", "#f4f4f4", "#eeeeee", "#ffcdf4", "#fff0fb", "#fff7fd", "#e8c97a", "rgba(184,146,63,.4)", "#6b6b6b"]) assert.equal(warm(c), false, `${c} is not`);
  const found = colours("/* a note: #fbf3e1 */\n.a { color:#fff; }\n@media (min-width:900px) {\n  .b .c { background:#fffdf8; }\n}\n");
  assert.deepEqual(found, [{ sel: ".a", prop: "color", colour: "#fff" }, { sel: ".b .c", prop: "background", colour: "#fffdf8" }], "every rule, inside @media too; never a comment");
  assert.deepEqual(found.filter(f => warm(f.colour)).map(f => f.colour), ["#fffdf8"], "the warm one is found");
});

test("no cream or sand in any stylesheet under src", () => {
  const sheets = walk("src").filter(f => f.endsWith(".css"));
  assert.ok(sheets.includes("src/index.css") && sheets.includes("src/threads.css") && sheets.includes("src/admin/artForm.css"), `the scan finds the stylesheets (${sheets.join(", ")})`);
  let n = 0;
  const found = sheets.flatMap(file => {
    const all = colours(read(file));
    n += all.length;
    if (file === "src/index.css") assert.ok(all.length > 250, `${file}: the scan reads its colours (${all.length})`);
    return all.filter(cream).map(f => `${file}: ${f.sel} { ${f.prop}: ${f.colour} }`);
  });
  assert.ok(n > 450, `the scan reads the stylesheets' colours (${n})`);
  assert.deepEqual(found, [], "cream or sand");
});

// Colours written in the code: every page, part and Admin tab, and the emails. Judged as they are and
// as they show on white.
test("no cream or sand written in the code under src, or in the emails (api/)", () => {
  const files = [...walk("src"), ...walk("api")].filter(f => /\.(jsx?|mjs|svg)$/.test(f));
  assert.ok(files.length > 120 && files.includes("src/admin/OrdersTab.jsx") && files.includes("src/pages/InvoicePage.jsx") && files.includes("api/_lib/emails.js"), `the scan finds the code (${files.length} files)`);
  let n = 0;
  const found = files.flatMap(file => read(file).split("\n").flatMap((line, i) => {
    const tokens = [...line.matchAll(TOKEN)].map(m => m[0].toLowerCase());
    n += tokens.length;
    return tokens.filter(t => warm(t) || warm(onWhite(t))).map(t => `${file}:${i + 1} ${t}`);
  }));
  assert.ok(n > 200, `the scan reads the code's colours (${n})`);
  assert.deepEqual(found, [], "cream or sand");
});
