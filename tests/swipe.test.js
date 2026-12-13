// A piece's pictures swipe (Andy, 2026-12-09, of a piece's window on his phone with three pictures: "In
// phone version should be a swipe to go through images"). On the shop before (f7a1e24) the window showed
// ONE picture and its thumbnails; nothing moved under a finger. Now the pictures sit in one row that the
// browser's own scroll-snap carries and settles one page at a time; the thumbnails stay in step both ways;
// a tap opens the picture in view larger and a swipe never does; ← → work on a computer; the larger view
// swipes too, but never while the page is pinched larger, and never stops the browser's own pinch or pan.
// One picture: the window as it was. The window is drawn from the live file with fake pieces and a fake
// row (no browser); a real phone-size browser checked the same with real touches (the 12-09 job's pictures).
// Every test here but the CSS one fails on the shop before: it has no row (and the CSS one: no rules).
import { test } from "node:test";
import assert from "node:assert/strict";
import { React, component, draw, part, read } from "./parts/screen.js";

const PICS = ["https://img.example.test/1.jpg", "https://img.example.test/2.jpg", "https://img.example.test/3.jpg"];
const MANY = { id: "p1", title: "Test Tide", category: "Ocean", image: PICS[0], images: PICS, price: 950 };
const ONE = { id: "p2", title: "Test Shell", category: "Ocean", image: "https://img.example.test/shell.jpg", images: [], price: 300 };
const Stub = () => null;
const Pic = ({ src, alt, className, onClick, ...rest }) => ({ type: "img", props: { src, alt, className, onClick, ...rest } });
const Window = async () => component("src/components/ArtworkModal.jsx", { react: React, "../lib/a11y": await part("src/lib/a11y.js"), "./Pic": { default: Pic }, "./KlarnaLine": { default: Stub }, "../lib/klarnaLine": { priceCents: () => 0 }, "./Shine": { Stars: Stub }, "./FirstLook": { default: Stub }, "./RequestYours": { default: Stub } });

// A stand-in for the row on the page: how far it is scrolled, how wide a page is, what it was asked to do.
function fakeRow(width = 300) {
  const heard = {};
  return {
    scrollLeft: 0, clientWidth: width, asked: [],
    addEventListener(type, fn, opts) { (heard[type] ||= []).push(fn); assert.equal(opts?.passive, true, `${type}: only listened to, never held up`); },
    removeEventListener(type, fn) { heard[type] = (heard[type] || []).filter((f) => f !== fn); },
    scrollTo(to) { this.asked.push(to); },
    fire(type) { for (const fn of heard[type] || []) fn({ type }); },
    heard,
  };
}
const rowOf = (d) => d.find((n) => n.props.className === "modal-row")[0];
const slidesOf = (d) => d.find((n) => n.props.className === "modal-slide");
const marked = (d) => d.find((n) => n.type === "button" && String(n.props.className).startsWith("modal-thumb")).map((n) => [n.props["aria-label"], n.props["aria-current"] === "true"]).filter(([, on]) => on).map(([name]) => name);
const thumb = (d, n) => d.find((x) => x.type === "button" && x.props["aria-label"] === `Picture ${n} of 3`)[0];
const zoomed = (d) => d.find((n) => n.props.className?.startsWith?.("modal-zoom-img")).map((n) => n.props.src);
// The window drawn, its row put on the page (as React hands it the element).
async function opened(props = {}) {
  const d = draw(await Window(), { item: MANY, onClose() {}, onBuy() {}, ...props });
  const row = fakeRow();
  const r = rowOf(d);
  assert.ok(r, "a row of pictures");
  r.props.ref(row);
  return { d, row };
}

test("several pictures: one row, a page for each picture, each whole and named; its thumbnail marked as a finger carries the next picture past halfway, and where it settles", async () => {
  const { d, row } = await opened();
  assert.deepEqual(slidesOf(d).map((s) => s.children.map((n) => [n.type, n.props.className, n.props.src, n.props.alt])), PICS.map((src) => [["img", "modal-img", src, "Test Tide"]]));
  assert.deepEqual(slidesOf(d).map((s) => s.children[0].props["aria-label"]), [1, 2, 3].map((n) => `Test Tide, picture ${n} of 3: see it larger`));
  assert.deepEqual(slidesOf(d).map((s) => [s.props["aria-hidden"], s.children[0].props.tabIndex, s.children[0].props.role]), [[undefined, 0, "button"], ["true", -1, "button"], ["true", -1, "button"]], "only the picture in view is heard and reached by Tab");
  assert.deepEqual(Object.keys(row.heard).sort(), ["scroll", "scrollend", "touchcancel", "touchend", "touchstart"]);
  assert.deepEqual(marked(d), ["Picture 1 of 3"]);
  row.fire("touchstart");
  row.scrollLeft = 120; row.fire("scroll");
  assert.deepEqual(marked(d), ["Picture 1 of 3"], "not yet halfway");
  row.scrollLeft = 170; row.fire("scroll");
  assert.deepEqual(marked(d), ["Picture 2 of 3"], "past halfway, under the finger: the next one is marked at once");
  row.fire("touchend");
  row.scrollLeft = 300; row.fire("scrollend");
  assert.deepEqual(marked(d), ["Picture 2 of 3"], "settled on the second picture");
  assert.deepEqual(slidesOf(d).map((s) => s.props["aria-hidden"]), ["true", undefined, "true"]);
  d.close();
  assert.deepEqual(Object.values(row.heard).flat(), [], "closed: nothing left listening");
});

test("a thumbnail slides the row to its picture and is marked at once; the pictures the row passes on its way do not mark theirs", async () => {
  const { d, row } = await opened();
  thumb(d, 3).props.onClick({ stopPropagation() {} });
  assert.deepEqual(row.asked, [{ left: 600, behavior: "smooth" }]);
  assert.deepEqual(marked(d), ["Picture 3 of 3"]);
  for (const x of [150, 300, 450]) { row.scrollLeft = x; row.fire("scroll"); assert.deepEqual(marked(d), ["Picture 3 of 3"], `passing ${x}`); }
  row.scrollLeft = 600; row.fire("scrollend");
  assert.deepEqual(marked(d), ["Picture 3 of 3"]);
  d.close();
});

test("a tap opens the picture in view larger (by the keyboard too); a picture still on its way (a swipe) never opens", async () => {
  const { d, row } = await opened();
  row.scrollLeft = 300; row.fire("scrollend");
  slidesOf(d)[1].children[0].props.onClick({});
  assert.deepEqual(zoomed(d), [PICS[1]], "the second picture, the one in view, larger");
  d.find((n) => n.props["aria-label"] === "Close the larger picture")[0].props.onClick({ stopPropagation() {} });
  assert.deepEqual(zoomed(d), []);
  row.scrollLeft = 170; row.fire("scroll"); // mid-swipe, no finger: the glide
  for (const i of [1, 2]) slidesOf(d)[i].children[0].props.onClick({});
  assert.deepEqual(zoomed(d), [], "a picture still moving does not open");
  row.scrollLeft = 600; row.fire("scrollend");
  slidesOf(d)[2].children[0].props.onKeyDown({ key: "Enter", preventDefault() {} });
  assert.deepEqual(zoomed(d), [PICS[2]]);
  d.close();
});

test("← and → move the pictures on a computer, row and thumbnails together; never with a modifier, past either end, or in a text field", async () => {
  const heard = [];
  const keys = (key, more = {}) => { const e = { key, prevented: false, preventDefault() { this.prevented = true; }, stopPropagation() {}, ...more }; for (const [type, fn] of [...heard]) if (type === "keydown") fn(e); return e; };
  globalThis.document = { body: { isConnected: true }, activeElement: null, addEventListener: (t, fn) => heard.push([t, fn]), removeEventListener: (t, fn) => { const at = heard.findIndex(([x, f]) => x === t && f === fn); if (at >= 0) heard.splice(at, 1); } };
  try {
    const { d, row } = await opened();
    assert.equal(keys("ArrowRight").prevented, true);
    assert.deepEqual([marked(d), row.asked.at(-1)], [["Picture 2 of 3"], { left: 300, behavior: "smooth" }]);
    keys("ArrowRight"); keys("ArrowRight");
    assert.deepEqual([marked(d), row.asked.at(-1)], [["Picture 3 of 3"], { left: 600, behavior: "smooth" }], "it stops at the last");
    keys("ArrowLeft");
    assert.deepEqual(marked(d), ["Picture 2 of 3"]);
    for (const more of [{ altKey: true }, { metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { target: { tagName: "INPUT" } }, { defaultPrevented: true }]) {
      assert.equal(keys("ArrowLeft", more).prevented, false, JSON.stringify(more));
    }
    assert.deepEqual(marked(d), ["Picture 2 of 3"]);
    d.close();
    assert.deepEqual(heard, [], "closed: the keys are let go");
    const one = draw(await Window(), { item: ONE, onClose() {}, onBuy() {} });
    assert.equal(keys("ArrowRight").prevented, false, "one picture: the arrows are not taken");
    one.close();
  } finally { delete globalThis.document; }
});

test("one picture: the window as it always was, no row and no thumbnails; a sold piece keeps its grey on every picture", async () => {
  const W = await Window();
  const d = draw(W, { item: ONE, onClose() {}, onBuy() {} });
  assert.equal(rowOf(d), undefined);
  assert.deepEqual(d.find((n) => String(n.props.className).startsWith("modal-gallery-wrap")).map((n) => n.props.className), ["modal-gallery-wrap"]);
  const imgs = d.find((n) => n.type === "img" && n.props.className === "modal-img");
  assert.deepEqual(imgs.map((n) => [n.props.src, n.props.alt, n.props.role, n.props.tabIndex, n.props["aria-label"], n.props.style]), [[ONE.image, "Test Shell", "button", 0, "Test Shell: see it larger", { cursor: "zoom-in" }]]);
  assert.deepEqual(marked(d), []);
  imgs[0].props.onClick({});
  assert.deepEqual(zoomed(d), [ONE.image]);
  assert.deepEqual(d.find((n) => n.props.className === "modal-zoom-count"), [], "no count");
  assert.equal(d.find((n) => n.props.className === "modal-zoom-bg")[0].props.onTouchStart, undefined, "nothing listens to the finger");
  d.close();
  const gone = draw(W, { item: MANY, onClose() {}, sold: true });
  assert.deepEqual(gone.find((n) => n.props.className === "modal-img").map((n) => n.props.style.filter), ["grayscale(20%)", "grayscale(20%)", "grayscale(20%)"], "every picture of a sold piece in its grey");
  gone.close();
});

test("larger, several pictures: one finger sideways goes to the next, the picture following it; a pinch, a page pinched larger, a short or an up-and-down move never change it, and nothing stops the browser", async () => {
  const { d, row } = await opened();
  slidesOf(d)[0].children[0].props.onClick({});
  const bg = () => d.find((n) => n.props.className === "modal-zoom-bg")[0].props;
  const img = () => d.find((n) => n.props.className?.startsWith?.("modal-zoom-img"))[0].props;
  const count = () => d.text(d.find((n) => n.props.className === "modal-zoom-count")[0]);
  const stopped = [];
  const ev = (xs, t = 0, y = 400) => ({ touches: xs.map((x) => ({ clientX: x, clientY: y })), timeStamp: t, preventDefault() { stopped.push("preventDefault"); }, stopPropagation() {} });
  const swipe = (from, to, { fingers = 1, ms = 400, dy = 0 } = {}) => {
    const many = (x) => Array.from({ length: fingers }, (_, k) => x + k * 80);
    bg().onTouchStart(ev(many(from), 0));
    bg().onTouchMove(ev(many((from + to) / 2), ms / 2, 400 + dy / 2));
    const mid = img().style?.transform;
    bg().onTouchMove(ev(many(to), ms, 400 + dy));
    bg().onTouchEnd(ev([], ms));
    return mid;
  };
  assert.deepEqual([zoomed(d), count(), img().className], [[PICS[0]], "1 / 3 Picture 1 of 3", "modal-zoom-img"], "opens on the picture in view, without sliding in");
  assert.equal(swipe(300, 100), "translateX(-100px)", "the picture follows the finger");
  assert.deepEqual([zoomed(d), count(), img().className, img().style.transform], [[PICS[1]], "2 / 3 Picture 2 of 3", "modal-zoom-img is-from-right", undefined]);
  assert.deepEqual(row.asked.at(-1), { left: 300, behavior: "smooth" }, "the window's row follows, so closing shows the same picture");
  assert.equal(swipe(100, 300), "translateX(100px)");
  assert.deepEqual([zoomed(d), img().className], [[PICS[0]], "modal-zoom-img is-from-left"]);
  assert.equal(swipe(100, 300), "translateX(30px)", "past the first: only a little give");
  assert.deepEqual(zoomed(d), [PICS[0]], "and it stays");
  swipe(300, 100, { fingers: 2 });
  assert.deepEqual(zoomed(d), [PICS[0]], "two fingers: a pinch, the browser's");
  swipe(300, 260);
  assert.deepEqual(zoomed(d), [PICS[0]], "a short move");
  swipe(300, 100, { dy: 300 });
  assert.deepEqual(zoomed(d), [PICS[0]], "mostly up and down");
  globalThis.visualViewport = { scale: 2 };
  try {
    assert.equal(swipe(300, 100), undefined, "pinched larger: the picture does not follow");
    assert.deepEqual(zoomed(d), [PICS[0]], "pinched larger, a finger looks around the picture: it does not change it");
  } finally { delete globalThis.visualViewport; }
  swipe(300, 240, { ms: 120 });
  assert.deepEqual(zoomed(d), [PICS[1]], "a quick flick goes too");
  assert.deepEqual(stopped, [], "never preventDefault: the pinch and the pan stay the browser's own");
  d.close();
});

test("the CSS: the row is the browser's own scroll-snap, one page at a time, edge to edge; the pictures whole, the thumbnails below them; the slide-in holds still with Animations off", () => {
  const css = read("src/index.css").replace(/\/\*[\s\S]*?\*\//g, "");
  const rule = (sel) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, s]) => s.split(",").map((x) => x.trim()).includes(sel)).map(([, , b]) => b);
  const [row] = rule(".modal-row"), [slide] = rule(".modal-slide");
  assert.ok(row && slide, "the row and its pages have rules");
  for (const want of [/overflow-x:auto/, /scroll-snap-type:x mandatory/, /overscroll-behavior-x:contain/, /scrollbar-width:none/, /width:calc\(100% \+ 48px\);margin:0 -24px/]) assert.match(row, want);
  for (const want of [/flex:0 0 100%/, /scroll-snap-align:center/, /scroll-snap-stop:always/, /align-items:center;justify-content:center/]) assert.match(slide, want);
  assert.ok(rule(".modal-img").every((b) => !/object-fit:\s*cover/.test(b)) && rule(".modal-img").some((b) => /object-fit:contain/.test(b)), "each picture whole");
  assert.match(css, /^html\[data-motion="off"\] \.modal-zoom-img\.is-from-right, html\[data-motion="off"\] \.modal-zoom-img\.is-from-left \{ animation:none; \}$/m, "Animations off: it is simply there");
  assert.match(rule(".modal-zoom-count")[0] || "", /font-size:16px/);
  assert.match(rule(".modal-gallery-wrap.is-many")[0] || "", /padding-bottom:88px/, "the thumbnails' tray (64px tall) below the art, not over it");
  assert.match(rule(".modal-thumbs")[0] || "", /position:absolute;bottom:0;[^}]*padding:6px 10px/, "the tray: 52px thumbnails + 6px above and below");
  // The checkout's wall of several pieces swipes the same way (the pattern this follows).
  assert.match(css, /\.checkout-wall\.is-many \.checkout-wall-list \{[^}]*scroll-snap-type:x mandatory/);
});
