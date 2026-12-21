// An empty page of the shop speaks to buyers (2026-12-03). "Fine Art Prints" on the home page and "Art Prints"
// in the menu opened a page that said "No works in this collection yet" and "Add pieces via the Admin panel.",
// a note for Aliana shown to every buyer. Andy: "YES WE SELL ! right now we are selling we just haven't put
// them in the website". So the Art Prints page says prints are available on request, with one button to
// Contact; any other empty collection gets one gallery line and a way on; a search with no results keeps
// its own words. The other shop pages (New Collections, Specials, Past Works, Collections) had the same
// Admin notes and get the same treatment.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { React, component, draw, part, read } from "./parts/screen.js";

const Stub = () => null;
const shelf = async () => ({ default: await component("src/components/EmptyShelf.jsx") });
const given = async () => ({ react: React, "../components/Pagination": { default: Stub }, "../components/ArtworkModal": { default: Stub }, "../components/PriceInquiryModal": { default: Stub },
  "../components/ShopButton": { default: Stub }, "../components/Pic": { default: Stub }, "../components/Shine": { Stars: Stub }, "../components/EmptyShelf": await shelf(), "../lib/a11y": await part("src/lib/a11y.js"),
  "../lib/collectionCovers": { knownCovers: () => ({}), loadCovers: async () => ({}), coverFor: () => null }, "../components/RequestYours": { default: Stub }, "../components/FrontRoom": { default: Stub } });
const SOLD = { id: 1, title: "Tide", category: "Ocean", image: "x.jpg", price: 900, isSold: true };
const data = { items: [SOLD], categories: ["Ocean", "Paintings", "Art Prints"], settings: {} };
const NOTES = /Admin|Mark artworks|Add (pieces|categories|a sale price)/i;
const catalog = async (props) => draw(await component("src/pages/CatalogPage.jsx", await given()), { data, cart: [], addToCart() {}, onCheckout() {}, ...props });
const empty = (p) => p.find((n) => n.props.className === "gallery-empty");

test("Art Prints, empty: fine art prints on request, and one button to Contact, never a note for Aliana", async () => {
  const went = [];
  const p = await catalog({ initialCategory: "Art Prints", onContact: () => went.push("contact") });
  const [box] = empty(p);
  assert.ok(box, "the empty shelf is shown");
  assert.equal(p.text(box), "Fine art prints, on request Fine art prints of Aliana's work are available on request. Tell us which piece you love, and we will be glad to help. Request a print");
  assert.doesNotMatch(p.text(), NOTES);
  assert.deepEqual(p.find((n) => n.type === "button" && /gallery-empty-go/.test(n.props.className || "")).map((n) => n.props.className), ["btn-p gallery-empty-go"], "the shop's own button");
  p.press("Request a print");
  assert.deepEqual(went, ["contact"]);
});

test("the Catalog hides the empty Art Prints tab; the menu's Art Prints page keeps the note (App.jsx gives both the way to Contact)", async () => {
  // Since 2026-12-21 (the owner: "if a collection doesn't have art , turn it off plz"): an empty collection has no tab
  // in the Catalog. The menu's Art Prints page and the home page's Fine Art Prints still open the on-request note.
  const went = [];
  const p = await catalog({ onContact: () => went.push("contact") });
  const tabs = p.find((n) => n.type === "button" && /cat-tab/.test(n.props.className || "")).map((n) => p.text(n));
  assert.ok(tabs.includes("All") && tabs.includes("Ocean"), `control: the tabs are read (${tabs.join(" | ")})`);
  assert.ok(!tabs.includes("Art Prints") && !tabs.includes("Paintings"), "no tab for a collection with no art");
  const menu = await catalog({ initialCategory: "Art Prints", onContact: () => went.push("contact") });
  assert.match(menu.text(empty(menu)[0]), /^Fine art prints, on request /);
  menu.press("Request a print");
  assert.deepEqual(went, ["contact"]);
  const app = read("src/App.jsx");
  assert.match(app, /<CatalogPage [^\n]*initialCategory=\{pendingCategory\}[^\n]* onContact=\{\(\) => goToPage\("contact"\)\} \/>\}/, "the Catalog");
  assert.match(app, /<CatalogPage [^\n]*initialCategory="Art Prints"[^\n]* onContact=\{\(\) => goToPage\("contact"\)\} \/>\}/, "the menu's Art Prints");
  assert.match(read("src/pages/HomePage.jsx"), /\{ label:"Fine Art Prints",\s+desc:"Art prints & editions",\s+page:"artprints" \}/, "the home page's Fine Art Prints opens it");
});

test("any other empty collection: one gallery line and Contact, never a note for Aliana", async () => {
  const went = [];
  const p = await catalog({ initialCategory: "Paintings", onContact: () => went.push("contact") });
  assert.equal(p.text(empty(p)[0]), "New work for this collection is on its way. Contact us");
  assert.doesNotMatch(p.text(), NOTES);
  p.press("Contact us");
  assert.deepEqual(went, ["contact"]);
});

test("a search with no results keeps its own words, on any tab, Art Prints too", async () => {
  for (const initialCategory of ["Art Prints", "Ocean", undefined]) {
    const p = await catalog({ initialCategory, onContact() {} });
    p.type(p.find((n) => n.type === "input")[0], "zzz");
    assert.equal(p.text(empty(p)[0]), 'No results found No artworks match "zzz"', String(initialCategory));
    assert.equal(p.has("Request a print") || p.has("Contact us"), false);
  }
});

test("control: a collection with pieces shows them, and no empty shelf", async () => {
  const p = await catalog({ initialCategory: "Ocean", onContact() {} });
  assert.equal(empty(p).length, 0);
  assert.equal(p.find((n) => n.props.className === "card").length, 1);
});

test("New Collections, Specials, Past Works and Collections, empty: a gallery line and the way to the shop", async () => {
  const g = await given();
  const pages = [
    ["src/pages/NewCollectionsPage.jsx", "New work is on its way. View the collection"],
    ["src/pages/SpecialsPage.jsx", "There are no special offers at the moment. View the collection"],
    ["src/pages/SoldPage.jsx", "Past works will be shown here. View the collection"],
  ];
  for (const [file, said] of pages) {
    const went = [];
    const p = draw(await component(file, g), { data: { items: [], categories: [], settings: {} }, cart: [], addToCart() {}, onCheckout() {}, onShop: () => went.push("catalog") });
    assert.equal(p.text(empty(p)[0]), said, file);
    assert.doesNotMatch(p.text(), NOTES, file);
    p.press("View the collection");
    assert.deepEqual(went, ["catalog"], file);
  }
  const went = [];
  const c = draw(await component("src/pages/CollectionsPage.jsx", g), { data: { items: [], categories: [] }, goToCategory() {}, setPage: (x) => went.push(x) });
  assert.equal(c.text(empty(c)[0]), "New collections are on their way. View the collection");
  c.press("View the collection");
  assert.deepEqual(went, ["catalog"]);
  const app = read("src/App.jsx");
  for (const page of ["NewCollectionsPage", "SpecialsPage", "SoldPage"]) assert.match(app, new RegExp(`<${page} [^\\n]*onShop=\\{\\(\\) => goToPage\\("catalog"\\)\\} \\/>\\}`), page);
  assert.match(app, /<CollectionsPage data=\{mergedData\} [^\n]*setPage=\{goToPage\}/);
});

test("no page a buyer sees tells them to use the Admin panel", () => {
  const walk = (dir) => readdirSync(new URL(`../${dir}/`, import.meta.url), { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(`${dir}/${d.name}`) : [`${dir}/${d.name}`]));
  const files = [...walk("src/pages"), ...walk("src/components")].filter((f) => /\.jsx$/.test(f) && !/AdminPage|admin\//i.test(f));
  assert.ok(files.includes("src/pages/CatalogPage.jsx") && files.length > 20, "the scan reads the shop's pages");
  // what is drawn, not the notes beside the code (EmptyShelf.jsx quotes the old line in its comment)
  for (const f of files) assert.doesNotMatch(read(f).replace(/^\s*\/\/.*$/gm, ""), /in the Admin panel|via the Admin panel/, f);
  // its words: 16px or more, the shop's dark body colour, and the shop's own button
  const css = read("src/index.css");
  assert.match(css, /\.gallery-empty p \{ font-size:17px;line-height:1\.65;color:#5b4a5c;/);
  assert.match(css, /\.gallery-empty \.gallery-empty-go \{ margin-top:24px;min-height:48px;font-size:16px; \}/);
});
