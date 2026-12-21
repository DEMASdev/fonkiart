// The Home page's window turns (Andy, 2026-12-10: "also i would like those 3 pictures flipping throught what's
// available ... the ones in the home page , some nice elegant slides"). The three frames turn, one at a time, through
// every piece for sale; no piece hangs twice at once; nothing for sale, the sold art hangs still as before ("we need
// the art to be shown either way !"); the mouse, a finger or the keyboard on the hero rests it (12-08, "stops when
// mouse over it"); the next picture is fetched before its frame turns; a tap on a piece opens its window; one switch
// (`motion`) stops it all. The choosing and the turning are pure (src/lib/heroShow.js); the page keeps the time
// (src/pages/HomePage.jsx). Fake pieces, no browser. On the shop before (eead6d9) every test but the controls fails:
// there is no src/lib/heroShow.js and the window never turns.
// 2026-12-21: the page's turning gave way to the runway (Andy: "maybe the art sliding , something nice elegant fashion
// styles"; tests/heroRunway.test.js). The choosing here is still the window's: the runway walks these same pieces, and
// the still window (fewer than four for sale, nothing for sale, or Animations off) hangs the first three of them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { React, component, draw, part, read, load } from "./parts/screen.js";

const piece = (i, more = {}) => ({ id: 200 + i, title: `Test Piece ${i}`, category: "Ocean", image: `https://img.example.test/s${i}.jpg`, price: 400 + i, ...more });
const FOR_SALE = Array.from({ length: 8 }, (_, i) => piece(i));
const SOLD = Array.from({ length: 5 }, (_, i) => piece(50 + i, { isSold: true }));
const COLLECTORS = piece(90, { isCollectorsOnly: true });
const NO_PICTURE = piece(91, { image: "" });
const ids = (list) => list.map((x) => x.id);
const show = async () => load("src/lib/heroShow.js");

// ── The choosing and the turning (pure) ───────────────────────────────────────
test("only pieces for sale hang, every one of them comes round, and the sold, the Collectors-only and the pictureless never do", async () => {
  const { heroShow, heroFrames } = await show();
  const all = [NO_PICTURE, ...SOLD, COLLECTORS, ...FOR_SALE];
  for (const seed of [0, 1, 7, 12345, 0xdeadbeef]) {
    const s = heroShow(all, seed);
    assert.equal(s.turns, true, "eight for sale: the window turns");
    assert.equal(s.forSale, true);
    assert.deepEqual(ids(s.pieces).sort(), ids(FOR_SALE).sort(), "the line is every piece for sale, once each");
    const seen = new Set();
    for (let step = 0; step < 60; step++) {
      for (const x of heroFrames(s.pieces, step)) {
        assert.ok(!x.isSold && !x.isCollectorsOnly && x.image, `step ${step}: ${x.title} is for sale, with a picture`);
        seen.add(x.id);
      }
    }
    assert.deepEqual([...seen].sort(), ids(FOR_SALE).sort(), "every piece for sale comes round");
  }
  // A Children Benefit piece is for sale like any other (the shop sells it with its heart).
  const cause = piece(70, { isChildren: true });
  assert.ok(ids(heroShow([...FOR_SALE, cause], 3).pieces).includes(cause.id), "a Children Benefit piece for sale hangs too");
});

test("never the same piece twice on the wall: any number for sale from four up, any seed, hundreds of turns", async () => {
  const { heroShow, heroFrames } = await show();
  for (let n = 4; n <= 13; n++) {
    for (const seed of [0, 99, 0x9e3779b9]) {
      const { pieces } = heroShow(FOR_SALE.concat(Array.from({ length: 6 }, (_, i) => piece(20 + i))).slice(0, n), seed);
      for (let step = 0; step < 300; step++) {
        const wall = heroFrames(pieces, step);
        assert.equal(wall.length, 3, `${n} for sale, step ${step}: three frames`);
        assert.equal(new Set(ids(wall)).size, 3, `${n} for sale, step ${step}: three different pieces (${ids(wall)})`);
      }
    }
  }
});

test("the stagger: one frame turns at a time, the left, then the right, then the middle; each keeps its piece for three turns", async () => {
  const { heroShow, heroFrames, heroTurn, HERO_TURN_ORDER, HERO_STEP_MS } = await show();
  assert.deepEqual(HERO_TURN_ORDER, [0, 2, 1], "left, right, middle");
  assert.ok(HERO_STEP_MS >= 3000 && HERO_STEP_MS <= 5000, `calm, never busy: a turn every ${HERO_STEP_MS} ms`);
  for (const n of [4, 5, 8, 11]) {
    const { pieces } = heroShow(FOR_SALE.concat([piece(30), piece(31), piece(32)]).slice(0, n), 4242);
    const lastTurned = [null, null, null];
    for (let step = 0; step < 120; step++) {
      const now = heroFrames(pieces, step), next = heroFrames(pieces, step + 1), turn = heroTurn(pieces, step);
      const changed = [0, 1, 2].filter((f) => now[f] !== next[f]);
      assert.deepEqual(changed, [HERO_TURN_ORDER[step % 3]], `${n} for sale, turn ${step}: only frame ${HERO_TURN_ORDER[step % 3]} turns (turned: ${changed})`);
      assert.equal(turn.frame, changed[0], "the turn names its frame");
      assert.equal(turn.going, now[turn.frame], "it lets go of the piece that was there");
      assert.equal(turn.coming, next[turn.frame], "and takes the one the wall then shows");
      assert.ok(!now.includes(turn.coming), "the piece coming in was not on the wall");
      if (lastTurned[turn.frame] !== null) assert.equal(step - lastTurned[turn.frame], 3, "each frame turns every third turn");
      lastTurned[turn.frame] = step;
    }
  }
});

test("fewer than four for sale: just those, in their own frames, still; none for sale: the sold art, three, still; nothing: nothing", async () => {
  const { heroShow, heroFrames, heroTurn } = await show();
  for (const n of [1, 2, 3]) {
    const s = heroShow([...SOLD, COLLECTORS, ...FOR_SALE.slice(0, n)], 5);
    assert.equal(s.turns, false, `${n} for sale: nothing to turn to`);
    assert.deepEqual(ids(s.pieces).sort(), ids(FOR_SALE.slice(0, n)).sort(), `${n} for sale: those ${n}, no sold art among them`);
    for (const step of [0, 1, 2, 7, 100]) assert.deepEqual(heroFrames(s.pieces, step), s.pieces, `${n} for sale: the same at any time, no empty frame`);
    assert.equal(heroTurn(s.pieces, 0), null, "no turn");
  }
  const sold = heroShow([...SOLD, COLLECTORS, NO_PICTURE], 5);
  assert.equal(sold.forSale, false);
  assert.equal(sold.turns, false, "nothing for sale: the window rests");
  assert.equal(sold.pieces.length, 3, "three pieces of the sold art, as the window has always hung");
  assert.ok(sold.pieces.every((x) => x.isSold), "the sold art, never a Collectors-only piece");
  const { heroSlides } = await load("src/lib/heroSlides.js");
  assert.deepEqual(ids(sold.pieces), ids(heroSlides(SOLD, 5)), "the same three the window chose before, for the same visit");
  assert.deepEqual(heroShow([], 5), { pieces: [], turns: false, forSale: false }, "no art yet: none");
  assert.deepEqual(heroShow(undefined, 5).pieces, [], "no list at all: none");
  assert.deepEqual(heroFrames([], 3), []);
});

test("pure: no clock, no Math.random in the choosing and the turning", () => {
  const code = read("src/lib/heroShow.js").replace(/\/\/.*$/gm, "");
  assert.doesNotMatch(code, /Math\.random|Date\.now|new Date|setTimeout|setInterval|window|document/, "the page keeps the time");
});

test("control: the stagger and the twice-on-the-wall checks catch a window that turns all at once, or hangs one piece twice", () => {
  const pieces = FOR_SALE.slice(0, 4);
  const allAtOnce = (s) => [0, 1, 2].map((f) => pieces[(f + s) % 4]);
  const changed = [0, 1, 2].filter((f) => allAtOnce(0)[f] !== allAtOnce(1)[f]);
  assert.equal(changed.length, 3, "all three frames turn at once: the stagger check would fail");
  const twice = (s) => [0, 1, 2].map((f) => pieces[(2 * f + s) % 4]);
  assert.equal(new Set(ids(twice(0))).size, 2, "frames 0 and 2 hang the same piece: the twice check would fail");
});

// ── The page ──────────────────────────────────────────────────────────────────
const Pic = (props) => ({ type: "img", props: { ...props } }); // every prop, as the real one passes them to its <img>
// The runway, standing in: what Home hands it is what is checked here (the runway itself: tests/heroRunway.test.js).
const Runway = ({ pieces, open }) => ({ type: "div", props: { className: "runway-stand-in", pieces, open } });
const home = async () => component("src/pages/HomePage.jsx", {
  react: React, "../components/CollectorsSection": { default: () => null }, "../utils/hover": { mouseHover: () => ({}) },
  "../components/Pic": { default: Pic }, "../lib/a11y": await part("src/lib/a11y.js"),
  "../lib/heroShow": await show(), "../components/HeroRunway": { default: Runway }, "../lib/heroRunway": await load("src/lib/heroRunway.js"),
});
const classes = (n) => String(n.props.className || "").split(" ");
const one = (p, cls) => { const [n] = p.find((x) => classes(x).includes(cls)); assert.ok(n, `.${cls} is drawn`); return n; };
const panels = (p) => p.find((n) => classes(n).includes("hero-panel"), one(p, "hero-right"));
const now = (p) => panels(p).map((f) => { const pics = p.find((n) => n.type === "img", f); return pics[pics.length - 1].props.src; });
const runwayOf = (p) => p.find((n) => classes(n).includes("runway-stand-in"), one(p, "hero-right"));
const art = (items) => ({ items, categories: ["Ocean"], settings: {} });

test("four or more for sale: the band hands the runway every piece for sale, in this visit's order, and the way to open each", async (t) => {
  t.mock.method(Math, "random", () => 0.31337);
  const opened = [];
  const p = draw(await home(), { data: art([...SOLD, COLLECTORS, NO_PICTURE, ...FOR_SALE]), setPage() {}, onView: (x) => opened.push(x) });
  const [r] = runwayOf(p);
  assert.ok(r, "the runway is in the band");
  const { heroShow } = await show();
  assert.deepEqual(ids(r.props.pieces), ids(heroShow(FOR_SALE, Math.floor(0.31337 * 0x100000000)).pieces), "the window's own pieces, in its order for this visit");
  assert.ok(classes(one(p, "hero-right")).includes("is-runway"));
  assert.equal(panels(p).length, 0, "no still frame beside it");
  r.props.open(FOR_SALE[3]);
  assert.equal(opened[0], FOR_SALE[3], "a card opens its own piece's window");
  assert.ok(p.buttons().includes("Shop the Collection →"), "the band's own way to the collection stays");
  p.give({ data: art([...FOR_SALE].reverse().map((x) => ({ ...x, price: x.price + 1 }))) });
  assert.deepEqual(ids(runwayOf(p)[0].props.pieces), ids(r.props.pieces), "the collection read again: the same line");
  p.close();
});

test("one switch: Animations off hangs three still pieces, flipped live both ways; Reduce Motion is not asked", async () => {
  const p = draw(await home(), { data: art(FOR_SALE), setPage() {}, motion: false });
  const first = now(p);
  assert.equal(new Set(first).size, 3, "three pieces for sale, still");
  assert.equal(runwayOf(p).length, 0, "no runway");
  p.give({ motion: true });
  assert.equal(runwayOf(p).length, 1, "on: the runway");
  assert.equal(panels(p).length, 0);
  p.give({ motion: false });
  assert.deepEqual(now(p), first, "off again: the same three, still");
  p.close();
  const page = read("src/pages/HomePage.jsx");
  assert.match(page, /export default function HomePage\(\{ setPage, data, onView, motion = true \}\)/, "on unless the switch says off");
  assert.match(page, /const runway = useMemo\(\(\) => heroRunway\(show, motion\), \[show, motion\]\);/, "the one place it is read");
  assert.doesNotMatch(page.replace(/^\s*\/\/.*$/gm, ""), /reduced-motion|matchMedia/, "the device's Reduce Motion is not asked (Andy, 12-10)");
});

test("fewer than four for sale: no empty frame, composed as a pair or alone, and still; none for sale: the sold art, still", async () => {
  for (const [n, shape] of [[1, "is-one"], [2, "is-two"], [3, null]]) {
    const p = draw(await home(), { data: art([...SOLD, ...FOR_SALE.slice(0, n)]), setPage() {} });
    assert.equal(panels(p).length, n, `${n} for sale: ${n} frames`);
    assert.equal(runwayOf(p).length, 0, "no runway: nothing to walk");
    assert.equal(p.find((n) => classes(n).includes("hero-rest")).length, 0, "no empty frame");
    if (shape) assert.ok(classes(one(p, "hero-right")).includes(shape), `hung as ${shape}`);
    assert.ok(now(p).every((src) => FOR_SALE.some((x) => x.image === src)), "only the pieces for sale");
    p.close();
  }
  const p = draw(await home(), { data: art([...SOLD, COLLECTORS]), setPage() {} });
  const first = now(p);
  assert.equal(first.length, 3, "nothing for sale: three of the sold art");
  assert.ok(first.every((src) => SOLD.some((x) => x.image === src)), "the sold art, never the Collectors-only piece");
  assert.equal(runwayOf(p).length, 0, "still, as before");
  p.close();
  const css = read("src/index.css");
  assert.match(css, /\.hero-right\.is-one \.hero-panel:nth-child\(1\) \{ width:56%;height:84%;top:5%;left:22%;/, "one alone, in the middle");
  assert.match(css, /\.hero-right\.is-two \.hero-panel:nth-child\(2\) \{ width:48%;/, "a pair side by side");
});

test("the still window: a click or a tap on a piece opens its window; with the keyboard too; the window's Shop the Collection stays", async () => {
  const opened = [];
  const p = draw(await home(), { data: art(FOR_SALE), setPage() {}, onView: (x) => opened.push(x), motion: false });
  const pics = p.find((n) => n.type === "img", one(p, "hero-right"));
  pics[1].props.onClick();
  assert.equal(opened[0]?.image, pics[1].props.src, "the piece clicked, its own window");
  assert.equal(pics[1].props.role, "button", "a button for a screen reader");
  assert.equal(pics[1].props.tabIndex, 0, "reached with Tab");
  pics[2].props.onKeyDown({ key: "Enter", preventDefault() {} });
  assert.equal(opened[1]?.image, pics[2].props.src, "opened with Enter");
  assert.ok(p.buttons().includes("Shop the Collection →"));
  p.close();
  const plain = draw(await home(), { data: art(FOR_SALE), setPage() {}, motion: false });
  assert.ok(plain.find((n) => n.type === "img").every((n) => n.props.role === undefined && !n.props.onClick), "no window to open: the pictures are pictures, as before");
  plain.close();
  assert.match(read("src/App.jsx"), /<HomePage setPage=\{goToPage\} data=\{mergedData\} onView=\{setDeepModal\} motion=\{motion\} \/>/, "the shop gives Home its own piece window");
  assert.match(read("src/index.css"), /\.hero-panel img\[role="button"\] \{ cursor:pointer; \}/);
});
