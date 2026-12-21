// Which collections lead the shop (the owner, 2026-12-09, asked "A: collections with pieces for sale go first
// automatically, fully sold collections move to the end. B: Aliana sets the order herself", answered: "A, push it
// live... But B if she decides to put something atop").
//  A: the shop's walls lead with every collection that has a piece for sale, and hang the fully sold ones after;
//     each group keeps the shop's own order (Admin -> Settings -> Categories, then by newest piece).
//  B: in Admin -> Settings -> Categories she can pin collections to the very top, in her order, even sold out,
//     and unpin them. The pins are one small private note on the server (no database change), read by the shop
//     with GET /api/store?op=pins; a pin naming a collection that is gone, or a note that can't be read, is
//     simply ignored: the shop hangs by A and never breaks.
// Every test here fails on the shop before (d464e8a): the walls followed the list only (The Ladies, all sold,
// first), and none of these files, kinds, ops or screens existed. FAKE data only: made-up pieces and notes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { React, component, draw, part, read, load, settle, quiet } from "./parts/screen.js";
import { fakeDb } from "./parts/newArtDb.js";

// The live shop's walls, measured 2026-12-09 22:05 on fonkiart.com (Original Art), in today's order:
// The Ladies 4 of 4 sold · Eat me not 1 of 3 sold · Minis 0 of 2 sold · Nature 1 of 1 · Fun flock 1 of 1 · Ocean life 1 of 1.
// The shop's list (Admin -> Settings -> Categories) as in tests/shopByCollection.test.js: Nature, Fun flock and
// Ocean life are not in it (they hang by their newest piece), and Ocean, Mountain and Windows have no piece yet.
const LIST = ["The Ladies", "Ocean", "Mountain", "Windows", "Eat me not", "Minis"];
const piece = (id, category, title, more = {}) => ({ id, category, title, image: `https://img.example.test/${id}.jpg`, price: 100 * id, ...more });
// Newest first, as the shop reads them (titles made up).
const SHOP = [
  piece(1, "Eat me not", "Key lime pie"),
  piece(2, "Minis", "Wild red hibiscus flower"),
  piece(3, "Minis", "Wild hibiscus flower"),
  piece(4, "Eat me not", "Lemon tart", { isNew: true }),
  piece(5, "The Ladies", "Madame PurpleRosy", { isSold: true }),
  piece(6, "Nature", "Pink palms", { isSold: true }),
  piece(7, "Eat me not", "Mango sorbet", { isSold: true }),
  piece(8, "Fun flock", "Fruity sisters", { isSold: true }),
  piece(9, "The Ladies", "Madame Rosyrose", { isSold: true }),
  piece(10, "Ocean life", "Frida the manatee", { isSold: true }),
  piece(12, "The Ladies", "Madame Mango", { isSold: true }),
  piece(13, "The Ladies", "Flamingo Party", { isSold: true }),
];
const TODAY = ["The Ladies", "Eat me not", "Minis", "Nature", "Fun flock", "Ocean life"];
// Since 2026-12-21 (the owner: "seasonal or last created collections should be 2nd 3rd etc", right after All): inside
// the for-sale group and inside the sold-out group, the season's own collection first, then the last created first.
// The shop's list grows at its end, so Minis (made after Eat me not) now leads the for-sale group.
const PURE_A = ["Minis", "Eat me not", "The Ladies", "Nature", "Fun flock", "Ocean life"];

const lib = () => load("src/lib/byCollection.js");
// The walls' names, in order, for these pieces (the names as the pieces spell them).
const order = (pieces) => [...new Set(pieces.map((p) => p.category))];

// ── A and B: the order, in ONE shared place (src/lib/byCollection.js) ──────────────

test("A, nothing pinned: the collections with a piece for sale lead, the fully sold ones follow, each in today's order", async () => {
  const { byCollection } = await lib();
  assert.deepEqual(order(byCollection(SHOP, LIST)), TODAY, "control: by itself (Past Works) the plain list order, as before");
  assert.deepEqual(order(byCollection(SHOP, LIST, SHOP, { forSaleFirst: true })), PURE_A, "the owner's expected order");
  assert.deepEqual(order(byCollection(SHOP, LIST, SHOP, { pins: [], forSaleFirst: true })), PURE_A);
  assert.equal(byCollection(SHOP, LIST, SHOP, { forSaleFirst: true }).length, SHOP.length, "the same pieces, none lost, none twice");
  // inside a collection: the order the pieces came in
  assert.deepEqual(byCollection(SHOP, LIST, SHOP, { forSaleFirst: true }).filter((p) => p.category === "Eat me not").map((p) => p.id), [1, 4, 7]);
  // a collection not in the list keeps its place by its newest piece, inside its own group
  const more = [piece(20, "Garden", "New garden"), ...SHOP, piece(21, "Old flock", "Old bird", { isSold: true })];
  assert.deepEqual(order(byCollection(more, LIST, more, { forSaleFirst: true })), ["Minis", "Eat me not", "Garden", "The Ladies", "Nature", "Fun flock", "Ocean life", "Old flock"]);
  // one in the list with a piece for sale: among those for sale, the last created first (Windows was made before both)
  const win = [piece(22, "Windows", "New window"), ...SHOP];
  assert.deepEqual(order(byCollection(win, LIST, win, { forSaleFirst: true })), ["Minis", "Eat me not", "Windows", "The Ladies", "Nature", "Fun flock", "Ocean life"]);
  // a piece kept for the Collectors Room is not for sale in the shop; a piece with no collection stays last
  const room = [piece(30, "Nature", "Private palm", { isCollectorsOnly: true }), piece(31, "", "No collection"), ...SHOP];
  assert.deepEqual(order(byCollection(room, LIST, room, { forSaleFirst: true })), [...PURE_A, ""]);
});

test("A holds in the buyer's price order: the walls keep the shop's order, the price order holds inside each", async () => {
  const { byCollection } = await lib();
  const dearFirst = [...SHOP].sort((a, b) => b.price - a.price);
  const got = byCollection(dearFirst, LIST, SHOP, { forSaleFirst: true });
  assert.deepEqual(order(got), PURE_A);
  assert.deepEqual(got.filter((p) => p.category === "The Ladies").map((p) => p.id), [13, 12, 9, 5], "dearest first, inside The Ladies");
});

test("B, one pin: it leads, even sold out; the rest hang by A", async () => {
  const { byCollection } = await lib();
  assert.deepEqual(order(byCollection(SHOP, LIST, SHOP, { pins: ["The Ladies"], forSaleFirst: true })), ["The Ladies", "Minis", "Eat me not", "Nature", "Fun flock", "Ocean life"], "a sold-out collection pinned to the top");
  assert.deepEqual(order(byCollection(SHOP, LIST, SHOP, { pins: ["Minis"], forSaleFirst: true })), ["Minis", "Eat me not", "The Ladies", "Nature", "Fun flock", "Ocean life"]);
  assert.deepEqual(order(byCollection(SHOP, LIST, SHOP, { pins: ["  ocean   LIFE "], forSaleFirst: true })), ["Ocean life", ...PURE_A.filter((c) => c !== "Ocean life")], "however the name is typed");
});

test("B, two pins: they lead in HER order, then A", async () => {
  const { byCollection } = await lib();
  assert.deepEqual(order(byCollection(SHOP, LIST, SHOP, { pins: ["Ocean life", "Minis"], forSaleFirst: true })), ["Ocean life", "Minis", "Eat me not", "The Ladies", "Nature", "Fun flock"]);
  assert.deepEqual(order(byCollection(SHOP, LIST, SHOP, { pins: ["Minis", "Ocean life"], forSaleFirst: true })), ["Minis", "Ocean life", "Eat me not", "The Ladies", "Nature", "Fun flock"]);
  assert.deepEqual(order(byCollection(SHOP, LIST, SHOP, { pins: ["Minis", "minis", "Ocean life"], forSaleFirst: true })), ["Minis", "Ocean life", "Eat me not", "The Ladies", "Nature", "Fun flock"], "a name twice counts once");
});

test("B, unpinned: back to A exactly", async () => {
  const { byCollection } = await lib();
  const pinned = order(byCollection(SHOP, LIST, SHOP, { pins: ["The Ladies"], forSaleFirst: true }));
  assert.notDeepEqual(pinned, PURE_A, "control: pinned, the order differs");
  assert.deepEqual(order(byCollection(SHOP, LIST, SHOP, { pins: [], forSaleFirst: true })), PURE_A);
});

test("a pin naming a collection that no longer exists, or one with no piece in the shop, or not a name, is ignored safely", async () => {
  const { byCollection } = await lib();
  for (const pins of [["Windows"], ["Old collection", "", null, 7, { name: "Minis" }], "Minis", null, undefined, { 0: "Minis" }]) {
    assert.deepEqual(order(byCollection(SHOP, LIST, SHOP, { pins, forSaleFirst: true })), PURE_A, JSON.stringify(pins));
  }
  assert.deepEqual(order(byCollection(SHOP, LIST, SHOP, { pins: ["Gone", "Fun flock"], forSaleFirst: true }))[0], "Fun flock", "the gone one skipped, the next one leads");
  // one that is not in the shop's list but has pieces in the shop (as Nature on the live shop) is a wall: it can lead
  assert.deepEqual(order(byCollection(SHOP, LIST, SHOP, { pins: ["Nature"], forSaleFirst: true })), ["Nature", "Minis", "Eat me not", "The Ladies", "Fun flock", "Ocean life"]);
});

test("Past Works keeps its plain order: its page asks for no lead", async () => {
  assert.match(read("src/pages/SoldPage.jsx"), /byCollection\(data\.items\.filter\(i => i\.isSold\), data\.categories, data\.items\);/);
  assert.match(read("src/pages/CatalogPage.jsx"), /byCollection\(sorted, data\.categories, data\.items, \{ pins: pins \|\| \[\], forSaleFirst: true, season \}\);/);
});

test("Admin's view of the order is the shop's own: the same rule, with each collection's pieces counted", async () => {
  const { shopOrder, byCollection } = await lib();
  const rows = shopOrder(LIST, [piece(40, "nature ", "Private palm", { isCollectorsOnly: true }), piece(41, "Room only", "Kept", { isCollectorsOnly: true }), ...SHOP], ["Ocean life", "Gone"]);
  assert.deepEqual(rows.map((r) => [r.name, r.pinned, r.forSale, r.shown]), [
    ["Ocean life", true, 0, 1], ["Minis", false, 2, 2], ["Eat me not", false, 2, 3], ["The Ladies", false, 0, 4],
    ["Nature", false, 0, 1], ["Fun flock", false, 0, 1], ["Windows", false, 0, 0], ["Mountain", false, 0, 0], ["Ocean", false, 0, 0],
  ], "the list, then every other collection with a piece in the shop (a Collectors Room piece is not in the shop)");
  assert.deepEqual(rows.filter((r) => r.shown).map((r) => r.name), order(byCollection(SHOP, LIST, SHOP, { pins: ["Ocean life"], forSaleFirst: true })), "the same order the shop hangs");
});

// ── the shop's page ────────────────────────────────────────────────

const Stub = () => null;
const Pic = (p) => ({ type: "img", props: { ...p } });
let paging = null;
const shop = async (props = {}) => {
  const Page = await component("src/pages/CatalogPage.jsx", { react: React, "../lib/a11y": await part("src/lib/a11y.js"), "../components/Pic": { default: Pic },
    "../components/Shine": { Stars: Stub }, "../components/ArtworkModal": { default: Stub }, "../components/PriceInquiryModal": { default: Stub },
    "../components/ShopButton": { default: Stub }, "../components/Pagination": { default: (p) => { paging = p; return null; } }, "../components/EmptyShelf": { default: Stub }, "../components/FrontRoom": { default: Stub } });
  return draw(Page, { data: { items: SHOP, settings: {}, categories: LIST }, cart: [], addToCart() {}, onCheckout() {}, onContact() {}, ...props });
};
const titles = (d) => d.find((n) => n.type === "h2").map((h) => d.text(h));

test("the shop: pure A while the pins are unknown or none; pinned ones lead once known; a stale pin changes nothing", async () => {
  const d = await shop();
  assert.deepEqual(titles(d), PURE_A, "pins not known yet: A, never a blank page");
  d.give({ pins: [] });
  assert.deepEqual(titles(d), PURE_A, "none pinned: A");
  d.give({ pins: ["The Ladies", "Fun flock"] });
  assert.deepEqual(titles(d), ["The Ladies", "Fun flock", "Minis", "Eat me not", "Nature", "Ocean life"]);
  d.give({ pins: ["A collection she deleted"] });
  assert.deepEqual(titles(d), PURE_A);
  d.close();
});

test("the shop: one collection chosen, a search, and the page split all still hold with the new order", async () => {
  const d = await shop({ pins: ["Ocean life"] });
  d.press("Minis");
  assert.deepEqual(titles(d), ["Minis"], "one collection chosen: its one wall");
  d.press("All");
  d.type(d.find((n) => n.type === "input")[0], "madame");
  assert.deepEqual(titles(d), ["The Ladies"]);
  d.type(d.find((n) => n.type === "input")[0], "");
  // 14 pieces, 12 a page: the wall that runs past page 1 opens page 2 with its title again
  const big = [...SHOP, piece(14, "Fun flock", "Second flock", { isSold: true }), piece(15, "Fun flock", "Third flock", { isSold: true })];
  const p = await shop({ data: { items: big, settings: {}, categories: LIST }, pins: [] });
  assert.deepEqual(titles(p), ["Minis", "Eat me not", "The Ladies", "Nature", "Fun flock"]);
  assert.equal(paging.totalPages, 2);
  paging.onChange(2);
  assert.deepEqual(titles(p), ["Fun flock", "Ocean life"], "page 2 opens with the Fun flock title again");
  d.close(); p.close();
});

test("the site asks for the pins when the shop opens (both shop pages hang by them), never on any other page", () => {
  const app = read("src/App.jsx");
  assert.match(app, /import \{ knownPins, loadPins \} from "\.\/lib\/collectionPins";/);
  assert.match(app, /const \[pins, setPins\] = useState\(knownPins\);/);
  assert.match(app, /const shopOpen = page === "catalog" \|\| page === "artprints";/);
  assert.match(app, /if \(!shopOpen\) return undefined;[\s\S]{0,80}loadPins\(\)\.then\(\(p\) => \{ if \(on\) setPins\(p\); \}\);[\s\S]{0,60}\}, \[shopOpen\]\);/);
  assert.equal(app.match(/<CatalogPage data=\{mergedData\} pins=\{pins\} /g)?.length, 2, "Original Art and Art Prints");
  assert.ok(app.indexOf("useState(knownPins)") < app.indexOf("if (!mergedData) return"), "the hook runs before the page waits for its data");
});

// ── the shop's read of the pins (src/lib/collectionPins.js) ───────────────

test("the shop's read: asked once and shared; a missing or failed read is 'none pinned' (A), and is asked again next time", async () => {
  const fresh = async () => import(`../src/lib/collectionPins.js?${Math.random()}`);
  const ok = await fresh();
  const asked = [];
  const get = async (url, how) => { asked.push([url, how.method]); return { ok: true, json: async () => ({ pins: ["Minis", 7, "", null, "Ocean life"] }) }; };
  assert.deepEqual(await ok.loadPins(get), ["Minis", "Ocean life"], "only names");
  assert.deepEqual(await ok.loadPins(get), ["Minis", "Ocean life"]);
  assert.deepEqual(asked, [["/api/store?op=pins", "GET"]], "one ask, by GET, for the whole visit");
  ok.keepPins(["The Ladies"]);
  assert.deepEqual(ok.knownPins(), ["The Ladies"], "Admin's save shows at once in the same tab");
  ok.keepPins([]);
  assert.deepEqual(await ok.loadPins(get), [], "unpinned all: none, without asking again");
  assert.equal(asked.length, 1);
  const bad = await fresh();
  let n = 0;
  await quiet(async () => {
    assert.deepEqual(await bad.loadPins(async () => { n++; return { ok: false, status: 500 }; }), []);
    assert.deepEqual(await bad.loadPins(async () => { n++; throw new Error("offline"); }), []);
    assert.deepEqual(await bad.loadPins(async () => { n++; return { ok: true, json: async () => { throw new Error("not JSON"); } }; }), []);
    assert.deepEqual(await bad.loadPins(async () => { n++; return { ok: true, json: async () => ({ pins: "Minis" }) }; }), []);
  });
  assert.equal(n, 4, "asked again after each failure");
});

// ── the server: the note, the checks, the doors ─────────────────────

const NOTE = "collection-pins.json";
const server = () => load("api/_lib/collectionPins.js");
const db = (note) => fakeDb({}, note === undefined ? {} : { [NOTE]: typeof note === "string" ? note : JSON.stringify(note) });
const noteOf = (d) => JSON.parse(d.files[NOTE]);

test("server: the public read never fails, and hands over only clean names, each once, in order", async () => {
  const { opPins } = await server();
  assert.deepEqual(await opPins(db()), { pins: [] }, "no note yet: none pinned");
  const down = db({ pins: ["Minis"] }); down.down = "storage is down";
  assert.deepEqual(await opPins(down), { pins: [] }, "unreadable: none pinned, no error on the page");
  assert.deepEqual(await opPins(db("{not json")), { pins: [] }, "a broken note: none pinned");
  assert.deepEqual(await opPins(db({ pins: "Minis" })), { pins: [] });
  assert.deepEqual(await opPins(db(["Minis"])), { pins: [] });
  const odd = db({ pins: ["Ocean life", "", "  ", 7, null, "x".repeat(201), "ocean LIFE", "Minis"], other: "kept out" });
  assert.deepEqual(await opPins(odd), { pins: ["Ocean life", "Minis"] });
  assert.deepEqual(odd.writes(), [], "reading writes nothing");
});

test("server: Admin saves the whole list in her order, a name once; [] unpins them all", async () => {
  const { adminPinsSet, adminPins } = await server();
  const d = db();
  assert.deepEqual(await adminPins(d), { pins: [] });
  assert.deepEqual(await adminPinsSet(d, { pins: ["Ocean life", "Minis"] }), { pins: ["Ocean life", "Minis"] });
  assert.deepEqual(noteOf(d), { pins: ["Ocean life", "Minis"] });
  assert.deepEqual(await adminPins(d), { pins: ["Ocean life", "Minis"] });
  assert.deepEqual(await adminPinsSet(d, { pins: ["Minis", "Ocean life", "minis"] }), { pins: ["Minis", "Ocean life"] }, "moved: her order");
  assert.deepEqual(await adminPinsSet(d, { pins: [] }), { pins: [] });
  assert.deepEqual(noteOf(d), { pins: [] });
});

test("server: refuses anything that is not a list of names, and writes nothing", async () => {
  const { adminPinsSet, NOT_A_LIST } = await server();
  const d = db({ pins: ["Minis"] });
  for (const body of [{}, { pins: "Minis" }, { pins: [7] }, { pins: [""] }, { pins: ["Minis", null] }, { pins: ["x".repeat(201)] }, { pins: Array.from({ length: 51 }, (_, i) => `C${i}`) }]) {
    await assert.rejects(adminPinsSet(d, body), (e) => e.status === 400 && e.message === NOT_A_LIST, JSON.stringify(body).slice(0, 60));
  }
  assert.deepEqual(d.writes(), [], "not one write");
  assert.deepEqual(noteOf(d), { pins: ["Minis"] });
});

test("server: Admin's read of a note that is there but unreadable is an error, never 'none pinned'", async () => {
  const { adminPins } = await server();
  const d = db({ pins: ["Minis"] }); d.down = "storage is down";
  await assert.rejects(adminPins(d), /can't read/);
  await assert.rejects(adminPins(db("{not json")), /isn't readable/);
});

test("doors: the shop reads the pins by GET /api/store?op=pins (no sign-in); Admin's two kinds sit behind its sign-in", async () => {
  const { STORE_OPS, GET_OPS } = await load("api/_lib/storeOps.js");
  assert.equal(GET_OPS.has("pins"), true);
  assert.deepEqual(await STORE_OPS.pins(db({ pins: ["Minis"] }), { body: {} }), { pins: ["Minis"] });
  const admin = read("api/admin.js");
  const gate = admin.indexOf('return res.status(401).json({ error: { message: "Admin login required" } });');
  assert.ok(gate > 0, "control: the sign-in gate is found");
  for (const kind of ["pins", "pins-set"]) assert.ok(admin.indexOf(`body.kind === "${kind}"`) > gate, `${kind}: after the sign-in gate`);
  assert.match(admin, /body\.kind === "pins-set"\) return res\.status\(200\)\.json\(await adminPinsSet\(db, body\)\)/);
  const { NOTES } = await load("api/_lib/erasePerson.js");
  assert.match(NOTES[NOTE], /^holds nobody/, "the privacy erase knows the note, and that it holds no person");
  // no new function: Vercel's Hobby plan allows 12, and this rides on api/store.js and api/admin.js
  assert.equal(read("api/_lib/collectionPins.js").includes("export default"), false);
});

// ── Admin -> Settings -> Categories -> The Shop's Order ─────────────

async function pinsScreen({ pins = [], fail = null, categories = LIST } = {}) {
  const asked = [];
  let stored = [...pins];
  const adminAction = async (kind, payload = {}) => {
    asked.push([kind, structuredClone(payload)]);
    if (fail === kind) throw Object.assign(new Error("no"), fail === "pins-set" ? { signedOut: true } : {});
    if (kind === "pins") return { pins: stored };
    if (kind === "pins-set") { stored = [...payload.pins]; return { pins: stored }; }
    throw new Error(`unexpected ${kind}`);
  };
  const kept = [];
  const Screen = await component("src/admin/CollectionPins.jsx", {
    react: React, "lucide-react": { ArrowUp: Stub, ArrowDown: Stub }, "../lib/adminDb": { adminAction },
    "../lib/collectionPins": { keepPins: (p) => kept.push(p) }, "../lib/seasons": { seasonFor: () => null },
  });
  const s = draw(Screen, { data: { items: SHOP, categories } });
  await settle();
  return { s, asked, kept };
}
const rows = (s) => s.find((n) => /^pins-row/.test(n.props.className || "")).map((r) => s.text(r));
const names = (s) => s.find((n) => n.props.className === "pins-name").map((n) => s.text(n));
const pinnedNames = (s) => s.find((n) => /pins-row is-pinned/.test(n.props.className || "")).map((r) => s.text(s.find((n) => n.props.className === "pins-name", r)[0]));
const byLabel = (s, label) => { const [b] = s.find((n) => n.type === "button" && n.props["aria-label"] === label); assert.ok(b, `a button "${label}"`); return b; };
const tap = async (s, label) => { byLabel(s, label).props.onClick(); await settle(); };

test("Admin: the collections in the shop's order, each with what it has for sale, and Pin to top", async () => {
  const { s } = await pinsScreen();
  assert.deepEqual(rows(s), [
    "1 Minis 2 pieces for sale Pin to top", "2 Eat me not 2 pieces for sale Pin to top", "3 The Ladies Sold out Pin to top",
    "4 Nature Sold out Pin to top", "5 Fun flock Sold out Pin to top", "6 Ocean life Sold out Pin to top",
    "– Windows No art yet: hidden from the shop until its first piece Pin to top", "– Mountain No art yet: hidden from the shop until its first piece Pin to top", "– Ocean No art yet: hidden from the shop until its first piece Pin to top",
  ]);
  assert.deepEqual(s.find((n) => n.type === "button").map((b) => [b.props["aria-label"], !!b.props.disabled]).slice(0, 2), [["Pin Minis to the top", false], ["Pin Eat me not to the top", false]]);
  assert.match(s.text(), /On its own, the shop shows the collections with pieces for sale first and the sold-out ones last; among them, the season's own collection leads, then the newest\. A collection with no art yet stays out of the shop/);
  s.close();
});

test("Admin: Pin to top saves at once, the collection leads, and the shop in this tab hangs by it", async () => {
  const { s, asked, kept } = await pinsScreen();
  await tap(s, "Pin The Ladies to the top");
  assert.deepEqual(asked.at(-1), ["pins-set", { pins: ["The Ladies"] }]);
  assert.deepEqual(kept.at(-1), ["The Ladies"]);
  assert.equal(rows(s)[0], "1 The Ladies Pinned to the top Sold out Unpin ✓ Saved. The Ladies is pinned to the very top of the shop.");
  assert.deepEqual(names(s), ["The Ladies", "Minis", "Eat me not", "Nature", "Fun flock", "Ocean life", "Windows", "Mountain", "Ocean"]);
  assert.equal(byLabel(s, "Move The Ladies up").props.disabled, true, "already first");
  assert.equal(byLabel(s, "Move The Ladies down").props.disabled, true, "the only one pinned");
  // a second pin goes to the very top too, then the arrows set her order
  await tap(s, "Pin Ocean life to the top");
  assert.deepEqual(asked.at(-1), ["pins-set", { pins: ["Ocean life", "The Ladies"] }]);
  assert.deepEqual(pinnedNames(s), ["Ocean life", "The Ladies"]);
  assert.deepEqual(names(s).slice(0, 3), ["Ocean life", "The Ladies", "Minis"]);
  await tap(s, "Move The Ladies up");
  assert.deepEqual(asked.at(-1), ["pins-set", { pins: ["The Ladies", "Ocean life"] }]);
  assert.deepEqual(kept.at(-1), ["The Ladies", "Ocean life"]);
  assert.match(s.text(), /✓ Saved\. The Ladies moved up\./);
  assert.deepEqual(pinnedNames(s), ["The Ladies", "Ocean life"]);
  assert.equal(byLabel(s, "Move The Ladies up").props.disabled, true, "first: no way up");
  assert.equal(byLabel(s, "Move Ocean life down").props.disabled, true, "last pinned: no way down");
  assert.equal(byLabel(s, "Move The Ladies down").props.disabled, false);
  await tap(s, "Move The Ladies down");
  assert.deepEqual(asked.at(-1), ["pins-set", { pins: ["Ocean life", "The Ladies"] }]);
  s.close();
});

test("Admin: Unpin gives the collection back its own place; the last unpin is pure A again", async () => {
  const { s, asked, kept } = await pinsScreen({ pins: ["Ocean life", "Minis"] });
  assert.deepEqual(pinnedNames(s), ["Ocean life", "Minis"]);
  assert.deepEqual(names(s), ["Ocean life", "Minis", "Eat me not", "The Ladies", "Nature", "Fun flock", "Windows", "Mountain", "Ocean"]);
  assert.match(rows(s)[0], /^1 Ocean life Pinned to the top Sold out Unpin$/, "pinned, even sold out");
  await tap(s, "Unpin Ocean life");
  assert.deepEqual(asked.at(-1), ["pins-set", { pins: ["Minis"] }]);
  assert.match(s.text(), /✓ Saved\. Ocean life is unpinned and takes its own place again\./);
  await tap(s, "Unpin Minis");
  assert.deepEqual(asked.at(-1), ["pins-set", { pins: [] }]);
  assert.deepEqual(kept.at(-1), []);
  assert.deepEqual(names(s), [...PURE_A, "Windows", "Mountain", "Ocean"]); // none in the shop yet: the last created first too
  assert.equal(s.find((n) => n.props.className === "pins-tag").length, 0, "nothing pinned");
  s.close();
});

test("Admin: a stored pin for a collection that is gone is not shown, and the next save drops it", async () => {
  const { s, asked } = await pinsScreen({ pins: ["Gone collection", "Minis"] });
  assert.deepEqual(s.find((n) => n.props.className === "pins-tag").length, 1);
  assert.doesNotMatch(s.text(), /Gone collection/);
  await tap(s, "Pin Nature to the top");
  assert.deepEqual(asked.at(-1), ["pins-set", { pins: ["Nature", "Minis"] }]);
  s.close();
});

test("Admin: a save that fails says why and changes nothing; a read that fails offers Try again, nothing to tap until read", async () => {
  await quiet(async () => {
    const { s, kept } = await pinsScreen({ fail: "pins-set" });
    await tap(s, "Pin Minis to the top");
    assert.deepEqual(s.alerts(), ["Not saved: your Admin sign-in has ended. Sign in again in the box on the screen, then try again."]);
    assert.deepEqual(kept, []);
    assert.equal(s.find((n) => n.props.className === "pins-tag").length, 0, "nothing pinned on the screen");
    s.close();
    const r = await pinsScreen({ fail: "pins" });
    assert.deepEqual(r.s.alerts(), ["The shop's order couldn't be read just now, so nothing can be changed yet."]);
    assert.ok(r.s.find((n) => n.type === "button" && /^Pin /.test(n.props["aria-label"] || "")).every((b) => b.props.disabled), "nothing to pin until it is read");
    assert.equal(r.s.has("Try again"), true);
    r.s.close();
  });
});

test("Admin: it sits in Settings -> Categories, under the categories' own Save button, and saves itself", () => {
  const form = read("src/admin/SettingsForm.jsx");
  assert.match(form, /import CollectionPins from "\.\/CollectionPins";/);
  assert.match(form, /Save All Settings<\/button>\}\n.*\n\s*\{section === "cats" && <CollectionPins data=\{data\} \/>\}/);
});

test("the look: nothing under 16px, only the site's own colours, real buttons of 44px, no native dialogs", () => {
  const css = read("src/pins.css").replace(/\/\*[\s\S]*?\*\//g, "");
  const sizes = [...css.matchAll(/font-size:(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1]));
  assert.ok(sizes.length >= 8, `control: the sizes are read (${sizes.length})`);
  assert.deepEqual(sizes.filter((n) => n < 16), []);
  const colours = [...css.matchAll(/#[0-9a-f]{3,8}\b/gi)].map((m) => m[0].toLowerCase());
  assert.ok(colours.includes("#df88b7") && colours.includes("#b8923f"), "the site's pink and gold");
  assert.deepEqual(colours.filter((c) => !["#df88b7", "#b8923f", "#8a6a20", "#1c1a18", "#5b4a5c", "#c0392b", "#fff"].includes(c)), [], "only the site's own colours (the deep gold #8a6a20 for words, 2026-12-10)");
  const jsx = read("src/admin/CollectionPins.jsx");
  assert.doesNotMatch(css + jsx, /cream|sand|beige|ivory|green|\balert\(|\bconfirm\(|\bprompt\(/i);
  assert.match(css, /\.pins-arrow \{[^}]*width:44px;height:44px/);
  assert.match(css, /\.pins-btn \{[^}]*min-height:44px/);
  assert.match(css, /\.pins-unpin \{[^}]*min-height:44px/);
});

// ── 2026-12-21, the owner: "if a collection doesn't have art , turn it off plz" and "seasonal or last created
// collections should be 2nd 3rd etc" (right after All). FAKE data only. ─────────────────────────────

const XMAS = ["Christmas ornaments", ...LIST]; // the season's collection, made FIRST (the oldest in her list)
const STAR = piece(50, "Christmas ornaments", "Gold star");

test("an empty collection is off: no tab and no card until its first piece; a Collectors Room piece does not count", async () => {
  const { shopCollections } = await lib();
  assert.ok(["Ocean", "Mountain", "Windows"].every((c) => LIST.includes(c)), "control: she listed them");
  assert.deepEqual(shopCollections(LIST, SHOP), ["Minis", "Eat me not", "The Ladies"], "Ocean, Mountain and Windows have no art: off");
  assert.deepEqual(shopCollections(LIST, [piece(22, "Windows", "New window"), ...SHOP]), ["Minis", "Eat me not", "Windows", "The Ladies"], "its first piece turns it on, in its own place");
  assert.deepEqual(shopCollections(LIST, [piece(23, "Ocean", "Kept", { isCollectorsOnly: true }), ...SHOP]), ["Minis", "Eat me not", "The Ladies"], "a piece kept for the Collectors Room: still off in the shop");
  assert.deepEqual(shopCollections(LIST, [piece(24, "Mountain", "Snow peak", { isSold: true }), ...SHOP]), ["Minis", "Eat me not", "Mountain", "The Ladies"], "a sold piece is art a buyer can see: on, with the sold-out ones (made after The Ladies, so first of them)");
  assert.deepEqual(shopCollections(["EAT ME NOT", "Minis"], [piece(1, " eat me not ", "x"), piece(2, "minis", "y")]), ["Minis", "EAT ME NOT"], "names spelled as in her list");
  assert.deepEqual(shopCollections([], SHOP), [], "no list: no tabs, never a crash");
});

test("in season, its collection leads its group; then the last created; pins still lead; Past Works keeps its plain order", async () => {
  const { shopCollections, byCollection, inSeason } = await lib();
  const items = [STAR, ...SHOP];
  assert.deepEqual(shopCollections(XMAS, items), ["Minis", "Eat me not", "Christmas ornaments", "The Ladies"], "control, no season: the oldest for sale comes last of them");
  assert.deepEqual(shopCollections(XMAS, items, { season: "valentines" }), ["Minis", "Eat me not", "Christmas ornaments", "The Ladies"], "another season changes nothing");
  assert.deepEqual(shopCollections(XMAS, items, { season: "christmas" }), ["Christmas ornaments", "Minis", "Eat me not", "The Ladies"], "Christmas: 2nd, right after All");
  const soldStar = [{ ...STAR, isSold: true }, ...SHOP];
  assert.deepEqual(shopCollections(XMAS, soldStar, { season: "christmas" }), ["Minis", "Eat me not", "Christmas ornaments", "The Ladies"], "sold out in season: first of the sold-out ones, never ahead of art for sale");
  assert.deepEqual(shopCollections(XMAS, soldStar), ["Minis", "Eat me not", "The Ladies", "Christmas ornaments"], "control: out of season it is the oldest sold-out one");
  assert.deepEqual(shopCollections(XMAS, items, { season: "christmas", pins: ["The Ladies"] }), ["The Ladies", "Christmas ornaments", "Minis", "Eat me not"], "her pin still comes first");
  assert.deepEqual(order(byCollection(items, XMAS, items, { forSaleFirst: true, season: "christmas" })).slice(0, 3), ["Christmas ornaments", "Minis", "Eat me not"], "the walls hang in the same order as the tabs");
  assert.deepEqual(order(byCollection(items, XMAS)), ["Christmas ornaments", "The Ladies", "Eat me not", "Minis", "Nature", "Fun flock", "Ocean life"], "Past Works (no lead asked): her list's plain order, as before");
  for (const [name, season, yes] of [["Xmas minis", "christmas", true], ["Holiday gifts", "christmas", true], ["Mountain", "christmas", false], ["Christmas ornaments", null, false], ["Valentine hearts", "valentines", true], ["Christmas ornaments", "nope", false]]) {
    assert.equal(inSeason(name, season), yes, `${name} in ${season}`);
  }
});

test("the shop and the Collections page show the same list: no empty collection, the season's 2nd after All", async () => {
  const d = await shop({ data: { items: [STAR, ...SHOP], settings: {}, categories: XMAS }, pins: [], season: "christmas" });
  const tabs = d.find((n) => n.type === "button" && /cat-tab/.test(n.props.className || "")).map((n) => d.text(n));
  assert.deepEqual(tabs, ["All", "Christmas ornaments", "Minis", "Eat me not", "The Ladies"]);
  assert.deepEqual(titles(d).slice(0, 3), ["Christmas ornaments", "Minis", "Eat me not"], "the walls follow the tabs");
  d.close();
  const Page = await component("src/pages/CollectionsPage.jsx", {
    react: React, "../components/Pic": { default: Pic }, "../components/EmptyShelf": { default: Stub },
    "../lib/collectionCovers": { coverFor: () => ({ src: "" }), knownCovers: () => ({}), loadCovers: async () => ({}) },
    "../lib/byCollection": await part("src/lib/byCollection.js"),
  });
  const c = draw(Page, { data: { items: [STAR, ...SHOP], categories: XMAS }, pins: [], season: "christmas", goToCategory() {}, setPage() {} });
  await settle();
  const cards = c.find((n) => n.props.className === "card").map((n) => c.text(n));
  assert.equal(cards.length, 4, `four cards, none for Ocean, Mountain or Windows (${cards.join(" | ")})`);
  assert.match(cards[0], /Christmas ornaments/);
  assert.ok(!cards.some((t) => /Ocean$|Mountain|Windows/.test(t)), "no card for an empty collection");
  c.close();
});
