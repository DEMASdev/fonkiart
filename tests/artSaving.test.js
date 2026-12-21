// DEMAS 1579, Admin -> Artworks, how a change is saved. Aliana, the artist: "When I go and mark sold on
// painting or do any adjustments, it doesn't have 'save' button, the changes go through though, but
// 'feels' odd". Andy: "it is not intuitive at all", and, shown (a) a Save changes bar and (b) a "✓ Saved"
// line: "dig deeper, make it more intuitive". What it is now, one rule per kind of change:
//  - the list: each piece says in words where it stands (Available or Sold, the true one ticked; New, a
//    real tick box). A choice is saved the moment it is picked, and the piece then says what the shop
//    shows now, with an Undo button right there. Delete (a whole word) still asks first.
//  - the Add / Edit form: a Save bar at the button says where things stand ("No changes yet", "You have
//    changes that are not saved yet", "✓ Saved"), with Discard changes (and its Undo); an edit stays open
//    after saving; it saves the piece as the shop has it now plus only what was changed in the form.
//  - leaving with something not saved asks first, in the page: Save and go, Go without saving, Stay here.
// Every test but the two marked "control" fails on 3026a27 (MEASURED). FAKE data only.
// 2026-12-08 (tests/saveFlow.test.js): the form's words changed (the count of changes, the piece and where
// it is after saving, why a save didn't work, "Add to gallery"); these tests read the new words, same checks.
import { test } from "node:test";
import assert from "node:assert/strict";
import { component, draw, load, part, quiet, read, settle } from "./parts/screen.js";
import { fakeAdminDb } from "./parts/adminFake.js";
import { DATA, nothing } from "./parts/adminScreens.js";

const PIECE = { id: "a1", title: "Ocean Test", category: "Art", image: "", isNew: false, isSold: false };
const OTHER = { id: "a2", title: "Lady Test", category: "Art", image: "", isNew: true, isSold: false };
// 3026a27 read the (a)/(b) switch from src/lib/artSaving.js; standing in for it lets these tests run on that
// code too, so it fails for what it did, not for a missing file. Nothing reads it now.
const OLD_SWITCH = { "../lib/artSaving": { ART_SAVING: "instant", ART_SAVING_WAYS: ["instant", "button"] } };

// The list, standing on a shop that saves a choice the way App.jsx does: the piece changes once it is saved.
async function list({ fail = () => null, wait } = {}) {
  const once = await part("src/lib/useOnce.js");
  const List = await component("src/admin/ItemList.jsx", {
    "./AskRow": { default: (await part("src/admin/AskRow.jsx", { "../lib/useOnce": once })).default }, "../lib/useOnce": once,
    "./TellCollectors": nothing,
    "../lib/supabase": { SUPABASE_URL: "https://db.example" }, "../lib/adminDb": { adminDb: fakeAdminDb({}).adminDb },
    "../components/Pic": nothing, ...OLD_SWITCH,
  });
  let items = [PIECE, OTHER];
  const patched = [];
  let screen;
  const patchArtwork = async (id, patch) => {
    patched.push([id, patch]);
    if (wait) await wait();
    const no = fail(patched.length);
    if (no) throw new Error(no);
    items = items.map(i => (i.id === id ? { ...i, ...patch } : i));
    screen.give({ data: { items } });
  };
  screen = draw(List, { data: { items }, deleteArtwork: async () => {}, onEdit() {}, patchArtwork });
  await settle();
  return { screen, patched };
}
const words = (screen, n) => screen.text(n);
// The piece's two words: [{ word, picked }] for the n-th piece.
const choices = (screen, n = 0) => {
  const group = screen.find(x => x.props.role === "radiogroup")[n];
  assert.ok(group, "the piece has its Available / Sold choice");
  return screen.find(x => x.props.role === "radio", group).map(x => ({ word: words(screen, x), picked: x.props["aria-checked"] }));
};
const choice = (screen, word, n = 0) => {
  const group = screen.find(x => x.props.role === "radiogroup")[n];
  assert.ok(group, "the piece has its Available / Sold choice");
  return screen.find(x => x.props.role === "radio" && words(screen, x).replace("✓ ", "") === word, group)[0];
};
const newBox = (screen, n = 0) => screen.find(x => x.type === "input" && x.props.type === "checkbox")[n];
const tap = async (b) => { b.props.onClick?.({ preventDefault() {}, stopPropagation() {} }); await settle(); };
const tick = async (box) => { box.props.onChange({ target: { checked: !box.props.checked } }); await settle(); };

test("each piece says where it stands, in words: Available or Sold (the true one ticked), New as a tick box, and Delete in full", async () => {
  const { screen } = await list();
  assert.deepEqual(choices(screen, 0), [{ word: "✓ Available", picked: true }, { word: "Sold", picked: false }]);
  assert.equal(newBox(screen, 0).props.checked, false);
  assert.equal(newBox(screen, 1).props.checked, true, "Lady Test is New");
  assert.match(words(screen, screen.find(x => x.type === "label" && x.children.includes(newBox(screen, 0)))[0]), /^New$/);
  assert.ok(screen.has("Delete"), "Delete, not Del");
  assert.ok(!screen.has("Del"));
});

test("Sold: saved the moment it is picked, then the piece says what the shop shows now, with Undo; Undo puts it back and says so", async () => {
  const { screen, patched } = await list();
  await tap(choice(screen, "Sold"));
  assert.deepEqual(patched, [["a1", { isSold: true }]]);
  assert.deepEqual(choices(screen, 0), [{ word: "Available", picked: false }, { word: "✓ Sold", picked: true }]);
  assert.match(screen.text(), /✓ Saved\. “Ocean Test” now shows as Sold in the shop\. Undo/);
  await tap(choice(screen, "Sold"));
  assert.equal(patched.length, 1, "Sold again: already Sold, nothing to save");
  await screen.press("Undo"); await settle();
  assert.deepEqual(patched.at(-1), ["a1", { isSold: false }]);
  assert.deepEqual(choices(screen, 0), [{ word: "✓ Available", picked: true }, { word: "Sold", picked: false }]);
  assert.match(screen.text(), /✓ Undone\. “Ocean Test” shows as Available again\./);
  assert.ok(!screen.has("Undo"), "nothing left to undo");
});

test("New: ticked or unticked, saved at once and said, one note at a time (the last change)", async () => {
  const { screen, patched } = await list();
  await tick(newBox(screen, 0));
  assert.deepEqual(patched, [["a1", { isNew: true }]]);
  assert.equal(newBox(screen, 0).props.checked, true);
  assert.match(screen.text(), /✓ Saved\. “Ocean Test” now shows as New in the shop\./);
  await tick(newBox(screen, 1));
  assert.match(screen.text(), /✓ Saved\. “Lady Test” no longer shows as New in the shop\./);
  assert.doesNotMatch(screen.text(), /Ocean Test” now shows as New/);
  await screen.press("Undo"); await settle();
  assert.match(screen.text(), /✓ Undone\. “Lady Test” shows as New again\./);
});

test("a choice that couldn't be saved: said, with what the shop still shows, never 'Saved'; Try again saves it", async () => {
  const { screen, patched } = await list({ fail: (n) => (n === 1 ? "denied" : null) });
  await tap(choice(screen, "Sold"));
  assert.deepEqual(screen.alerts(), ["That wasn't saved (denied). “Ocean Test” still shows as Available. Please try again."]);
  assert.doesNotMatch(screen.text(), /✓ Saved/);
  assert.deepEqual(choices(screen, 0)[0], { word: "✓ Available", picked: true }, "still Available, as the shop has it");
  await screen.press("Try again"); await settle();
  assert.deepEqual(patched.at(-1), ["a1", { isSold: true }]);
  assert.match(screen.text(), /✓ Saved\. “Ocean Test” now shows as Sold in the shop\./);
  assert.deepEqual(screen.alerts(), []);
});

test("while a choice is being saved it says Saving…, and a second tap saves it once", async () => {
  let go;
  const { screen, patched } = await list({ wait: () => new Promise(r => { go = r; }) });
  const sold = choice(screen, "Sold");
  tap(sold); tap(sold); await settle();
  assert.equal(patched.length, 1, "once");
  assert.match(screen.text(), /Saving…/);
  go(); await settle(); await settle();
  assert.match(screen.text(), /✓ Saved\. “Ocean Test” now shows as Sold/);
});

// The form, standing on a shop that saves the way App.jsx does: data.items changes once it is saved.
async function form({ editItem = { ...PIECE, images: ["https://db.example/x.jpg"], description: "", medium: "", dimensions: "", price: "950", salePrice: "" }, fail, ...more } = {}) {
  const Form = await component("src/admin/ItemForm.jsx", { "../lib/useOnce": await part("src/lib/useOnce.js"), "../lib/adminDb": { adminDb: null },
    "../utils/hover": { mouseHover: () => ({}) }, "../components/Pic": nothing, ...OLD_SWITCH });
  const told = [], edited = [], added = [];
  let items = editItem ? [editItem] : [];
  let screen;
  const later = globalThis.setTimeout;
  globalThis.setTimeout = (fn, ms, ...a) => (ms === 3000 ? 0 : later(fn, ms, ...a)); // 3026a27 cleared its "Updated" after 3 s
  screen = draw(Form, { data: { categories: ["Art"], items }, updateData: async () => {},
    addArtwork: async (entry) => { if (fail) throw new Error(fail); added.push(entry); items = [entry, ...items]; screen.give({ data: { categories: ["Art"], items } }); },
    editArtwork: async (id, entry) => { if (fail) throw new Error(fail); edited.push([id, entry]); items = items.map(i => (i.id === id ? { ...i, ...entry } : i)); screen.give({ data: { categories: ["Art"], items } }); },
    editItem, setEditItem: (v) => screen.give({ editItem: v }), onUnsaved: (n) => told.push(n), ...more });
  await settle();
  const cleanup = () => { globalThis.setTimeout = later; };
  return { screen, told, edited, added, cleanup, shop: (fn) => { items = fn(items); screen.give({ data: { categories: ["Art"], items } }); } };
}
const mainButton = (screen) => screen.find(x => x.type === "button" && /btn-p/.test(x.props.className || "") && /Update|Save|Saved|Add to [Gg]allery|Added|Adding/.test(screen.text(x)))[0];
const input = (screen, value) => screen.find(x => x.type === "input" && x.props.value === value)[0];

test("Edit: the form opens on the piece by name; Save changes is greyed and says 'No changes yet' until something changes, then 'not saved yet' with Discard changes", async () => {
  const { screen, told, cleanup } = await form();
  try {
    assert.match(screen.text(), /Editing “Ocean Test”/);
    assert.equal(screen.text(mainButton(screen)), "Save changes");
    assert.equal(mainButton(screen).props.disabled, true, "nothing to save yet");
    assert.match(screen.text(), /No changes yet\./);
    assert.ok(screen.has("Close"));
    screen.type(input(screen, "Ocean Test"), "Ocean Test two"); await settle();
    assert.equal(mainButton(screen).props.disabled, false, "ready");
    assert.match(screen.text(), /1 change not saved yet · Title/);
    assert.ok(screen.has("Discard changes"));
    assert.equal(told.at(-1), 1, "Admin is told: something is not saved");
    screen.type(input(screen, "Ocean Test two"), "Ocean Test"); await settle();
    assert.match(screen.text(), /No changes yet\./, "typed back as it was: no longer a change");
    assert.equal(told.at(-1), 0);
  } finally { cleanup(); }
});

test("Edit: after Save changes it says ✓ Saved at the button (not at the top of the form), and the piece stays open; Close goes back", async () => {
  const { screen, edited, cleanup } = await form();
  try {
    screen.type(input(screen, "950"), "990"); await settle();
    await tap(mainButton(screen)); await settle();
    assert.equal(edited.length, 1);
    assert.equal(edited[0][1].price, "990");
    assert.match(screen.text(), /✓ Saved\. “Ocean Test” is in Art\./);
    assert.ok(screen.text().indexOf("✓ Saved.") > screen.text().indexOf("Stripe link"), "said at the button, below the last field");
    assert.equal(screen.text(mainButton(screen)), "✓ Saved");
    assert.equal(mainButton(screen).props.disabled, true);
    assert.match(screen.text(), /Editing “Ocean Test”/, "still open on the piece");
    assert.ok(input(screen, "990"), "showing what is saved now");
    await screen.press("Close"); await settle();
    assert.match(screen.text(), /Add Artwork/);
  } finally { cleanup(); }
});

test("Edit: a Sold picked on the list while the piece is open is not put back by saving the form", async () => {
  const { screen, edited, shop, cleanup } = await form();
  try {
    shop(items => items.map(i => ({ ...i, isSold: true }))); await settle(); // Sold, picked on the list, saved
    assert.equal(screen.find(x => x.props.id === "isSold")[0].props.checked, true, "the form shows it too");
    screen.type(input(screen, "950"), "990"); await settle();
    await tap(mainButton(screen)); await settle();
    assert.equal(edited[0][1].isSold, true, "still Sold");
    assert.equal(edited[0][1].price, "990");
  } finally { cleanup(); }
});

test("Edit: Discard changes throws them away and offers Undo, which brings them back", async () => {
  const { screen, edited, cleanup } = await form();
  try {
    screen.type(input(screen, "Ocean Test"), "Ocean Test two"); await settle();
    await screen.press("Discard changes"); await settle();
    assert.match(screen.text(), /Your changes were thrown away\./);
    assert.ok(input(screen, "Ocean Test"), "as it is saved");
    await screen.press("Undo"); await settle();
    assert.ok(input(screen, "Ocean Test two"), "back");
    assert.match(screen.text(), /1 change not saved yet · Title/);
    assert.deepEqual(edited, [], "nothing saved by any of it");
  } finally { cleanup(); }
});

test("Add: Add to gallery is greyed until something is typed; what is missing is said at the button; once added it says so, and the form is empty for the next", async () => {
  await quiet(async () => {
    const { screen, added, cleanup } = await form({ editItem: null });
    try {
      assert.match(screen.text(), /Add Artwork/);
      assert.equal(mainButton(screen).props.disabled, true);
      assert.match(screen.text(), /Add a photo and a title to start\./);
      const bar = () => screen.find(x => /\bart-save\b/.test(x.props.className || ""))[0].props.className;
      assert.doesNotMatch(bar(), /is-quiet/, "12-08: the one main button is always on the screen, an empty form too");
      screen.type(screen.find(x => x.type === "input" && x.props.placeholder === "e.g. Lady in Blue")[0], "Sky Test"); await settle();
      assert.match(screen.text(), /Not in the gallery yet\. Still needed: a photo\./);
      assert.doesNotMatch(bar(), /is-quiet/, "typed in: the bar stays on the screen");
      await tap(mainButton(screen));
      assert.deepEqual(screen.alerts(), ["⚠ Add at least one photo first."]);
      assert.ok(screen.text().indexOf("⚠ Add at least one photo") > screen.text().indexOf("Stripe link"), "said at the button");
      screen.find(x => x.type === "input" && x.props.type === "file")[0].props.onChange({ target: { files: [new Blob(["x"], { type: "image/png" })], value: "" } }); await settle();
      await tap(mainButton(screen)); await settle();
      assert.equal(added.length, 1);
      assert.equal(added[0].title, "Sky Test");
      assert.match(screen.text(), /✓ Added to the gallery\. “Sky Test” is in Art\./);
      assert.equal(screen.find(x => x.type === "input" && x.props.placeholder === "e.g. Lady in Blue")[0].props.value, "", "empty again, for the next piece");
    } finally { cleanup(); }
  });
});

test("leaving with changes not saved: the form asks in the page; Save and go saves then goes; a save that didn't work stays and says why", async () => {
  await quiet(async () => {
    let gone = 0, stayed = 0;
    const a = await form({ leaving: true, onGo: () => { gone += 1; }, onStay: () => { stayed += 1; } });
    try {
      screen0(a.screen);
      a.screen.type(input(a.screen, "950"), "990"); await settle();
      await a.screen.press("Save and go"); await settle();
      assert.equal(a.edited.length, 1);
      assert.equal(gone, 1, "saved, then gone");
    } finally { a.cleanup(); }
    const b = await form({ leaving: true, fail: "denied", onGo: () => { gone += 1; }, onStay: () => { stayed += 1; } });
    try {
      b.screen.type(input(b.screen, "950"), "990"); await settle();
      await b.screen.press("Save and go"); await settle();
      assert.equal(gone, 1, "not gone");
      assert.equal(stayed, 1);
      assert.deepEqual(b.screen.alerts(), ["⚠ That wasn't saved: the shop answered “denied”. Please press Save changes again. Everything you typed is still here."]);
      assert.ok(input(b.screen, "990"), "what was typed is still there");
      await b.screen.press("Go without saving");
      assert.equal(gone, 2);
      await b.screen.press("Stay here");
      assert.equal(stayed, 2);
    } finally { b.cleanup(); }
  });
});
function screen0(screen) {
  assert.match(screen.text(), /Your changes to “Ocean Test” are not saved yet\. If you go without saving, they are lost\./);
  for (const b of ["Save and go", "Go without saving", "Stay here"]) assert.ok(screen.has(b), b);
  assert.equal(screen.find(x => x.props.role === "alertdialog").length, 1, "asked in the page");
}

// Admin's frame (AdminPanel), its form and list standing in: their props are kept in `seen`.
async function panel(data = DATA) {
  const seen = {};
  const Panel = await component("src/admin/AdminPanel.jsx", {
    "../lib/adminDb": { adminDb: fakeAdminDb({ Orders: [], Requests: [] }).adminDb },
    "../lib/orderRow": await load("src/lib/orderRow.js"), ...OLD_SWITCH,
    "../components/ErrorBoundary": { default: ({ children }) => children },
    "./DashboardTab": nothing, "./LeadsTab": nothing, "./ClientsTab": nothing, "./OrdersTab": nothing, "./RequestsTab": nothing, "./ArtFlipper": nothing,
    "./ItemForm": { default: (p) => { seen.form = p; return null; } }, "./ItemList": { default: (p) => { seen.list = p; return null; } },
    "./SettingsForm": { default: () => null, SETTINGS_GROUPS: [{ key: "payments", label: "Payments", sections: [["zelle", "Zelle"]] }] },
    "./PrivacyTab": nothing, // Admin -> Privacy (tests/erasePerson.test.js draws it)
    "../utils/hover": { mouseHover: () => ({}), mouseOnly: (fn) => fn },
  });
  const went = [];
  let left = 0;
  const screen = draw(Panel, { data, tab: "items", setTab: (t) => { went.push(t); screen.give({ tab: t }); }, onBack: () => { left += 1; } });
  await settle();
  return { screen, seen, went, left: () => left };
}

test("Admin: leaving Artworks (a tab, the site, another piece) with the form not saved asks first; the same piece or Artworks itself does not", async () => {
  const { screen, seen, went, left } = await panel();
  seen.list.onEdit(PIECE); await settle();
  assert.equal(seen.form.editItem?.id, "a1");
  seen.form.onUnsaved(1); await settle();
  screen.press("Dashboard"); await settle();
  assert.deepEqual(went.filter(t => t !== "items"), [], "not gone yet");
  assert.equal(seen.form.leaving, true, "the form asks");
  seen.form.onStay(); await settle();
  assert.equal(!!seen.form.leaving, false);
  screen.press("← Back to Site"); await settle();
  assert.equal(seen.form.leaving, true);
  seen.form.onGo(); await settle();
  assert.equal(left(), 1, "gone, once she said so");
  seen.list.onEdit(PIECE); await settle();
  assert.equal(!!seen.form.leaving, false, "the same piece: nothing asked");
  screen.press("Artworks"); await settle();
  assert.equal(!!seen.form.leaving, false, "Artworks itself: nothing asked");
  seen.list.onEdit(OTHER); await settle();
  assert.equal(seen.form.leaving, true, "another piece would replace it: asked");
  seen.form.onGo(); await settle();
  assert.equal(seen.form.editItem?.id, "a2");
});

test("Admin: the count says Available, the word each piece uses", async () => {
  const { screen } = await panel({ ...DATA, items: [PIECE, { ...OTHER, isSold: true }] });
  assert.match(screen.text(), /1 Available · 1 Sold/);
});

test("control: nothing not saved, nothing asked", async () => {
  const { screen, seen, went } = await panel();
  seen.form.onUnsaved(0); await settle();
  screen.press("Dashboard"); await settle();
  assert.deepEqual(went, ["dashboard"]);
});

test("control: never one of the browser's own pop-ups (alert, confirm, prompt, or 'Leave site?')", () => {
  for (const f of ["src/admin/ItemList.jsx", "src/admin/ItemForm.jsx", "src/admin/AdminPanel.jsx"]) {
    assert.doesNotMatch(read(f), /\b(alert|confirm|prompt)\s*\(|beforeunload/, f);
  }
  assert.match("window.confirm('x')", /\b(alert|confirm|prompt)\s*\(/, "the scan sees one");
});
