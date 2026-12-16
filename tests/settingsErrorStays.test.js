// Admin -> Settings: a save that didn't work stays on the screen until her next save or until she
// closes it. It used to vanish after 5 seconds, so Aliana could look up and miss that nothing was
// saved. FAKE data only.
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { load, quiet, component, draw, settle } from "./parts/screen.js";

const FAILED = "Error saving settings. Please try again.";

// answers: one per save, in order: null saves, a string fails with that message.
async function settings(answers) {
  const { SETTINGS_UNREAD } = await load("src/lib/shopSettings.js");
  const Form = await component("src/admin/SettingsForm.jsx", { "../constants": { NAV_ITEMS: [] }, "./CardStatus": { default: () => null }, "./CollectionCovers": { default: () => null }, "./LookVotes": { default: () => null }, "./ShipsFrom": { default: () => null }, "./InstagramShop": { default: () => null }, "./TelegramSettings": { default: () => null }, "./AiReaderSettings": { default: () => null }, "./SeasonsSettings": { default: () => null }, "./PayOnSwitch": { default: () => null }, "./PayPalSettings": { default: () => null }, "./CollectionPins": { default: () => null }, "../lib/shopSettings": { SETTINGS_UNREAD } });
  const screen = draw(Form, {
    data: { settings: { zelleContact: "shop-zelle@example.com" }, categories: ["Paintings"] },
    updateData: async () => { const why = answers.shift(); if (why) throw new Error(why); },
  });
  const save = () => quiet(async () => { await screen.press("Save All Settings"); await settle(); });
  return { screen, save, SETTINGS_UNREAD };
}

test("a save that didn't work is still on the screen a minute later, right above the Save button", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const { screen, save } = await settings(["denied"]);
    await save();
    assert.ok(screen.text().includes(FAILED));
    mock.timers.tick(60_000);
    assert.ok(screen.text().includes(FAILED), "still there a minute later: she can't miss it");
    assert.deepEqual(screen.alerts(), [FAILED], "said as an alert, so a screen reader says it too");
    const [box] = screen.find((n) => n.children.some((k) => typeof k !== "string" && k.type === "button" && screen.text(k) === "Save All Settings"));
    const kids = box.children.filter((k) => typeof k !== "string");
    const at = kids.findIndex((k) => k.type === "button" && screen.text(k) === "Save All Settings");
    assert.ok(at > 0 && screen.text(kids[at - 1]).includes(FAILED), "right above the Save button, where her finger is");
    screen.close();
  } finally { mock.timers.reset(); }
});

test("she can close it herself, and her next save clears it: a failure shows again, a success says ✓ Settings saved.", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const { screen, save } = await settings(["denied", "denied", null]);
    await save();
    screen.press("Close");
    assert.ok(!screen.text().includes(FAILED), "Close takes it away");
    await save();
    assert.ok(screen.text().includes(FAILED), "the next save that fails says so again");
    await save();
    assert.ok(!screen.text().includes(FAILED), "the next save that works clears it");
    assert.match(screen.text(), /✓ Settings saved\./);
    screen.close();
  } finally { mock.timers.reset(); }
});

test("an old ✓ Settings saved. never sits beside a save that just failed", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const { screen, save } = await settings([null, "denied"]);
    await save();
    assert.match(screen.text(), /✓ Settings saved\./);
    await save();
    assert.ok(screen.text().includes(FAILED));
    assert.doesNotMatch(screen.text(), /✓ Settings saved\./, "only the true one shows");
    screen.close();
  } finally { mock.timers.reset(); }
});

test("control: ✓ Settings saved. still goes after 3 seconds, and the shop's 'couldn't be read' words stay, both as before", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const ok = await settings([null]);
    await ok.save();
    mock.timers.tick(2999);
    assert.match(ok.screen.text(), /✓ Settings saved\./);
    mock.timers.tick(1);
    assert.doesNotMatch(ok.screen.text(), /✓ Settings saved\./);
    ok.screen.close();
    const unread = await settings([]);
    unread.screen.close();
    const { screen, save } = await settings([unread.SETTINGS_UNREAD]);
    await save();
    mock.timers.tick(60_000);
    assert.ok(screen.text().includes(unread.SETTINGS_UNREAD));
    screen.close();
  } finally { mock.timers.reset(); }
});
