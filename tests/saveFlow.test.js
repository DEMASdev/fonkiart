// Admin -> Artworks, adding and editing a piece: how it is saved (2026-12-08). Andy, that night, on his
// phone: "When saving... Make it more user friendly more intuitive please!", then "Dig deeper! Make it
// enjoyable easy seamless and intuitive! The whole process, maybe a bit more compact, and when adding
// categories nice msgs and showing it's added etc etc". What he met: "＋ New Category…" + "Minis" needed
// its own Add press before Save (one save stored "__new__" itself as the category); a refused "Minis" sat
// in the menu as if saved; failures said "That wasn't saved ... please try again" with no reason.
// Now: ONE main button says what it will do; a new category is added and picked at once, and the main
// button adds a typed one as part of the save; the same name in another case is the one already there;
// every failure says why and what to do; changes not saved are counted; blocks are said at the button.
// Every test but the ones marked "control" fails on the form before (dc3bc3e): MEASURED by running this
// file against that form. FAKE data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { component, draw, part, quiet, read, settle } from "./parts/screen.js";

const nothing = { default: () => null };
const PIECE = { id: "a1", title: "Ocean Test", category: "Art", image: "https://db.example/x.jpg", images: ["https://db.example/x.jpg"], description: "", medium: "", dimensions: "", price: "950", salePrice: "", isNew: false, isSold: false };
const signedOut = () => Object.assign(new Error("Admin sign-in ended: sign in again in the box on the screen"), { signedOut: true });

// The form, on a shop that saves the way App.jsx does: the menu and the list change only once saved.
// fail: what the piece's save throws. refuse: what the category save throws. db: Admin's database (photos).
async function form({ editItem = PIECE, categories = ["Art", "Prints"], fail = null, refuse = null, db = null, wait = null, ...more } = {}) {
  const Form = await component("src/admin/ItemForm.jsx", { "../lib/useOnce": await part("src/lib/useOnce.js"), "../lib/adminDb": { adminDb: db },
    "../utils/hover": { mouseHover: () => ({}) }, "../components/Pic": nothing });
  const told = [], edited = [], added = [], updates = [];
  let data = { categories, items: editItem ? [editItem] : [] };
  let screen;
  const updateData = async (patch) => { updates.push(patch.categories); if (refuse) throw refuse; data = { ...data, ...patch }; screen.give({ data }); };
  const keep = async (list, entry) => { if (wait) await wait(); if (fail) throw fail; list.push(entry); };
  screen = draw(Form, { data, updateData,
    addArtwork: async (entry) => { await keep(added, entry); data = { ...data, items: [entry, ...data.items] }; screen.give({ data }); },
    editArtwork: async (id, entry) => { await keep(edited, entry); data = { ...data, items: data.items.map(i => (i.id === id ? { ...i, ...entry } : i)) }; screen.give({ data }); },
    editItem, setEditItem: (v) => screen.give({ editItem: v }), onUnsaved: (n) => told.push(n), ...more });
  await settle();
  return { screen, told, edited, added, updates };
}
const bar = (screen) => screen.find(x => /\bart-save\b/.test(x.props.className || ""))[0];
const barWords = (screen) => screen.text(bar(screen));
const main = (screen) => screen.find(x => x.type === "button" && /\bbtn-p\b/.test(x.props.className || ""), bar(screen))[0];
const tap = async (b) => { await b.props.onClick?.({ preventDefault() {}, stopPropagation() {} }); await settle(); };
const fld = (screen, label) => screen.find(x => x.type === "div" && /\bfld\b/.test(x.props.className || "") && screen.text(x).startsWith(label))[0];
const box = (screen, label) => screen.find(x => x.type === "input", fld(screen, label))[0];
const title = (screen) => screen.find(x => x.type === "input" && x.props.placeholder === "e.g. Lady in Blue")[0];
const menu = (screen) => screen.find(x => x.type === "select")[0];
const options = (screen) => screen.find(x => x.type === "option", menu(screen)).map(o => o.props.value);
const newCatBox = (screen) => screen.find(x => x.type === "input" && x.props.placeholder === "Category name…")[0];
const photo = async (screen, name = "h.png") => { screen.find(x => x.type === "input" && x.props.type === "file")[0].props.onChange({ target: { files: [new File(["x"], name, { type: "image/png" })], value: "" } }); await settle(); };
const pick = async (screen, v) => { menu(screen).props.onChange({ target: { value: v } }); await settle(); };
const newPiece = async (screen, name = "Wild hibiscus flower") => { screen.type(title(screen), name); await settle(); await photo(screen); };
// A page that can be asked for a box by its id, to see where the form sends her.
function page() {
  const went = [];
  const was = globalThis.document;
  globalThis.document = { getElementById: (id) => ({ id, scrollIntoView() {}, focus() { went.push(id); } }) };
  return { went, done: () => { if (was === undefined) delete globalThis.document; else globalThis.document = was; } };
}

test("a new category typed but not added is added by the main button, as part of the save, and the piece is saved in it", async () => {
  await quiet(async () => {
    const { screen, added, updates } = await form({ editItem: null });
    await newPiece(screen);
    await pick(screen, "__new__");
    screen.type(newCatBox(screen), "Minis"); await settle();
    assert.equal(main(screen).props.disabled, false, "nothing else to press first");
    assert.match(barWords(screen), /^Ready to add “Wild hibiscus flower” to the gallery, in the new category “Minis”\./, "the bar says it goes with it");
    await tap(main(screen));
    assert.deepEqual(updates, [["Art", "Prints", "Minis"]], "the category is saved to the shop's list first");
    assert.equal(added.length, 1);
    assert.equal(added[0].category, "Minis", "and the piece is saved in it (before: \"__new__\")");
    assert.ok(options(screen).includes("Minis"), "the menu has it");
  });
});

test("Add (or Enter) in the new category's box: added and picked at once, and it says so", async () => {
  const { screen, updates } = await form();
  await pick(screen, "__new__");
  screen.type(newCatBox(screen), "  Minis "); await settle();
  await screen.press("Add"); await settle();
  assert.deepEqual(updates, [["Art", "Prints", "Minis"]], "tidied: no spaces at the ends");
  assert.equal(menu(screen).props.value, "Minis", "picked");
  assert.match(screen.text(), /✓ “Minis” is added to your categories, and this piece is in it\./);
  await pick(screen, "__new__");
  screen.type(newCatBox(screen), "Large Works"); await settle();
  let stopped = 0;
  newCatBox(screen).props.onKeyDown({ key: "Enter", nativeEvent: {}, preventDefault() { stopped += 1; } }); await settle();
  assert.equal(menu(screen).props.value, "Large Works", "Enter adds it too");
  assert.equal(stopped, 1);
  assert.match(screen.text(), /✓ “Large Works” is added to your categories/);
});

test("the same name in another letter case is the category already there: picked, said, and nothing new is added", async () => {
  const { screen, updates } = await form({ categories: ["Art", "Minis"] });
  await pick(screen, "__new__");
  screen.type(newCatBox(screen), "minis"); await settle();
  await screen.press("Add"); await settle();
  assert.deepEqual(updates, [], "no second Minis (before: \"minis\" was added beside \"Minis\")");
  assert.equal(menu(screen).props.value, "Minis");
  assert.match(screen.text(), /“Minis” is already one of your categories, so this piece goes in it\./);
});

test("a category the shop refused is never shown as added: not in the menu, the name kept, and it says why (and the save waits)", async () => {
  await quiet(async () => {
    for (const [refuse, why] of [[signedOut(), /The new category wasn't saved: your Admin sign-in has ended\. Sign in again in the box on the screen, then press Add\./],
      [new TypeError("Failed to fetch"), /The new category wasn't saved: there's no internet connection right now\. Check the Wi-Fi or mobile data, then press Add\./]]) {
      const { screen, edited } = await form({ refuse });
      await pick(screen, "__new__");
      screen.type(newCatBox(screen), "Minis"); await settle();
      await screen.press("Add"); await settle();
      assert.deepEqual(options(screen), ["Art", "Prints", "__new__"], "no Minis in the menu");
      assert.equal(menu(screen).props.value, "__new__");
      assert.equal(newCatBox(screen).props.value, "Minis", "the name is still typed, to try again");
      assert.ok(screen.alerts().some(a => why.test(a)), screen.alerts().join(" | "));
      assert.doesNotMatch(screen.text(), /✓/);
      await tap(main(screen));
      assert.deepEqual(edited, [], "the piece is not saved without its category");
      assert.match(barWords(screen), /That wasn't saved: the new category “Minis” couldn't be added \(/);
    }
  });
});

test("the main button says what it will do, and what it did: Add to gallery, Adding…, ✓ Added; Save changes, Saving…, ✓ Saved", async () => {
  await quiet(async () => {
    let go;
    const a = await form({ editItem: null, wait: () => new Promise(r => { go = r; }) });
    assert.deepEqual([screen0(a.screen), main(a.screen).props.disabled], ["Add to gallery", true]);
    await newPiece(a.screen);
    assert.deepEqual([screen0(a.screen), main(a.screen).props.disabled], ["Add to gallery", false]);
    const pressed = tap(main(a.screen)); await settle();
    assert.deepEqual([screen0(a.screen), main(a.screen).props.disabled], ["Adding…", true]);
    assert.match(barWords(a.screen), /Adding “Wild hibiscus flower” to the gallery…/);
    go(); await pressed; await settle();
    assert.deepEqual([screen0(a.screen), main(a.screen).props.disabled], ["✓ Added", true]);
    const e = await form({ wait: () => new Promise(r => { go = r; }) });
    assert.deepEqual([screen0(e.screen), main(e.screen).props.disabled], ["Save changes", true]);
    screen0type(e.screen);
    assert.deepEqual([screen0(e.screen), main(e.screen).props.disabled], ["Save changes", false]);
    const saving = tap(main(e.screen)); await settle();
    assert.deepEqual([screen0(e.screen), main(e.screen).props.disabled], ["Saving…", true]);
    go(); await saving; await settle();
    assert.deepEqual([screen0(e.screen), main(e.screen).props.disabled], ["✓ Saved", true]);
  });
});
const screen0 = (screen) => screen.text(main(screen));
const screen0type = (screen) => screen.type(screen.find(x => x.type === "input" && x.props.value === "Ocean Test")[0], "Ocean Test two");

test("after saving, the words name the piece and where it is now, with a link to see it in the shop", async () => {
  await quiet(async () => {
    const e = await form();
    e.screen.type(box(e.screen, "Price (USD)"), "990"); await settle();
    await tap(main(e.screen));
    assert.match(barWords(e.screen), /^✓ Saved\. “Ocean Test” is in Art\. See it in the shop ↗/);
    const link = e.screen.find(x => x.type === "a", bar(e.screen))[0];
    assert.deepEqual([link.props.href, link.props.target], ["/?artwork=a1", "_blank"]);
    const a = await form({ editItem: null });
    await newPiece(a.screen);
    await pick(a.screen, "__new__"); a.screen.type(newCatBox(a.screen), "Minis"); await settle();
    await tap(main(a.screen));
    assert.match(barWords(a.screen), /^✓ Added to the gallery\. “Wild hibiscus flower” is in Minis\. See it in the shop ↗/);
    assert.ok(a.screen.has("Edit it"), "a way back to it, to fix a typo");
    const c = await form({ editItem: { ...PIECE, isCollectorsOnly: true } });
    c.screen.type(box(c.screen, "Price (USD)"), "990"); await settle();
    await tap(main(c.screen));
    assert.match(barWords(c.screen), /^✓ Saved\. “Ocean Test” is in the Private Collectors Room\./);
    assert.equal(c.screen.find(x => x.type === "a", bar(c.screen)).length, 0, "no public link for a Collectors-only piece");
  });
});
test("a save that didn't work says why and what to do next, and keeps everything typed", async () => {
  await quiet(async () => {
    const cases = [
      [signedOut(), "⚠ That wasn't saved: your Admin sign-in has ended. Sign in again in the box on the screen, then press Save changes. Everything you typed is still here."],
      [new TypeError("Load failed"), "⚠ That wasn't saved: there's no internet connection right now. Check the Wi-Fi or mobile data, then press Save changes. Everything you typed is still here."],
      [new Error("permission denied for table Artworks"), "⚠ That wasn't saved: the shop answered “permission denied for table Artworks”. Please press Save changes again. Everything you typed is still here."],
      [{ message: "Admin login required" }, "⚠ That wasn't saved: your Admin sign-in has ended. Sign in to Admin again in another tab, then come back and press Save changes. Everything you typed is still here."],
    ];
    for (const [fail, words] of cases) {
      const { screen: s } = await form({ fail });
      screen0type(s);
      await tap(main(s));
      assert.deepEqual(s.alerts(), [words]);
      assert.ok(s.find(x => x.type === "input" && x.props.value === "Ocean Test two")[0], "what was typed is still there");
    }
    const { screen: n } = await form({ editItem: null, fail: new TypeError("Failed to fetch") });
    await newPiece(n);
    await tap(main(n));
    assert.deepEqual(n.alerts(), ["⚠ That wasn't added to the gallery: there's no internet connection right now. Check the Wi-Fi or mobile data, then press Add to gallery. Everything you typed is still here."]);
  });
});

test("changes not saved yet are counted and named at the button, and Admin is told how many", async () => {
  const { screen: s, told } = await form();
  screen0type(s); await settle();
  s.type(box(s, "Price (USD)"), "990"); await settle();
  assert.match(barWords(s), /^2 changes not saved yet · Title, Price/);
  assert.equal(told.at(-1), 2);
  s.type(s.find(x => x.type === "input" && x.props.value === "Ocean Test two")[0], "Ocean Test"); await settle();
  assert.match(barWords(s), /^1 change not saved yet · Price/);
  assert.equal(told.at(-1), 1);
});

test("leaving with changes not saved asks in the page, saying how many and which", async () => {
  const { screen: s } = await form({ leaving: true, onGo() {}, onStay() {} });
  screen0type(s); s.type(box(s, "Price (USD)"), "990"); await settle();
  const ask = s.find(x => x.props.role === "alertdialog")[0];
  assert.ok(ask, "asked in the page");
  assert.equal(s.text(ask).replace(/ (Save and go|Go without saving|Stay here)/g, ""), "Your 2 changes to “Ocean Test” are not saved yet. Not saved: Title, Price. If you go without saving, they are lost.");
  for (const b of ["Save and go", "Go without saving", "Stay here"]) assert.ok(s.has(b), b);
});

test("what blocks a save is said at the button, and the button takes her to that box", async () => {
  await quiet(async () => {
    const p = page();
    try {
      const { screen: s, added } = await form({ editItem: null });
      await photo(s);
      s.type(box(s, "Price (USD)"), "120"); await settle();
      await tap(main(s));
      assert.deepEqual(s.alerts(), ["⚠ Give the piece a title first."]);
      assert.deepEqual(p.went, ["art-title"], "the title box, under her finger");
      assert.equal(added.length, 0);
      const { screen: v } = await form({ editItem: null });
      await newPiece(v);
      v.type(box(v, "Price (USD)"), "160"); v.type(box(v, "Sale Price"), "250"); await settle();
      assert.deepEqual([box(v, "Sale Price").props["aria-invalid"], box(v, "Price (USD)").props["aria-invalid"]], [true, undefined], "the sale price box is the one marked (a red frame)");
      const { screen: t } = await form({ editItem: null });
      t.type(title(t), "Sky"); await settle();
      await tap(main(t));
      assert.deepEqual(t.alerts(), ["⚠ Add at least one photo first."]);
      assert.equal(p.went.at(-1), "art-photo-add");
    } finally { p.done(); }
  });
});

test("＋ New category… with no name typed: the button waits and says what to do; it never saves \"__new__\"", async () => {
  await quiet(async () => {
    const { screen: s, edited } = await form();
    await pick(s, "__new__");
    assert.equal(main(s).props.disabled, true);
    assert.ok(s.alerts().some(a => /^⚠ Type the new category's name \(it is added when you save\), or pick one from the Category list\.$/.test(a)), s.alerts().join(" | "));
    await tap(main(s));
    assert.deepEqual(edited, []);
  });
});

test("control: a sale price not lower than the price: the message, and the button cannot be pressed (the shop's price rule, as before)", async () => {
  const { screen: s, added } = await form({ editItem: null });
  await newPiece(s);
  s.type(box(s, "Price (USD)"), "160"); s.type(box(s, "Sale Price"), "250"); await settle();
  assert.match(s.text(), /The sale price must be lower than the price\./);
  assert.equal(main(s).props.disabled, true);
  assert.equal(added.length, 0);
});

// Admin's database, for photos: each upload waits for go(), and answers what `answer` says.
function photosDb(answer = () => ({ error: null })) {
  const waiting = [];
  let n = 0;
  const db = { storage: { from: () => ({
    upload: (path) => new Promise(r => waiting.push(() => r(answer(++n, path)))),
    getPublicUrl: (path) => ({ data: { publicUrl: `https://db.example/${path}` } }),
  }) } };
  return { db, go: async () => { waiting.shift()?.(); await settle(); await settle(); } };
}

test("a photo still uploading: shown at once, said at the button, and the button waits for it", async () => {
  const { db, go } = photosDb();
  const { screen: s } = await form({ editItem: null, db });
  s.type(title(s), "Sky"); await settle();
  await photo(s);
  assert.match(barWords(s), /A photo is uploading/);
  assert.equal(main(s).props.disabled, true, "waits (before: ready, and a save then would leave the photo out)");
  assert.ok(s.find(x => x.props.role === "status").some(x => /Uploading…/.test(s.text(x))), "Uploading… on the photo itself");
  await go();
  assert.equal(main(s).props.disabled, false, "in: ready");
  assert.match(barWords(s), /Ready to add “Sky” to the gallery, in Art\./, "and where it goes");
});

test("a photo that didn't upload says why, and Try again sends it again", async () => {
  await quiet(async () => {
    const { db, go } = photosDb((n) => (n === 1 ? { error: { message: "Admin sign-in ended: sign in again in the box on the screen", signedOut: true } } : { error: null }));
    const { screen: s } = await form({ editItem: null, db });
    s.type(title(s), "Sky"); await settle();
    await photo(s); await go();
    assert.deepEqual(s.alerts(), ["⚠ A photo didn't upload: your Admin sign-in has ended. Sign in again in the box on the screen, then press Try again on the photo."]);
    s.press("Try again"); await settle(); await go(); // the upload waits for go(): pressed, not awaited
    assert.deepEqual(s.alerts(), []);
    assert.equal(main(s).props.disabled, false);
  });
});

test("Make main puts a photo first, and the shop shows it first once saved", async () => {
  await quiet(async () => {
    const { screen: s, edited } = await form({ editItem: { ...PIECE, images: ["https://db.example/a.jpg", "https://db.example/b.jpg"] } });
    await s.press("Make main"); await settle();
    await tap(main(s));
    assert.deepEqual(edited[0].images, ["https://db.example/b.jpg", "https://db.example/a.jpg"]);
    assert.equal(edited[0].image, "https://db.example/b.jpg");
  });
});

test("Enter in a one-line box goes on to the next box (the phone's key says next); it never saves", async () => {
  const { screen: s, added } = await form({ editItem: null });
  await newPiece(s);
  const wrap = s.find(x => typeof x.props.onKeyDown === "function" && x.type === "div" && !x.props.role)[0];
  assert.ok(wrap, "the form listens for Enter");
  const t = { tagName: "INPUT", type: "text", id: "art-title" }, next = { focused: 0, focus() { this.focused += 1; } };
  let stopped = 0;
  wrap.props.onKeyDown({ key: "Enter", nativeEvent: {}, target: t, currentTarget: { querySelectorAll: () => [t, next] }, preventDefault() { stopped += 1; } }); await settle();
  assert.deepEqual([stopped, next.focused, added.length], [1, 1, 0]);
  assert.equal(title(s).props.enterKeyHint, "next");
});

test("every box has its name tied to it, so a screen reader says what it is", async () => {
  const { screen: s } = await form();
  await pick(s, "__new__");
  const boxes = s.find(x => ["input", "select", "textarea"].includes(x.type) && x.props.type !== "file");
  const named = new Set(s.find(x => x.type === "label").map(l => l.props.htmlFor).filter(Boolean));
  const loose = boxes.filter(b => !b.props["aria-label"] && !named.has(b.props.id)).map(b => b.props.placeholder || b.props.id || b.type);
  assert.deepEqual(loose, []);
  assert.ok(boxes.length >= 12, `control: the scan sees the boxes (${boxes.length})`);
});

test("control: never one of the browser's own pop-ups", () => {
  assert.doesNotMatch(read("src/admin/ItemForm.jsx"), /\b(alert|confirm|prompt)\s*\(|beforeunload/);
  assert.match("window.confirm('x')", /\b(alert|confirm|prompt)\s*\(/, "the scan sees one");
});

test("the form's own styles: nothing under 16px, and no green, sand or cream", () => {
  const css = read("src/admin/artForm.css");
  const sizes = [...css.matchAll(/font-size:(\d+)px/g)].map(m => +m[1]);
  assert.ok(sizes.length > 8, "the scan reads the sizes");
  assert.deepEqual(sizes.filter(px => px < 16), []);
  const hex = [...css.matchAll(/#([0-9a-fA-F]{6})\b/g)].map(m => m[1].toLowerCase());
  assert.ok(hex.length > 8, "the scan reads the colours");
  const hue = (h) => { const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); const mx = Math.max(r, g, b), mn = Math.min(r, g, b), c = mx - mn;
    const d = !c ? 0 : mx === r ? 60 * (((g - b) / c) % 6) : mx === g ? 60 * ((b - r) / c + 2) : 60 * ((r - g) / c + 4); return { h: (d + 360) % 360, c, l: (mx + mn) / 2 }; };
  const green = hex.filter(h => { const { h: d, c } = hue(h); return c >= 12 && d >= 72 && d < 165; });
  const sand = hex.filter(h => { const { h: d, c, l } = hue(h); return c >= 8 && d >= 20 && d < 72 && l > 170; }); // light warm yellows: sand, cream, beige, ivory
  assert.deepEqual([green, sand], [[], []]);
  assert.deepEqual([hue("f7efdc"), hue("ead9b4")].map(x => x.c >= 8 && x.h >= 20 && x.h < 72 && x.l > 170), [true, true], "control: the sand scan sees sand");
});
