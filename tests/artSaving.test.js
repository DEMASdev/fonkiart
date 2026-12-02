// DEMAS 1579, Andy 2026-12-02, for Aliana: "When I go and mark sold on painting or do any adjustments, it
// doesn't have 'save' button, the changes go through though, but 'feels' odd". What it did: New and Sold on
// Admin -> Artworks saved the moment they were tapped and said nothing at all (only a failure was said);
// the edit form saves on its button, and after an Update it said "Added to gallery!". Both ways Andy may
// pick are built, behind one switch (src/lib/artSaving.js), "instant" until he picks:
//  (b) "instant": saved at once, and "✓ Saved: ..." said on the piece;
//  (a) "button": only marked, saved by "Save changes"; leaving with it not saved asks first, in the page.
// Each test but the controls fails on 1f60725. FAKE data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { component, draw, load, part, quiet, settle } from "./parts/screen.js";
import { fakeAdminDb } from "./parts/adminFake.js";
import { DATA, nothing } from "./parts/adminScreens.js";

const PIECE = { id: "a1", title: "Ocean Test", category: "Art", image: "", isNew: false, isSold: false };
const OTHER = { id: "a2", title: "Lady Test", category: "Art", image: "", isNew: true, isSold: false };

async function list(props = {}) {
  const once = await part("src/lib/useOnce.js");
  const List = await component("src/admin/ItemList.jsx", {
    "./AskRow": { default: (await part("src/admin/AskRow.jsx", { "../lib/useOnce": once })).default }, "../lib/useOnce": once,
    "../lib/supabase": { SUPABASE_URL: "https://db.example" }, "../lib/adminDb": { adminDb: fakeAdminDb({}).adminDb },
    "../components/Pic": nothing, "../lib/artSaving": await load("src/lib/artSaving.js"),
  });
  const patched = [];
  const told = [];
  const screen = draw(List, { data: { items: [PIECE, OTHER] }, deleteArtwork: async () => {}, onEdit() {}, onUnsaved: (n) => told.push(n),
    patchArtwork: async (id, patch) => { patched.push([id, patch]); }, ...props });
  await settle();
  return { screen, patched, told };
}
const toggle = (screen, label, n = 0) => screen.find(x => x.props.className === "ai-toggle" && screen.text(x) === label)[n];

test("the switch: one of the two ways, and 'instant' until Andy picks", async () => {
  const { ART_SAVING, ART_SAVING_WAYS } = await load("src/lib/artSaving.js");
  assert.deepEqual(ART_SAVING_WAYS, ["instant", "button"]);
  assert.equal(ART_SAVING, "instant");
});

test("(b) instant: Sold saves at once and says so on that piece; tapped again, says that too", async () => {
  const { screen, patched } = await list();
  await toggle(screen, "Sold").props.onClick(); await settle();
  assert.deepEqual(patched, [["a1", { isSold: true }]]);
  assert.match(screen.text(), /✓ Saved: “Ocean Test” is marked Sold\./);
  screen.give({ data: { items: [{ ...PIECE, isSold: true }, OTHER] } });
  await toggle(screen, "Sold").props.onClick(); await settle();
  assert.deepEqual(patched.at(-1), ["a1", { isSold: false }]);
  assert.match(screen.text(), /✓ Saved: “Ocean Test” is no longer marked Sold\./);
  await toggle(screen, "New", 1).props.onClick(); await settle();
  assert.match(screen.text(), /✓ Saved: “Lady Test” is no longer marked New\./);
  assert.doesNotMatch(screen.text(), /Ocean Test” is no longer marked Sold/, "one note at a time: the last change");
});

test("(b) instant: a change that wasn't saved is said, and never 'Saved'", async () => {
  const { screen } = await list({ patchArtwork: async () => { throw new Error("denied"); } });
  await toggle(screen, "Sold").props.onClick(); await settle();
  assert.deepEqual(screen.alerts(), ["That wasn't saved ( denied ). Please try again."]);
  assert.doesNotMatch(screen.text(), /✓ Saved/);
});

test("(a) button: New and Sold only mark the change; nothing is saved until Save changes, then it says so", async () => {
  const { screen, patched, told } = await list({ saving: "button" });
  await toggle(screen, "Sold").props.onClick(); await settle();
  assert.deepEqual(patched, [], "nothing saved yet");
  assert.match(screen.text(), /1 piece has changes not saved yet\./);
  assert.match(screen.text(), /Not saved yet/);
  assert.equal(told.at(-1), 1, "Admin is told: one piece not saved");
  await toggle(screen, "New", 1).props.onClick(); await settle();
  assert.match(screen.text(), /2 pieces have changes not saved yet\./);
  await toggle(screen, "New", 1).props.onClick(); await settle();
  assert.match(screen.text(), /1 piece has changes not saved yet\./, "tapped back: no longer a change");
  await screen.press("Save changes"); await settle();
  assert.deepEqual(patched, [["a1", { isSold: true }]]);
  assert.match(screen.text(), /✓ Saved: 1 piece\./);
  assert.doesNotMatch(screen.text(), /not saved yet/i);
  assert.equal(told.at(-1), 0);
});

test("(a) button: Discard drops the changes; a piece that couldn't be saved stays marked and is said", async () => {
  const { screen, patched } = await list({ saving: "button" });
  await toggle(screen, "Sold").props.onClick(); await settle();
  screen.press("Discard"); await settle();
  assert.doesNotMatch(screen.text(), /not saved yet/i);
  assert.deepEqual(patched, []);
  const bad = await list({ saving: "button", patchArtwork: async () => { throw new Error("denied"); } });
  await toggle(bad.screen, "Sold").props.onClick(); await settle();
  await bad.screen.press("Save changes"); await settle();
  assert.deepEqual(bad.screen.alerts(), ["Not saved: “Ocean Test” (denied). Its change is still marked: press Save changes to try again."]);
  assert.match(bad.screen.text(), /1 piece has changes not saved yet\./);
});

async function form(props = {}) {
  const Form = await component("src/admin/ItemForm.jsx", { "../lib/useOnce": await part("src/lib/useOnce.js"), "../lib/adminDb": { adminDb: null },
    "../utils/hover": { mouseHover: () => ({}) }, "../components/Pic": nothing, "../lib/artSaving": await load("src/lib/artSaving.js") });
  const editItem = { ...PIECE, images: ["https://db.example/x.jpg"], description: "", medium: "", dimensions: "", price: "950", salePrice: "" };
  const told = [];
  let screen;
  // As AdminPanel does it: setEditItem(null) empties the form's editItem.
  screen = draw(Form, { data: { categories: ["Art"], items: [] }, updateData: async () => {}, addArtwork: async () => {}, editArtwork: async () => {},
    editItem, setEditItem: (v) => screen.give({ editItem: v }), onUnsaved: (n) => told.push(n), ...props });
  await settle();
  return { screen, told };
}
const mainButton = (screen) => screen.find(x => x.type === "button" && /btn-p/.test(x.props.className || "") && /Update|Save changes|Add to Gallery/.test(screen.text(x)))[0];

test("Edit Artwork: after saving an edit it says Updated, never 'Added to gallery'", async () => {
  const { screen } = await form();
  const later = globalThis.setTimeout;
  globalThis.setTimeout = (fn, ms, ...a) => (ms === 3000 ? 0 : later(fn, ms, ...a));
  try { await mainButton(screen).props.onClick(); await settle(); } finally { globalThis.setTimeout = later; }
  assert.match(screen.text(), /✓ Updated!/);
  assert.doesNotMatch(screen.text(), /Added to gallery/);
});

test("Edit Artwork: (a) its button says Save changes, and Admin is told while something typed is not saved; (b) Update, as before", async () => {
  const a = await form({ saving: "button" });
  assert.equal(a.screen.text(mainButton(a.screen)), "Save changes");
  assert.equal(a.told.at(-1), 0, "nothing typed yet");
  a.screen.type(a.screen.find(x => x.type === "input" && x.props.value === "Ocean Test")[0], "Ocean Test two"); await settle();
  assert.equal(a.told.at(-1), 1);
  const b = await form();
  assert.equal(b.screen.text(mainButton(b.screen)), "Update");
});

test("Edit Artwork: a new category that couldn't be saved is said, and not chosen", async () => {
  await quiet(async () => {
    const { screen } = await form({ updateData: async () => { throw new Error("denied"); } });
    const cat = screen.find(x => x.type === "select")[0];
    cat.props.onChange({ target: { value: "__new__" } }); await settle();
    screen.type(screen.find(x => x.type === "input" && x.props.placeholder === "Category name…")[0], "Sky"); await settle();
    await screen.press("Add"); await settle();
    assert.deepEqual(screen.alerts(), ["⚠ The new category wasn't saved. Please try again."]);
    assert.equal(screen.find(x => x.type === "select")[0].props.value, "__new__", "Sky is not chosen");
  });
});

async function panel(saving) {
  const seen = {};
  const Panel = await component("src/admin/AdminPanel.jsx", {
    "../lib/adminDb": { adminDb: fakeAdminDb({ Orders: [], Requests: [] }).adminDb },
    "../lib/orderRow": await load("src/lib/orderRow.js"), "../lib/artSaving": await load("src/lib/artSaving.js"),
    "../components/ErrorBoundary": { default: ({ children }) => children },
    "./DashboardTab": nothing, "./LeadsTab": nothing, "./ClientsTab": nothing, "./OrdersTab": nothing, "./RequestsTab": nothing, "./ArtFlipper": nothing,
    "./ItemForm": { default: (p) => { seen.form = p; return null; } }, "./ItemList": { default: (p) => { seen.list = p; return null; } },
    "./SettingsForm": { default: () => null, SETTINGS_SECTIONS: [["zelle", "Zelle"]] },
    "../utils/hover": { mouseHover: () => ({}), mouseOnly: (fn) => fn },
  });
  const went = [];
  let left = 0;
  const screen = draw(Panel, { data: DATA, tab: "items", setTab: (t) => { went.push(t); screen.give({ tab: t }); }, onBack: () => { left += 1; }, saving });
  await settle();
  return { screen, seen, went, left: () => left };
}

test("(a) button: leaving Artworks with changes not saved asks first, in the page; Stay keeps them, Leave goes", async () => {
  const { screen, seen, went, left } = await panel("button");
  assert.equal(typeof seen.list.onUnsaved, "function", "the list tells Admin what is not saved");
  seen.list.onUnsaved(1); await settle();
  screen.press("Dashboard");
  assert.deepEqual(went, [], "not gone yet");
  assert.match(screen.text(), /Artworks has changes that are not saved yet\. If you leave now, they are lost\./);
  screen.press("Stay here");
  assert.doesNotMatch(screen.text(), /not saved yet/);
  screen.press("← Back to Site");
  assert.equal(left(), 0);
  screen.press("Leave without saving");
  assert.equal(left(), 1, "left Admin");
  screen.press("Settings");
  assert.deepEqual(went, ["settings"], "the list stays on Settings: nothing is lost, nothing asked");
});

test("(a) button: a typed edit not saved asks before another piece replaces it", async () => {
  const { screen, seen } = await panel("button");
  seen.form.onUnsaved(1); await settle();
  seen.list.onEdit({ id: "a2" });
  assert.match(screen.text(), /not saved yet/);
});

test("(b) instant, and control: nothing not saved, nothing asked", async () => {
  const b = await panel("instant");
  b.seen.list.onUnsaved?.(1); await settle();
  b.screen.press("Dashboard");
  assert.deepEqual(b.went, ["dashboard"]);
  const a = await panel("button");
  a.screen.press("Dashboard");
  assert.deepEqual(a.went, ["dashboard"]);
});
