// A piece's window on a phone, set like a gallery's wall label (the owner, 2026-12-09, of "Key lime pie" on his phone:
// "There's a lot of open space at the bottom, organize it nicely in the phone tidy up more elegant professional put
// together less scrolling"). On the shop before (5b693f6) the medium and the size were two loose lines under the
// description, the description stretched between the title and the price, and the thumbnails sat on a fade from white
// to dark grey. Now: the medium and the size on one line ("Acrylic · 6 × 6"); on a phone the collection, the title,
// that line, the price and the button come together under the art and the description closes the window; the art
// sits whole in a slimmer mat; the thumbnails rest on the art's own white. Every word the window showed is still
// there. The window is drawn from the live file with fake pieces (no browser); a phone-size browser measured the
// real one before and after (the 12-09 job's pictures, 350au-353au). Every test here fails on the shop before.
import { test } from "node:test";
import assert from "node:assert/strict";
import { React, component, draw, part, read } from "./parts/screen.js";

const Stub = () => null;
const Pic = ({ src, alt, className, onClick, ...rest }) => ({ type: "img", props: { src, alt, className, onClick, ...rest } });
const FirstLook = () => ({ type: "div", props: { className: "firstlook", children: "FIRST LOOK BOX" } });
const Window = async () => component("src/components/ArtworkModal.jsx", { react: React, "../lib/a11y": await part("src/lib/a11y.js"), "./Pic": { default: Pic }, "./KlarnaLine": { default: Stub }, "../lib/klarnaLine": { priceCents: () => 0 }, "./Shine": { Stars: Stub }, "./FirstLook": { default: FirstLook }, "./RequestYours": { default: Stub } });
const PICS = ["https://img.example.test/1.jpg", "https://img.example.test/2.jpg"];
const LIME = { id: "t1", title: "Test Lime", category: "Test Collection", description: "Thick acrylic on canvas (test).", medium: "Acrylic", dimensions: "6x6", image: PICS[0], images: PICS, price: 450 };
const metaOf = (d) => d.find((n) => n.props.className === "modal-meta").map((n) => d.text(n));
const infoKids = (d) => d.find((n) => n.props.className === "modal-info")[0].children.filter((n) => typeof n !== "string").map((n) => n.props.className || n.type);

test("the medium and the size on one line, 'Acrylic · 6 × 6', where the two loose lines were; each alone too, and none: no line", async () => {
  const W = await Window();
  const d = draw(W, { item: LIME, onClose() {}, onBuy() {} });
  assert.deepEqual(metaOf(d), ["Acrylic · 6 × 6"]);
  assert.deepEqual(infoKids(d), ["modal-close", "modal-cat", "modal-title", "modal-desc", "modal-meta", "modal-price", "buy-btn", "buy-note"], "in the same place in the column as before (a computer reads as it always did)");
  const cases = [
    [{ dimensions: "" }, ["Acrylic"]],
    [{ medium: "", dimensions: "24 x 36 in" }, ["24 × 36 in"]],
    [{ medium: "Oil on canvas", dimensions: "11X14" }, ["Oil on canvas · 11 × 14"]],
    [{ dimensions: "30 × 40 cm" }, ["Acrylic · 30 × 40 cm"]],
    [{ dimensions: "6.5x8 framed" }, ["Acrylic · 6.5 × 8 framed"]],
    [{ dimensions: "Mixed sizes" }, ["Acrylic · Mixed sizes"], "words are left as typed"],
    [{ medium: "", dimensions: "" }, []],
    [{ medium: null, dimensions: undefined }, []],
  ];
  for (const [over, want, why] of cases) {
    const x = draw(W, { item: { ...LIME, ...over }, onClose() {}, onBuy() {} });
    assert.deepEqual(metaOf(x), want, why || JSON.stringify(over));
    x.close();
  }
  d.close();
});

test("every word the window showed before is still there, for a piece for sale and a sold one (its first-look box and the commission line too)", async () => {
  const W = await Window();
  const d = draw(W, { item: LIME, onClose() {}, onBuy() {} });
  const words = d.text();
  for (const w of ["Test Collection", "Test Lime", "Thick acrylic on canvas (test).", "Acrylic · 6 × 6", "Add to Cart", "Ships worldwide · Secure payment"]) assert.ok(words.includes(w), `"${w}" in: ${words}`);
  assert.match(words, /\$ ?450/, "the price"); // (the drawing joins "$" and the number with a space)
  assert.deepEqual(d.find((n) => n.type === "button" && String(n.props.className).startsWith("modal-thumb")).map((n) => n.props["aria-label"]), ["Picture 1 of 2", "Picture 2 of 2"], "the thumbnails stay");
  d.close();
  const sold = draw(W, { item: { ...LIME, isSold: true }, onClose() {}, sold: true });
  assert.match(sold.text(), /Test Lime Thick acrylic on canvas \(test\)\. Acrylic · 6 × 6 \$ ?450 This piece has found its home FIRST LOOK BOX Commission a similar original piece via the Contact page\./);
  assert.equal(sold.find((n) => n.props.className === "buy-btn").length, 0, "a sold piece has no button to buy");
  sold.close();
  assert.doesNotMatch(read("src/components/ArtworkModal.jsx"), /\{item\.medium && <div>|\{item\.dimensions && <div>/, "no loose lines left");
});

// The CSS, comments taken out. The phone block: the one @media (max-width:600px) that holds .modal-desc.
const css = read("src/index.css").replace(/\/\*[\s\S]*?\*\//g, "");
function blocks(sheet, head) {
  const out = [];
  for (let i = sheet.indexOf(head); i >= 0; i = sheet.indexOf(head, i + 1)) {
    let depth = 0, j = sheet.indexOf("{", i);
    const start = j;
    for (; j < sheet.length; j++) { if (sheet[j] === "{") depth++; else if (sheet[j] === "}" && --depth === 0) break; }
    out.push({ at: i, body: sheet.slice(start + 1, j) });
  }
  return out;
}
const rule = (body, sel) => [...body.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, s]) => s.split(",").map((x) => x.trim()).includes(sel)).map(([, , b]) => b);
const px = (b, prop) => { const m = b.match(new RegExp(`(?:^|;)\\s*${prop}:([\\d.]+)px`)); return m ? Number(m[1]) : null; };

test("on a phone: the collection, the title, the label, the price and the button close together; the description closes the window under a gold hairline", () => {
  const phone = [...blocks(css, "@media (max-width:600px)"), ...blocks(css, "@media(max-width:600px)")].find((b) => rule(b.body, ".modal-desc").length);
  assert.ok(phone, "a phone block for the piece's window");
  const [desc] = rule(phone.body, ".modal-desc");
  assert.match(desc, /order:1/, "the description after the price, the button (or the sold piece's words and box) and the line under it");
  assert.match(desc, /flex:none/, "it no longer stretches to push the price down");
  assert.match(desc, /border-top:1px solid var\(--border\)/, "set apart by a gold hairline");
  for (const sel of [".modal-cat", ".modal-title", ".modal-meta", ".modal-price"]) {
    const [b] = rule(phone.body, sel);
    assert.ok(b && px(b, "margin-bottom") !== null && px(b, "margin-bottom") <= 14, `${sel}: a close step under it (${b})`);
  }
  // after every rule it must beat: the 900px phone rules and the dvh line for .modal-img
  const last900 = blocks(css, "@media(max-width:900px)").filter((b) => /\.modal \.modal-close/.test(b.body)).at(-1);
  assert.ok(last900 && phone.at > last900.at, "after the 900px phone rules");
  assert.ok(phone.at > css.lastIndexOf(".modal-img { max-height:75dvh; }"), "after the dvh line");
  assert.doesNotMatch(phone.body, /font-size:(1[0-5]|\d)(\.\d+)?px/, "nothing under 16px");
});

test("on a phone the art sits whole in a slimmer mat, the row of pictures still runs edge to edge, and the thumbnails stay finger-sized", () => {
  const phone = [...blocks(css, "@media (max-width:600px)"), ...blocks(css, "@media(max-width:600px)")].find((b) => rule(b.body, ".modal-desc").length);
  assert.ok(phone, "a phone block for the piece's window");
  const [img] = rule(phone.body, ".modal-img");
  assert.ok(img && px(img, "padding") <= 6 && /border-width:1px/.test(img), `a slimmer white mat and gold line (${img})`);
  assert.match(img, /max-height:60dvh/, "the whole piece in the first screen");
  assert.ok(rule(css, ".modal-img").every((b) => !/object-fit:\s*cover/.test(b)) && /object-fit:contain/.test(rule(css, ".modal-img")[0]), "never cropped");
  const pad = px(rule(phone.body, ".modal-gallery-wrap")[0] || "", "padding");
  assert.ok(pad && pad < 24, `the frame's padding on a phone (${pad})`);
  assert.match(rule(phone.body, ".modal-row")[0] || "", new RegExp(`width:calc\\(100% \\+ ${2 * pad}px\\);margin:0 -${pad}px`), "the row reaches the frame's edges");
  assert.match(rule(phone.body, ".modal-slide")[0] || "", new RegExp(`padding:0 ${pad}px`), "each picture in its page, inside the frame's padding");
  const [thumb] = rule(phone.body, ".modal-thumb");
  assert.ok(px(thumb, "width") >= 44 && px(thumb, "height") >= 44, `a thumbnail is a finger's size (${thumb})`);
  const [many] = rule(phone.body, ".modal-gallery-wrap.is-many");
  const [tray] = rule(phone.body, ".modal-thumbs");
  const under = Number((tray.match(/padding:0 \d+px (\d+)px/) || [])[1]);
  assert.ok(px(many, "padding-bottom") > px(thumb, "height") + under, "the tray sits under the art, never over it");
  assert.match(rule(phone.body, ".modal-info")[0] || "", new RegExp(`padding:\\d+px ${pad}px`), "the words line up with the art's frame");
});

test("the thumbnails rest on the art's own white: no fade to dark grey behind them, at any size", () => {
  const trays = rule(css, ".modal-thumbs");
  assert.ok(trays.length >= 1);
  assert.match(trays[0], /background:#fff/);
  for (const b of trays) assert.doesNotMatch(b, /gradient|rgba\(10,8,6/, b);
  const [t] = rule(css, ".modal-thumb");
  assert.doesNotMatch(t, /rgba\(255,255,255/, "a frame that shows on white");
  assert.match(rule(css, ".modal-thumb.active")[0] || "", /border-color:var\(--gold\)/, "the one in view framed in gold");
});
