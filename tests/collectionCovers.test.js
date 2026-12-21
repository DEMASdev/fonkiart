// A cover photo for each collection (Andy, 2026-12-09: "Please add an option for admin to be able to choose a cover
// foto for each category . Like this photo of many key lime pies instead of random or the last picture").
// Admin -> Settings -> Collection Covers: "Choose cover" offers every photo of every piece in the collection, sold
// ones too; a tap saves it on the server (a private note, no database change); "Back to automatic" takes it back.
// The Collections page shows the chosen photo, else, exactly as before, the collection's newest piece.
// Every test here fails on the shop before (5b693f6): none of these files, kinds, ops or screens existed, and the
// Collections page always showed the newest piece. FAKE data only: made-up pieces, photos and notes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { React, component, draw, part, read, load, settle, quiet } from "./parts/screen.js";
import { fakeDb } from "./parts/newArtDb.js";

const PIES = "https://example.test/eat-me-not/six-key-lime-pies.jpg";
const PIE_1 = "https://example.test/eat-me-not/key-lime-pie-front.jpg";
const DONUT = "https://example.test/eat-me-not/donut.jpg";
const SEA = "https://example.test/ocean/tide.jpg";
// Newest first, as the shop reads them. The Key Lime pie is SOLD, and its six-pies photo is its second.
const ITEMS = [
  { id: 3, title: "Donut", category: "EAT ME NOT", image: DONUT, images: [DONUT] },
  { id: 2, title: "Key Lime pie", category: "EAT ME NOT", image: PIE_1, images: [PIE_1, PIES], isSold: true },
  { id: 1, title: "Tide", category: "Ocean", image: SEA, images: [SEA] },
  { id: 4, title: "No photo yet", category: "Ocean", image: "", images: [] },
];
const NOTE = "collection-covers.json";
const lib = () => load("src/lib/collectionCovers.js");
const server = () => load("api/_lib/collectionCovers.js");
const db = (covers) => fakeDb({ Artworks: structuredClone(ITEMS) }, covers ? { [NOTE]: JSON.stringify(covers) } : {});
const noteOf = (d) => JSON.parse(d.files[NOTE]);

// ── the rule: which picture a collection shows ──────────────────────

test("automatic is exactly what the Collections page always showed: the newest piece with a picture", async () => {
  const { coverFor } = await lib();
  const before = (cat) => ITEMS.find((i) => i.category === cat && i.image);
  for (const cat of ["EAT ME NOT", "Ocean"]) {
    assert.deepEqual(coverFor(ITEMS, cat, {}), { src: before(cat).image, item: before(cat), chosen: false }, cat);
    assert.deepEqual(coverFor(ITEMS, cat), coverFor(ITEMS, cat, {}), `${cat}: no covers given`);
  }
  assert.equal(coverFor(ITEMS, "Minis", {}), null, "a collection with no pictures: none");
});

test("a chosen photo is the cover, even a sold piece's second photo; one that left the collection is not", async () => {
  const { coverFor } = await lib();
  assert.deepEqual(coverFor(ITEMS, "EAT ME NOT", { "EAT ME NOT": PIES }), { src: PIES, item: ITEMS[1], chosen: true });
  assert.equal(coverFor(ITEMS, "Ocean", { "EAT ME NOT": PIES }).src, SEA, "another collection's choice changes nothing here");
  assert.equal(coverFor(ITEMS, "Ocean", { Ocean: PIES }).src, SEA, "a photo of ANOTHER collection: automatic, never a stray picture");
  const moved = ITEMS.map((i) => (i.id === 2 ? { ...i, category: "Ocean" } : i));
  assert.deepEqual(coverFor(moved, "EAT ME NOT", { "EAT ME NOT": PIES }), { src: DONUT, item: moved[0], chosen: false }, "the piece moved: back to automatic by itself");
});

test("the picker's photos: every photo of every piece in the collection, sold included, each once, in order", async () => {
  const { collectionPhotos } = await lib();
  const got = collectionPhotos([...ITEMS, { id: 5, title: "Twin", category: "EAT ME NOT", image: DONUT, images: [DONUT] }], "EAT ME NOT");
  assert.deepEqual(got.map((p) => [p.src, p.item.title, p.n, p.of]), [[DONUT, "Donut", 1, 1], [PIE_1, "Key Lime pie", 1, 2], [PIES, "Key Lime pie", 2, 2]]);
  assert.deepEqual(collectionPhotos(ITEMS, "Ocean").map((p) => p.src), [SEA], "a piece with no photo adds nothing");
  assert.deepEqual(collectionPhotos([{ title: "Old", category: "X", image: "old.jpg" }], "X").map((p) => p.src), ["old.jpg"], "an older piece with only its one picture");
});

test("the shop's read: asked once and shared; a failed read is 'all automatic', and is asked again next time", async () => {
  const fresh = async () => import(`../src/lib/collectionCovers.js?${Math.random()}`);
  const ok = await fresh();
  const asked = [];
  const get = async (url, how) => { asked.push([url, how.method]); return { ok: true, json: async () => ({ covers: { "EAT ME NOT": PIES } }) }; };
  assert.deepEqual(await ok.loadCovers(get), { "EAT ME NOT": PIES });
  assert.deepEqual(await ok.loadCovers(get), { "EAT ME NOT": PIES });
  assert.deepEqual(asked, [["/api/store?op=covers", "GET"]], "one ask, by GET, for the whole visit");
  ok.keepCovers({ Ocean: SEA });
  assert.deepEqual(ok.knownCovers(), { Ocean: SEA }, "Admin's save shows at once in the same tab");
  const bad = await fresh();
  let n = 0;
  await quiet(async () => {
    assert.deepEqual(await bad.loadCovers(async () => { n++; return { ok: false, status: 500 }; }), {});
    assert.deepEqual(await bad.loadCovers(async () => { n++; throw new Error("offline"); }), {});
  });
  assert.equal(n, 2, "asked again after a failure");
  assert.equal(bad.knownCovers(), null);
});

// ── the server: the note, the checks, the doors ─────────────────────

test("server: the public read never fails, and hands over only clean collection -> photo pairs", async () => {
  const { opCovers } = await server();
  assert.deepEqual(await opCovers(db()), { covers: {} }, "no note yet: all automatic");
  const down = db({ "EAT ME NOT": PIES }); down.down = "storage is down";
  assert.deepEqual(await opCovers(down), { covers: {} }, "unreadable: all automatic, no error on the page");
  const odd = db({ "EAT ME NOT": PIES, "": PIES, Ocean: 7, Minis: ["x"], [`${"x".repeat(201)}`]: PIES });
  assert.deepEqual(await opCovers(odd), { covers: { "EAT ME NOT": PIES } });
  assert.deepEqual(odd.writes(), [], "reading writes nothing");
});

test("server: Admin saves a sold piece's photo as the cover, keeps the others, and 'Back to automatic' removes it", async () => {
  const { adminCoverSet, adminCovers } = await server();
  const d = db({ Ocean: SEA });
  assert.deepEqual(await adminCoverSet(d, { category: "EAT ME NOT", image: PIES }), { covers: { Ocean: SEA, "EAT ME NOT": PIES } });
  assert.deepEqual(noteOf(d), { Ocean: SEA, "EAT ME NOT": PIES });
  assert.deepEqual(await adminCovers(d), { covers: { Ocean: SEA, "EAT ME NOT": PIES } });
  assert.deepEqual(await adminCoverSet(d, { category: "EAT ME NOT", image: null }), { covers: { Ocean: SEA } });
  assert.deepEqual(noteOf(d), { Ocean: SEA });
  assert.deepEqual(await adminCoverSet(d, { category: "EAT ME NOT" }), { covers: { Ocean: SEA } }, "no image given: automatic too");
});

test("server: refuses a photo that is not one of the collection's own pieces, and a missing collection; nothing written", async () => {
  const { adminCoverSet, NOT_ITS_PHOTO } = await server();
  const d = db({ Ocean: SEA });
  for (const [why, body] of [
    ["another collection's photo", { category: "Ocean", image: PIES }],
    ["a made-up address", { category: "EAT ME NOT", image: "https://elsewhere.test/a.jpg" }],
    ["not text", { category: "EAT ME NOT", image: { src: PIES } }],
  ]) {
    await assert.rejects(adminCoverSet(d, body), (e) => e.status === 400 && e.message === NOT_ITS_PHOTO, why);
  }
  for (const category of ["", "   ", 7, undefined, "x".repeat(201)]) {
    await assert.rejects(adminCoverSet(d, { category, image: PIES }), (e) => e.status === 400, String(category));
  }
  assert.deepEqual(d.writes(), [], "not one write");
  assert.deepEqual(noteOf(d), { Ocean: SEA });
});

test("server: a note that is there but unreadable is never written over", async () => {
  const { adminCoverSet, adminCovers } = await server();
  const d = db({ Ocean: SEA }); d.down = "storage is down";
  await assert.rejects(adminCovers(d), /can't read/);
  await assert.rejects(adminCoverSet(d, { category: "EAT ME NOT", image: PIES }), /can't read/);
  assert.deepEqual(d.writes(), []);
});

test("doors: the shop reads covers by GET /api/store?op=covers (no sign-in); Admin's two kinds sit behind its sign-in", async () => {
  const { STORE_OPS, GET_OPS } = await load("api/_lib/storeOps.js");
  assert.equal(typeof STORE_OPS.covers, "function");
  assert.equal(GET_OPS.has("covers"), true);
  assert.deepEqual(await STORE_OPS.covers(db({ "EAT ME NOT": PIES }), { body: {} }), { covers: { "EAT ME NOT": PIES } });
  const admin = read("api/admin.js");
  const gate = admin.indexOf('return res.status(401).json({ error: { message: "Admin login required" } });');
  assert.ok(gate > 0, "control: the sign-in gate is found");
  for (const kind of ["covers", "cover-set"]) {
    const at = admin.indexOf(`body.kind === "${kind}"`);
    assert.ok(at > gate, `${kind}: after the sign-in gate`);
  }
  assert.match(admin, /body\.kind === "cover-set"\) return res\.status\(200\)\.json\(await adminCoverSet\(db, body\)\)/);
});

// ── the Collections page ────────────────────────────────────────────

const Pic = (p) => ({ type: "img", props: p });
// Both collections have a piece for sale; since 2026-12-21 the last created leads ("seasonal or last created
// collections should be 2nd 3rd etc"), and Ocean comes after EAT ME NOT in her list, so Ocean is first.
async function collections({ known = null } = {}) {
  const real = await lib();
  let answer;
  const asked = new Promise((r) => { answer = r; });
  const Page = await component("src/pages/CollectionsPage.jsx", {
    react: React, "../components/Pic": { default: Pic }, "../components/EmptyShelf": { default: () => null },
    "../lib/collectionCovers": { ...real, knownCovers: () => known, loadCovers: () => asked },
  });
  const p = draw(Page, { data: { items: ITEMS, categories: ["EAT ME NOT", "Ocean"] }, goToCategory() {}, setPage() {} });
  return { p, answer, pics: () => p.find((n) => n.type === "img").map((n) => [n.props.alt, n.props.src]) };
}

test("Collections page: the chosen cover shows; a collection with none chosen shows its newest piece, as before", async () => {
  const { p, answer, pics } = await collections();
  assert.deepEqual(pics(), [], "until the covers are known: the quiet frame, never one picture and then another");
  answer({ "EAT ME NOT": PIES });
  await settle();
  assert.deepEqual(pics(), [["Ocean", SEA], ["EAT ME NOT", PIES]]);
  p.close();
});

test("Collections page: none chosen, or the covers can't be read: exactly the pictures it showed before", async () => {
  const { p, answer, pics } = await collections();
  answer({});
  await settle();
  assert.deepEqual(pics(), [["Ocean", SEA], ["EAT ME NOT", DONUT]]);
  p.close();
  const again = await collections({ known: { "EAT ME NOT": PIES } });
  assert.deepEqual(again.pics(), [["Ocean", SEA], ["EAT ME NOT", PIES]], "already known this visit: shown at once");
  again.p.close();
});

// ── Admin -> Settings -> Collection Covers ──────────────────────────

async function coversScreen({ covers = {}, fail = null } = {}) {
  const asked = [];
  const adminAction = async (kind, payload = {}) => {
    asked.push([kind, payload]);
    if (fail === kind) throw Object.assign(new Error("no"), fail === "cover-set" ? { signedOut: true } : {});
    if (kind === "covers") return { covers };
    if (kind === "cover-set") {
      covers = { ...covers };
      if (payload.image === null) delete covers[payload.category]; else covers[payload.category] = payload.image;
      return { covers };
    }
    throw new Error(`unexpected ${kind}`);
  };
  const real = await lib();
  const kept = [];
  const Screen = await component("src/admin/CollectionCovers.jsx", {
    react: React, "lucide-react": { Image: () => null }, "../lib/adminDb": { adminAction },
    "../lib/collectionCovers": { ...real, keepCovers: (c) => kept.push(c) }, "../lib/a11y": await part("src/lib/a11y.js"),
    "../components/Pic": { default: Pic },
  });
  const s = draw(Screen, { data: { items: ITEMS, categories: ["EAT ME NOT", "Ocean", "Minis"] } });
  await settle();
  return { s, asked, kept };
}
const dialog = (s) => s.find((n) => n.props.role === "dialog")[0];
const picks = (s) => s.find((n) => n.type === "button" && /covers-pick/.test(n.props.className || ""));
const badges = (s, b) => s.find((n) => /^covers-(sold|badge)/.test(n.props.className || "") && contains(b, n)).map((n) => s.text(n));
const contains = (a, n) => a === n || (a.children || []).some((c) => typeof c !== "string" && contains(c, n));

test("Admin: each collection with its cover today and Choose cover; the picker offers every photo, the sold pie's too", async () => {
  const { s } = await coversScreen();
  const rows = s.find((n) => n.props.className === "covers-row").map((r) => s.text(r));
  assert.deepEqual(rows, [
    "EAT ME NOT Automatic: its newest piece Choose cover",
    "Ocean Automatic: its newest piece Choose cover",
    "Minis No photos in this collection yet Choose cover",
  ]);
  const choose = s.find((n) => n.type === "button" && s.text(n) === "Choose cover");
  assert.deepEqual(choose.map((b) => [b.props["aria-label"], !!b.props.disabled]), [["Choose cover for EAT ME NOT", false], ["Choose cover for Ocean", false], ["Choose cover for Minis", true]]);
  assert.equal(dialog(s), undefined, "closed until asked");
  choose[0].props.onClick();
  const box = dialog(s);
  assert.equal(box.props["aria-modal"], "true");
  assert.equal(box.props["aria-labelledby"], "covers-title");
  assert.equal(s.text(s.find((n) => n.props.id === "covers-title")[0]), "Choose the cover for EAT ME NOT");
  assert.deepEqual(picks(s).map((b) => [b.props["aria-label"], b.props["aria-pressed"]]), [["Donut, showing now", false], ["Key Lime pie, photo 1 of 2, sold", false], ["Key Lime pie, photo 2 of 2, sold", false]]);
  assert.deepEqual(picks(s).map((b) => badges(s, b)), [["Showing now"], ["Sold"], ["Sold"]], "Sold on the sold piece; the automatic cover marked as showing now");
  assert.deepEqual(s.find((n) => n.type === "img").filter((i) => i.props.src === PIES || i.props.src === PIE_1).map((i) => i.props.alt), ["Key Lime pie, photo 1 of 2", "Key Lime pie, photo 2 of 2"], "every photo has its words");
  assert.deepEqual(picks(s).map((b) => b.props.type), ["button", "button", "button"], "real buttons: Tab and Enter reach every photo");
  s.close();
});

test("Admin: a tap saves the six-pies photo at once, marks it the cover, and the shop's page in this tab shows it", async () => {
  const { s, asked, kept } = await coversScreen({ covers: { Ocean: SEA } });
  s.press("Choose cover");
  picks(s)[2].props.onClick();
  await settle();
  assert.deepEqual(asked.at(-1), ["cover-set", { category: "EAT ME NOT", image: PIES }]);
  assert.deepEqual(kept.at(-1), { Ocean: SEA, "EAT ME NOT": PIES });
  assert.deepEqual(picks(s).map((b) => [b.props["aria-label"], b.props["aria-pressed"], badges(s, b)]), [["Donut", false, []], ["Key Lime pie, photo 1 of 2, sold", false, ["Sold"]], ["Key Lime pie, photo 2 of 2, sold", true, ["Sold", "✓ Cover"]]]);
  assert.match(s.text(dialog(s)), /✓ Saved\. This is now the cover of EAT ME NOT on the Collections page\./);
  s.press("Done");
  assert.equal(dialog(s), undefined);
  const row = s.find((n) => n.props.className === "covers-row")[0];
  assert.equal(s.text(row), "EAT ME NOT Your choice Choose cover Back to automatic");
  assert.deepEqual(s.find((n) => n.type === "img").map((i) => [i.props.alt, i.props.src])[0], ["The cover of EAT ME NOT: Key Lime pie", PIES]);
  s.close();
});

test("Admin: Back to automatic sends no photo, and the row says so", async () => {
  const { s, asked, kept } = await coversScreen({ covers: { "EAT ME NOT": PIES } });
  assert.equal(s.find((n) => n.type === "button" && s.text(n) === "Back to automatic")[0].props["aria-label"], "Back to automatic for EAT ME NOT");
  s.press("Back to automatic");
  await settle();
  assert.deepEqual(asked.at(-1), ["cover-set", { category: "EAT ME NOT", image: null }]);
  assert.deepEqual(kept.at(-1), {});
  assert.equal(s.has("Back to automatic"), false);
  assert.match(s.text(), /✓ EAT ME NOT is back to automatic: its newest piece is the cover\./);
  s.close();
});

test("Admin: a save that fails says why in the picker and changes nothing; a read that fails offers Try again", async () => {
  await quiet(async () => {
    const { s, kept } = await coversScreen({ fail: "cover-set" });
    s.press("Choose cover");
    picks(s)[2].props.onClick();
    await settle();
    assert.deepEqual(s.alerts(), ["Not saved: your Admin sign-in has ended. Sign in again in the box on the screen, then choose again."]);
    assert.deepEqual(kept, []);
    assert.deepEqual(picks(s).map((b) => b.props["aria-pressed"]), [false, false, false]);
    s.close();
    const r = await coversScreen({ fail: "covers" });
    assert.deepEqual(r.s.alerts(), ["The covers couldn't be read just now, so nothing can be changed yet."]);
    assert.ok(r.s.find((n) => n.type === "button" && r.s.text(n) === "Choose cover").every((b) => b.props.disabled), "nothing to choose until it is read");
    r.s.close();
  });
});

test("Admin: Collection Covers is a Settings section, with no Save All button of its own (each cover saves itself)", async () => {
  const form = read("src/admin/SettingsForm.jsx");
  assert.match(form, /\["covers", "Collection covers"\]/);
  assert.match(form, /\{section === "covers" && <CollectionCovers data=\{data\} \/>\}/);
  assert.match(form, /\{section !== "covers" && section !== "seasons" && section !== "vote" && section !== "ships" && section !== "igshop" && section !== "paypal" && section !== "telegram" && section !== "aireader" && <button className="btn-p" style=\{\{ width:"100%" \}\} onClick=\{save\}>Save All Settings<\/button>\}/);
});

test("the look: nothing under 16px, no cream, sand, beige, ivory or green, and every picture whole (never cut)", () => {
  const css = read("src/covers.css").replace(/\/\*[\s\S]*?\*\//g, "");
  const sizes = [...css.matchAll(/font-size:(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1]));
  assert.ok(sizes.length >= 10, `control: the sizes are read (${sizes.length})`);
  assert.deepEqual(sizes.filter((n) => n < 16), []);
  assert.doesNotMatch(css, /object-fit:\s*cover/);
  assert.deepEqual([...css.matchAll(/(\.covers-(?:thumb|pick-pic))\s+img\s*\{([^}]*)\}/g)].map((m) => [m[1], /object-fit:contain/.test(m[2])]), [[".covers-thumb", true], [".covers-pick-pic", true]]);
  const colours = [...css.matchAll(/#[0-9a-f]{3,8}\b/gi)].map((m) => m[0].toLowerCase());
  assert.ok(colours.includes("#df88b7") && colours.includes("#b8923f"), "the site's pink and gold");
  assert.deepEqual(colours.filter((c) => !["#df88b7", "#b8923f", "#8a6a20", "#1c1a18", "#5b4a5c", "#c0392b", "#fff"].includes(c)), [], "only the site's own colours (the deep gold #8a6a20 for words, 2026-12-10)");
  assert.doesNotMatch(css + read("src/admin/CollectionCovers.jsx"), /cream|sand|beige|ivory|green|\balert\(|\bconfirm\(|\bprompt\(/i);
  assert.deepEqual([...read("src/admin/CollectionCovers.jsx").matchAll(/fontSize:\s*"?(\d+)/g)].map((m) => Number(m[1])).filter((n) => n < 16), []);
});
