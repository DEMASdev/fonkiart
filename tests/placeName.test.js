// The town's name, as Andy writes it (2026-12-03): "it's IslaMorada not Isla Morada". Every word a visitor,
// a buyer's inbox or Google can read says IslaMorada: the pages, the page titles and descriptions in
// index.html, and the emails. One thing keeps the village's official spelling on purpose: the
// "addressLocality" field in index.html's structured data, a machine field Google Maps matches on.
// The old built copies once under public/new/V2 and public/new/V3 were retired on 2026-12-10 (tests/oldLooksRetired.test.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const walk = (dir) => readdirSync(new URL(`${dir}/`, root), { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(`${dir}/${d.name}`) : [`${dir}/${d.name}`]));
const files = [...walk("src"), ...walk("api"), ...walk("public").filter((f) => !f.startsWith("public/new/"))]
  .filter((f) => /\.(jsx?|css|html|json|txt|xml|md)$/.test(f)).concat("index.html");

test("no page, title, description or email says Isla Morada: it is IslaMorada", () => {
  const all = files.map((f) => [f, read(f)]);
  // Positive control: the scan reads the files where the name lives, so a quiet result means something.
  const said = all.filter(([, t]) => t.includes("IslaMorada")).map(([f]) => f).sort();
  for (const f of ["api/_lib/emails.js", "index.html", "src/App.jsx", "src/pages/AboutPage.jsx", "src/pages/PrivacyPage.jsx"]) assert.ok(said.includes(f), `${f} was read and says IslaMorada`);
  for (const [f, t] of all) assert.doesNotMatch(t, /Isla\s+Morada/i, f);
});

test("the home page's title, its search and share descriptions, and the About page say IslaMorada", () => {
  const html = read("index.html");
  assert.match(html, /<title>Fonkiart — Original Art &amp; Fine Art Prints \| IslaMorada, Florida Keys<\/title>/);
  assert.match(html, /<meta property="og:title" content="Fonkiart — Original Art &amp; Fine Art Prints \| IslaMorada, Florida Keys" \/>/);
  assert.match(html, /<meta name="twitter:title" content="Fonkiart — Original Art &amp; Fine Art Prints \| IslaMorada, Florida Keys" \/>/);
  assert.equal((html.match(/an artist in IslaMorada, Florida Keys/g) || []).length, 3, "og, twitter and the structured description");
  assert.match(read("src/App.jsx"), /home:"Fonkiart — Original Art & Fine Art Prints \| IslaMorada, Florida Keys",/, "the title the app sets");
  assert.match(read("src/pages/AboutPage.jsx"), /<p>Based in IslaMorada, in the Florida Keys, Fonkiart creates/);
  assert.match(read("api/_lib/emails.js"), /Original art by Aliana · IslaMorada, Florida Keys/, "every email's footer");
});

test("the structured data keeps the village's official spelling for maps", () => {
  assert.match(read("index.html"), /"addressLocality": "Islamorada",/);
});
