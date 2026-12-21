// The Home page's window, the first thing a new visitor sees (2026-12-09). Three tilted pieces should sit in it.
// The shop's settings and its art come from the database separately; on a first visit the small settings row
// usually comes first, so Home opens before the collection is in. The window chose its three ONCE, at that first
// draw, from nothing, and stayed empty (a white box with only "Shop the Collection" in it) for the whole visit:
// on the live Home, 5 of 6 fresh loads, every time the settings came first. Now the visit keeps one number and
// the three are chosen from it and the art that has arrived (src/lib/heroSlides.js); while the art is on its way
// the window holds three soft resting frames in the pieces' places. Screens drawn from the live files, fake
// pieces, no browser. On the Home page before this change (e4f5df6) the first two tests fail.
// 2026-12-21: with four or more for sale the window is a runway of the pieces (tests/heroRunway.test.js); the
// still three hang when Animations is off. Both are checked here: the art fills the window the moment it arrives.
import { test } from "node:test";
import assert from "node:assert/strict";
import { React, component, draw, part, read, load } from "./parts/screen.js";

const PIECES = Array.from({ length: 6 }, (_, i) => ({ id: 101 + i, title: `Test Piece ${i + 1}`, category: "Ocean", image: `https://img.example.test/p${i + 1}.jpg`, price: 500 + i }));
const NO_PICTURE = { id: 999, title: "Test No Picture", category: "Ocean", image: "", price: 100 };
const Pic = ({ src, alt }) => ({ type: "img", props: { src, alt } });
// The runway, standing in: its real line, one picture per piece (the runway itself: tests/heroRunway.test.js).
const Runway = ({ pieces }) => ({ type: "div", props: { className: "hero-reel", children: pieces.map((x) => ({ type: "img", props: { src: x.image, alt: x.title } })) } });
const home = async () => component("src/pages/HomePage.jsx", {
  react: React, "../components/CollectorsSection": { default: () => null }, "../utils/hover": { mouseHover: () => ({}) },
  "../components/Pic": { default: Pic }, "../lib/a11y": await part("src/lib/a11y.js"),
  "../lib/heroShow": await load("src/lib/heroShow.js"), "../components/HeroRunway": { default: Runway }, "../lib/heroRunway": await load("src/lib/heroRunway.js"),
});
const classes = (n) => String(n.props.className || "").split(" ");
const windowOf = (p) => { const [w] = p.find((n) => classes(n).includes("hero-right")); assert.ok(w, "the window (.hero-right) is drawn"); return w; };
const shown = (p) => p.find((n) => n.type === "img", windowOf(p)).map((n) => n.props.src);
const resting = (p) => p.find((n) => classes(n).includes("hero-rest"), windowOf(p));
// The page as App gives it: the settings first (the built-in list of pieces is empty), the art later.
const settingsOnly = { items: [], categories: ["Ocean"], settings: {} };
const withArt = (items) => ({ ...settingsOnly, items });

test("a first visit: Home opens before the art is in, and the pieces fill the window the moment it arrives (the still three, or the runway)", async () => {
  for (const [motion, want] of [[false, 3], [true, PIECES.length]]) {
    const p = draw(await home(), { data: settingsOnly, setPage() {}, motion });
    assert.deepEqual(shown(p), [], "no art yet, no pieces yet");
    p.give({ data: withArt([NO_PICTURE, ...PIECES]) });
    const now = shown(p);
    assert.equal(now.length, want, `${want} pieces in the window once the art is in, Animations ${motion ? "on" : "off"} (shown: ${now.length})`);
    assert.equal(new Set(now).size, want, "each a different piece");
    for (const src of now) assert.ok(PIECES.some((x) => x.image === src), `${src} is one of the shop's pieces with a picture`);
    assert.equal(resting(p).length, 0, "the resting frames give their places to the pieces");
    assert.ok(p.buttons().includes("Shop the Collection →"), "the window's own way to the collection is still there");
    p.close();
  }
});

test("while the art is on its way: three soft resting frames in the pieces' own places, never an empty white box", async () => {
  const p = draw(await home(), { data: settingsOnly, setPage() {} });
  const frames = resting(p);
  assert.equal(frames.length, 3, "three resting frames");
  for (const f of frames) {
    assert.ok(classes(f).includes("hero-panel"), "each sits in a piece's own place and tilt (.hero-panel:nth-child)");
    assert.equal(f.props["aria-hidden"], "true", "a screen reader is not read empty frames");
    assert.equal(f.props.style, undefined, "their look is in the style sheet");
  }
  const css = read("src/index.css").replace(/\/\*[\s\S]*?\*\//g, "");
  const rule = (css.match(/^\.hero-rest \{([^}]*)\}/m) || [])[1] || "";
  assert.match(rule, /background:linear-gradient\(135deg,#eeeeee,#dddddd\)/, "the placeholder grey the window always meant to show");
  assert.match(rule, /animation:heroRest /, "a slow, soft breath while it waits");
  assert.match(css, /^html\[data-motion="off"\] \.hero-rest \{ animation:none; \}$/m, "still with Animations off (the footer's switch)");
  p.close();
});

test("the pieces stay the same through every draw, the collection read again, a piece's price changed (the still three and the runway's line alike)", async (t) => {
  for (const motion of [false, true]) {
    const Home = await home();
    const random = t.mock.method(Math, "random", () => 0.4242);
    const p = draw(Home, { data: settingsOnly, setPage() {}, motion });
    const drawnOnce = random.mock.callCount();
    assert.equal(drawnOnce, 1, "one number drawn for the visit, at its first draw");
    p.give({ data: withArt(PIECES) });
    const three = shown(p);
    assert.equal(three.length, motion ? PIECES.length : 3);
    p.give({ setPage() {} });
    assert.deepEqual(shown(p), three, "drawn again: the same three, in the same order");
    p.give({ data: withArt(PIECES.map((x) => ({ ...x }))) });
    assert.deepEqual(shown(p), three, "the collection read again (new copies, the same pieces): the same three");
    p.give({ data: withArt([...PIECES].reverse().map((x) => ({ ...x, price: x.price + 50 }))) });
    assert.deepEqual(shown(p), three, "another order and new prices: the same three");
    assert.equal(random.mock.callCount(), drawnOnce, "no new number after the first draw");
    p.close();
    random.mock.restore();
  }
});

test("each visit draws its own number, so a new visit can hang a different three; only pieces with a picture", async () => {
  const { heroSlides } = await load("src/lib/heroSlides.js");
  const ten = Array.from({ length: 10 }, (_, i) => ({ id: `a${i}`, image: `https://img.example.test/a${i}.jpg` }));
  const seen = new Map(ten.map((x) => [x.id, 0]));
  const trios = new Set();
  for (let seed = 0; seed < 1000; seed++) {
    const pick = heroSlides([NO_PICTURE, ...ten], seed * 2654435761);
    assert.equal(pick.length, 3);
    assert.ok(pick.every((x) => x.image), "a piece without a picture is never chosen");
    trios.add(pick.map((x) => x.id).join());
    for (const x of pick) seen.set(x.id, seen.get(x.id) + 1);
  }
  assert.ok(trios.size > 200, `many different threes across visits (${trios.size})`);
  for (const [id, n] of seen) assert.ok(n > 150 && n < 450, `${id} hangs in about 3 visits of 10 (${n} of 1000)`);
  assert.deepEqual(heroSlides(ten.slice(0, 2), 7).length, 2, "two pieces: both");
  assert.deepEqual(heroSlides([], 7), [], "none yet: none");
  assert.deepEqual(heroSlides(undefined, 7), [], "no list at all: none");
  // A piece taken down gives its place to the next; a new piece takes at most one place.
  const before = heroSlides(ten, 12345).map((x) => x.id);
  const without = heroSlides(ten.filter((x) => x.id !== before[1]), 12345).map((x) => x.id);
  assert.deepEqual(without.slice(0, 2), [before[0], before[2]], "the other two stay, in order");
  const added = heroSlides([...ten, { id: "new", image: "https://img.example.test/new.jpg" }], 12345).map((x) => x.id);
  assert.ok(added.filter((id) => before.includes(id)).length >= 2, "a new piece changes one place at most");
});

test("pure where React needs it: the one random number is drawn in the useState initializer, the choosing has none", () => {
  const page = read("src/pages/HomePage.jsx").replace(/^\s*\/\/.*$/gm, "");
  assert.equal(page.match(/Math\.random/g)?.length, 1, "one Math.random in the page's code");
  assert.match(page, /useState\(\(\) => Math\.floor\(Math\.random\(\) \* 0x100000000\)\)/, "drawn once a visit, in the initializer");
  assert.match(page, /useMemo\(\(\) => heroShow\(items, seed\), \[items, seed\]\)/, "chosen from the seed and the art that has arrived");
  for (const f of ["src/lib/heroSlides.js", "src/lib/heroShow.js"]) assert.doesNotMatch(read(f).replace(/\/\/.*$/gm, ""), /Math\.random|Date\.now|new Date/, `the choosing is pure (${f})`);
});

test("control: the window check sees the page before, where the three were chosen once from an empty list", async () => {
  let calls = 0; // the stand-in React keeps state between draws, as the real one does
  const Old = () => { const [slides] = React.useState(() => { calls += 1; return []; }); return { type: "div", props: { className: "hero-right", children: slides.map((s) => ({ type: "img", props: { src: s } })) } }; };
  const p = draw(Old, {});
  p.give({ data: withArt(PIECES) });
  assert.deepEqual(shown(p), [], "a choice made once from nothing stays nothing");
  assert.equal(calls, 1, "its initializer ran once, at the first draw");
  p.close();
});
