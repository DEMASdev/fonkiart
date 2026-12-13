// Andy, 2026-12-08: the moving strip at the top has 16px words, stops while the mouse is over it or a finger
// is on it or it holds focus, and keeps the shop's pink. Each test fails on the code before (11px, no pause).
// The owner, 2026-12-09: "I taped the ticker ... shop the collection and did nothing... Should send user to the collection",
// then "if in phone tap sends user to the link on phone tap hold the user can scroll it back and forth".
// Each phrase is a button to the place it names; on a phone a tap follows it, a drag scrubs the strip round its loop
// and never follows a link, and an up-and-down swipe still scrolls the page. The tests marked 12-09 fail on the code before
// (plain words, no buttons, no drag).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { transformWithOxc } from "vite";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const css = read("src/index.css");
const rule = (sel) => (css.match(new RegExp(`(?:^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{([^}]*)\\}`)) || [])[1] ?? null;

test("the strip's words are 16px, with the same spacing, capitals and gap", () => {
  const r = rule(".marquee-item");
  assert.match(r, /font-size:16px;/);
  assert.match(r, /letter-spacing:\.14em;/);
  assert.match(r, /text-transform:uppercase;/);
});

test("the strip stops under the mouse, under a finger and with focus", () => {
  assert.match(css, /\.marquee-wrap:hover \.marquee-track,[^{]*\.marquee-wrap:focus-within \.marquee-track,[^{]*\.marquee-wrap\.is-held \.marquee-track \{ animation-play-state:paused; \}/);
  const jsx = read("src/components/MarqueeStrip.jsx");
  assert.match(jsx, /className=\{held \? "marquee-wrap is-held" : "marquee-wrap"\}/);
  for (const h of ["onPointerDown={down}", "onPointerMove={move}", "onPointerUp={up}", "onPointerCancel={up}", "onClickCapture={click}"]) assert.ok(jsx.includes(h), h);
});

test("the strip's pink and the shop's pink and gold are unchanged", () => {
  assert.match(rule(".marquee-wrap"), /background:var\(--sidebar-bg\);/);
  assert.match(css, /--sidebar-bg:#DF88B7;/);
  assert.match(css, /--gold:#b8923f;/);
  assert.match(css, /--marquee:38px;/);
});

// ── 12-09: every phrase goes where it says ─────────────────────────────

// The component, run in node: React's hooks and the icons are stand-ins, and the JSX becomes a plain tree.
const FRAGMENT = Symbol("Fragment");
async function strip() {
  const file = "src/components/MarqueeStrip.jsx";
  const { code } = await transformWithOxc(read(file), file, { lang: "jsx", jsx: { runtime: "automatic" } });
  const held = [];
  globalThis.__strip = {
    "react": { useState: (v) => [v, (x) => held.push(x)], useRef: (v) => ({ current: v }), useEffect: () => {} },
    "react/jsx-runtime": { jsx: (type, props) => ({ type, props: props || {} }), jsxs: (type, props) => ({ type, props: props || {} }), Fragment: FRAGMENT },
    "./SocialIcons": { default: function SocialIcons() { return null; } },
  };
  const body = code
    .replace(/^import\s+\{([^}]*)\}\s+from\s+"([^"]+)";?[ \t]*$/gm, (l, names, from) => `const {${names.replace(/\s+as\s+/g, ": ")}} = globalThis.__strip[${JSON.stringify(from)}];`)
    .replace(/^import\s+(\w+)\s+from\s+"([^"]+)";?[ \t]*$/gm, (l, name, from) => `const ${name} = globalThis.__strip[${JSON.stringify(from)}].default;`);
  assert.doesNotMatch(body, /^import /m, "every import has a stand-in");
  const Strip = (await import(`data:text/javascript;charset=utf-8,${encodeURIComponent(`${body}\n// ${Math.random()}`)}`)).default;
  const went = [], scrolls = [];
  globalThis.window = { scrollTo: (x, y) => scrolls.push([x, y]) };
  const root = Strip({ settings: {}, setPage: (p) => went.push(p), onCart: () => went.push("cart (the Cart page)") });
  const all = (n) => n && typeof n === "object" ? [n, ...[].concat(n.props?.children ?? []).flatMap(all)] : [];
  const words = (n) => typeof n === "string" ? n : n && typeof n === "object" && n.props?.["aria-hidden"] !== "true" ? [].concat(n.props.children ?? []).map(words).join("") : "";
  const nodes = all(root);
  const buttons = nodes.filter((n) => n.type === "button");
  return { root, nodes, buttons, words, went, scrolls, held, track: nodes.find((n) => n.props.className === "marquee-track") };
}
const PHRASES = ["Ships Worldwide", "Original Art & Fine Art Prints", "New Works Added Weekly", "Shop the Collection", "Secure Checkout"];

test("12-09: every phrase is a real button named by its words, and the strip has no other button (no Pause button)", async () => {
  const s = await strip();
  assert.equal(s.buttons.length, 10, "the five phrases, and their second copy for the seamless loop");
  assert.deepEqual(s.buttons.slice(0, 5).map((b) => s.words(b)), PHRASES, "the name a screen reader hears is the phrase, without the ✦");
  for (const b of s.buttons) {
    assert.equal(b.props.type, "button");
    assert.match(b.props.className, /^marquee-item marquee-link$/, "the same marquee-item look");
  }
  assert.ok(!s.nodes.some((n) => n.type === "span" && n.props.className === "marquee-item"), "no phrase is left as plain, selectable words");
});

test("12-09: Shop the Collection goes to the full collection (Original Art), at the top; each other phrase to its place", async () => {
  const want = { "Ships Worldwide": "care", "Original Art & Fine Art Prints": "catalog", "New Works Added Weekly": "new", "Shop the Collection": "catalog", "Secure Checkout": "cart (the Cart page)" };
  for (const [phrase, page] of Object.entries(want)) {
    const s = await strip();
    const b = s.buttons.slice(0, 5).find((x) => s.words(x) === phrase);
    let let_go = 0;
    b.props.onClick({ currentTarget: { matches: (q) => (assert.equal(q, ":focus-visible"), false), blur: () => let_go++ } });
    assert.equal(let_go, 1, `${phrase}: a tap lets go of the phrase, so the strip moves on`);
    assert.deepEqual(s.went, [page], phrase);
    assert.deepEqual(s.scrolls, [[0, 0]], `${phrase}: the top of the page, even when it is already open`);
  }
  const app = read("src/App.jsx");
  assert.match(app, /<MarqueeStrip settings=\{data\.settings\} setPage=\{goToPage\} onCart=\{\(\) => openCart\(false\)\} \/>/, "the shop's own navigation: goToPage clears a category, as the bottom bar's Shop does");
  assert.match(app, /const goToPage = \(p\) => \{ if \(p === "catalog"\) setPendingCategory\(null\); setPage\(p\); \};/);
});

test("12-09: the second copy (there for the seamless loop) can be tapped, but is not heard twice or reached twice by Tab", async () => {
  const s = await strip();
  for (const [i, b] of s.buttons.entries()) {
    assert.equal(b.props["aria-hidden"], i >= 5 ? "true" : undefined);
    assert.equal(b.props.tabIndex, i >= 5 ? -1 : undefined);
  }
  let kept = 0;
  s.buttons[8].props.onClick({ currentTarget: { matches: () => true, blur: () => kept++ } });
  assert.equal(kept, 0, "the keyboard keeps its place");
  assert.deepEqual(s.went, ["catalog"], "the copy of Shop the Collection goes to the collection too");
});

// A finger, as the browser reports it, on a strip whose loop is 50s and whose two copies are 1000px each.
async function finger(t) {
  const s = await strip();
  const [st, ct] = [globalThis.setTimeout, globalThis.clearTimeout];
  t.after(() => { globalThis.setTimeout = st; globalThis.clearTimeout = ct; });
  const run = { currentTime: 10000, effect: { getComputedTiming: () => ({ duration: 50000 }) } };
  s.track.props.ref.current = { offsetWidth: 2000, getAnimations: () => [run] };
  const timers = [];
  globalThis.setTimeout = (fn, ms) => { timers.push(ms); return timers.length; };
  globalThis.clearTimeout = () => {};
  const p = s.root.props, ev = (type, x, t, more = {}) => ({ type, pointerType: "touch", pointerId: 1, clientX: x, timeStamp: t, ...more });
  const clicked = () => { let stopped = 0; const e = { detail: 1, preventDefault: () => stopped++, stopPropagation: () => stopped++ }; p.onClickCapture(e); return stopped === 0; };
  return { s, run, timers, p, ev, clicked };
}

test("12-09: on a phone a tap follows the phrase, and the strip moves on at once", async (t) => {
  const f = await finger(t);
  f.p.onPointerDown(f.ev("pointerdown", 100, 0));
  f.p.onPointerMove(f.ev("pointermove", 104, 40));
  f.p.onPointerUp(f.ev("pointerup", 104, 120));
  assert.deepEqual(f.s.held, [true, false], "held while the finger is down, then free");
  assert.equal(f.run.currentTime, 10000, "4px is a tap: the strip did not move");
  assert.equal(f.clicked(), true, "the tap's click goes through to the phrase");
});

test("12-09: on a phone a sideways drag scrubs the strip round its loop, never follows a link, and it moves on 1.5s after", async (t) => {
  const f = await finger(t);
  f.p.onPointerDown(f.ev("pointerdown", 100, 0));
  f.p.onPointerMove(f.ev("pointermove", 160, 80));
  assert.equal(f.run.currentTime, 7000, "60px to the right: the words follow the finger (60/1000 of the 50s loop back)");
  f.p.onPointerMove(f.ev("pointermove", 40, 160));
  assert.equal(f.run.currentTime, 13000, "60px to the left: on");
  f.p.onPointerMove(f.ev("pointermove", 400, 240));
  assert.equal(f.run.currentTime, 50000 - 5000, "past the start: round the loop to its end, no gap and no jump");
  f.p.onPointerUp(f.ev("pointerup", 400, 300));
  assert.deepEqual(f.s.held, [true], "still held when the finger lifts");
  assert.deepEqual(f.timers, [1500], "it moves on 1.5s later, from where it was left");
  assert.equal(f.clicked(), false, "the drag's click is swallowed: a drag never follows a link");
  assert.equal(f.clicked(), true, "and only that one click");
});

test("12-09: on a phone a press and hold stops the strip and does not follow the link; an up-and-down swipe is the page's", async (t) => {
  const f = await finger(t);
  f.p.onPointerDown(f.ev("pointerdown", 100, 0));
  let menu = 0; f.p.onContextMenu({ preventDefault: () => menu++ });
  assert.equal(menu, 1, "no system menu on a long press");
  f.p.onPointerUp(f.ev("pointerup", 102, 900));
  assert.equal(f.clicked(), false, "a hold is not a tap");
  assert.deepEqual(f.timers, [1500]);

  const g = await finger(t);
  g.p.onPointerDown(g.ev("pointerdown", 100, 0));
  g.p.onPointerCancel(g.ev("pointercancel", 100, 60));
  assert.deepEqual(g.s.held, [true, false], "the browser took the swipe to scroll the page: the strip moves on at once");
  assert.equal(g.run.currentTime, 10000);
  assert.match(rule(".marquee-wrap"), /touch-action:pan-y;/, "only a sideways drag is the strip's; up and down scrolls the page");
});

test("12-09: the mouse is as ruled on 12-08 (it stops on hover, a click follows); the keyboard's click is never swallowed", async (t) => {
  const f = await finger(t);
  f.p.onPointerDown(f.ev("pointerdown", 100, 0, { pointerType: "mouse" }));
  f.p.onPointerMove(f.ev("pointermove", 300, 50, { pointerType: "mouse" }));
  assert.equal(f.run.currentTime, 10000, "a mouse does not drag the strip");
  assert.deepEqual(f.s.held, []);
  let menu = 0; f.p.onContextMenu({ preventDefault: () => menu++ });
  assert.equal(menu, 0, "the right-click menu is the browser's, as before");
  const g = await finger(t);
  g.p.onPointerDown(g.ev("pointerdown", 100, 0)); g.p.onPointerMove(g.ev("pointermove", 200, 50)); g.p.onPointerUp(g.ev("pointerup", 200, 90));
  let stopped = 0; g.p.onClickCapture({ detail: 0, preventDefault: () => stopped++, stopPropagation: () => stopped++ });
  assert.equal(stopped, 0, "Enter or Space on a phrase always follows it");
});

test("12-09: a tap lands: no selecting a word or system callout, the strip's full height, a clear keyboard ring, the look unchanged", () => {
  const wrap = rule(".marquee-wrap");
  assert.match(wrap, /-webkit-user-select:none;user-select:none;/, "a tap does not select a word (Chrome's definition sheet)");
  assert.match(wrap, /-webkit-touch-callout:none;/, "no callout on a long press");
  const link = rule(".marquee-link");
  assert.match(link, /height:var\(--marquee\);display:block;/, "the whole height of the strip, 38px; a button centres its words in it");
  assert.match(link, /line-height:inherit;/, "the words keep the line they had, so they sit exactly where they sat");
  assert.doesNotMatch(link, /display:(?:inline-)?flex/, "never a flex box: it would drop the space before the star");
  assert.match(link, /background:none;border:0;/);
  assert.match(link, /cursor:pointer;/);
  assert.doesNotMatch(link, /font-size|letter-spacing|text-transform|(?:^|;)\s*color:|padding/, "the words keep .marquee-item's look");
  assert.match(rule(".marquee-link:focus-visible"), /outline:2px solid #fff;outline-offset:-4px;box-shadow:inset 0 0 0 2px var\(--ink\);/);
  assert.match(css, /^html\[data-motion="off"\] \.marquee-track \{ animation-play-state:paused; \}$/m, "Animations off (the footer's switch): the strip holds still");
  assert.ok(css.indexOf('html[data-motion="off"] .marquee-track') > css.indexOf("\n.marquee-track {"), "after the rule it overrides");
  assert.doesNotMatch(css, /prefers-reduced-motion[^{]*\{[^@]*\.marquee-track/, "the device's Reduce Motion no longer stops it (Andy, 12-10)");
});
