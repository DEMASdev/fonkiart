// The Welcome and sign-in windows show art even when every piece is sold (Andy, 2026-12-02: "we need the
// art to be shown either way !"): unsold first, sold to fill the rest, never an empty slot.
import { test } from "node:test";
import assert from "node:assert/strict";
import { React, component, draw, part, read } from "./parts/screen.js";

const react = { ...React, useEffectEvent: (fn) => { const ref = React.useRef(fn); ref.current = fn; return (...a) => ref.current(...a); } };
const Pic = ({ src, alt }) => ({ type: "img", props: { src, alt } });
const Stub = () => null;
const once = { useOnce: () => (fn) => fn() };
const store = { storeCall: async () => ({}) };
const art = (id, isSold, image = `/${id}.jpg`) => ({ id, title: `T${id}`, image, isSold });
const WINDOWS = [
  ["welcome", "src/components/WelcomeModal.jsx", { "../lib/store": store, "../lib/cartMemory": { remember() {} }, "./Pic": { default: Pic }, "./SignInLine": { default: Stub } }, { onClose() {} }],
  ["sign-in", "src/components/AuthModal.jsx", { "../lib/useOnce": once, "../lib/supabase": { supabase: {} }, "../lib/store": store, "./Pic": { default: Pic } }, { onClose() {}, user: null }],
];
// What the three boxes hold: the picture's alt, or "(empty)" for the grey box.
const boxes = async (file, given, props, artworks) => {
  const d = draw(await component(file, { react, "../lib/a11y": await part("src/lib/a11y.js"), ...given }), { ...props, artworks });
  const slots = d.find((n) => n.props?.className === "wg-item");
  const out = slots.map((n) => n.children.find((c) => c.type === "img")?.props.alt ?? "(empty)");
  d.close();
  return out;
};
const OLD = (artworks) => artworks.filter(a => a.image && !a.isSold).slice(0, 3); // what the windows did before

for (const [name, file, given, props] of WINDOWS) {
  test(`${name} window, every piece sold: three art pictures, never an empty box (control: the old rule gave none)`, async () => {
    const all = Array.from({ length: 9 }, (_, i) => art(i + 1, true));
    assert.equal(OLD(all).length, 0, "control: the old rule left every slot empty");
    assert.deepEqual(await boxes(file, given, props, all), ["T1", "T2", "T3"]);
  });
  test(`${name} window: unsold first, sold fill the rest; no picture skipped; nothing at all stays grey`, async () => {
    assert.deepEqual(await boxes(file, given, props, [art(1, true), art(2, false), art(3, true), art(4, true), art(5, false)]), ["T2", "T5", "T1"]);
    assert.deepEqual(await boxes(file, given, props, [art(1, true, ""), art(2, true), art(3, false, null)]), ["T2", "(empty)", "(empty)"]);
    assert.deepEqual(await boxes(file, given, props, []), ["(empty)", "(empty)", "(empty)"]);
  });
}

test("the picture is still shown whole, never cropped", () => {
  assert.match(read("src/index.css"), /\.wg-item img \{[^}]*object-fit:contain/);
});
