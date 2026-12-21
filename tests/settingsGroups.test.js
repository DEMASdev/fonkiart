// Admin -> Settings, by purpose (Andy, 2026-12-21: "the settings menu grew too big , separate by purpose in submenus ...
// remember intuitive easy clean professional"). Sixteen sections in one list (a 16-line Section menu on the page, a
// 17-line fly-out under the Settings tab) became five groups: Payments, Shipping, Storefront, Marketing, Assistants.
//  1. One list (SETTINGS_GROUPS): every section in exactly one group, in the order decided, none lost, no emoji.
//  2. The page: the five groups, then the chosen group's sections, then its box. A group of one opens its section.
//  3. A jump from the Dashboard (Pending Tasks' "Go ->") picks the section AND its group.
//  4. The fly-out: the five and Pending Tasks; a click (a tap too) opens a group's sections, never a hover alone.
// On 0cbb4eb every test here fails (there are no groups yet). FAKE data only. Run: node --test tests/settingsGroups.test.js
import { test } from "node:test";
import assert from "node:assert/strict";
import { component, draw, load, part, read, settle } from "./parts/screen.js";
import { fakeAdminDb } from "./parts/adminFake.js";
import { DATA, nothing } from "./parts/adminScreens.js";

// The sixteen sections Settings had before the groups (0cbb4eb), by key: none may be lost.
const BEFORE = ["zelle", "venmo", "cashapp", "paypal", "coupon", "stripe", "ships", "social", "igshop", "cats", "covers", "seasons", "vote", "telegram", "aireader", "nav"];
const DECIDED = [
  ["payments", "Payments", ["zelle", "venmo", "cashapp", "paypal", "stripe", "coupon"]],
  ["shipping", "Shipping", ["ships"]],
  ["storefront", "Storefront", ["cats", "covers", "seasons", "nav"]],
  ["marketing", "Marketing", ["social", "igshop", "vote"]],
  ["assistants", "Assistants", ["telegram", "aireader"]],
];

// Each box's own piece says which box is showing: e.g. "[ShipsFrom]".
const marker = (name) => ({ default: () => `[${name}]` });
const given = (SETTINGS_UNREAD = {}) => ({
  "../constants": { NAV_ITEMS: [] }, "./CardStatus": marker("CardStatus"), "./CollectionCovers": marker("CollectionCovers"), "./SeasonsSettings": marker("SeasonsSettings"),
  "./PayOnSwitch": nothing, "./PayPalSettings": marker("PayPalSettings"), "./CollectionPins": nothing, "./LookVotes": marker("LookVotes"), "./ShipsFrom": marker("ShipsFrom"),
  "./InstagramShop": marker("InstagramShop"), "./TelegramSettings": marker("TelegramSettings"), "./AiReaderSettings": marker("AiReaderSettings"), "../lib/shopSettings": { SETTINGS_UNREAD },
});
const settingsModule = () => part("src/admin/SettingsForm.jsx", given());

async function page(props = {}) {
  const Form = (await settingsModule()).default;
  const screen = draw(Form, { data: { settings: {}, categories: ["Paintings"] }, updateData: async () => {}, ...props });
  await settle();
  const row = (cls) => screen.find((n) => n.type === "button" && String(n.props.className || "").split(" ")[0] === cls);
  const chosen = (cls) => row(cls).filter((b) => b.props["aria-current"] === "true").map((b) => screen.text(b));
  return { screen, groups: () => row("set-group").map((b) => screen.text(b)), sections: () => row("set-sec").map((b) => screen.text(b)),
    group: () => chosen("set-group"), section: () => chosen("set-sec"),
    pick: (cls, label) => { const [b] = row(cls).filter((x) => screen.text(x) === label); assert.ok(b, `a ${cls} "${label}"`); b.props.onClick(); } };
}

test("one list: every section in exactly one of the five groups, in the order decided; none lost; plain words, no emoji", async () => {
  const { SETTINGS_GROUPS, SETTINGS_SECTIONS } = await settingsModule();
  const groupOf = (k) => SETTINGS_GROUPS.find((g) => g.sections.some(([s]) => s === k));
  assert.deepEqual(SETTINGS_GROUPS.map((g) => [g.key, g.label, g.sections.map(([k]) => k)]), DECIDED);
  const keys = SETTINGS_GROUPS.flatMap((g) => g.sections.map(([k]) => k));
  assert.equal(new Set(keys).size, keys.length, "no section in two groups");
  assert.deepEqual([...keys].sort(), [...BEFORE].sort(), "the same sixteen sections as before: none lost, none added");
  assert.deepEqual(SETTINGS_SECTIONS, SETTINGS_GROUPS.flatMap((g) => g.sections), "SETTINGS_SECTIONS is the groups' list, so the two can never drift");
  for (const k of BEFORE) assert.equal(groupOf(k).sections.filter(([s]) => s === k).length, 1, `${k}: its group holds it once`);
  const labels = [...SETTINGS_GROUPS.map((g) => g.label), ...SETTINGS_SECTIONS.map(([, l]) => l)];
  assert.deepEqual(labels.filter((l) => /\p{Extended_Pictographic}/u.test(l)), [], "no emoji in a menu label");
  assert.ok(/\p{Extended_Pictographic}/u.test("💜 Zelle"), "control: the scan sees an emoji");
});

test("the page: five groups and Payments' six sections; Zelle's box first, as before; picking a section shows its box", async () => {
  const p = await page();
  assert.deepEqual(p.groups(), ["Payments", "Shipping", "Storefront", "Marketing", "Assistants"]);
  assert.deepEqual(p.group(), ["Payments"]);
  assert.deepEqual(p.sections(), ["Zelle", "Venmo", "Cash App", "PayPal", "Stripe", "Coupon discount"], "only the chosen group's sections");
  assert.deepEqual(p.section(), ["Zelle"]);
  assert.match(p.screen.text(), /💜 Zelle/, "Zelle's box, its own heading kept");
  assert.equal(p.screen.find((n) => n.type === "select" && n.props.value === "zelle").length, 0, "the 16-line Section menu is gone");
  p.pick("set-sec", "PayPal"); await settle();
  assert.deepEqual([p.group(), p.section()], [["Payments"], ["PayPal"]]);
  assert.match(p.screen.text(), /\[PayPalSettings\]/);
  assert.doesNotMatch(p.screen.text(), /💜 Zelle/, "one box at a time");
  p.screen.close();
});

test("choosing a group opens its first section; Shipping, a group of one, opens Ships from at once with no second row", async () => {
  const p = await page();
  p.pick("set-group", "Storefront"); await settle();
  assert.deepEqual([p.group(), p.sections(), p.section()], [["Storefront"], ["Categories", "Collection covers", "Seasons", "Navigation links"], ["Categories"]]);
  assert.match(p.screen.text(), /🗂 Categories/);
  p.pick("set-sec", "Seasons"); await settle();
  p.pick("set-group", "Storefront"); await settle();
  assert.deepEqual(p.section(), ["Seasons"], "a tap on the group she is in keeps her where she is");
  p.pick("set-group", "Shipping"); await settle();
  assert.deepEqual(p.group(), ["Shipping"]);
  assert.deepEqual(p.sections(), [], "no second row for one section");
  assert.match(p.screen.text(), /📦 Ships from[\s\S]*\[ShipsFrom\]/, "its box, at once: one tap, not two");
  for (const [g, first, box] of [["Marketing", "Social media", /📱 Social Media/], ["Assistants", "Telegram", /\[TelegramSettings\]/], ["Payments", "Zelle", /💜 Zelle/]]) {
    p.pick("set-group", g); await settle();
    assert.deepEqual([p.group(), p.section()], [[g], [first]]);
    assert.match(p.screen.text(), box, `${g}: ${first}'s box`);
  }
  p.screen.close();
});

test("a jump (Pending Tasks' Go ->, the Dashboard) picks the section and its group too", async () => {
  for (const [to, group, section, box] of [["seasons", "Storefront", "Seasons", /\[SeasonsSettings\]/], ["telegram", "Assistants", "Telegram", /\[TelegramSettings\]/], ["ships", "Shipping", null, /\[ShipsFrom\]/], ["stripe", "Payments", "Stripe", /\[CardStatus\]/]]) {
    let handled = 0;
    const p = await page({ jumpTo: to, onJumpHandled: () => { handled += 1; } });
    assert.deepEqual(p.group(), [group], `${to}: its group`);
    assert.deepEqual(p.section(), section ? [section] : [], `${to}: its section`);
    assert.match(p.screen.text(), box, `${to}: its box`);
    assert.equal(handled, 1, "the jump is said handled, once");
    p.screen.close();
  }
});

test("the page's two rows: real buttons a keyboard reaches, the chosen ones marked for a screen reader, no font under 16px, 44px to tap", () => {
  const form = read("src/admin/SettingsForm.jsx");
  assert.match(form, /<nav className="set-nav" aria-label="Settings">/);
  assert.match(form, /<button key=\{g\.key\} type="button" className=\{`set-group\$\{g === group \? " is-on" : ""\}`\} aria-current=\{g === group \? "true" : undefined\}/);
  assert.match(form, /<button key=\{k\} type="button" className=\{`set-sec\$\{k === section \? " is-on" : ""\}`\} aria-current=\{k === section \? "true" : undefined\}/);
  const css = read("src/admin/adminTight.css");
  const rule = (sel) => { const line = css.split("\n").find((l) => l.startsWith(`${sel} {`)); assert.ok(line, `${sel} is in adminTight.css`); return line; };
  for (const sel of [".set-group", ".set-sec"]) {
    assert.match(rule(sel), /min-height:var\(--a-field-h, 44px\)/, `${sel}: 44px to tap`);
    assert.match(rule(sel), /font-size:16px/, `${sel}: 16px`);
  }
  assert.match(rule(".set-groups"), /flex-wrap:wrap/, "the groups wrap on a phone, never a sideways scroll");
  assert.match(rule(".set-secs"), /flex-wrap:wrap/, "so do the sections");
  assert.match(css, /\.set-group:focus-visible, \.set-sec:focus-visible \{ outline:2px solid var\(--gold\)/, "the keyboard sees where it is");
  const sizes = [...css.slice(css.indexOf("/* ── Settings, by purpose")).matchAll(/font-size:(\d+)px/g)].map((m) => Number(m[1]));
  assert.ok(sizes.length >= 3 && sizes.every((n) => n >= 16), `every size 16px or more (${sizes})`);
});

// Admin's frame with the real groups; the Settings page stands in, keeping what it is given.
async function panel(tab = "dashboard") {
  const { SETTINGS_GROUPS } = await settingsModule();
  const seen = [], went = [];
  const Panel = await component("src/admin/AdminPanel.jsx", {
    "../lib/adminDb": { adminDb: fakeAdminDb({ Orders: [], Requests: [] }).adminDb },
    "../lib/orderRow": await load("src/lib/orderRow.js"),
    "../components/ErrorBoundary": { default: ({ children }) => children },
    "./DashboardTab": nothing, "./LeadsTab": nothing, "./ClientsTab": nothing, "./OrdersTab": nothing, "./RequestsTab": nothing,
    "./ItemForm": nothing, "./ItemList": nothing, "./ArtFlipper": nothing, "./PrivacyTab": nothing,
    "./SettingsForm": { default: (p) => { seen.push(p.jumpTo); return null; }, SETTINGS_GROUPS },
    "../utils/hover": await load("src/utils/hover.js"),
  });
  let screen = null;
  screen = draw(Panel, { data: DATA, tab, setTab: (t) => { went.push(t); screen.give({ tab: t }); }, onBack() {}, onLogout() {}, onViewRoom() {} });
  await settle();
  const [hold] = screen.find((n) => typeof n.props.onPointerEnter === "function" && n.children.some((k) => typeof k !== "string" && k.type === "button" && screen.text(k) === "Settings"));
  const fly = () => screen.find((n) => /\bset-fly\b/.test(n.props.className || ""))[0];
  const lines = () => fly() ? screen.find((n) => n.type === "button", fly()).map((b) => screen.text(b)) : [];
  const click = (label) => { const [b] = screen.find((n) => n.type === "button" && screen.text(n) === label, fly()); assert.ok(b, `"${label}" in the fly-out among: ${lines().join(" | ")}`); b.props.onClick(); };
  return { screen, hold, fly, lines, click, seen, went };
}

test("the fly-out: the five groups and Pending Tasks, not 17 lines; a click opens a group's sections under it, and a section opens Settings there", async () => {
  const f = await panel();
  assert.equal(f.fly(), undefined, "closed until a mouse comes");
  f.hold.props.onPointerEnter({ pointerType: "touch" }); await settle();
  assert.equal(f.fly(), undefined, "control: a finger does not open it (a phone has the same two rows on the Settings page)");
  f.hold.props.onPointerEnter({ pointerType: "mouse" }); await settle();
  assert.deepEqual(f.lines(), ["Payments", "Shipping", "Storefront", "Marketing", "Assistants", "Pending tasks"], "six lines");
  const head = (label) => f.screen.find((n) => n.type === "button" && n.props.className === "set-fly-head" && f.screen.text(n) === label)[0];
  assert.equal(head("Payments").props["aria-expanded"], false);
  assert.equal(head("Shipping").props["aria-expanded"], undefined, "a group of one opens nothing: it goes");
  assert.equal(typeof head("Payments").props.onPointerEnter, "undefined", "no hover-only path: a click (or a tap) opens a group");
  f.click("Payments"); await settle();
  assert.equal(head("Payments").props["aria-expanded"], true);
  assert.deepEqual(f.lines(), ["Payments", "Zelle", "Venmo", "Cash App", "PayPal", "Stripe", "Coupon discount", "Shipping", "Storefront", "Marketing", "Assistants", "Pending tasks"], "its sections, under it");
  f.click("Storefront"); await settle();
  assert.deepEqual(f.lines(), ["Payments", "Shipping", "Storefront", "Categories", "Collection covers", "Seasons", "Navigation links", "Marketing", "Assistants", "Pending tasks"], "one group open at a time");
  f.click("Seasons"); await settle();
  assert.deepEqual(f.went, ["settings"]);
  assert.equal(f.seen.at(-1), "seasons", "Settings opens on Seasons");
  assert.equal(f.fly(), undefined, "and the fly-out closes");
  f.screen.close();
});

test("the fly-out opens toward the room there is: leftward from its tab on a 1024px computer (it ran 50px past the edge), rightward where it fits", async () => {
  const f = await panel();
  const enter = (left, innerWidth) => {
    const was = globalThis.window;
    globalThis.window = { innerWidth };
    try { f.hold.props.onPointerEnter({ pointerType: "mouse", currentTarget: { getBoundingClientRect: () => ({ left }) } }); } finally { globalThis.window = was; }
  };
  enter(824, 1024); await settle();
  assert.match(f.fly().props.className, /\bis-leftward\b/, "824 + 240 runs past 1024: it opens leftward");
  f.hold.props.onPointerLeave({ pointerType: "mouse" }); await settle();
  enter(824, 1440); await settle();
  assert.doesNotMatch(f.fly().props.className, /is-leftward/, "control: at 1440 it opens rightward, under its tab");
  assert.match(read("src/admin/adminTight.css"), /\n\.set-fly\.is-leftward \{ right:0;left:auto; \}/);
  f.screen.close();
});

test("the fly-out: Shipping goes straight to Ships from; Pending tasks still goes to the Dashboard; leaving folds it back to the five", async () => {
  const f = await panel();
  f.hold.props.onPointerEnter({ pointerType: "mouse" }); await settle();
  f.click("Assistants"); await settle();
  assert.ok(f.lines().includes("Handwriting reader"));
  f.hold.props.onPointerLeave({ pointerType: "mouse" }); await settle();
  assert.equal(f.fly(), undefined, "closed when the mouse leaves");
  f.hold.props.onPointerEnter({ pointerType: "mouse" }); await settle();
  assert.deepEqual(f.lines(), ["Payments", "Shipping", "Storefront", "Marketing", "Assistants", "Pending tasks"], "back to the five");
  f.click("Shipping"); await settle();
  assert.deepEqual([f.went, f.seen.at(-1)], [["settings"], "ships"], "one click: Ships from");
  f.hold.props.onPointerEnter({ pointerType: "mouse" }); await settle();
  f.click("Pending tasks"); await settle();
  assert.deepEqual(f.went, ["settings", "dashboard"], "Pending tasks: the Dashboard, as before");
  f.screen.close();
});
