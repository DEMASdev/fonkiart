// The Welcome Gift's window, dressed for the season over the shop frosted white. Andy, 2026-12-21: "also when entering
// the site and the welcome pop up comes out the background should be the site blurred white ... not a gray background ,
// and should have automatically the festive / in this case time xmas".
// src/lib/welcomeSeason.js has the rule (which season, its greeting, its pieces first), src/components/WelcomeModal.jsx
// the window and its frost, App.jsx the wiring, src/index.css the look. What is held here:
//  - the greeting: one line for each of the nine seasons, none out of season, none when Aliana switched it off or her
//    switches cannot be read; a ?season= preview shows its own; nothing is asked of the server on a day with no season;
//  - the frost: a layer of its own under the window's sheet, a light white with a blur, on a phone too; the other
//    windows keep their own white sheet;
//  - the season's falling layer over the frost and under the card; with Animations off, none;
//  - the season's own collection first in the window's three pictures, the pieces for sale still before the sold.
// Each "none" has its control beside it, so a check that cannot see is not mistaken for one that passes. FAKE data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { React, component, part, draw, read, load, settle, quiet, motion } from "./parts/screen.js";

const lib = () => load("src/lib/welcomeSeason.js");
const seasonsLib = () => load("src/lib/seasons.js");
const on = (y, m, d) => new Date(y, m - 1, d, 12);
const art = (id, category, isSold = false) => ({ id, title: `T${id}`, image: `/${id}.jpg`, category, isSold });

// ── the greeting ────────────────────────────────────────────────────

test("the greeting: one line for each of the nine seasons, in plain words, no emoji; none for no season or a word that is not one", async () => {
  const { GREETINGS, greetingFor } = await lib();
  const { SEASON_KEYS } = await seasonsLib();
  assert.equal(SEASON_KEYS.length, 9, "control: the nine seasons were read");
  assert.deepEqual(SEASON_KEYS.map(greetingFor), [
    "Merry Christmas", "Happy New Year", "Happy Valentine's Day", "Happy St Patrick's Day", "Happy Easter",
    "Happy Mother's Day", "Happy Fourth of July", "Happy Halloween", "Happy Thanksgiving",
  ]);
  assert.deepEqual(Object.keys(GREETINGS).sort(), [...SEASON_KEYS].sort(), "one for each season, no other");
  for (const words of Object.values(GREETINGS)) assert.doesNotMatch(words, /\p{Extended_Pictographic}/u, `no emoji: ${words}`);
  for (const none of [null, undefined, "", "summer", "toString", "constructor"]) assert.equal(greetingFor(none), null, String(none));
});

test("which season the window wears: today's, by Aliana's switches; none out of season (nothing asked), when switched off, or when her switches cannot be read; a preview shows its own", async () => {
  const { welcomeSeason } = await lib();
  const ask = (answer) => { const asked = []; return { asked, load: async () => { asked.push("seasons"); return answer; } }; };
  const allOn = ask({ on: true, off: [] });
  assert.equal(await welcomeSeason({ date: on(2026, 12, 21), search: "", load: allOn.load }), "christmas", "December 21: Christmas");
  assert.deepEqual(allOn.asked, ["seasons"], "her switches asked once");
  const days = [[on(2027, 1, 1), "newyear"], [on(2027, 2, 14), "valentines"], [on(2027, 3, 17), "stpatricks"], [on(2027, 3, 28), "easter"],
    [on(2027, 5, 9), "mothers"], [on(2027, 7, 4), "july4"], [on(2026, 10, 31), "halloween"], [on(2026, 11, 26), "thanksgiving"]];
  for (const [date, key] of days) assert.equal(await welcomeSeason({ date, search: "", load: ask({ on: true, off: [] }).load }), key, key);

  const june = ask({ on: true, off: [] });
  assert.equal(await welcomeSeason({ date: on(2026, 6, 15), search: "", load: june.load }), null, "June 15: no season");
  assert.deepEqual(june.asked, [], "and nothing asked of the server");
  assert.equal(await welcomeSeason({ date: on(2026, 12, 21), search: "", load: ask({ on: true, off: ["christmas"] }).load }), null, "Christmas switched off");
  assert.equal(await welcomeSeason({ date: on(2026, 12, 21), search: "", load: ask({ on: false }).load }), null, "every season switched off");
  assert.equal(await welcomeSeason({ date: on(2026, 12, 21), search: "", load: ask(null).load }), null, "her switches unreadable: an Off is never overridden");
  const pre = ask({ on: false });
  assert.equal(await welcomeSeason({ date: on(2026, 6, 15), search: "?season=easter", load: pre.load }), "easter", "Admin's Preview: its own season");
  assert.deepEqual(pre.asked, [], "a preview needs no read");
  assert.equal(await welcomeSeason({ date: on(2026, 6, 15), search: "?season=summer", load: ask({ on: true, off: [] }).load }), null, "control: a word that is no season is no preview");
});

// ── the window, drawn ───────────────────────────────────────────────

const Pic = ({ src, alt }) => ({ type: "img", props: { src, alt } });
async function welcome(props = {}) {
  const Welcome = await component("src/components/WelcomeModal.jsx", {
    "../lib/a11y": await part("src/lib/a11y.js", { react: React }),
    "../lib/store": { storeCall: async () => ({ sent: true }) },
    "../lib/cartMemory": { remember() {} }, "./Pic": { default: Pic }, "./SignInLine": { default: () => null },
  });
  return draw(Welcome, { onClose() {}, onDecline() {}, onClaimed() {}, discount: 15, artworks: [], ...props });
}
const byClass = (s, c) => s.find((n) => typeof n.props?.className === "string" && n.props.className.split(" ").includes(c));

test("the window says the season's greeting, each season its own, above the offer; out of season, none", async () => {
  const { greetingFor } = await lib();
  const { SEASON_KEYS } = await seasonsLib();
  for (const key of SEASON_KEYS) {
    const s = await welcome({ greeting: greetingFor(key) });
    const [g] = byClass(s, "welcome-greeting");
    assert.ok(g, `${key}: a greeting`);
    assert.equal(s.text().includes(greetingFor(key)), true, `${key}: "${greetingFor(key)}"`);
    const body = byClass(s, "welcome-body")[0];
    assert.equal(body.children[0], g, `${key}: the first thing in the window's words, above the offer`);
    s.close();
  }
  for (const greeting of [null, undefined, ""]) {
    const s = await welcome({ greeting });
    assert.deepEqual(byClass(s, "welcome-greeting"), [], `no season (${String(greeting)}): no greeting`);
    assert.match(s.text(), /Your Welcome Gift/, "control: the window itself is drawn");
    s.close();
  }
  const after = await welcome({ greeting: "Merry Christmas" });
  after.type(after.find((n) => n.type === "input")[0], "ana.test@example.com");
  await after.press("Get My Coupon →");
  await settle();
  assert.match(after.text(), /Check your inbox!/);
  assert.equal(byClass(after, "welcome-greeting").length, 1, "and still there once the email is sent");
  after.close();
});

test("the frost: a layer of its own under the window's sheet, hidden from screen readers, never taking a tap; the sheet still closes the window", async () => {
  const closed = [];
  const s = await welcome({ greeting: "Merry Christmas", onClose: () => closed.push("x") });
  const [frost] = byClass(s, "welcome-frost");
  assert.ok(frost, "the frost is there");
  assert.equal(frost.props["aria-hidden"], "true");
  assert.equal(frost.props.onClick, undefined, "it takes no tap");
  const [sheet] = byClass(s, "welcome-bg");
  assert.ok(sheet, "the window's own sheet");
  assert.deepEqual(sheet.props.className.split(" "), ["modal-bg", "welcome-bg"], "still a window to the rest of the shop (.modal-bg)");
  const top = s.find((n) => n.type === "#")[0].children;
  assert.deepEqual(top.map((n) => n.props.className), ["welcome-frost", "modal-bg welcome-bg"], "the frost first, the sheet with the card over it");
  sheet.props.onClick();
  assert.deepEqual(closed, ["x"], "a tap beside the card closes it, as before");
  s.close();
});

test("the season's own collection first among the window's three pictures; the pieces for sale still before the sold; out of season, the order it came in", async () => {
  const { seasonFirst, isSeasonsOwn } = await lib();
  const items = [art(1, "Florida Keys"), art(2, "Minis", true), art(3, "Christmas ornaments", true), art(4, "Sea Life"), art(5, "Christmas ornaments"), art(6, "Holiday Minis")];
  const boxes = async (artworks) => {
    const s = await welcome({ artworks });
    const out = byClass(s, "wg-item").map((n) => n.children.find((c) => c.type === "img")?.props.alt ?? "(empty)");
    s.close();
    return out;
  };
  assert.deepEqual(await boxes(items), ["T1", "T4", "T5"], "control: the order it came in, for sale first");
  assert.deepEqual(await boxes(seasonFirst(items, "christmas")), ["T5", "T6", "T1"], "Christmas: its own collections first, for sale before sold");
  assert.deepEqual(await boxes(seasonFirst(items, null)), ["T1", "T4", "T5"], "out of season: untouched");
  assert.deepEqual(await boxes(seasonFirst(items, "easter")), ["T1", "T4", "T5"], "a season with nothing of its own: untouched");
  for (const name of ["Christmas ornaments", "XMAS", "Holidays", "Noel", "Navidad 2026", "christmas"]) assert.equal(isSeasonsOwn("christmas", name), true, name);
  for (const name of ["Florida Keys", "", null, "Minis", "Seasonal"]) assert.equal(isSeasonsOwn("christmas", name), false, `control: ${String(name)}`);
  assert.equal(isSeasonsOwn("newyear", "New  Year's Eve"), true);
  assert.equal(isSeasonsOwn("valentines", "Valentine's Hearts"), true);
  assert.equal(seasonFirst(items, "christmas").length, items.length, "nothing lost");
});

// ── the falling layer and the switch ────────────────────────────────

async function layer() {
  const real = await part("src/lib/seasons.js");
  const date = new Date(2026, 11, 21, 12);
  const seasons = { ...real, seasonFor: (d, s) => real.seasonFor(date, s), whatFalls: (o) => real.whatFalls({ ...o, date }), knownSeasons: () => null, loadSeasons: async () => real.cleanSeasons({}) };
  const was = { location: globalThis.location, document: globalThis.document, MutationObserver: globalThis.MutationObserver };
  globalThis.location = { search: "" };
  globalThis.document = { getElementById: () => null, body: {} };
  globalThis.MutationObserver = class { observe() {} disconnect() {} };
  const restore = () => { for (const [k, v] of Object.entries(was)) { if (v === undefined) delete globalThis[k]; else globalThis[k] = v; } };
  const Layer = await component("src/components/SeasonalLayer.jsx", { react: React, "../lib/seasons": seasons });
  return { Layer, restore };
}

test("the season's falling layer while the window is open: the same layer as the shop's, over the frost and under the card; with Animations off, none", async () => {
  await quiet(async () => {
    const sw = await motion();
    const { Layer, restore } = await layer();
    try {
      const s = draw(Layer, { page: "home" });
      await settle();
      const [c] = s.find((n) => n.type === "canvas");
      assert.equal(c?.props["data-season"], "christmas", "control: December 21, Animations on: it falls");
      assert.equal(c.props.className, "season-sky", "the class the frost's rule lifts");
      assert.equal(c.props.style.zIndex, 90, "under every window when no welcome is open");
      sw.setMotion(false);
      await settle();
      assert.deepEqual(s.find((n) => n.type === "canvas"), [], "Animations off: no falling layer at all");
      sw.setMotion(true);
      await settle();
      assert.equal(s.find((n) => n.type === "canvas")[0]?.props["data-season"], "christmas", "on again: back");
      s.close();
    } finally { sw.setMotion(true); restore(); }
  });
});

// ── the look ────────────────────────────────────────────────────────

const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "");
const CSS = strip(read("src/index.css"));
const rule = (sel) => (CSS.match(new RegExp(`(?:^|\\n|\\})\\s*${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{([^}]*)\\}`)) || [])[1] ?? null;
const zOf = (body) => Number(/z-index:(\d+)/.exec(body || "")?.[1]);

test("the frost's look: the shop in view, blurred, under a light white, on a phone too; plain white where a browser cannot blur; the other windows keep their sheet", () => {
  const f = rule(".welcome-frost");
  assert.ok(f, ".welcome-frost is there");
  assert.match(f, /position:fixed;inset:0;/);
  const a = Number(/background:rgba\(255,255,255,([\d.]+)\)/.exec(f)?.[1]);
  assert.ok(a >= 0.55 && a <= 0.6, `a light white the shop shows through (${a})`);
  assert.match(f, /-webkit-backdrop-filter:blur\(14px\) saturate\(1\.1\);backdrop-filter:blur\(14px\) saturate\(1\.1\);/, "blurred, Safari too");
  assert.match(f, /pointer-events:none;/);
  assert.match(CSS, /@supports not \(\(backdrop-filter:blur\(1px\)\) or \(-webkit-backdrop-filter:blur\(1px\)\)\) \{ \.welcome-frost \{ background:rgba\(255,255,255,\.9\); \} \}/, "no blur: plain white, never grey");
  const sheet = rule(".modal-bg.welcome-bg");
  assert.match(sheet, /background:transparent;-webkit-backdrop-filter:none;backdrop-filter:none;/, "the window's own sheet adds no veil of its own");
  // A phone: the rule that takes the blur off the windows' sheet (for the piece window's pinned x) does not touch the frost.
  const phone = [...CSS.matchAll(/@media ?(?:\(pointer:coarse\), )?\(max-width:900px\) ?\{([\s\S]*?)\n\}/g)].map((m) => m[1]).join("\n");
  assert.match(phone, /\.modal-bg \{ backdrop-filter:none;-webkit-backdrop-filter:none; \}/, "control: the phone's rules were read");
  assert.doesNotMatch(phone, /welcome-frost/, "a phone: the same frost");
  // The other windows: their own white sheet, as before.
  assert.match(CSS, /\n\.modal-bg \{ position:fixed;inset:0;z-index:700;background:rgba\(255,255,255,\.94\);backdrop-filter:blur\(6px\);/, "control: the other windows' sheet is unchanged");
});

test("the order, bottom to top: the shop, the frost, the season's falling layer, the window's card", () => {
  const frost = zOf(rule(".welcome-frost")), sheet = zOf(rule(".modal-bg.welcome-bg"));
  const lift = Number(/html:has\(\.welcome-frost\) \.season-sky \{ z-index:(\d+) !important; \}/.exec(CSS)?.[1]);
  for (const [name, n] of [["frost", frost], ["layer", lift], ["card's sheet", sheet]]) assert.ok(Number.isFinite(n), `${name}: its z-index was read`);
  assert.ok(90 < frost, "the shop's own falling layer (90) is under the frost when no window lifts it");
  assert.ok(frost < lift && lift < sheet, `frost ${frost} < layer ${lift} < card ${sheet}`);
  const cart = zOf(rule(".cart-box-bg") ?? read("src/cartBox.css").match(/\.cart-box-bg \{([^}]*)\}/)?.[1]);
  assert.ok(sheet < cart, `still under the cart's own box (${cart})`);
});

test("the greeting's look: capitals, spaced, 16px, the shop's gold that reads (4.5:1 or more on white), between two fine bright-gold lines", () => {
  const g = rule(".welcome-body .welcome-greeting");
  assert.ok(g, "the greeting's rule");
  assert.match(g, /font-size:16px;/);
  assert.match(g, /letter-spacing:\.18em;text-transform:uppercase;color:#8a6a20;/);
  const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const lum = (hex) => { const [r, gg, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return 0.2126 * lin(r) + 0.7152 * lin(gg) + 0.0722 * lin(b); };
  const ratio = (x, y) => { const [p, q] = [lum(x), lum(y)].sort((m, n) => n - m); return (p + 0.05) / (q + 0.05); };
  assert.ok(ratio("#8a6a20", "#ffffff") >= 4.5, `the words: ${ratio("#8a6a20", "#ffffff").toFixed(2)}:1`);
  assert.ok(ratio("#b8923f", "#ffffff") < 4.5, "control: the bright gold would not read as words; the instrument can tell");
  assert.match(rule(".welcome-greeting::before, .welcome-greeting::after"), /height:1px;background:#b8923f;/, "the bright gold draws the lines");
  assert.doesNotMatch(read("src/lib/welcomeSeason.js"), /sand|cream|beige|ivory|green/i);
});

// ── the wiring ──────────────────────────────────────────────────────

test("App: the season known once, before the window opens; the window gets its greeting and its pieces in the season's order", () => {
  const app = read("src/App.jsx");
  assert.match(app, /^import \{ welcomeSeason, greetingFor, seasonFirst \} from "\.\/lib\/welcomeSeason";$/m);
  assert.match(app, /useEffect\(\(\) => \{ let on = true; welcomeSeason\(\)\.then\(\(k\) => \{ if \(on\) setWelcomeDress\(k\); \}\); return \(\) => \{ on = false; \}; \}, \[\]\);/, "once, when the shop opens");
  assert.match(app, /<WelcomeModal [^\n]*artworks=\{seasonFirst\(mergedData\.items, welcomeDress\)\} greeting=\{greetingFor\(welcomeDress\)\} /);
  assert.equal((app.match(/welcomeSeason\(\)/g) || []).length, 1, "asked in one place");
});
