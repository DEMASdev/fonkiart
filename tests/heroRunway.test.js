// The Home page's runway (Andy, 2026-12-21: "we need to make that area more fun maybe the art sliding , something nice
// elegant fashion styles"). The window's pieces glide across the band in one slow, seamless line, as a fashion house
// shows its lookbook reel; it rests under the mouse, a finger or the keyboard (12-08, "stops when mouse over it"), a
// finger can drag and throw it, a tap opens the piece and a drag never does; the shop's one Animations switch (not the
// device's Reduce Motion: 12-10, "bypass the reduce motion just leave it active") hangs the still window instead.
// The rules are pure (src/lib/heroRunway.js); the clock (src/lib/runwayLoop.js) runs here on a made-up band and a
// made-up clock, frame by frame; the line is drawn from the live file (src/components/HeroRunway.jsx). Fake pieces,
// no browser. On the shop before this change (af0378e) every test but the controls fails: none of the three files is there.
import { test } from "node:test";
import assert from "node:assert/strict";
import { React, component, draw, part, read, load } from "./parts/screen.js";

const piece = (i, more = {}) => ({ id: 300 + i, title: `Test Piece ${i}`, category: "Ocean", image: `https://img.example.test/r${i}.jpg`, price: 500 + i, ...more });
const FOR_SALE = (k) => Array.from({ length: k }, (_, i) => piece(i));
const SOLD = Array.from({ length: 5 }, (_, i) => piece(60 + i, { isSold: true }));
const rules = () => load("src/lib/heroRunway.js");
const strip = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

// ── The rules (pure) ──────────────────────────────────────────────────────────
test("which pieces: the window's own (every piece for sale, this visit's order), at most ten; four or more glide, fewer or Animations off do not", async () => {
  const { heroRunway, RUNWAY_MAX, RUNWAY_MIN } = await rules();
  const { heroShow } = await load("src/lib/heroShow.js");
  assert.equal(RUNWAY_MAX, 10);
  assert.equal(RUNWAY_MIN, 4);
  for (const k of [4, 7, 10]) {
    const show = heroShow([...SOLD, ...FOR_SALE(k)], 77);
    const r = heroRunway(show);
    assert.equal(r.glides, true, `${k} for sale: it glides`);
    assert.deepEqual(r.pieces, show.pieces, `${k} for sale: the line is the window's own pieces, in its order`);
    assert.ok(r.pieces.every((x) => !x.isSold), "only pieces for sale");
  }
  const twelve = FOR_SALE(12);
  const seen = new Set();
  for (let seed = 0; seed < 200; seed++) {
    const r = heroRunway(heroShow(twelve, seed * 2654435761));
    assert.equal(r.pieces.length, 10, "twelve for sale: a line of ten");
    for (const x of r.pieces) seen.add(x.id);
  }
  assert.equal(seen.size, 12, "across visits, every piece for sale walks the runway");
  for (const k of [1, 2, 3]) assert.equal(heroRunway(heroShow([...SOLD, ...FOR_SALE(k)], 5)).glides, false, `${k} for sale: the still window`);
  assert.equal(heroRunway(heroShow(SOLD, 5)).glides, false, "nothing for sale: the sold art, still, as always");
  assert.equal(heroRunway(heroShow(FOR_SALE(8), 5), false).glides, false, "Animations off: the still window");
  assert.deepEqual(heroRunway(undefined), { pieces: [], glides: false }, "no art yet: nothing");
});

test("its pace: calm, a card crosses a computer's band in 25 to 40 seconds; a phone's never crawls", async () => {
  const { runwaySpeed, RUNWAY_MIN_PX_S } = await rules();
  for (const [band, card] of [[1080, 352], [920, 300], [1500, 352]]) {
    const s = (band + card) / runwaySpeed(band, card);
    assert.ok(s >= 25 && s <= 40, `a ${band}px band: ${s.toFixed(1)} s to cross`);
  }
  const phone = runwaySpeed(390, 150);
  assert.ok(phone >= RUNWAY_MIN_PX_S && (390 + 150) / phone <= 40, `a phone's band: ${phone.toFixed(1)} px/s`);
});

test("seamless: the band wraps by exactly one line, and there is always line under every part of the band", async () => {
  const { wrap, copiesAfter } = await rules();
  const L = 3960;
  for (const m of [0, 1, 12.5, 3959.9, 3960, 7000, -1, -3960, -5000]) {
    assert.ok(wrap(m, L) >= 0 && wrap(m, L) < L, `${m} wraps into the line`);
    assert.ok(Math.abs(wrap(m + L, L) - wrap(m, L)) < 1e-9, `${m} and one line on: the same place`);
  }
  assert.equal(wrap(5, 0), 0, "no line measured yet: nothing moves");
  // Two copies before the real line; copiesAfter() after it. Wherever the band stands (a cruise in [0, L), a glide to
  // a card down to -bandW/2, a re-based place up to 2L), the band's whole width is over line.
  for (const bandW of [320, 390, 1080, 1920, 2600]) {
    for (const lineW of [bandW * 0.6, bandW, 1600, 3960]) {
      const after = copiesAfter(bandW, lineW), total = (2 + 1 + after) * lineW;
      for (const m of [-bandW / 2, -lineW, 0, lineW / 2, lineW - 0.01, 2 * lineW - 0.01]) {
        if (m < -2 * lineW) continue;
        const from = 2 * lineW + m;
        assert.ok(from >= 0 && from + bandW <= total + 1e-6, `band ${bandW}, line ${lineW}, at ${m}: covered (${from}..${from + bandW} of ${total})`);
      }
    }
  }
});

test("the card in the middle, the keyboard's short way round, a soft pace, a drag told from a tap, a throw held sane", async () => {
  const { nearestCard, nearestTurn, focusPlace, easeTo, isDrag, flingPace, DRAG_PX, MAX_FLING_PX_S } = await rules();
  const centres = [176, 572, 968, 1364];  // 352px cards, 44px gaps: a line of 1584
  assert.equal(nearestCard(centres, 1584, 0, 1080), 1, "the band's middle (540) is nearest the second card");
  assert.equal(nearestCard(centres, 1584, 900, 1080), 3);
  assert.equal(nearestCard(centres, 1584, 1000, 1080), 3);
  assert.equal(nearestCard(centres, 1584, 1100, 1080), 0, "round the loop: past the last card comes the first again");
  assert.equal(nearestCard([], 1584, 0, 1080), -1);
  assert.equal(focusPlace(968, 1080), 428, "the band stands so the card's middle is the band's middle");
  assert.equal(nearestTurn(1500, 100, 1584), -84, "the short way: 1500 is the same picture as -84");
  assert.equal(nearestTurn(200, 100, 1584), 200);
  let v = 0;
  const seen = [];
  for (let k = 0; k < 120; k++) { v = easeTo(v, 45, 1 / 60); seen.push(v); }
  assert.ok(seen.every((x, i) => i === 0 || x >= seen[i - 1]) && seen.every((x) => x <= 45), "up to pace without a jolt or overshoot");
  assert.ok(seen[5] < 20 && seen[119] > 44, `soft at first (${seen[5].toFixed(1)}), at pace within two seconds (${seen[119].toFixed(2)})`);
  assert.equal(easeTo(30, 0, 0), 30, "no time, no change");
  assert.equal(isDrag(DRAG_PX, 0), false, "a finger that barely moved has tapped");
  assert.equal(isDrag(DRAG_PX + 1, 0), true);
  assert.equal(isDrag(10, 30), false, "up the page is a scroll, not a drag");
  assert.equal(flingPace(500), -500, "thrown to the right: the line runs back");
  assert.equal(flingPace(-99999), MAX_FLING_PX_S, "a wild throw is held to a sane pace");
});

// ── The clock, on a made-up band ──────────────────────────────────────────────
// A band of `bandW`, a line of n cards (cardW wide, gap apart), drawn SIDE times before the real line and `after`
// times after it; a clock moved by hand, frame by frame.
function bench({ n = 6, cardW = 352, gap = 44, bandW = 1080, side = 2, after = 2, lineW = null } = {}) {
  const L = n * (cardW + gap);
  const attrs = () => { const a = new Map(); return { a, setAttribute: (k, v) => a.set(k, v), removeAttribute: (k) => a.delete(k) }; };
  const copies = [];
  for (let c = -side; c <= after; c++) {
    copies.push({ c, cards: Array.from({ length: n }, (_, i) => {
      const img = { loading: c === 0 && i < 4 ? "eager" : "lazy" };
      return { ...attrs(), copy: c, dataset: { i: String(i) }, offsetWidth: cardW, img, querySelector: () => img,
        closest: function () { return this; }, getBoundingClientRect: () => ({ left: i * (cardW + gap), width: cardW }) };
    }) });
  }
  const realCards = copies.find((x) => x.c === 0).cards;
  const real = { getBoundingClientRect: () => ({ left: 0, width: lineW ?? L }), children: realCards };
  const line = { style: {}, querySelector: (sel) => (sel === ".hero-line[data-real]" ? real : null), querySelectorAll: () => copies.flatMap((x) => x.cards) };
  const on = new Map();
  const cls = new Set();
  const box = { clientWidth: bandW, scrollLeft: 0, classList: { add: (k) => cls.add(k), remove: (k) => cls.delete(k) }, cls,
    addEventListener: (type, fn, capture) => on.set(`${type}${capture ? "!" : ""}`, fn),
    removeEventListener: (type, fn, capture) => { if (on.get(`${type}${capture ? "!" : ""}`) === fn) on.delete(`${type}${capture ? "!" : ""}`); },
    contains: (el) => !!el && el.inside === true, setPointerCapture() {} };
  const docOn = new Map();
  let pending = null, ids = 0, t = 1000, seenBy = null;
  const env = {
    document: { hidden: false, addEventListener: (k, fn) => docOn.set(k, fn), removeEventListener: (k) => docOn.delete(k) },
    requestAnimationFrame: (fn) => { pending = fn; return ++ids; },
    cancelAnimationFrame: () => { pending = null; },
    IntersectionObserver: class { constructor(cb) { seenBy = cb; } observe() {} disconnect() { seenBy = null; } },
    ResizeObserver: class { observe() {} disconnect() {} },
  };
  const at = () => -Number(/translate3d\((-?[\d.]+)px/.exec(line.style.transform)[1]) - side * L;   // where the band stands
  const b = {
    L, box, line, env, copies, realCards, on, docOn,
    at, running: () => !!pending,
    // ms of frames at 60 a second; returns where the band stood after each.
    run(ms, step = 1000 / 60) { const out = []; for (let k = 0; k < ms / step; k++) { if (!pending) break; const fn = pending; pending = null; t += step; fn(t); out.push(at()); } return out; },
    fire: (type, e = {}) => { const ev = { pointerType: "mouse", pointerId: 1, button: 0, clientX: 0, clientY: 0, timeStamp: t, stopped: false, stopPropagation() { this.stopped = true; }, preventDefault() {}, ...e }; on.get(type)?.(ev); return ev; },
    seen: (yes) => seenBy?.([{ isIntersecting: yes }]),
    centred: () => copies.flatMap((x) => x.cards).filter((el) => el.a.has("data-centre")).map((el) => `${el.copy}:${el.dataset.i}`),
    now: () => t,
  };
  return b;
}
const loop = async () => (await load("src/lib/runwayLoop.js")).runwayLoop;
// The picture on the screen is the line's phase: where the band stands, round one line.
const phase = (m, L) => ((m % L) + L) % L;
const jumps = (series, L, most) => series.map((m, i) => (i ? Math.abs(phase(m - series[i - 1] + L / 2, L) - L / 2) : 0)).filter((d) => d > most);

test("it glides: the line moves left at its own calm pace, and comes round seamlessly, frame after frame", async () => {
  const b = bench();
  const stop = (await loop())(b.box, b.line, { n: 6, side: 2 }, b.env);
  const start = b.at();
  assert.ok(start < 0 && start > -60, `it starts with the first print clear of the soft edge (${start.toFixed(1)})`);
  const s1 = b.run(2000);
  assert.ok(s1.at(-1) > start + 30, `two seconds on, the line has moved (${(s1.at(-1) - start).toFixed(1)} px)`);
  const series = b.run(70000);
  assert.ok(series.length > 4000 && b.running(), "and keeps going");
  const pace = (series.at(-1) - series.at(-61) + b.L) % b.L;
  const crossing = (1080 + 352) / pace;
  assert.ok(crossing >= 25 && crossing <= 40, `at pace a card crosses in ${crossing.toFixed(1)} s`);
  assert.ok(series.every((m) => m >= 0 && m < b.L), "it stays within one line, wrapping round");
  assert.ok(series.some((m, i) => i && m < series[i - 1]), "it came round at least once");
  assert.deepEqual(jumps(series, b.L, 2), [], "never a jump in the picture, at the loop's seam either");
  stop();
  assert.equal(b.running(), false, "stopped, no frame is left waiting");
  assert.equal(b.on.size, 0, "and no listener is left on the band");
});

test("control: the seam check catches a line wrapped by the wrong width (a guess 3px out)", async () => {
  const b = bench({ lineW: 6 * 396 + 3 });   // the line measured 3px longer than its cards really are
  (await loop())(b.box, b.line, { n: 6, side: 2 }, b.env);
  const series = b.run(70000);
  assert.ok(jumps(series, b.L, 2).length > 0, "a jump of the picture at the seam is seen");
});

test("it rests softly under the mouse and goes on when the mouse leaves; a finger on it rests it too", async () => {
  const b = bench();
  (await loop())(b.box, b.line, { n: 6, side: 2 }, b.env);
  b.run(3000);
  b.fire("pointerenter");
  const slowing = b.run(5000);
  assert.ok(slowing.length > 10, "it slows over a few frames, not at once");
  assert.ok(slowing[3] - slowing[2] > 0.1, "no sudden stop");
  assert.equal(b.running(), false, "then it rests: no frame is asked for");
  const rest = b.at();
  b.run(5000);
  assert.equal(b.at(), rest, "still while the mouse is on it");
  b.fire("pointerleave");
  assert.ok(b.running(), "the mouse leaves: it wakes");
  b.run(3000);
  assert.ok(b.at() !== rest, "and glides on");
  b.fire("pointerdown", { pointerType: "touch", pointerId: 7 });
  b.run(4000);
  assert.equal(b.running(), false, "a finger resting on it holds it");
  b.fire("pointerup", { pointerType: "touch", pointerId: 7 });
  assert.ok(b.running(), "lifted: it goes on");
});

test("the keyboard on a card: it glides that card to the middle, the short way, and holds it; leaving, it goes on", async () => {
  const b = bench();
  (await loop())(b.box, b.line, { n: 6, side: 2 }, b.env);
  b.run(9000);
  const card = b.realCards[4];
  b.fire("focusin", { target: card });
  const glide = b.run(3000);
  const middle = 4 * 396 + 176 - b.at();   // the card's middle on the band
  assert.ok(Math.abs(middle - 540) < 0.5, `the card it is on sits in the band's middle (${middle.toFixed(2)})`);
  assert.ok(glide.length > 5, "it glides there, it does not jump");
  assert.equal(b.running(), false, "and holds it");
  assert.deepEqual(b.centred().filter((k) => k.startsWith("0:")), ["0:4"], "that card stands forward");
  b.fire("focusin", { target: b.realCards[5] });
  b.run(3000);
  assert.ok(Math.abs(5 * 396 + 176 - b.at() - 540) < 0.5, "Tab to the next: it comes to the middle");
  b.fire("focusout", { relatedTarget: { inside: true } });
  assert.equal(b.running(), false, "moving within the band: still held");
  b.fire("focusout", { relatedTarget: null });
  assert.ok(b.running(), "the keyboard leaves the band: it goes on");
  const back = b.run(6000);
  assert.ok(back.at(-1) >= 0 && back.at(-1) < b.L, "back to its own loop");
});

test("only the keyboard holds it: the focus a click or a tap leaves on a print neither glides that print away nor stops the line", async () => {
  const b = bench();
  (await loop())(b.box, b.line, { n: 6, side: 2 }, b.env);
  b.run(4000);
  // A press lands on a print away from the middle; the browser focuses it as the button goes down.
  const at = b.at();
  b.fire("pointerdown", { pointerId: 2, clientX: 300, clientY: 200 });
  b.fire("focusin", { target: b.realCards[4] });
  b.run(200);
  assert.ok(Math.abs(b.at() - at) < 12, `the print stays under the press, so the click lands on it (moved ${(b.at() - at).toFixed(1)} px)`);
  b.fire("pointerup", { pointerId: 2, clientX: 300, clientY: 200 });
  // The piece's window opens and closes; it hands the focus back to the print, not by the keyboard.
  const mouseFocus = { ...b.realCards[4], matches: (sel) => (sel === ":focus-visible" ? false : true) };
  b.fire("focusin", { target: mouseFocus });
  b.fire("pointerleave");
  const after = b.run(3000);
  assert.ok(b.running() && after.at(-1) !== after[0], "the window closed, the mouse gone: it glides on");
  // The keyboard: the same focus, seen by the browser as the keyboard's (:focus-visible), holds it.
  const keyFocus = { ...b.realCards[4], matches: (sel) => sel === ":focus-visible" };
  b.fire("focusin", { target: keyFocus });
  b.run(3000);
  assert.equal(b.running(), false, "the keyboard on a print: it comes to the middle and holds");
  assert.ok(Math.abs(4 * 396 + 176 - b.at() - 540) < 0.5, "in the band's middle");
});

test("a drag: the line follows the finger, a throw carries on and settles to its own pace; the click after it opens nothing, a tap does", async () => {
  const b = bench();
  (await loop())(b.box, b.line, { n: 6, side: 2 }, b.env);
  b.run(2000);
  const before = b.at();
  const t0 = b.now();
  b.fire("pointerdown", { pointerType: "touch", pointerId: 3, clientX: 600, clientY: 200, timeStamp: t0 });
  b.fire("pointermove", { pointerType: "touch", pointerId: 3, clientX: 603, clientY: 200, timeStamp: t0 + 16 });
  assert.ok(Math.abs(b.at() - before) < 1, "3px is not a drag yet");
  for (let k = 1; k <= 10; k++) b.fire("pointermove", { pointerType: "touch", pointerId: 3, clientX: 600 + 30 * k, clientY: 200, timeStamp: t0 + 16 * k });
  assert.ok(Math.abs(b.at() - (before - 300)) < 1 || Math.abs(b.at() - (before - 300 + b.L)) < 1, `the line followed the finger 300px to the right (${(before - b.at()).toFixed(1)})`);
  assert.ok(b.box.cls.has("is-dragging"));
  b.fire("pointerup", { pointerType: "touch", pointerId: 3, clientX: 900, clientY: 200, timeStamp: t0 + 176 });
  assert.equal(b.fire("click!").stopped, true, "the click that ends a drag opens nothing");
  const thrown = b.run(400);
  assert.ok(phase(thrown[0] - thrown.at(-1), b.L) > 50, "thrown to the right, it carries on that way a moment");
  b.run(6000);
  const cruise = b.run(1000);
  const pace = phase(cruise.at(-1) - cruise[0], b.L);
  assert.ok(pace > 30 && pace < 60, `then it is back at its own pace, leftward (${pace.toFixed(1)} px in a second)`);
  b.fire("pointerdown", { pointerType: "touch", pointerId: 4, clientX: 500, clientY: 200, timeStamp: b.now() });
  b.fire("pointerup", { pointerType: "touch", pointerId: 4, clientX: 501, clientY: 201, timeStamp: b.now() + 80 });
  assert.equal(b.fire("click!").stopped, false, "a tap goes through to the card: it opens the piece");
});

test("off the screen or in a hidden tab it does not run at all; back in view, it goes on", async () => {
  const b = bench();
  (await loop())(b.box, b.line, { n: 6, side: 2 }, b.env);
  b.run(1000);
  b.seen(false);
  b.run(100);
  assert.equal(b.running(), false, "scrolled away: no frame is asked for");
  b.seen(true);
  assert.ok(b.running(), "in view again: it goes on");
  b.env.document.hidden = true;
  b.docOn.get("visibilitychange")();
  b.run(100);
  assert.equal(b.running(), false, "another tab in front: nothing runs");
  b.env.document.hidden = false;
  b.docOn.get("visibilitychange")();
  assert.ok(b.running(), "back: it goes on");
});

test("the card in the middle stands forward in every copy, and the next pictures are asked for before they arrive", async () => {
  const b = bench();
  (await loop())(b.box, b.line, { n: 6, side: 2 }, b.env);
  const first = b.centred();
  assert.equal(first.length, 5, "the same card in each of the five copies");
  assert.equal(new Set(first.map((k) => k.split(":")[1])).size, 1);
  const i = Number(first[0].split(":")[1]);
  for (let k = 0; k < 4; k++) assert.equal(b.realCards[(i + k) % 6].img.loading, "eager", `card ${(i + k) % 6}: asked for`);
  b.run(60000);
  assert.ok(b.realCards.every((c) => c.img.loading === "eager"), "a minute on, every picture has been asked for, each ahead of its turn");
});

// ── The line, drawn from the live file ────────────────────────────────────────
const Pic = (props) => ({ type: "img", props: { ...props } });
const runway = async () => component("src/components/HeroRunway.jsx", {
  react: React, "./Pic": { default: Pic }, "../lib/a11y": await part("src/lib/a11y.js"), "../lib/runwayLoop": await load("src/lib/runwayLoop.js"),
});
const classes = (n) => String(n.props.className || "").split(" ");

test("one region named for a screen reader; the line drawn for real once, its copies hidden from the keyboard and a screen reader, yet open to a click", async () => {
  const pieces = FOR_SALE(7);
  const opened = [];
  const p = draw(await runway(), { pieces, open: (x) => opened.push(x) });
  const [region] = p.find((n) => n.props.role === "region");
  assert.equal(region.props["aria-label"], "Pieces from the collection");
  assert.deepEqual(classes(region), ["hero-reel"]);
  const lines = p.find((n) => classes(n).includes("hero-line"));
  assert.equal(lines.length, 5, "two copies before, the real line, two after");
  const real = lines.filter((n) => "data-real" in n.props);
  assert.equal(real.length, 1, "one real line");
  assert.equal(lines.indexOf(real[0]), 2, "in the middle of its copies");
  for (const copy of lines.filter((n) => n !== real[0])) {
    assert.equal(copy.props["aria-hidden"], "true", "a copy is not read");
    // Measured 12-21 in Chrome: with the copies inert, a click on a print of the copy (on the screen whenever the
    // line's end is) opened nothing.
    assert.equal(copy.props.inert, undefined, "not inert: the mouse and a finger reach its prints");
    p.find((n) => n.type === "img", copy).forEach((img, i) => {
      assert.equal(img.props.alt, "");
      assert.ok(img.props.role === undefined && img.props.tabIndex === undefined && !img.props.onKeyDown, "never reached with Tab");
      assert.equal(img.props["data-opens"], "", "it shows it opens");
      const had = opened.length;
      img.props.onClick();
      assert.equal(opened[had], pieces[i], "a click on a copy's print opens that piece");
      opened.pop();
    });
  }
  const pics = p.find((n) => n.type === "img", real[0]);
  assert.deepEqual(pics.map((n) => n.props.alt), pieces.map((x) => x.title), "each real card is named by its piece's title");
  for (const copy of lines) assert.deepEqual(p.find((n) => n.type === "img", copy).map((n) => n.props.src), pieces.map((x) => x.image), "every copy, the same line");
  assert.ok(pics.every((n) => n.props.w === 640), "a small copy of each picture (640), never the original");
  assert.deepEqual(pics.map((n) => n.props.loading), ["eager", "eager", "eager", "eager", "lazy", "lazy", "lazy"], "the first screen at once, the rest as they come near");
  assert.ok(pics.every((n) => n.props.draggable === false), "the mouse drags the line, never a picture");
  const cards = p.find((n) => classes(n).includes("hero-card"), real[0]);
  assert.deepEqual(cards.map((n) => classes(n).join(" ")), pieces.map((_, i) => `hero-card t${i % 4}`), "each in its slot, tilted in turn");
  assert.ok(cards.every((n) => n.props.style === undefined), "their look is in the style sheet");
  pics[2].props.onClick();
  assert.equal(opened[0], pieces[2], "a tap on a card opens that piece's own window");
  assert.equal(pics[5].props.role, "button");
  assert.equal(pics[5].props.tabIndex, 0);
  pics[5].props.onKeyDown({ key: "Enter", preventDefault() {} });
  assert.equal(opened[1], pieces[5], "and Enter does too");
  p.close();
  const plain = draw(await runway(), { pieces });
  assert.ok(plain.find((n) => n.type === "img").every((n) => n.props.role === undefined && !n.props.onClick && n.props["data-opens"] === undefined), "no window to open: the pictures are pictures");
  plain.close();
});

test("only the line's transform moves: no layout is touched while it runs, and its sheet changes only transform and opacity", () => {
  const code = strip(read("src/lib/runwayLoop.js"));
  const writes = [...code.matchAll(/\.style\.([a-zA-Z]+)\s*=/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(writes)], ["transform"], "the one style it sets");
  assert.match(code, /translate3d\(/);
  const frame = code.slice(code.indexOf("const frame ="), code.indexOf("const kick ="));
  assert.doesNotMatch(frame, /getBoundingClientRect|offsetWidth|clientWidth|offsetLeft/, "nothing is measured in a frame");
  const css = strip(read("src/heroRunway.css"));
  for (const [, prop] of css.matchAll(/transition:([^;}]+)/g)) {
    for (const part of prop.split(/,(?![^(]*\))/)) assert.match(part.trim(), /^(transform|opacity|none)\b/, `only transform or opacity is eased (${part.trim()})`);
  }
  assert.doesNotMatch(css, /@keyframes|animation:/, "no sheet animation: the clock moves it, and stops it");
  assert.match(css, /\.hero-track \{[^}]*will-change:transform;/);
  assert.match(css, /\.hero-reel \{[^}]*touch-action:pan-y;/, "a finger can still scroll the page up and down over it");
  assert.match(css, /\.hero-reel \{[^}]*position:absolute;top:0;right:0;bottom:0;left:0;/, "it sits inside the band and never sets its height");
  assert.match(css, /html\[data-motion="off"\] \.hero-card, html\[data-motion="off"\] \.hero-card img \{ transition:none; \}/, "still with Animations off");
});

test("the look: a white mat in a gold hairline, soft white edges inside the frame; the shop's colours only", () => {
  const css = strip(read("src/heroRunway.css"));
  const img = (css.match(/^\.hero-card img \{([^}]*)\}/m) || [])[1] || "";
  assert.match(img, /padding:6px;background:#fff;border:1px solid #b8923f;box-shadow:/, "a print on a white mat, a fine gold hairline, a soft shadow");
  assert.match(css, /\.hero-reel::before \{ left:0;background:linear-gradient\(90deg,#fff /, "the soft white edge it arrives out of");
  assert.match(css, /\.hero-reel::after \{ right:0;background:linear-gradient\(270deg,#fff /);
  for (const [, deg] of css.matchAll(/--tilt:(-?[\d.]+)deg/g)) assert.ok(Math.abs(Number(deg)) >= 0.5 && Math.abs(Number(deg)) <= 2, `a slight tilt (${deg}deg)`);
  const colours = [...css.matchAll(/#[0-9a-fA-F]{3,6}\b/g)].map((m) => m[0].toLowerCase());
  assert.ok(colours.every((c) => ["#fff", "#b8923f"].includes(c)), `white and the shop's gold only (${[...new Set(colours)]})`);
  assert.doesNotMatch(css, /font-size/, "no words of its own");
});

test("on a phone about one and a half prints are in view, with air around them; on a computer about three", () => {
  const css = strip(read("src/heroRunway.css"));
  const site = strip(read("src/index.css"));
  // The band keeps its height (the runway never sets it): 200px on a phone of 400px or under, 3px gold frame each side.
  assert.match(site.slice(site.indexOf("@media(max-width:400px){")), /^@media\(max-width:400px\)\{\n {2}\.hero-right \{ height:200px; \}/);
  const block = (at) => css.slice(css.indexOf(at), css.indexOf("\n}", css.indexOf(at)));
  const phone = block("@media(max-width:480px){");
  const gap = Number(/\.hero-reel \{ --hero-gap:(\d+)px; \}/.exec(phone)?.[1]);
  const tall = Number(/\.hero-card \{ height:(\d+)%; \}/.exec(phone)?.[1]) / 100;
  assert.match(css, /\.hero-card \{[^}]*aspect-ratio:9\/10;/, "each slot 9 wide by 10 tall");
  const inView = (bandW, bandH, h, g) => bandW / (bandH * h * 0.9 + g);
  const onPhone = inView(390 - 6, 200 - 6, tall, gap);
  assert.ok(onPhone >= 1.3 && onPhone <= 1.8, `a 390px phone: ${onPhone.toFixed(2)} prints in view (measured before this rule: 2.18, three small ones in a row)`);
  const top = css.slice(0, css.indexOf("@media"));
  const dGap = Number(/\.hero-reel \{[^}]*--hero-gap:(\d+)px;/.exec(top)?.[1]);
  const dTall = Number(/\.hero-card \{[^}]*height:(\d+)%;/.exec(top)?.[1]) / 100;
  const desk = inView(1080 - 6, 477.2 - 6, dTall, dGap);   // the band measured 1080 x 477.2 at 1440, before and after
  assert.ok(desk >= 2.4 && desk <= 3.2, `a 1440px computer: ${desk.toFixed(2)} in view`);
});

test("the device's Reduce Motion is not asked anywhere in the runway (Andy, 12-10); the shop's switch is", () => {
  for (const f of ["src/lib/heroRunway.js", "src/lib/runwayLoop.js", "src/components/HeroRunway.jsx", "src/heroRunway.css", "src/pages/HomePage.jsx"]) {
    assert.doesNotMatch(strip(read(f)), /reduced-motion|reduce-motion|matchMedia/, `${f}: the device is not asked`);
  }
  assert.match(read("src/pages/HomePage.jsx"), /const runway = useMemo\(\(\) => heroRunway\(show, motion\), \[show, motion\]\);/, "the switch decides");
});
