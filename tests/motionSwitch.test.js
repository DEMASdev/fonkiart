// The shop's one Animations switch. The owner, 2026-12-10: "there should be a toggle turn off animations and that's it";
// and of the snow his own computer hid for its Reduce Motion setting: "bypass the reduce motion just leave it active" ·
// "many many people are going to have the same issue just leave it on". So every effect plays for every collector by
// default, whatever the device asks, and ONE switch in the footer of every page and every look turns them all off.
// What is held here:
//   - no shop file asks the device's Reduce Motion any more: every calm rule hangs on <html data-motion="off">, and the
//     code asks src/lib/motion.js (Admin is left as it is: its own two rules are named, and shown to be Admin's alone);
//   - the switch: role="switch", aria-checked, a real button (Enter and Space), its words "Animations" and On or Off at
//     16px or more, 44px tall, the keyboard's ring, plum and gold on white;
//   - off: <html data-motion="off">, kept for good (keep), and set again before the first paint on the next visit;
//   - the Home window follows it, and the snow and gifts fall only while it is on, flipped live, with no reload.
// Run against the shop before this change (d10a018) every test here fails: there is no switch, no src/lib/motion.js,
// and the device's Reduce Motion is still asked in 14 of the shop's files. FAKE data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import vm from "node:vm";
import { React, component, draw, part, read, root, settle, quiet, motion } from "./parts/screen.js";

const OFF = /html(?:\[data-look="v[23]"\])?\[data-motion="off"\]/;
const files = (dir, keep) => { const out = []; const walk = (d) => { for (const e of readdirSync(new URL(`${d}/`, root), { withFileTypes: true })) { if (e.isDirectory()) walk(`${d}/${e.name}`); else if (keep(e.name)) out.push(`${d}/${e.name}`); } }; walk(dir); return out; };
const SHOP = files("src", (n) => /\.(css|jsx?)$/.test(n)).filter((f) => !f.startsWith("src/admin/"));
const strip = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

// Where the device's Reduce Motion is still asked: [file, what it governs]. An @media block's own selectors, or a
// line of code.
function deviceAsked(name, text) {
  const found = [];
  const css = strip(text);
  for (const m of css.matchAll(/@media[^{]*prefers-reduced-motion[^{]*\{/g)) {
    let depth = 1, i = m.index + m[0].length;
    for (; i < css.length && depth; i++) depth += css[i] === "{" ? 1 : css[i] === "}" ? -1 : 0;
    const sels = [...css.slice(m.index + m[0].length, i - 1).matchAll(/([^{}]+)\{[^{}]*\}/g)].flatMap(([, s]) => s.split(",").map((x) => x.trim()));
    found.push([name, sels]);
  }
  if (/\.jsx?$/.test(name)) for (const line of css.split("\n")) if (/reduced-motion|reduce-motion/.test(line)) found.push([name, [line.trim()]]);
  return found;
}
// Admin's own two, left as they are (the owner's brief: "Admin is untouched"): the Seasons switch in Admin -> Settings
// (src/seasons.css, read only by src/admin/) and Admin's little art card (index.css, src/admin/ArtFlipper.jsx).
const ADMIN_ONLY = { ".seasons-track": "src/seasons.css", ".seasons-knob": "src/seasons.css", ".art-flip-card": "src/index.css", ".art-flip-side": "src/index.css", '.art-flip-side[data-side="1"]': "src/index.css", ".art-flip-side[data-front]": "src/index.css" };

test("the device's Reduce Motion no longer changes anything in the shop: no shop file asks it, Admin's own two aside", () => {
  assert.ok(SHOP.length > 100, `control: the shop's files are read (${SHOP.length})`);
  const left = SHOP.flatMap((f) => deviceAsked(f, read(f)));
  const shop = left.filter(([f, sels]) => !sels.every((s) => ADMIN_ONLY[s] === f));
  assert.deepEqual(shop, [], "a shop rule or line still asks the device");
  assert.deepEqual(left.map(([f]) => f).sort(), ["src/index.css", "src/seasons.css"], "only Admin's own two are left");
  // ...and they are Admin's alone: no shop page or component uses their classes.
  for (const cls of ["seasons-track", "seasons-knob", "art-flip"]) {
    const users = files("src", (n) => /\.jsx?$/.test(n)).filter((f) => read(f).includes(cls));
    assert.ok(users.length > 0 && users.every((f) => f.startsWith("src/admin/")), `${cls}: used by ${users.join(", ")}`);
  }
  assert.ok(files("src", (n) => /\.jsx?$/.test(n)).filter((f) => /import "\.\.\/seasons\.css"/.test(read(f))).every((f) => f.startsWith("src/admin/")), "seasons.css is read by Admin alone");
  assert.doesNotMatch(strip(read("index.html")), /reduced-motion/, "nor the page itself");
  // Controls: the instrument finds the device asked, in a sheet and in code, as the shop asked it before.
  assert.equal(deviceAsked("x.css", "@media (prefers-reduced-motion:reduce) { .marquee-track { animation-play-state:paused; } }").length, 1);
  assert.equal(deviceAsked("x.jsx", 'const calmNow = () => matchMedia("(prefers-reduced-motion: reduce)").matches;').length, 1);
  assert.ok(deviceAsked("src/admin/artForm.css", read("src/admin/artForm.css")).length > 0, "control: Admin's own sheet still asks it, untouched");
});

test("every effect's calm version now hangs on the switch: html[data-motion=\"off\"]", () => {
  // [sheet, what goes still] for each effect the shop held still for Reduce Motion before.
  const CALM = [
    ["src/index.css", /\.hero-rest \{ animation:none; \}/],
    ["src/index.css", /\.modal-zoom-img\.is-from-left \{ animation:none; \}/],
    ["src/index.css", /\.marquee-track \{ animation-play-state:paused; \}/],
    ["src/index.css", /\.shine-star \{ animation:none;opacity:1;transform:scale\(\.9\); \}/],
    ["src/index.css", /\.star-fall \{ display:none; \}/],
    ["src/index.css", /\.cart-joy-piece \{ animation:joyCalm 2s ease both; \}/],
    ["src/welcome.css", /\.welcome-line\.is-leaving \{ animation:none; \}/],
    ["src/shopGrid.css", /\.front-dot::before \{ transition:none; \}/],
    ["src/welcomeGift.css", /\.gift-tab \{ animation:none; \}/],
    ["src/cartBox.css", /\.cart-box \{ animation:none; \}/],
    ["src/giveaway.css", /\.giveaway-sheet \{ animation:none; \}/],
    ["src/looks/switcher.css", /\.look-icon-gem \{ transition:none; \}/],
    ["src/looks/v2.css", /:is\(\.v2-card-img, \.v2-tile-img\) \{ transition:none; \}/],
    ["src/looks/v3.css", /:is\(\.v3-frame, \.v3-card-img\) \{ transition:none; \}/],
  ];
  for (const [sheet, rule] of CALM) {
    const lines = strip(read(sheet)).split("\n").filter((l) => rule.test(l));
    assert.ok(lines.some((l) => OFF.test(l)), `${sheet}: ${rule} hangs on the switch`);
  }
  assert.ok(!strip(read("src/index.css")).split("\n").filter((l) => /\.no-such-part \{/.test(l)).some((l) => OFF.test(l)), "control: a rule nobody wrote is not found");
});

// ── the switch in the footer ───────────────────────────────────────
const footer = async () => component("src/components/Footer.jsx", { react: React, "../lib/payWays": await part("src/lib/payWays.js") });
const switchOf = (f) => f.find((n) => n.props.role === "switch")[0];
const said = (f, cls) => f.find((n) => n.props.className === cls, switchOf(f)).flatMap((n) => n.children);

test("the switch: in the footer, a real button with role=\"switch\" and aria-checked; 'Animations' and On or Off; on for everyone", async () => {
  const sw = await motion();
  sw.setMotion(true);
  const f = draw(await footer(), { settings: {} });
  try {
    const b = switchOf(f);
    assert.ok(b, "a switch in the footer");
    assert.equal(b.type, "button", "a real button: Enter and Space work, and Tab reaches it");
    assert.equal(b.props.type, "button");
    assert.equal(b.props["aria-checked"], true, "on, unless this browser turned it off");
    assert.equal(b.props.className, "motion-switch");
    assert.deepEqual([said(f, "motion-switch-name"), said(f, "motion-switch-state")], [["Animations"], ["On"]]);
    const heard = f.find((n) => n.props["aria-hidden"] !== "true" && n.children.some((c) => typeof c === "string"), b).flatMap((n) => n.children.filter((c) => typeof c === "string"));
    assert.deepEqual(heard, ["Animations"], "a screen reader hears its name, and its state from aria-checked");
    assert.doesNotMatch(read("src/components/Footer.jsx"), /onKeyDown|tabIndex/, "the button's own keys: nothing rebuilt by hand");
  } finally { f.close(); }
  // On every page and every look: the shop draws one footer, under every page's <main>, in V1, V2 and V3 alike.
  const app = read("src/App.jsx");
  assert.equal(app.match(/<Footer /g)?.length, 1);
  assert.ok(app.indexOf("<Footer ") > app.indexOf("</main>"), "after every page");
  assert.doesNotMatch(read("src/looks/v2.css") + read("src/looks/v3.css"), /\.(footer|motion-switch)[^{]*\{[^}]*display:\s*none/, "no look hides it");
});

test("a tap turns it off at once: aria-checked false, 'Off', <html data-motion=\"off\">, and back on", async () => {
  const sw = await motion();
  const set = {};
  const was = globalThis.document;
  globalThis.document = { documentElement: { setAttribute: (k, v) => { set[k] = v; } } };
  sw.setMotion(true);
  const f = draw(await footer(), { settings: {} });
  try {
    switchOf(f).props.onClick();
    assert.equal(switchOf(f).props["aria-checked"], false);
    assert.deepEqual(said(f, "motion-switch-state"), ["Off"]);
    assert.equal(set["data-motion"], "off");
    assert.equal(sw.motionOn(), false);
    switchOf(f).props.onClick();
    assert.equal(switchOf(f).props["aria-checked"], true);
    assert.deepEqual(said(f, "motion-switch-state"), ["On"]);
    assert.equal(set["data-motion"], "on");
  } finally { f.close(); sw.setMotion(true); if (was === undefined) delete globalThis.document; else globalThis.document = was; }
});

test("its look: 16px or more, 44px tall, the keyboard's ring, plum words and a gold track on white; still when animations are off", () => {
  const css = strip(read("src/index.css"));
  const rule = (sel) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, s]) => s.split(",").map((x) => x.trim()).includes(sel)).map(([, , b]) => b).join(";");
  const sw = rule(".motion-switch");
  assert.ok(Number(sw.match(/font-size:(\d+)px/)?.[1]) >= 16, "16px or more");
  assert.ok(Number(sw.match(/min-height:(\d+)px/)?.[1]) >= 44, "44px or taller");
  assert.match(rule(".motion-switch:focus-visible"), /outline:2px solid var\(--ink\)/, "the keyboard's ring");
  assert.match(rule(".motion-switch-name"), /color:var\(--muted\)/, "its name in the footer's plum");
  assert.match(rule(".motion-switch-track"), /border:1\.5px solid var\(--gold\)/, "a fine gold track");
  assert.match(rule(".motion-switch-track"), /background:#fff/, "white when off");
  assert.match(rule('.motion-switch[aria-checked="true"] .motion-switch-track'), /background:var\(--muted\)/, "plum when on");
  assert.match(rule(".motion-switch-state"), /font-weight:600/);
  assert.doesNotMatch(Object.values({ sw, n: rule(".motion-switch-name"), s: rule(".motion-switch-state") }).join(";"), /font-size:(1[0-5]|\d)px/, "no word under 16px");
  assert.match(css, /html\[data-motion="off"\] \.motion-switch-knob \{ transition:none; \}|html\[data-motion="off"\] \.motion-switch-knob[^{]*\{ transition:none; \}/, "off: even its knob does not glide");
});

// ── kept for good, and set before the first paint ──────────────────
function motionScript() {
  const html = read("index.html");
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].filter(([, code]) => /data-motion/.test(code));
  assert.equal(scripts.length, 1, "index.html sets the switch with one little inline script");
  return { html, code: scripts[0][1], at: scripts[0].index };
}
// The next visit: the page's own script, run as a browser would, on what this browser kept.
function nextVisit(box) {
  const set = {};
  vm.runInNewContext(motionScript().code, { localStorage: box, document: { documentElement: { setAttribute: (k, v) => { set[k] = v; } } } });
  return set["data-motion"];
}
const shelf = () => { const m = new Map(); return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

test("off is kept for good (keep, fonkiart-motion), and the next visit is still before its first paint: no flash of snow", async () => {
  const box = shelf();
  const was = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { value: box, configurable: true, writable: true });
  try {
    // A fresh copy of the switch and of keep for each visit, as a fresh page would have.
    const first = await part("src/lib/motion.js", { "./keep": await import(new URL("src/lib/keep.js?visit=first", root).href) });
    assert.equal(first.MOTION_KEY, "fonkiart-motion");
    assert.equal(first.motionOn(), true, "nothing kept: on");
    first.setMotion(false);
    assert.equal(box.m.get("fonkiart-motion"), "off", "kept in this browser for good (localStorage)");
    assert.equal(nextVisit(box), "off", "the next visit: off before the page is drawn");
    const again = await part("src/lib/motion.js", { "./keep": await import(new URL("src/lib/keep.js?visit=second", root).href) });
    assert.equal(again.motionOn(), false, "and the shop's code reads it the same");
    again.setMotion(true);
    assert.equal(nextVisit(box), "on", "on again, kept too");
  } finally { if (was) Object.defineProperty(globalThis, "localStorage", was); else delete globalThis.localStorage; }
  // Everyone else: on, whatever was kept or however the browser answers.
  assert.equal(nextVisit(shelf()), "on", "a first visit: on");
  const odd = shelf(); odd.m.set("fonkiart-motion", "maybe");
  assert.equal(nextVisit(odd), "on", "anything but off: on");
  assert.equal(nextVisit({ getItem() { throw new Error("the browser keeps nothing"); } }), "on", "a browser that keeps nothing: on, never a blank page");
  const { html, at } = motionScript();
  assert.ok(at < html.indexOf("<link"), "before the first stylesheet");
  assert.ok(at < html.indexOf('<script type="module"'), "before the shop's code");
  assert.doesNotMatch(motionScript().code, /matchMedia|reduced-motion/, "the device is not asked");
});

// ── what follows it, live ──────────────────────────────────────────
test("the Home window follows the switch: the shop hands Home the switch itself, and the switch follows a flip at once", async () => {
  const app = read("src/App.jsx");
  assert.match(app, /^import \{ useMotion \} from "\.\/lib\/motion";$/m);
  assert.match(app, /^ {2}const motion = useMotion\(\);$/m, "read once, at the top of the shop");
  assert.match(app, /<HomePage setPage=\{goToPage\} data=\{mergedData\} onView=\{setDeepModal\} motion=\{motion\} \/>/, "and handed to Home");
  assert.match(read("src/pages/HomePage.jsx"), /const runway = useMemo\(\(\) => heroRunway\(show, motion\), \[show, motion\]\);/, "Home's runway glides only while it is on (tests/heroShow.test.js: off hangs three still pieces)");
  // The switch, live: a screen that reads it is drawn again the moment it flips.
  const sw = await motion();
  sw.setMotion(true);
  const seen = [];
  const Probe = () => { const on = sw.useMotion(); seen.push(on); return { type: "i", props: { children: String(on) } }; };
  const p = draw(Probe);
  try {
    assert.equal(p.text(), "true");
    sw.setMotion(false);
    assert.equal(p.text(), "false", "off: at once, no reload");
    sw.setMotion(true);
    assert.equal(p.text(), "true", "on again: at once");
  } finally { p.close(); sw.setMotion(true); }
  sw.setMotion(false);
  assert.deepEqual(seen, [true, false, true], "closed, it hears nothing more");
  sw.setMotion(true);
});

// The season layer, in December, with the seasons' own rule and a fake calendar (the same stand-ins as
// tests/seasons.test.js).
async function layer({ device = false } = {}) {
  const real = await part("src/lib/seasons.js");
  const asked = [];
  const date = new Date(2026, 11, 9, 12);
  const seasons = { ...real, seasonFor: (d, s) => real.seasonFor(date, s), whatFalls: (o) => real.whatFalls({ ...o, date }), knownSeasons: () => null, loadSeasons: async () => { asked.push("seasons"); return real.cleanSeasons({}); } };
  const was = { location: globalThis.location, matchMedia: globalThis.matchMedia, document: globalThis.document, MutationObserver: globalThis.MutationObserver };
  globalThis.location = { search: "" };
  globalThis.matchMedia = (q) => ({ matches: device && /reduce/.test(q), addEventListener() {}, removeEventListener() {} });
  globalThis.document = { getElementById: () => null, body: {} };
  globalThis.MutationObserver = class { observe() {} disconnect() {} };
  const restore = () => { for (const [k, v] of Object.entries(was)) { if (v === undefined) delete globalThis[k]; else globalThis[k] = v; } };
  const Layer = await component("src/components/SeasonalLayer.jsx", { react: React, "../lib/seasons": seasons });
  return { Layer, asked, restore };
}
const canvasOf = (s) => s.find((n) => n.type === "canvas")[0];

test("the snow and the gifts: none fall with Animations off, and nothing is asked; on, they fall, the device's Reduce Motion or not; flipped live", async () => {
  await quiet(async () => {
    const sw = await motion();
    const { Layer, asked, restore } = await layer({ device: true });
    try {
      sw.setMotion(false);
      const s = draw(Layer, { page: "home" });
      await settle();
      assert.equal(canvasOf(s), undefined, "Animations off: nothing falls");
      assert.deepEqual(asked, [], "and nothing is asked of the server");
      sw.setMotion(true);
      await settle();
      assert.equal(canvasOf(s)?.props["data-season"], "christmas", "on, at once: it falls, though this device asks for Reduce Motion");
      sw.setMotion(false);
      await settle();
      assert.equal(canvasOf(s), undefined, "off again, at once: gone");
      s.close();
    } finally { sw.setMotion(true); restore(); }
    // Control: the same layer, the switch on from the start, falls.
    const c = await layer();
    try { const s = draw(c.Layer, { page: "home" }); await settle(); assert.ok(canvasOf(s), "control: on, it falls"); s.close(); } finally { c.restore(); }
  });
});

test("the code that moves asks the switch: the phone's walls, the welcome's balloons, the smooth scrolls", () => {
  for (const [file, want] of [
    ["src/components/FrontRoom.jsx", /const calm = !useMotion\(\);/],
    ["src/components/WelcomeSplash.jsx", /const calm = !useMotion\(\);/],
    ["src/components/SeasonalLayer.jsx", /const motion = useMotion\(\);/],
    ["src/pages/CatalogPage.jsx", /motionOn\(\) \? "smooth" : "auto"/],
    ["src/components/ArtworkModal.jsx", /motionOn\(\) \? "smooth" : "auto"/],
    ["src/pages/ThreadPage.jsx", /motionOn\(\) \? "smooth" : "auto"/],
  ]) {
    const code = read(file);
    assert.match(code, want, file);
    assert.match(code, /^import \{ (useMotion|motionOn) \} from "\.\.\/lib\/motion";$/m, `${file}: the one switch`);
    assert.doesNotMatch(strip(code), /matchMedia\([^)]*reduce/, `${file}: the device is not asked`);
  }
});
