// The welcome in the ticker. The owner, 2026-12-09: "In the ticker when someone logs in or is logged in and opens the
// website it should splash Person Name and Last name Welcome Back ( Stars ) ballons etc".
// src/lib/welcome.js has the rule (who, in which words, when), src/components/WelcomeSplash.jsx the line in the strip,
// src/welcome.css its look, and the seasons' engine (src/lib/seasonSky.js, celebrate) the balloons and stars.
// What is held here: the name rules (whole name, first name only, none, all lowercase); never an email, whole or in
// part; once a visit, each person; never the Admin; never during a payment or under a window, waiting for it instead;
// Animations off (the footer's switch): the line alone, whatever the device's Reduce Motion says; a tap opens their own room; ink words on the pink strip at 4.5:1 or better, 16px or
// more; the balloons pink and gold only, all gone inside the 4 seconds. Each "never" has its control beside it, so a
// test that cannot see is not mistaken for one that passes.
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { React, component, draw, read, load, settle, quiet, motion } from "./parts/screen.js";

const FAKE_OWNER = "owner@example.test"; // a stand-in for the shop's own address: the real one is never written here
const MARIA = { id: "u-1001", email: "maria.lopez@example.test", created_at: "2025-01-05T10:00:00Z", user_metadata: { name: "Maria Lopez", role: "buyer" } };
const welcome = () => load("src/lib/welcome.js");

// ── the rule ───────────────────────────────────────────────────
test("the name: as stored and trimmed; all lowercase, each word capitalised; an email typed as a name, never shown", async () => {
  const { welcomeName } = await welcome();
  assert.equal(welcomeName("Maria Lopez"), "Maria Lopez");
  assert.equal(welcomeName("  Maria   Lopez \n"), "Maria Lopez", "trimmed, inner spaces single");
  assert.equal(welcomeName("maria lopez"), "Maria Lopez", "all lowercase: each word capitalised");
  assert.equal(welcomeName("ana-maría de la cruz"), "Ana-María De La Cruz", "after a hyphen too, accents kept");
  assert.equal(welcomeName("McKenzie de Souza"), "McKenzie de Souza", "any capital in it: kept exactly as typed");
  assert.equal(welcomeName("MARIA LOPEZ"), "MARIA LOPEZ", "as stored");
  assert.equal(welcomeName("maria.lopez@example.test"), "", "an email typed as a name: never");
  assert.equal(welcomeName(""), "");
  assert.equal(welcomeName(null), "");
  assert.equal(welcomeName(undefined), "");
});

test("the words: whole name, first name only, no name; 'Welcome' for an account just made", async () => {
  const { welcomeWords } = await welcome();
  assert.equal(welcomeWords({ name: "Maria Lopez" }), "Welcome back, Maria Lopez");
  assert.equal(welcomeWords({ name: "Maria" }), "Welcome back, Maria", "no last name: the first name alone");
  assert.equal(welcomeWords({ name: "" }), "Welcome back", "no name: the welcome alone");
  assert.equal(welcomeWords({ name: "Maria Lopez", isNew: true }), "Welcome, Maria Lopez");
  assert.equal(welcomeWords({ name: "", isNew: true }), "Welcome");
});

test("who: a buyer, a collector, a Collectors Room client; never the Admin; never by the email", async () => {
  const { whoIsWelcomed, welcomeKey } = await welcome();
  const now = Date.parse("2026-12-10T12:00:00Z");
  const buyer = whoIsWelcomed({ user: MARIA, now });
  assert.deepEqual(buyer, { key: "u-u-1001", name: "Maria Lopez", go: "buyer-dashboard", isNew: false });
  const collector = whoIsWelcomed({ user: { ...MARIA, user_metadata: { name: "maria lopez", role: "collector" } }, now });
  assert.equal(collector.go, "collectors-room");
  assert.equal(collector.name, "Maria Lopez");
  const client = whoIsWelcomed({ client: { id: 77, name: "Maria", email: "maria.lopez@example.test" }, now });
  assert.deepEqual(client, { key: "c-77", name: "Maria", go: "collectors", isNew: false });
  assert.equal(whoIsWelcomed({ now }), null, "nobody signed in: nobody welcomed");
  assert.equal(whoIsWelcomed({ user: MARIA, admin: true, now }), null, "the Admin: never");
  assert.ok(whoIsWelcomed({ user: MARIA, admin: false, now }), "control: the same person, not the Admin, is welcomed");
  // Just made (30 minutes): "Welcome"; older: "Welcome back".
  assert.equal(whoIsWelcomed({ user: { ...MARIA, created_at: new Date(now - 5 * 60e3).toISOString() }, now }).isNew, true);
  assert.equal(whoIsWelcomed({ user: { ...MARIA, created_at: new Date(now - 31 * 60e3).toISOString() }, now }).isNew, false);
  // The email is never read: not in anything the rule gives, not in the key kept for the visit.
  for (const who of [buyer, collector, client, whoIsWelcomed({ user: { ...MARIA, user_metadata: {} }, now })]) {
    const all = JSON.stringify(who) + welcomeKey(who);
    assert.doesNotMatch(all, /@|maria\.lopez|example\.test/i, `no email in ${all}`);
  }
});

test("when: never on the cart, its checkout or a payment page, under the cart drawer or a window, or in a hidden tab", async () => {
  const { mayWelcome } = await welcome();
  assert.equal(mayWelcome({ page: "home" }), true, "control: the home page, nothing open");
  for (const page of ["cart", "card-return", "invoice"]) assert.equal(mayWelcome({ page }), false, page);
  assert.equal(mayWelcome({ page: "catalog", cartOpen: true }), false);
  assert.equal(mayWelcome({ page: "catalog", covered: true }), false);
  assert.equal(mayWelcome({ page: "catalog", away: true }), false);
  assert.equal(mayWelcome({ page: "catalog" }), true);
});

// ── the line in the strip ───────────────────────────────────────
// off: the footer's Animations switch turned off · device: the device asks for Reduce Motion (it no longer counts).
async function splash({ admin = false, off = false, device = false, dom = null } = {}) {
  const real = await welcome();
  const sw = await motion();
  const kept = new Map(), said = [];
  const given = {
    react: React,
    "../lib/adminAuth": { adminHasToken: () => admin, ADMIN_EMAIL: FAKE_OWNER },
    "../lib/keep": { keepTab: { get: (k) => kept.get(k) ?? null, set: (k, v) => kept.set(k, v) } },
    "../lib/a11y": { say: (w) => said.push(w) },
    "../lib/welcome": real,
  };
  const was = { matchMedia: globalThis.matchMedia, document: globalThis.document, MutationObserver: globalThis.MutationObserver };
  globalThis.matchMedia = (q) => ({ matches: device && /reduce/.test(q), addEventListener() {}, removeEventListener() {} });
  sw.setMotion(!off);
  let watcher = null;
  if (dom) {
    globalThis.document = { body: {}, get hidden() { return !!dom.hidden; }, querySelector: (sel) => (dom.open && sel.includes("#art-window-title") ? {} : null), addEventListener() {}, removeEventListener() {} };
    globalThis.MutationObserver = class { constructor(fn) { watcher = fn; } observe() {} disconnect() {} };
  }
  const restore = () => { sw.setMotion(true); for (const [k, v] of Object.entries(was)) { if (v === undefined) delete globalThis[k]; else globalThis[k] = v; } };
  const Splash = await component("src/components/WelcomeSplash.jsx", given);
  return { Splash, kept, said, real, restore, poke: () => watcher?.() };
}
const lineOf = (s) => s.find((n) => n.type === "button")[0];
const canvasOf = (s) => s.find((n) => n.type === "canvas")[0];

async function withClock(fn) {
  mock.timers.enable({ apis: ["setTimeout"] });
  try { await quiet(fn); } finally { mock.timers.reset(); }
}

test("signed in: after the page settles, the strip gives way to 'Welcome back, Maria Lopez', balloons and stars, 4 seconds, then the strip again", async () => {
  await withClock(async () => {
    const { Splash, kept, said, real, restore } = await splash();
    try {
      const s = draw(Splash, { user: MARIA, page: "home" });
      assert.equal(lineOf(s), undefined, "not at once: the page settles first");
      mock.timers.tick(real.SETTLE_MS);
      const line = lineOf(s);
      assert.ok(line, "the welcome shows");
      assert.equal(s.text(), "Welcome back, Maria Lopez");
      assert.equal(line.props.className, "welcome-line");
      assert.equal(line.props["aria-label"], "Welcome back, Maria Lopez: open My Account");
      assert.deepEqual(said, ["Welcome back, Maria Lopez"], "a screen reader hears it once");
      const c = canvasOf(s);
      assert.ok(c, "balloons and stars");
      assert.equal(c.props["aria-hidden"], "true");
      assert.deepEqual(c.props.style, { position: "fixed", inset: 0, width: "100%", height: "100%", pointerEvents: "none", zIndex: 203 }, "never takes a tap; under the cart drawer, the windows and the phone's bottom bar");
      mock.timers.tick(real.WELCOME_MS - real.LEAVE_MS - 1);
      assert.equal(lineOf(s).props.className, "welcome-line", "still showing");
      mock.timers.tick(1);
      assert.equal(lineOf(s).props.className, "welcome-line is-leaving", "its last half second: the strip comes back");
      mock.timers.tick(real.LEAVE_MS);
      assert.equal(lineOf(s), undefined, "gone after 4 seconds");
      assert.equal(canvasOf(s), undefined);
      assert.equal(kept.get("fonkiart-welcomed-u-u-1001"), "1", "kept for the visit, by the account's id");
      s.close();
    } finally { restore(); }
  });
});

test("once a visit, each person: the same person again, nothing; someone else, welcomed (the control)", async () => {
  await withClock(async () => {
    const { Splash, said, real, restore } = await splash();
    try {
      const first = draw(Splash, { user: MARIA, page: "home" });
      mock.timers.tick(real.SETTLE_MS); // (the clock steps as a browser's does: a timer set inside a timer runs on a later step)
      assert.ok(lineOf(first), "welcomed");
      mock.timers.tick(real.WELCOME_MS);
      assert.equal(lineOf(first), undefined, "and done");
      first.close();
      const again = draw(Splash, { user: { ...MARIA }, page: "catalog" });
      mock.timers.tick(real.SETTLE_MS + real.WELCOME_MS);
      assert.equal(lineOf(again), undefined, "the same visit, the same person: not again");
      assert.equal(said.length, 1);
      again.close();
      const other = draw(Splash, { user: { ...MARIA, id: "u-2002", user_metadata: { name: "Elena", role: "buyer" } }, page: "home" });
      mock.timers.tick(real.SETTLE_MS);
      assert.equal(other.text(), "Welcome back, Elena", "control: another person is welcomed");
      other.close();
    } finally { restore(); }
  });
});

test("the Admin: no welcome, signed in to Admin in this browser or with the shop's own account; control: a buyer is", async () => {
  await withClock(async () => {
    for (const [admin, user, want] of [[true, MARIA, false], [false, { ...MARIA, email: FAKE_OWNER.toUpperCase() }, false], [false, MARIA, true]]) {
      const { Splash, said, real, restore } = await splash({ admin });
      try {
        const s = draw(Splash, { user, page: "home" });
        mock.timers.tick(real.SETTLE_MS + 10);
        assert.equal(!!lineOf(s), want, `admin token ${admin}, ${user.email === MARIA.email ? "a buyer" : "the shop's account"}`);
        assert.equal(said.length, want ? 1 : 0);
        s.close();
      } finally { restore(); }
    }
  });
});

test("never an email: no name, the welcome alone; an email typed as a name, the same", async () => {
  await withClock(async () => {
    for (const user of [{ ...MARIA, user_metadata: { role: "buyer" } }, { ...MARIA, user_metadata: { name: "maria.lopez@example.test", role: "buyer" } }]) {
      const { Splash, kept, said, real, restore } = await splash();
      try {
        const s = draw(Splash, { user, page: "home" });
        mock.timers.tick(real.SETTLE_MS);
        assert.equal(s.text(), "Welcome back");
        const all = [s.text(), lineOf(s).props["aria-label"], ...said, ...kept.keys(), ...kept.values()].join(" | ");
        assert.doesNotMatch(all, /@|maria|example/i, `no email anywhere: ${all}`);
        s.close();
      } finally { restore(); }
    }
  });
});

test("an account just made: 'Welcome, Maria Lopez'", async () => {
  await withClock(async () => {
    const { Splash, real, restore } = await splash();
    try {
      const s = draw(Splash, { user: { ...MARIA, created_at: new Date(Date.now() - 4 * 60e3).toISOString() }, page: "home" });
      mock.timers.tick(real.SETTLE_MS);
      assert.equal(s.text(), "Welcome, Maria Lopez");
      s.close();
    } finally { restore(); }
  });
});

test("Animations off: the line alone for its 4 seconds, no balloons, no stars; control: on, the balloons, even where the device asks for Reduce Motion", async () => {
  await withClock(async () => {
    for (const [off, device] of [[true, false], [false, true], [false, false]]) {
      const { Splash, real, restore } = await splash({ off, device });
      try {
        const s = draw(Splash, { user: MARIA, page: "home" });
        mock.timers.tick(real.SETTLE_MS);
        assert.equal(s.text(), "Welcome back, Maria Lopez");
        assert.equal(!!canvasOf(s), !off, off ? "Animations off: no canvas at all" : device ? "on: the balloons and stars, Reduce Motion or not (Andy, 12-10)" : "control: the balloons and stars");
        mock.timers.tick(real.WELCOME_MS - 1);
        assert.ok(lineOf(s), "still there at 3.999 s");
        mock.timers.tick(1);
        assert.equal(lineOf(s), undefined, "gone at 4 s");
        s.close();
      } finally { restore(); }
    }
    const css = read("src/welcome.css").replace(/\/\*[\s\S]*?\*\//g, "");
    const offRules = [...css.matchAll(/(?:^|\})\s*(html\[data-motion="off"\][^{]*)\{([^}]*)\}/g)];
    assert.ok(offRules.some(([, sel]) => sel.includes(".welcome-line")), "control: the switch's rules are read");
    for (const [, sel, body] of offRules) assert.doesNotMatch(body, /animation:(?!none)/, `Animations off: the line does not move in (${sel.trim()})`);
    assert.doesNotMatch(css, /prefers-reduced-motion/, "the device's Reduce Motion is not asked");
  });
});

test("never during a payment or under the cart: it waits, then plays", async () => {
  await withClock(async () => {
    const { Splash, real, restore } = await splash();
    try {
      const s = draw(Splash, { user: MARIA, page: "cart" });
      mock.timers.tick(real.SETTLE_MS * 3);
      assert.equal(lineOf(s), undefined, "the cart page: no welcome");
      s.give({ page: "home", cartOpen: true });
      mock.timers.tick(real.SETTLE_MS * 3);
      assert.equal(lineOf(s), undefined, "the cart drawer open: no welcome");
      s.give({ cartOpen: false });
      mock.timers.tick(real.SETTLE_MS);
      assert.equal(s.text(), "Welcome back, Maria Lopez", "the cart closed: now");
      s.close();
    } finally { restore(); }
  });
});

test("a piece's window (or any window) opening: the welcome goes at once; cut in its first 2 seconds, it plays again after", async () => {
  await withClock(async () => {
    const dom = { open: false };
    const { Splash, kept, real, restore, poke } = await splash({ dom });
    try {
      const s = draw(Splash, { user: MARIA, page: "catalog" });
      mock.timers.tick(0);
      mock.timers.tick(real.SETTLE_MS + 500);
      assert.ok(lineOf(s), "showing");
      dom.open = true; poke();
      assert.equal(lineOf(s), undefined, "a piece's window opened: gone at once");
      assert.equal(kept.size, 0, "half a second only: not counted as seen");
      mock.timers.tick(real.SETTLE_MS * 3);
      assert.equal(lineOf(s), undefined, "never under the window");
      dom.open = false; poke();
      mock.timers.tick(real.SETTLE_MS);
      assert.ok(lineOf(s), "the window closed: it plays again");
      mock.timers.tick(real.ENOUGH_MS + 100);
      dom.open = true; poke();
      assert.equal(lineOf(s), undefined);
      dom.open = false; poke();
      mock.timers.tick(1);
      mock.timers.tick(real.SETTLE_MS);
      mock.timers.tick(real.WELCOME_MS);
      assert.equal(lineOf(s), undefined, "seen for more than 2 seconds: not again");
      assert.equal(kept.get("fonkiart-welcomed-u-u-1001"), "1");
      s.close();
    } finally { restore(); }
  });
});

test("a tap on the line: My Account for a buyer, the Collectors Room for a collector, their room for a Collectors Room client", async () => {
  await withClock(async () => {
    const cases = [
      [{ user: MARIA }, "Welcome back, Maria Lopez", "buyer-dashboard"],
      [{ user: { ...MARIA, user_metadata: { name: "Maria Lopez", role: "collector" } } }, "Welcome back, Maria Lopez", "collectors-room"],
      [{ client: { id: 77, name: "maria" } }, "Welcome back, Maria", "collectors"],
    ];
    for (const [who, words, want] of cases) {
      const { Splash, kept, real, restore } = await splash();
      try {
        const went = [];
        const s = draw(Splash, { ...who, page: "home", onOpen: (to) => went.push(to) });
        mock.timers.tick(real.SETTLE_MS);
        s.press(words);
        assert.deepEqual(went, [want]);
        assert.equal(lineOf(s), undefined, "the tap ends it");
        assert.equal(kept.size, 1, "and it counts as seen");
        s.close();
      } finally { restore(); }
    }
  });
});

test("signing out mid-welcome: it goes; nobody signed in: nothing, ever", async () => {
  await withClock(async () => {
    const { Splash, real, restore } = await splash();
    try {
      const s = draw(Splash, { user: null, page: "home" });
      mock.timers.tick(real.SETTLE_MS * 4);
      assert.equal(lineOf(s), undefined);
      s.give({ user: MARIA });
      mock.timers.tick(real.SETTLE_MS);
      assert.ok(lineOf(s), "signed in: welcomed");
      s.give({ user: null });
      assert.equal(lineOf(s), undefined, "signed out: gone");
      s.close();
      await settle();
    } finally { restore(); }
  });
});

// ── where it sits, and how it looks ─────────────────────────────
test("App: the welcome sits just before the strip, with who is signed in, and a tap opens their room", () => {
  const app = read("src/App.jsx");
  assert.match(app, /<WelcomeSplash user=\{user\} client=\{collectorsClient\} page=\{page\} cartOpen=\{cartOpen\} onOpen=\{openWelcomed\} \/>\n\s*<MarqueeStrip settings=\{data\.settings\} setPage=\{goToPage\} onCart=\{\(\) => openCart\(false\)\} \/>/);
  assert.match(app, /const openWelcomed = \(to\) => \{ if \(to === "collectors-room"\) setRoomFrom\(""\); setPage\(to\); \};/);
  assert.match(read("src/components/WelcomeSplash.jsx"), /import "\.\.\/welcome\.css";/);
});

const strip = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "");
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = (hex) => { const [r, g, b] = hex.replace("#", "").match(/../g).map((x) => parseInt(x, 16)); return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b); };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

test("the line: ink words on the strip's pink at 4.5:1 or better, 16px or more, no fill of its own; the strip paused and hidden under it", () => {
  const css = strip(read("src/welcome.css"));
  const root = strip(read("src/index.css")).match(/:root\s*\{([^}]*)\}/)[1];
  const v = (name) => root.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`))[1];
  const rule = css.match(/\.welcome-line \{([^}]*)\}/)[1];
  assert.match(rule, /color:var\(--ink\);/);
  assert.match(rule, /background:transparent;/, "no fill: the strip's own pink shows");
  assert.match(rule, /z-index:202;/, "over the strip (201), under the balloons (203)");
  const ratio = contrast(v("ink"), v("sidebar-bg"));
  assert.ok(ratio >= 4.5, `ink on the strip's pink: ${ratio.toFixed(2)}:1`);
  assert.ok(contrast("#ffffff", v("sidebar-bg")) < 4.5, "control: the instrument tells a weak pair (white on that pink) apart");
  const sizes = [...css.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1]));
  assert.ok(sizes.length >= 2, `the sizes are read (${sizes})`);
  for (const px of sizes) assert.ok(px >= 16, `${px}px`);
  assert.doesNotMatch(css, /background(?:-color)?:(?!transparent)/, "no fill anywhere in the welcome");
  assert.match(css, /\.welcome-line ~ \.marquee-wrap \.marquee-track,\s*\.welcome-line ~ \.marquee-wrap \.marquee-social \{ animation-play-state:paused;opacity:0;pointer-events:none;/);
  assert.match(css, /\.welcome-line\.is-leaving ~ \.marquee-wrap \.marquee-track,\s*\.welcome-line\.is-leaving ~ \.marquee-wrap \.marquee-social \{ opacity:1; \}/);
});

test("no green, sand, cream, beige or ivory in the welcome; control: the scan reads a planted one", () => {
  const BAD = /\b(green|lime|olive|teal|emerald|cream|sand|beige|ivory)\b/i;
  for (const f of ["src/lib/welcome.js", "src/components/WelcomeSplash.jsx", "src/welcome.css"]) {
    const code = read(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    assert.doesNotMatch(code, BAD, f);
  }
  assert.match("color:cream;", BAD, "control");
});

// ── the balloons and stars (the seasons' engine) ─────────────────
test("the balloons: pink and gold only (the stars gold), 6 on a phone and 10 on a computer, every one out of sight inside the 4 seconds", async () => {
  const sky = await load("src/lib/seasonSky.js");
  const C = sky.COLOURS;
  assert.deepEqual(sky.WELCOME_KINDS.balloon, [C.pink, C.gold]);
  assert.deepEqual(sky.WELCOME_KINDS.twinkle, [C.gold, C.brightGold]);
  for (const [W, H, n, stars] of [[390, 844, 6, 8], [1440, 900, 10, 14]]) {
    const band = { left: 0, right: W, top: 0, bottom: 38 };
    const line = { left: W / 2 - 110, right: W / 2 + 110, top: 8, bottom: 30 };
    for (let round = 0; round < 20; round++) {
      const all = sky.welcomeSky({ W, H, line, band, ms: 4000, width: W });
      const balloons = all.filter((p) => p.kind === "balloon"), twinkles = all.filter((p) => p.kind === "twinkle");
      assert.equal(balloons.length, n);
      assert.equal(twinkles.length, stars);
      for (const b of balloons) {
        assert.ok([C.pink, C.gold].includes(b.colour), b.colour);
        assert.ok(b.alpha < 1, "never opaque");
        assert.ok(b.y > H, "starts below the screen");
        const out = b.wait + (b.y - b.end) / b.rise;
        assert.ok(out <= 4 * 0.95, `out of sight by ${out.toFixed(2)} s`);
        assert.ok(b.end < 0, "out past the top");
      }
      for (const t of twinkles) {
        assert.ok([C.gold, C.brightGold].includes(t.colour), t.colour);
        const onWords = t.x >= line.left && t.x <= line.right && t.y >= band.top && t.y <= band.bottom;
        assert.equal(onWords, false, `a star beside the words, never on them (${t.x.toFixed(0)},${t.y.toFixed(0)})`);
        assert.ok(t.y >= band.top && t.y <= band.bottom + 30, "round the strip");
      }
    }
  }
  assert.equal(sky.balloonCount(767), 6);
  assert.equal(sky.balloonCount(768), 10);
});

test("the engine is one loop for both: the seasons still pause in a hidden tab and keep their sharpness cap", () => {
  const code = read("src/lib/seasonSky.js");
  assert.equal((code.match(/requestAnimationFrame\(frame\)/g) || []).length, 2, "one loop: go + each frame");
  assert.equal((code.match(/document\.addEventListener\("visibilitychange", seen\)/g) || []).length, 1, "one pause for a hidden tab, shared");
  assert.match(code, /export function celebrate\(canvas, \{ line, band, ms = 4000, width = window\.innerWidth \} = \{\}\)/);
  assert.match(code, /const show = run\(canvas, g, dpr, /, "the welcome runs on the seasons' loop");
  assert.match(code, /const sky = run\(canvas, g, dpr, /, "and so do the seasons");
});
