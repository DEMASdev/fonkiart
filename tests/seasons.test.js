// The shop dressed for the season (the owner, 2026-12-09: "Also i want to add seasonal feelings.... Put aome Xmas snow
// and gifts falling / New year,St Patrick, easter, etc etc / V1 for now will be official"; and of the Admin: "Aliana
// should be able to select A or B or All"). Something light falls across the gallery's rooms for each holiday, by the
// buyer's own calendar; never over a piece's window, the cart or a payment; never for Reduce Motion. Aliana switches
// it all, or each season, in Admin -> Settings -> Seasons; with nothing saved every season is on.
// Every test here fails on the shop before: none of these files, ops, kinds or screens existed. FAKE data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { React, component, draw, read, load, settle, quiet } from "./parts/screen.js";
import { fakeDb } from "./parts/newArtDb.js";

const lib = () => load("src/lib/seasons.js");
const sky = () => load("src/lib/seasonSky.js");
const server = () => load("api/_lib/seasons.js");
const NOTE = "seasons.json";
const on = (y, m, d) => new Date(y, m - 1, d, 12);
const ymd = (n) => new Date(n * 864e5).toISOString().slice(0, 10);

// ── the calendar ────────────────────────────────────────────────────

// [season, first day, last day] in a year where nothing else overlaps them.
const WINDOWS = [
  ["christmas", [2026, 12, 1], [2026, 12, 26]],
  ["newyear", [2026, 12, 27], [2027, 1, 2]],
  ["valentines", [2027, 2, 1], [2027, 2, 14]],
  ["stpatricks", [2026, 3, 10], [2026, 3, 17]],
  ["easter", [2026, 3, 27], [2026, 4, 5]],
  ["easter", [2027, 3, 19], [2027, 3, 28]],
  ["mothers", [2026, 5, 4], [2026, 5, 10]],
  ["july4", [2026, 7, 1], [2026, 7, 4]],
  ["halloween", [2026, 10, 24], [2026, 10, 31]],
  ["thanksgiving", [2026, 11, 20], [2026, 11, 26]],
  ["thanksgiving", [2027, 11, 19], [2027, 11, 25]],
];

test("each season: on its first and last day, and not the day before or the day after", async () => {
  const { seasonFor, SEASON_KEYS } = await lib();
  const only = (key) => ({ on: true, off: SEASON_KEYS.filter((k) => k !== key) });
  const shift = ([y, m, d], by) => { const t = on(y, m, d); t.setDate(t.getDate() + by); return t; };
  for (const [key, first, last] of WINDOWS) {
    assert.equal(seasonFor(on(...first), only(key)), key, `${key}: its first day ${first}`);
    assert.equal(seasonFor(on(...last), only(key)), key, `${key}: its last day ${last}`);
    assert.equal(seasonFor(shift(first, -1), only(key)), null, `${key}: the day before ${first}`);
    assert.equal(seasonFor(shift(last, 1), only(key)), null, `${key}: the day after ${last}`);
  }
  assert.deepEqual([...new Set(WINDOWS.map(([k]) => k))], SEASON_KEYS, "control: every season is checked");
});

test("all on: the turn of each window, Christmas into the New Year, and the quiet days between", async () => {
  const { seasonFor } = await lib();
  const at = (y, m, d) => seasonFor(on(y, m, d));
  assert.equal(at(2026, 12, 9), "christmas", "tonight");
  assert.equal(at(2026, 11, 30), null);
  assert.equal(at(2026, 12, 26), "christmas");
  assert.equal(at(2026, 12, 27), "newyear");
  assert.equal(at(2027, 1, 1), "newyear", "New Year's Day: the window from the year before");
  assert.equal(at(2027, 1, 2), "newyear");
  assert.equal(at(2027, 1, 3), null);
  assert.equal(at(2026, 6, 15), null, "midsummer: nothing");
});

test("Easter Sunday by the Gregorian rule: 2026 to 2030", async () => {
  const { easterSunday } = await lib();
  assert.deepEqual([2026, 2027, 2028, 2029, 2030].map((y) => ymd(easterSunday(y))), ["2026-04-05", "2027-03-28", "2028-04-16", "2029-04-01", "2030-04-21"]);
  assert.deepEqual([2008, 2019, 2035].map((y) => ymd(easterSunday(y))), ["2008-03-23", "2019-04-21", "2035-03-25"], "the early and late years too");
});

test("Mother's Day is the second Sunday of May, Thanksgiving the fourth Thursday of November", async () => {
  const { mothersDay, thanksgiving } = await lib();
  const years = [2026, 2027, 2028, 2029, 2030, 2031, 2032];
  assert.deepEqual(years.map((y) => ymd(mothersDay(y))), ["2026-05-10", "2027-05-09", "2028-05-14", "2029-05-13", "2030-05-12", "2031-05-11", "2032-05-09"]);
  assert.deepEqual(years.map((y) => ymd(thanksgiving(y))), ["2026-11-26", "2027-11-25", "2028-11-23", "2029-11-22", "2030-11-28", "2031-11-27", "2032-11-25"]);
  for (const y of years) {
    const m = new Date(mothersDay(y) * 864e5), t = new Date(thanksgiving(y) * 864e5);
    assert.equal(m.getUTCDay(), 0, `${y}: a Sunday`);
    assert.ok(m.getUTCDate() >= 8 && m.getUTCDate() <= 14, `${y}: the second one`);
    assert.equal(t.getUTCDay(), 4, `${y}: a Thursday`);
    assert.ok(t.getUTCDate() >= 22 && t.getUTCDate() <= 28, `${y}: the fourth one`);
  }
});

test("two seasons at once (an early Easter over St Patrick's): the nearer holiday wins; with it off, the other shows", async () => {
  const { seasonFor } = await lib();
  assert.equal(seasonFor(on(2008, 3, 15)), "stpatricks", "St Patrick's in 2 days, Easter in 8");
  assert.equal(seasonFor(on(2008, 3, 15), { off: ["stpatricks"] }), "easter");
  assert.equal(seasonFor(on(2008, 3, 18)), "easter", "St Patrick's is over");
  assert.equal(seasonFor(on(2035, 3, 16)), "stpatricks");
});

// ── the switches ────────────────────────────────────────────────────

test("the switches: master Off shows nothing; a season switched Off shows nothing on its dates; nothing saved is all on", async () => {
  const { seasonFor, cleanSeasons, whatFalls } = await lib();
  const xmas = on(2026, 12, 9);
  assert.deepEqual(cleanSeasons(undefined), { on: true, off: [] });
  assert.deepEqual(cleanSeasons({ on: false, off: ["easter", "nonsense", "christmas"] }), { on: false, off: ["christmas", "easter"] });
  assert.deepEqual(cleanSeasons(["christmas"]), { on: true, off: [] });
  assert.equal(seasonFor(xmas, {}), "christmas", "nothing saved: Christmas tonight");
  assert.equal(seasonFor(xmas, { on: false }), null, "master off");
  assert.equal(seasonFor(xmas, { on: true, off: ["christmas"] }), null, "Christmas off");
  assert.equal(seasonFor(xmas, { on: true, off: ["easter"] }), "christmas", "control: another season off changes nothing");
  assert.equal(whatFalls({ page: "home", settings: { on: false }, date: xmas }), null);
  assert.equal(whatFalls({ page: "home", settings: { off: ["christmas"] }, date: xmas }), null);
  assert.equal(whatFalls({ page: "home", settings: {}, date: xmas }), "christmas", "control: all on, it falls");
  assert.equal(whatFalls({ page: "home", settings: null, date: xmas }), null, "switches unknown or unreadable: nothing, so an Off is never overruled");
});

test("Reduce Motion no longer stops it (the owner, 2026-12-10: \"bypass the reduce motion just leave it active\")", async () => {
  const { whatFalls } = await lib();
  const xmas = on(2026, 12, 9);
  assert.equal(whatFalls({ page: "home", settings: {}, date: xmas, calm: true }), "christmas");
  assert.equal(whatFalls({ page: "home", settings: {}, date: xmas, calm: true, preview: "easter" }), "easter");
  assert.equal(whatFalls({ page: "home", settings: { on: false }, date: xmas, calm: true }), null, "control: Aliana's master Off still stops it");
});

test("where it falls: the gallery's rooms only; the hidden list holds the cart, the checkout and the piece's window", async () => {
  const { whatFalls, SHOWN_ON, STAYS_HIDDEN } = await lib();
  const xmas = on(2026, 12, 9);
  assert.deepEqual(SHOWN_ON, ["home", "catalog", "artprints", "collections", "new", "about", "contact"]);
  for (const must of ["cart", "checkout", "piece-window", "cart-drawer", "invoice", "card-return", "buyer-dashboard", "collectors-room", "admin"]) assert.ok(STAYS_HIDDEN.includes(must), must);
  assert.deepEqual(SHOWN_ON.filter((p) => STAYS_HIDDEN.includes(p)), []);
  for (const page of SHOWN_ON) assert.equal(whatFalls({ page, settings: {}, date: xmas }), "christmas", page);
  for (const page of [...STAYS_HIDDEN, "specials", "privacy", "auctions", undefined]) assert.equal(whatFalls({ page, settings: {}, date: xmas, preview: "christmas" }), null, String(page));
  assert.equal(whatFalls({ page: "catalog", open: ["piece-window"], settings: {}, date: xmas }), null, "a piece's window is open");
  assert.equal(whatFalls({ page: "home", open: ["cart-drawer"], settings: {}, date: xmas, preview: "newyear" }), null, "the cart drawer is open");
  // The shop's own names: every shown page is one the menu opens, and the piece's window is found by its title's id.
  const nav = read("src/constants.js");
  for (const page of SHOWN_ON) assert.match(nav, new RegExp(`id: *"${page}"|id:"${page}"`), page);
  assert.match(read("src/components/ArtworkModal.jsx"), /<h2 id="art-window-title"/);
  assert.match(read("src/components/SeasonalLayer.jsx"), /document\.getElementById\("art-window-title"\)/);
});

test("?season= previews any season for that visit, whatever the date and the switches; nonsense is no preview", async () => {
  const { readPreview, whatFalls } = await lib();
  assert.equal(readPreview("?season=easter"), "easter");
  assert.equal(readPreview("?a=1&season=StPatricks"), "stpatricks");
  assert.equal(readPreview("?season=<script>"), null);
  assert.equal(readPreview(""), null);
  const june = on(2026, 6, 15);
  assert.equal(whatFalls({ page: "home", settings: { on: false }, date: june, preview: "valentines" }), "valentines");
  assert.equal(whatFalls({ page: "home", settings: null, date: june, preview: "halloween" }), "halloween", "no read needed");
  const app = read("src/App.jsx");
  assert.match(app, /adminLink \? "admin" : readPreview\(window\.location\.search\) \? "home" : keep\.get\("fonkiart-page"\)/, "a Preview lands on Home, not on the page last open (Admin)");
  assert.match(app, /<SeasonalLayer page=\{page\} cartOpen=\{cartOpen\} \/>/);
});

test("Admin's next dates for the moving seasons, in plain words", async () => {
  const { nextWindow, windowWords } = await lib();
  const xmas = on(2026, 12, 9);
  assert.equal(windowWords(nextWindow("easter", xmas)), "March 19 to 28, 2027");
  assert.equal(windowWords(nextWindow("mothers", xmas)), "May 3 to 9, 2027");
  assert.equal(windowWords(nextWindow("thanksgiving", xmas)), "November 19 to 25, 2027");
  assert.equal(windowWords(nextWindow("christmas", xmas)), "December 1 to 26, 2026", "the one it is in now");
  assert.equal(windowWords(nextWindow("newyear", xmas)), "December 27 to January 2, 2027");
});

// ── what falls ──────────────────────────────────────────────────────

test("how many fall: 35 on a phone, 70 on a computer; gift-type pieces at most 15%; Christmas is snow and a few gifts", async () => {
  const { particleCount, giftCount, SEASON_KEYS } = await lib();
  const { plan, GIFT_KINDS } = await sky();
  assert.deepEqual([320, 390, 767, 768, 1440].map(particleCount), [35, 35, 35, 70, 70]);
  for (const key of SEASON_KEYS) for (const total of [35, 70]) {
    const lines = plan(key, total);
    assert.equal(lines.reduce((n, l) => n + l.count, 0), total, `${key} ${total}`);
    const gifts = lines.filter((l) => GIFT_KINDS.includes(l.kind)).reduce((n, l) => n + l.count, 0);
    assert.ok(gifts <= total * 0.15, `${key} ${total}: ${gifts} gift-type`);
    assert.ok(lines.every((l) => l.count >= 0 && l.colours.length), key);
  }
  assert.deepEqual(plan("christmas", 35).map((l) => [l.kind, l.count]), [["snow", 30], ["gift", 5]]);
  assert.deepEqual(plan("christmas", 70).map((l) => [l.kind, l.count]), [["snow", 60], ["gift", 10]]);
  assert.equal(giftCount(70), 10);
  assert.deepEqual(plan("stpatricks", 70).map((l) => l.kind), ["glint", "shamrock"]);
  assert.deepEqual(plan("nonsense", 70), []);
});

// A colour is green when its hue sits between yellow-green and teal and it is not grey.
const hexes = (text) => [...text.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)].map((m) => m[1].length === 3 ? m[1].replace(/./g, "$&$&") : m[1]);
const rgbs = (text) => [...text.matchAll(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/g)].map((m) => [m[1], m[2], m[3]].map(Number));
function greenish([r, g, b]) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  if (max - min < 24) return false; // a grey
  let h = max === r ? ((g - b) / (max - min)) % 6 : max === g ? (b - r) / (max - min) + 2 : (r - g) / (max - min) + 4;
  h = (h * 60 + 360) % 360;
  return h >= 70 && h <= 170;
}
const toRgb = (h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
const greens = (text) => [...hexes(text).map(toRgb), ...rgbs(text)].filter(greenish);
const SEASON_FILES = ["src/lib/seasons.js", "src/lib/seasonSky.js", "src/components/SeasonalLayer.jsx", "src/admin/SeasonsSettings.jsx", "src/seasons.css", "api/_lib/seasons.js"];
const code = (f) => read(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'])\/\/.*$/gm, "$1");

test("no green anywhere in the seasons code (the checker is proven to catch one)", async () => {
  assert.deepEqual(greens("#2e8b57 #00ff00 #4caf50 rgba(60, 179, 113, .5) #9c6 #0d7a5f").length, 6, "positive control: planted greens are caught");
  assert.deepEqual(greens("#df88b7 #b8923f #ffffff #1c1a18 #c9b3e0 #d46a6a #c27a2c #d4a847 #f3c6dd #5b4a5c #c0392b #fff rgba(28,26,24,.3)"), [], "negative control: the shop's colours pass");
  let read_ = 0;
  for (const f of SEASON_FILES) {
    const text = code(f);
    read_ += hexes(text).length + rgbs(text).length;
    assert.deepEqual(greens(text), [], f);
    assert.doesNotMatch(text, /\b(green|lime|olive|teal|emerald|cream|sand|beige|ivory)\b/i, f);
  }
  assert.ok(read_ >= 25, `control: the colours are read (${read_})`);
});

test("the falling colours are the shop's palette only", async () => {
  const { COLOURS } = await sky();
  const allowed = ["#df88b7", "#f3c6dd", "#b8923f", "#d4a847", "#ffffff", "#1c1a18", "#c9b3e0", "#d46a6a", "#c27a2c"];
  assert.deepEqual(Object.values(COLOURS).filter((c) => !allowed.includes(c)), []);
  assert.ok(Object.values(COLOURS).includes("#df88b7") && Object.values(COLOURS).includes("#b8923f"));
  const text = code("src/lib/seasonSky.js");
  assert.deepEqual(hexes(text).map((h) => `#${h.toLowerCase()}`).filter((c) => !allowed.includes(c)), [], "no colour outside the palette");
  assert.deepEqual(rgbs(text).filter(([r, g, b]) => !(r === 28 && g === 26 && b === 24) && !(r === 255 && g === 255 && b === 255)), [], "shadows are ink, highlights white");
});

// ── the layer on the page ───────────────────────────────────────────

async function layer({ date = on(2026, 12, 9), settings = {}, calm = false, search = "", piece = false, fail = false } = {}) {
  const real = await lib();
  const asked = [];
  const seasons = {
    ...real,
    seasonFor: (d, s) => real.seasonFor(date, s),
    whatFalls: (o) => real.whatFalls({ ...o, date }),
    knownSeasons: () => null,
    loadSeasons: async () => { asked.push("seasons"); return fail ? null : real.cleanSeasons(settings); },
  };
  const was = { location: globalThis.location, matchMedia: globalThis.matchMedia, document: globalThis.document, MutationObserver: globalThis.MutationObserver };
  globalThis.location = { search };
  globalThis.matchMedia = (q) => ({ matches: calm && /reduce/.test(q), addEventListener() {}, removeEventListener() {} });
  globalThis.document = { getElementById: (id) => (piece && id === "art-window-title" ? {} : null), body: {} };
  globalThis.MutationObserver = class { observe() {} disconnect() {} };
  const restore = () => { for (const [k, v] of Object.entries(was)) { if (v === undefined) delete globalThis[k]; else globalThis[k] = v; } };
  try {
    const Layer = await component("src/components/SeasonalLayer.jsx", { react: React, "../lib/seasons": seasons });
    const s = draw(Layer, { page: "home" });
    await settle();
    return { s, asked, restore, canvas: () => s.find((n) => n.type === "canvas")[0] };
  } catch (e) { restore(); throw e; }
}

test("the layer: one fixed canvas that never takes a tap, under the top bar, hidden from screen readers", async () => {
  await quiet(async () => {
    const { s, asked, restore, canvas } = await layer();
    try {
      const c = canvas();
      assert.ok(c, "Christmas, all on: it falls");
      assert.equal(c.props["data-season"], "christmas");
      assert.equal(c.props["aria-hidden"], "true");
      assert.deepEqual(c.props.style, { position: "fixed", inset: 0, width: "100%", height: "100%", pointerEvents: "none", zIndex: 90 });
      assert.deepEqual(asked, ["seasons"], "the switches are asked once");
      s.give({ page: "cart" });
      assert.equal(canvas(), undefined, "the cart: gone");
      s.give({ page: "catalog", cartOpen: true });
      assert.equal(canvas(), undefined, "the cart drawer: gone");
      s.give({ page: "catalog", cartOpen: false });
      assert.equal(canvas()?.props["data-season"], "christmas", "back in the room: it returns");
      s.give({ page: "admin" });
      assert.equal(canvas(), undefined, "Admin: never");
      s.close();
    } finally { restore(); }
  });
});

test("the layer shows nothing: a piece's window open · master Off · Christmas Off · the switches unreadable", async () => {
  await quiet(async () => {
    for (const [why, opts] of [["a piece's window", { piece: true }], ["master Off", { settings: { on: false } }], ["Christmas Off", { settings: { off: ["christmas"] } }], ["unreadable", { fail: true }]]) {
      const { s, restore, canvas } = await layer(opts);
      try { assert.equal(canvas(), undefined, why); s.close(); } finally { restore(); }
    }
    const { s, restore, canvas } = await layer({ calm: false });
    try { assert.ok(canvas(), "control: the same layer, none of those, falls"); s.close(); } finally { restore(); }
  });
});

test("the layer out of season asks nothing and draws nothing; a preview shows its season even with everything Off", async () => {
  await quiet(async () => {
    const june = await layer({ date: on(2026, 6, 15) });
    try { assert.deepEqual(june.asked, [], "no season's dates: nothing asked of the server"); assert.equal(june.canvas(), undefined); june.s.close(); } finally { june.restore(); }
    const pre = await layer({ date: on(2026, 6, 15), settings: { on: false }, search: "?season=easter" });
    try { assert.equal(pre.canvas()?.props["data-season"], "easter"); assert.deepEqual(pre.asked, [], "a preview needs no read"); pre.s.close(); } finally { pre.restore(); }
    const calm = await layer({ calm: true });
    try { assert.equal(calm.canvas()?.props["data-season"], "christmas", "Reduce Motion no longer stops it"); calm.s.close(); } finally { calm.restore(); }
  });
});

test("light on the first paint: the drawing loads on its own, only when a season shows; the layer brings no stylesheet", () => {
  const layerCode = read("src/components/SeasonalLayer.jsx");
  assert.match(layerCode, /import\("\.\.\/lib\/seasonSky\.js"\)/);
  assert.doesNotMatch(layerCode, /^import .*seasonSky/m);
  assert.doesNotMatch(layerCode, /^import\s+"[^"]+\.css"/m);
  assert.doesNotMatch(read("src/App.jsx"), /seasonSky/);
  const drawing = read("src/lib/seasonSky.js");
  assert.match(drawing, /requestAnimationFrame\(frame\)/);
  assert.match(drawing, /document\.addEventListener\("visibilitychange", seen\)/, "it rests while the tab is hidden");
  assert.match(drawing, /Math\.min\(window\.devicePixelRatio \|\| 1, 2\)/);
});

// ── the server ──────────────────────────────────────────────────────

const db = (note) => fakeDb({}, note === undefined ? {} : { [NOTE]: typeof note === "string" ? note : JSON.stringify(note) });

test("server: nothing saved is all on; a note is read cleaned; the shop and Admin read the same switches", async () => {
  const { opSeasons, adminSeasons, SEASON_KEYS } = await server();
  assert.deepEqual(SEASON_KEYS, (await lib()).SEASON_KEYS, "the server and the shop name the same seasons");
  assert.deepEqual(await opSeasons(db()), { seasons: { on: true, off: [] } });
  assert.deepEqual(await opSeasons(db({ on: false, off: ["easter", "x"], secret: 1 })), { seasons: { on: false, off: ["easter"] } });
  assert.deepEqual(await adminSeasons(db({ off: ["halloween"] })), { seasons: { on: true, off: ["halloween"] } });
});

test("server: one switch saved at a time; a wrong ask is refused and writes nothing", async () => {
  const { adminSeasonsSet } = await server();
  const d = db();
  assert.deepEqual(await adminSeasonsSet(d, { season: "easter", on: false }), { seasons: { on: true, off: ["easter"] } });
  assert.deepEqual(JSON.parse(d.files[NOTE]), { on: true, off: ["easter"] });
  assert.deepEqual(await adminSeasonsSet(d, { season: "christmas", on: false }), { seasons: { on: true, off: ["christmas", "easter"] } });
  assert.deepEqual(await adminSeasonsSet(d, { on: false }), { seasons: { on: false, off: ["christmas", "easter"] } }, "master off keeps each season's own switch");
  assert.deepEqual(await adminSeasonsSet(d, { season: "easter", on: true }), { seasons: { on: false, off: ["christmas"] } });
  assert.deepEqual(await adminSeasonsSet(d, { on: true }), { seasons: { on: true, off: ["christmas"] } });
  const e = db();
  await assert.rejects(adminSeasonsSet(e, { season: "easter" }), /On or off/);
  await assert.rejects(adminSeasonsSet(e, { season: "easter", on: "no" }), /On or off/);
  await assert.rejects(adminSeasonsSet(e, { season: "summer", on: true }), /Which season/);
  assert.deepEqual(e.writes(), []);
});

test("server: a note that is there but can't be read is an error (the shop shows nothing), and nothing is written over it", async () => {
  const { opSeasons, adminSeasonsSet } = await server();
  const d = db({ off: ["christmas"] }); d.down = "storage is down";
  await assert.rejects(opSeasons(d));
  await assert.rejects(adminSeasonsSet(d, { season: "easter", on: false }));
  assert.deepEqual(d.writes(), []);
});

test("doors: the shop reads by GET /api/store?op=seasons (no sign-in); Admin's two kinds sit behind its sign-in; no new function", async () => {
  const { STORE_OPS, GET_OPS } = await load("api/_lib/storeOps.js");
  assert.equal(GET_OPS.has("seasons"), true);
  assert.deepEqual(await STORE_OPS.seasons(db({ off: ["easter"] }), { body: {} }), { seasons: { on: true, off: ["easter"] } });
  const admin = read("api/admin.js");
  const gate = admin.indexOf('return res.status(401).json({ error: { message: "Admin login required" } });');
  assert.ok(gate > 0, "control: the sign-in gate is found");
  for (const kind of ["seasons", "seasons-set"]) assert.ok(admin.indexOf(`body.kind === "${kind}"`) > gate, `${kind}: after the sign-in gate`);
  assert.match(admin, /body\.kind === "seasons-set"\) return res\.status\(200\)\.json\(await adminSeasonsSet\(db, body\)\)/);
  const { NOTES } = await load("api/_lib/erasePerson.js");
  assert.match(NOTES[NOTE], /^holds nobody/);
});

// ── Admin -> Settings -> Seasons ────────────────────────────────────

async function seasonsScreen({ seasons = { on: true, off: [] }, fail = null } = {}) {
  const asked = [];
  const adminAction = async (kind, payload = {}) => {
    asked.push([kind, payload]);
    if (fail === kind) throw Object.assign(new Error("no"), kind === "seasons-set" ? { signedOut: true } : {});
    if (kind === "seasons") return { seasons };
    if (kind === "seasons-set") {
      const off = payload.season ? (payload.on ? seasons.off.filter((k) => k !== payload.season) : [...seasons.off, payload.season]) : seasons.off;
      seasons = { on: payload.season ? seasons.on : payload.on, off };
      return { seasons };
    }
    throw new Error(`unexpected ${kind}`);
  };
  const real = await lib();
  const kept = [];
  const Screen = await component("src/admin/SeasonsSettings.jsx", { react: React, "../lib/adminDb": { adminAction }, "../lib/seasons": { ...real, keepSeasons: (s) => kept.push(s) } });
  const s = draw(Screen);
  await settle();
  return { s, asked, kept };
}
const switches = (s) => s.find((n) => n.props.role === "switch");
const switchOf = (s, label) => switches(s).find((b) => b.props["aria-label"] === label);

test("Admin: the master switch, and one row per season with its dates, a switch and a Preview that opens the shop in a new tab", async () => {
  const { s } = await seasonsScreen({ seasons: { on: true, off: ["halloween"] } });
  const { SEASONS } = await lib();
  assert.deepEqual(switches(s).map((b) => [b.props["aria-label"], b.props["aria-checked"], s.text(b)]), [
    ["Seasonal touches", true, "On"], ...SEASONS.map((x) => [x.name, x.key !== "halloween", x.key === "halloween" ? "Off" : "On"]),
  ]);
  const rows = s.find((n) => /^seasons-row/.test(n.props.className || ""));
  assert.equal(rows.length, 9);
  for (const [i, x] of SEASONS.entries()) {
    assert.match(s.text(rows[i]), new RegExp(`^${x.name.replace(/'/g, ".")}`), x.key);
    assert.ok(s.text(rows[i]).includes(x.when), `${x.key}: its dates in plain words`);
    const [a] = s.find((n) => n.type === "a" && n.props.href === `/?season=${x.key}`);
    assert.ok(a, `${x.key}: a Preview`);
    assert.equal(a.props.target, "_blank");
    assert.match(a.props.rel, /noopener/);
    assert.equal(s.text(a), "Preview");
  }
  assert.match(s.text(rows[4]), /Next: [A-Z][a-z]+ \d+ to .*\d{4}/, "Easter moves: its next dates");
  s.close();
});

test("Admin: a tap saves that season at once, and the shop in this tab follows; the master switch keeps each season's own", async () => {
  const { s, asked, kept } = await seasonsScreen();
  switchOf(s, "Easter").props.onClick();
  await settle();
  assert.deepEqual(asked.at(-1), ["seasons-set", { season: "easter", on: false }]);
  assert.deepEqual(kept.at(-1), { on: true, off: ["easter"] });
  assert.equal(switchOf(s, "Easter").props["aria-checked"], false);
  assert.match(s.text(), /✓ Easter is off\./);
  switchOf(s, "Seasonal touches").props.onClick();
  await settle();
  assert.deepEqual(asked.at(-1), ["seasons-set", { on: false }]);
  assert.deepEqual(kept.at(-1), { on: false, off: ["easter"] });
  assert.match(s.text(), /✓ Seasonal touches are off\. Nothing falls on the shop\./);
  assert.equal(switchOf(s, "Christmas").props["aria-checked"], true, "Christmas keeps its own switch");
  s.close();
});

test("Admin: a save that fails says why and changes nothing; a read that fails offers Try again and locks the switches", async () => {
  await quiet(async () => {
    const { s, kept } = await seasonsScreen({ fail: "seasons-set" });
    switchOf(s, "Christmas").props.onClick();
    await settle();
    assert.deepEqual(s.alerts(), ["Not saved: your Admin sign-in has ended. Sign in again in the box on the screen, then switch it again."]);
    assert.deepEqual(kept, []);
    assert.equal(switchOf(s, "Christmas").props["aria-checked"], true);
    s.close();
    const r = await seasonsScreen({ fail: "seasons" });
    assert.deepEqual(r.s.alerts(), ["The seasons couldn't be read just now, so nothing can be changed yet."]);
    assert.ok(r.s.has("Try again"));
    assert.ok(switches(r.s).every((b) => b.props.disabled), "nothing to switch until it is read");
    r.s.close();
  });
});

test("Admin: Seasons is a Settings section, with no Save All button of its own (each switch saves itself)", () => {
  const form = read("src/admin/SettingsForm.jsx");
  assert.match(form, /\["seasons", +"✨ Seasons"\]/);
  assert.match(form, /\{section === "seasons" && <SeasonsSettings \/>\}/);
  assert.match(form, /\{section !== "covers" && section !== "seasons" && section !== "vote" && section !== "ships" && section !== "igshop" && section !== "paypal" && section !== "telegram" && section !== "aireader" && <button className="btn-p"/);
});

test("Admin's look: nothing under 16px, white, the site's own colours only, no browser pop-ups", () => {
  const css = read("src/seasons.css").replace(/\/\*[\s\S]*?\*\//g, "");
  const sizes = [...css.matchAll(/font-size:(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1]));
  assert.ok(sizes.length >= 10, `control: the sizes are read (${sizes.length})`);
  assert.deepEqual(sizes.filter((n) => n < 16), []);
  const colours = [...css.matchAll(/#[0-9a-f]{3,8}\b/gi)].map((m) => m[0].toLowerCase());
  assert.ok(colours.includes("#df88b7") && colours.includes("#b8923f"), "the site's pink and gold");
  assert.deepEqual(colours.filter((c) => !["#df88b7", "#b8923f", "#8a6a20", "#1c1a18", "#5b4a5c", "#c0392b", "#fff"].includes(c)), [], "only the site's own colours (the deep gold #8a6a20 for words, 2026-12-10)");
  for (const f of SEASON_FILES) assert.doesNotMatch(code(f), /\b(alert|confirm|prompt)\(/, f);
  assert.deepEqual([...read("src/admin/SeasonsSettings.jsx").matchAll(/fontSize:\s*"?(\d+)/g)].map((m) => Number(m[1])).filter((n) => n < 16), []);
});
