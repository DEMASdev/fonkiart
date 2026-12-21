// Admin, round B (2026-12-15): Admin's head on a phone, Settings' width on a computer, and Close in an order's window.
//  1. On a phone the pink bar, its three buttons and the tabs on three rows took about 235px before anything of the
//     page showed. Now: one pink bar with Menu (the same three, in the page), and the tabs on one line that slides.
//     A computer keeps the three buttons in the bar. Nothing is removed: each of the three goes where it went.
//  2. Settings on a computer sat in a 380px column (a fee line ran to seven lines beside empty space).
//  3. An order's window: Close floated over the insurance switch's "On" once the window was scrolled.
// The pictures and their measurements are the proof of the look; these keep it from sliding back.
// On 9f7a494 the whole file fails (none of this is there yet). FAKE data only. Run: node --test tests/adminHead.test.js
import { test } from "node:test";
import assert from "node:assert/strict";
import { component, draw, load, read, settle } from "./parts/screen.js";
import { fakeAdminDb } from "./parts/adminFake.js";
import { DATA, nothing } from "./parts/adminScreens.js";

async function panel(tab = "dashboard") {
  const went = [];
  const Panel = await component("src/admin/AdminPanel.jsx", {
    "../lib/adminDb": { adminDb: fakeAdminDb({ Orders: [], Requests: [] }).adminDb },
    "../lib/orderRow": await load("src/lib/orderRow.js"),
    "../components/ErrorBoundary": { default: ({ children }) => children },
    "./DashboardTab": nothing, "./LeadsTab": nothing, "./ClientsTab": nothing, "./OrdersTab": nothing, "./RequestsTab": nothing,
    "./ItemForm": nothing, "./ItemList": nothing, "./ArtFlipper": nothing, "./PrivacyTab": nothing,
    "./SettingsForm": { default: () => null, SETTINGS_GROUPS: [{ key: "payments", label: "Payments", sections: [["zelle", "Zelle"]] }] },
    "../utils/hover": { mouseHover: () => ({}), mouseOnly: (fn) => fn },
  });
  const screen = draw(Panel, { data: DATA, tab, setTab() {}, onBack: () => went.push("site"), onLogout: () => went.push("logout"), onViewRoom: () => went.push("room") });
  await settle();
  return { screen, went };
}
const THREE = ["🔑 Collectors Room", "← Back to Site", "Logout"];
const menuItems = (screen) => screen.find((n) => n.props.role === "menuitem").map((n) => screen.text(n));
const menuButton = (screen) => screen.find((n) => n.type === "button" && /admin-menu-btn/.test(n.props.className || ""))[0];

test("Menu opens the same three in the page, each goes where its button goes, and closes once one is picked", async () => {
  const { screen, went } = await panel();
  assert.equal(menuButton(screen).props["aria-expanded"], false);
  assert.deepEqual(menuItems(screen), [], "closed until tapped");
  for (const [i, where] of [[0, "room"], [1, "site"], [2, "logout"]]) {
    menuButton(screen).props.onClick(); await settle();
    assert.equal(menuButton(screen).props["aria-expanded"], true);
    assert.deepEqual(menuItems(screen), THREE, "the same three, in the same order");
    screen.find((n) => n.props.role === "menuitem")[i].props.onClick(); await settle();
    assert.equal(went.at(-1), where, THREE[i]);
    assert.deepEqual(menuItems(screen), [], "closed once picked");
  }
  menuButton(screen).props.onClick(); await settle();
  menuButton(screen).props.onClick(); await settle();
  assert.deepEqual(menuItems(screen), [], "a second tap on Menu closes it");
});

test("control: the computer's three buttons are still in the bar, each going where it went", async () => {
  const { screen, went } = await panel();
  const [bar] = screen.find((n) => n.props.className === "admin-top-actions");
  assert.deepEqual(screen.find((n) => n.type === "button", bar).map((b) => screen.text(b)), THREE);
  for (const label of THREE) screen.find((n) => n.type === "button" && screen.text(n) === label, bar)[0].props.onClick();
  assert.deepEqual(went, ["room", "site", "logout"]);
  assert.equal(bar.props.style, undefined, "no inline display: the phone's rule can hide them");
});

// The body of every rule for `sel` in `css`, in the 900px phone rule or outside any @media.
const css = read("src/index.css");
const phone = (() => { const at = css.indexOf("/* Admin's head on a phone"); assert.ok(at > 0, "the phone's head rules are there"); return css.slice(css.lastIndexOf("@media(max-width:900px){", at), css.indexOf("\n}", at)); })();
const ruleIn = (text, sel) => (text.match(new RegExp(`(?:^|\\n)\\s*${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{([^}]*)\\}`)) || [])[1] ?? "";
const px = (body, prop) => Number((body.match(new RegExp(`(?:^|;)\\s*${prop}:(\\d+)px`)) || [])[1]);

test("a phone: one bar (Menu, not three buttons), the tabs on one sliding line, every target 44px+, every word 16px+", () => {
  assert.match(phone, /^@media\(max-width:900px\)\{/, "inside the phone rule");
  assert.match(ruleIn(phone, ".admin-top"), /height:56px;flex-wrap:nowrap/);
  assert.match(ruleIn(phone, ".admin-top-actions"), /display:none/);
  assert.match(ruleIn(phone, ".admin-top-menu"), /display:block/);
  assert.match(ruleIn(phone, ".crm-tabs"), /flex-wrap:nowrap;overflow-x:auto/);
  assert.match(ruleIn(phone, ".crm-tabs.more-right"), /mask-image:linear-gradient\(to right/, "the edge fades where there are more");
  assert.ok(px(ruleIn(phone, ".admin-tab"), "min-height") >= 44 && px(ruleIn(phone, ".admin-tab"), "font-size") >= 16, "a tab: 44px+, 16px+");
  assert.ok(px(ruleIn(phone, ".admin-menu-item"), "min-height") >= 44 && px(ruleIn(phone, ".admin-menu-item"), "font-size") >= 16, "a menu line: 44px+, 16px+");
  assert.ok(px(ruleIn(phone, ".admin-top .admin-menu-btn"), "min-height") >= 44, "Menu: 44px+");
  assert.match(ruleIn(phone, ".admin-tab.active"), /font-weight:600;border-bottom-width:3px/, "the tab she is on, clear at a glance");
});

test("control: a computer keeps the three buttons in the bar, the tabs as they were, and no Menu", () => {
  assert.match(ruleIn(css, ".admin-top-actions"), /display:flex/);
  assert.match(ruleIn(css, ".admin-top-menu"), /display:none/);
  assert.match(ruleIn(css, ".crm-tabs"), /flex-wrap:wrap;overflow:visible/);
  assert.match(ruleIn(css, ".admin-top"), /height:56px/);
});

test("Settings on a computer: a wider column, only on Settings and only above the phone's 900px", async () => {
  assert.match(css, /@media \(min-width:901px\)\{ \.admin-body\.is-settings \{ grid-template-columns:minmax\(380px, min\(720px, 56%\)\) minmax\(0, 1fr\); \} \}/);
  for (const [tab, cls] of [["settings", "admin-body is-settings"], ["items", "admin-body"]]) {
    const { screen } = await panel(tab);
    assert.equal(screen.find((n) => /^admin-body\b/.test(n.props.className || ""))[0]?.props.className, cls, tab);
    screen.close();
  }
});

test("an order's window: the head (with Close) stays put and only the body scrolls, so Close never sits over it", () => {
  const tight = read("src/admin/adminTight.css");
  assert.match(ruleIn(tight, ".o-dlg"), /display:flex;flex-direction:column;[^]*overflow:hidden/);
  assert.match(ruleIn(tight, ".o-dlg-body"), /min-height:0;overflow-y:auto/);
  assert.match(ruleIn(tight, ".o-dlg-head"), /flex:none;[^]*padding:22px 126px 14px 26px/, "the head keeps Close's room on its right");
  assert.match(ruleIn(tight, ".o-dlg-close"), /position:absolute/);
  assert.doesNotMatch(tight, /\.o-dlg-close \{[^}]*sticky/, "never floating over the body again");
  const dlg = read("src/admin/OrderDialog.jsx");
  assert.ok(dlg.indexOf('className="o-dlg-close"') < dlg.indexOf('className="o-dlg-body"'), "Close comes before the body, in the head's place");
});
