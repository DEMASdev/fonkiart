// The Home page's window turns (Andy, 2026-12-10: "also i would like those 3 pictures flipping throught what's
// available ... the ones in the home page , some nice elegant slides"). The three frames turn, one at a time, through
// every piece for sale; no piece hangs twice at once; nothing for sale, the sold art hangs still as before ("we need
// the art to be shown either way !"); the mouse, a finger or the keyboard on the hero rests it (12-08, "stops when
// mouse over it"); the next picture is fetched before its frame turns; a tap on a piece opens its window; one switch
// (`motion`) stops it all. The choosing and the turning are pure (src/lib/heroShow.js); the page keeps the time
// (src/pages/HomePage.jsx). Fake pieces, no browser. On the shop before (eead6d9) every test but the controls fails:
// there is no src/lib/heroShow.js and the window never turns.
import { test } from "node:test";
import assert from "node:assert/strict";
import { React, component, draw, part, read, load, settle } from "./parts/screen.js";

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
const home = async () => component("src/pages/HomePage.jsx", {
  react: React, "../components/CollectorsSection": { default: () => null }, "../utils/hover": { mouseHover: () => ({}) },
  "../components/Pic": { default: Pic }, "../lib/a11y": await part("src/lib/a11y.js"), "../lib/img": await load("src/lib/img.js"),
  "../lib/heroShow": await show(),
});
const classes = (n) => String(n.props.className || "").split(" ");
const one = (p, cls) => { const [n] = p.find((x) => classes(x).includes(cls)); assert.ok(n, `.${cls} is drawn`); return n; };
const panels = (p) => p.find((n) => classes(n).includes("hero-panel"), one(p, "hero-right"));
const now = (p) => panels(p).map((f) => { const pics = p.find((n) => n.type === "img", f); return pics[pics.length - 1].props.src; });
const art = (items) => ({ items, categories: ["Ocean"], settings: {} });
const { HERO_STEP_MS } = await import("../src/lib/heroShow.js").catch(() => ({ HERO_STEP_MS: 3500 }));
// One turn's worth of time, and the promise the page waits on (the next picture) let through.
const pass = async (t, ms = HERO_STEP_MS) => { t.mock.timers.tick(ms); await settle(); };

test("the page turns: after one step the left frame takes a new piece, the old one fading beneath it once the new has come in", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const p = draw(await home(), { data: art([...SOLD, ...FOR_SALE]), setPage() {}, onView() {} });
  const first = now(p);
  assert.equal(new Set(first).size, 3);
  await pass(t, HERO_STEP_MS - 1);
  assert.deepEqual(now(p), first, "not before its time");
  await pass(t, 1);
  const second = now(p);
  assert.notEqual(second[0], first[0], "the left frame has a new piece");
  assert.deepEqual(second.slice(1), first.slice(1), "the others keep theirs");
  assert.ok(FOR_SALE.some((x) => x.image === second[0]), "a piece for sale");
  const left = panels(p)[0];
  const [was, came] = p.find((n) => n.type === "img", left);
  assert.equal(was.props.src, first[0], "the piece before stays, beneath");
  assert.equal(was.props.alt, "", "and a screen reader is not read it");
  assert.equal(was.props["aria-hidden"], "true");
  assert.deepEqual(classes(was), ["hero-was"], "whole until the new one has come in");
  assert.deepEqual(classes(came), ["is-coming"], "the new one waits unseen until its picture is in");
  came.props.onLoad({ currentTarget: {} });
  const [was2, came2] = p.find((n) => n.type === "img", panels(p)[0]);
  assert.deepEqual(classes(came2), ["is-in"], "in: it rises softly into place");
  assert.deepEqual(classes(was2), ["hero-was", "is-going"], "and the old one fades away");
  await pass(t);
  const third = now(p);
  assert.notEqual(third[2], second[2], "the right frame turns next");
  assert.equal(p.find((n) => n.type === "img", panels(p)[0]).length, 1, "the left frame holds one picture again");
  await pass(t);
  assert.notEqual(now(p)[1], third[1], "then the middle");
  p.close();
});

test("the next picture is fetched before its frame turns: a slow picture holds the turn, never a blank frame", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const asked = [];
  globalThis.Image = class { constructor() { asked.push(this); } };
  try {
    const p = draw(await home(), { data: art(FOR_SALE), setPage() {}, onView() {} });
    const first = now(p);
    assert.equal(asked.length, 1, "the next piece's picture is asked for at once");
    await pass(t, HERO_STEP_MS * 3);
    assert.deepEqual(now(p), first, "its time has come but its picture is not in: the frame waits");
    asked[0].onload();
    await settle();
    assert.notEqual(now(p)[0], first[0], "in: the frame turns");
    assert.equal(asked[0].src, now(p)[0], "the picture fetched is the one that came in (the original, off Vercel)");
    // A picture that cannot be had: tried once more as the original, then the window goes on.
    asked[1].onerror(); asked[1].onerror();
    await pass(t);
    assert.notEqual(now(p)[2], first[2], "a picture that cannot be had does not stop the window");
    p.close();
  } finally { delete globalThis.Image; }
});

test("the mouse, a finger or the keyboard on the hero rests it; let go, it turns again after a full step", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const p = draw(await home(), { data: art(FOR_SALE), setPage() {} });
  const first = now(p);
  const hero = () => one(p, "hero");
  hero().props.onPointerEnter();
  await pass(t, HERO_STEP_MS * 4);
  assert.deepEqual(now(p), first, "under the mouse or a finger: still");
  hero().props.onPointerLeave();
  await pass(t, HERO_STEP_MS - 1);
  assert.deepEqual(now(p), first, "let go: a full step before the next turn");
  await pass(t, 1);
  const second = now(p);
  assert.notDeepEqual(second, first, "then it turns");
  hero().props.onFocus();
  await pass(t, HERO_STEP_MS * 4);
  assert.deepEqual(now(p), second, "the keyboard in the hero: still");
  hero().props.onBlur({ currentTarget: { contains: () => true }, relatedTarget: {} });
  await pass(t, HERO_STEP_MS * 2);
  assert.deepEqual(now(p), second, "moving within the hero: still");
  hero().props.onBlur({ currentTarget: { contains: () => false }, relatedTarget: null });
  await pass(t);
  assert.notDeepEqual(now(p), second, "out of the hero: it turns again");
  p.close();
});

test("one switch: motion={false} hangs three still pieces (for a site-wide Animations off); Reduce Motion is not asked", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const p = draw(await home(), { data: art(FOR_SALE), setPage() {}, motion: false });
  const first = now(p);
  assert.equal(new Set(first).size, 3, "three pieces for sale");
  await pass(t, HERO_STEP_MS * 10);
  assert.deepEqual(now(p), first, "still");
  p.close();
  const page = read("src/pages/HomePage.jsx");
  assert.match(page, /export default function HomePage\(\{ setPage, data, onView, motion = true \}\)/, "on unless the switch says off");
  assert.match(page, /const turning = motion && show\.turns && !hover && !focus;/, "the one place it is read");
  assert.doesNotMatch(page.replace(/^\s*\/\/.*$/gm, ""), /reduced-motion|matchMedia/, "the device's Reduce Motion is not asked (Andy, 12-10)");
  const css = read("src/index.css").replace(/\/\*[\s\S]*?\*\//g, "");
  for (const block of css.split(/@media[^{]*prefers-reduced-motion[^{]*\{/).slice(1)) {
    assert.doesNotMatch(block.slice(0, block.indexOf("}\n") + 1), /heroIn|heroOut|is-in|is-going|hero-was/, "no Reduce Motion rule stops it");
  }
});

test("fewer than four for sale: no empty frame, composed as a pair or alone, and still; none for sale: the sold art, still", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  for (const [n, shape] of [[1, "is-one"], [2, "is-two"], [3, null]]) {
    const p = draw(await home(), { data: art([...SOLD, ...FOR_SALE.slice(0, n)]), setPage() {} });
    assert.equal(panels(p).length, n, `${n} for sale: ${n} frames`);
    assert.equal(p.find((n) => classes(n).includes("hero-rest")).length, 0, "no empty frame");
    if (shape) assert.ok(classes(one(p, "hero-right")).includes(shape), `hung as ${shape}`);
    const first = now(p);
    assert.ok(first.every((src) => FOR_SALE.some((x) => x.image === src)), "only the pieces for sale");
    await pass(t, HERO_STEP_MS * 5);
    assert.deepEqual(now(p), first, "nothing to turn to: still");
    p.close();
  }
  const p = draw(await home(), { data: art([...SOLD, COLLECTORS]), setPage() {} });
  const first = now(p);
  assert.equal(first.length, 3, "nothing for sale: three of the sold art");
  assert.ok(first.every((src) => SOLD.some((x) => x.image === src)), "the sold art, never the Collectors-only piece");
  await pass(t, HERO_STEP_MS * 5);
  assert.deepEqual(now(p), first, "still, as before");
  p.close();
  const css = read("src/index.css");
  assert.match(css, /\.hero-right\.is-one \.hero-panel:nth-child\(1\) \{ width:56%;height:84%;top:5%;left:22%;/, "one alone, in the middle");
  assert.match(css, /\.hero-right\.is-two \.hero-panel:nth-child\(2\) \{ width:48%;/, "a pair side by side");
});

test("a click or a tap on a piece opens its window; with the keyboard too; the window's Shop the Collection stays", async () => {
  const opened = [];
  const p = draw(await home(), { data: art(FOR_SALE), setPage() {}, onView: (x) => opened.push(x) });
  const pics = p.find((n) => n.type === "img", one(p, "hero-right"));
  pics[1].props.onClick();
  assert.equal(opened[0]?.image, pics[1].props.src, "the piece clicked, its own window");
  assert.equal(pics[1].props.role, "button", "a button for a screen reader");
  assert.equal(pics[1].props.tabIndex, 0, "reached with Tab");
  pics[2].props.onKeyDown({ key: "Enter", preventDefault() {} });
  assert.equal(opened[1]?.image, pics[2].props.src, "opened with Enter");
  assert.ok(p.buttons().includes("Shop the Collection →"));
  p.close();
  const plain = draw(await home(), { data: art(FOR_SALE), setPage() {} });
  assert.ok(plain.find((n) => n.type === "img").every((n) => n.props.role === undefined && !n.props.onClick), "no window to open: the pictures are pictures, as before");
  plain.close();
  assert.match(read("src/App.jsx"), /<HomePage setPage=\{goToPage\} data=\{mergedData\} onView=\{setDeepModal\} motion=\{motion\} \/>/, "the shop gives Home its own piece window");
  assert.match(read("src/index.css"), /\.hero-panel img\[role="button"\] \{ cursor:pointer; \}/);
});
