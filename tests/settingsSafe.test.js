// The shop's settings are never saved by the site itself (src/lib/shopSettings.js). One failed read in
// the browser signed in to Admin used to write that browser's old copy, or the built-in ones, over the
// shop's real ones. FAKE data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { load, read, quiet, component, draw, settle } from "./parts/screen.js";

const ROW = { id: 1, zelleContact: "shop-zelle@example.com", couponDiscount: 20, categories: ["Paintings"] };
function shop({ answer = { data: ROW, error: null } } = {}) {
  const wrote = [], world = { answer };
  const reads = { from: () => ({ select: () => ({ eq: () => ({ single: async () => { if (world.answer instanceof Error) throw world.answer; return structuredClone(world.answer); } }) }) }) };
  const writes = { from: (table) => ({ upsert: async (row, how) => { wrote.push([table, row, how]); return { error: world.refuse || null }; } }) };
  return { world, wrote, db: reads, admin: writes };
}
const BAD = [
  ["the read is refused", { data: null, error: { message: "no" } }], ["no internet", new Error("fetch failed")],
  ["an empty answer", { data: null, error: null }],
  ["refused, with half an answer", { data: { id: 1, categories: ["Half"] }, error: { message: "no" } }],
];

test("settings read: the shop's own row, and nothing is written by reading it", async () => {
  const { shopSettings } = await load("src/lib/shopSettings.js");
  const s = shop();
  const got = await shopSettings({ ...s, otherCategories: ["Built in"] }).load();
  assert.deepEqual(got.categories, ["Paintings"]);
  assert.deepEqual([got.settings.zelleContact, got.settings.couponDiscount, "id" in got.settings, "categories" in got.settings], ["shop-zelle@example.com", 20, false, false]);
  assert.deepEqual(s.wrote, []);
  const none = shop({ answer: { data: { id: 1, categories: null }, error: null } });
  assert.deepEqual((await shopSettings({ ...none, otherCategories: ["Built in"] }).load()).categories, ["Built in"], "a shop with no list of its own");
});

for (const [why, answer] of BAD) {
  test(`settings NOT read (${why}): nothing is written, and Admin can't save over them until a read works`, async () => {
    await quiet(async () => {
      const { shopSettings, SETTINGS_UNREAD } = await load("src/lib/shopSettings.js");
      const s = shop({ answer });
      const mine = shopSettings(s);
      assert.equal(await mine.load(), null, "none");
      await assert.rejects(mine.save({ zelleContact: "" }, []), (e) => e.message === SETTINGS_UNREAD);
      assert.deepEqual(s.wrote, [], "not one write");
      s.world.answer = { data: ROW, error: null }; // the reload that works
      await mine.load();
      await mine.save({ zelleContact: "new@example.com", navVisible: {} }, ["A"]);
      assert.deepEqual(s.wrote, [["Settings", { id: 1, zelleContact: "new@example.com", categories: ["A"] }, { onConflict: "id" }]], "control: then it saves, once, without the browser's own menu choice");
    });
  });
}

test("a save the shop refuses is thrown, so Admin says it", async () => {
  await quiet(async () => {
    const { shopSettings } = await load("src/lib/shopSettings.js");
    const s = shop();
    const mine = shopSettings(s);
    await mine.load();
    s.world.refuse = { message: "denied" };
    await assert.rejects(mine.save({}, []), (e) => e.message === "denied");
  });
});

test("the site: it reads them as it opens, and the only save is the one Admin asks for", () => {
  const app = read("src/App.jsx");
  assert.match(app, /const shop = shopSettings\(\{ db: supabase, admin: adminDb, otherCategories: DEFAULT_CATEGORIES \}\);/);
  assert.equal((app.match(/shop\.save\(/g) || []).length, 1);
  assert.match(app, /const updateData = [\s\S]{0,400}?if \(rest\.settings \|\| rest\.categories\) await shop\.save\(next\.settings, next\.categories\);/);
  assert.doesNotMatch(app, /from\("Settings"\)|saveSettings/, "no other road to that row");
  const open = app.slice(app.indexOf("const init = async"), app.indexOf("init();"));
  assert.doesNotMatch(open, /save\w*\(/, "opening the site saves nothing");
});

test("Admin -> Settings says it plainly, and it stays on the screen", async () => {
  const { SETTINGS_UNREAD } = await load("src/lib/shopSettings.js");
  const Form = await component("src/admin/SettingsForm.jsx", { "../constants": { NAV_ITEMS: [] }, "./CardStatus": { default: () => null }, "./CollectionCovers": { default: () => null }, "./SeasonsSettings": { default: () => null }, "./PayOnSwitch": { default: () => null }, "./PayPalSettings": { default: () => null }, "./CollectionPins": { default: () => null }, "./LookVotes": { default: () => null }, "./ShipsFrom": { default: () => null }, "./InstagramShop": { default: () => null }, "./TelegramSettings": { default: () => null }, "./AiReaderSettings": { default: () => null }, "../lib/shopSettings": { SETTINGS_UNREAD } });
  const say = async (why) => quiet(async () => {
    const screen = draw(Form, { data: { settings: {}, categories: [] }, updateData: async () => { throw new Error(why); } });
    await screen.find((n) => n.type === "button" && /Save/.test(screen.text(n)))[0].props.onClick();
    await settle();
    return screen.text();
  });
  assert.ok((await say(SETTINGS_UNREAD)).includes(SETTINGS_UNREAD));
  assert.match(await say("denied"), /Error saving settings\. Please try again\./, "control: any other failure, as before");
});
