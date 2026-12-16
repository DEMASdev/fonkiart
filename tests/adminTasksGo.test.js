// Admin -> Dashboard -> Pending Tasks: "Set your Venmo handle in Settings" and "Set your Cash App cashtag
// in Settings" each had Go -> open Settings on Zelle (src/constants.js ADMIN_TASKS), though Settings has a
// Venmo and a Cash App section of its own. Go -> now opens the section its words name. The first test
// fails on 1f60725; the second is the control. FAKE data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { component, draw, part, settle } from "./parts/screen.js";

const icon = () => null;
const constants = () => part("src/constants.js", { "lucide-react": { Home: icon, LayoutGrid: icon, Handshake: icon, Mail: icon, Heart: icon, Sparkles: icon, Tag: icon, Archive: icon, Layers: icon, Image: icon } });

async function widget() {
  const c = await constants();
  const Widget = await component("src/admin/AdminTasksWidget.jsx", { "../constants": c, "../lib/keep": { keep: { set() {} }, keptJson: (_k, d) => d } });
  const went = [];
  const screen = draw(Widget, { goToTab: (t) => went.push(["tab", t]), goToSettings: (s) => went.push(["settings", s]) });
  await settle();
  // Each "Go ->" with the task it sits on.
  const go = screen.find(x => x.type === "span" && typeof x.props.onClick === "function" && screen.text(x) === "Go →");
  const tasks = c.ADMIN_TASKS.filter(t => t.action);
  assert.equal(go.length, tasks.length, "one Go -> per task that has somewhere to go");
  const where = {};
  go.forEach((g, i) => { went.length = 0; g.props.onClick(); where[tasks[i].text] = went[0]; });
  return { c, where };
}

test("Pending Tasks: Go -> on the Venmo and Cash App tasks opens Venmo and Cash App, not Zelle", async () => {
  const { where } = await widget();
  assert.deepEqual(where["Set your Venmo handle in Settings"], ["settings", "venmo"]);
  assert.deepEqual(where["Set your Cash App cashtag in Settings"], ["settings", "cashapp"]);
  assert.deepEqual(where["Add your PayPal in Settings"], ["settings", "paypal"], "PayPal opens PayPal");
});

test("control: every Go -> into Settings names a section Settings has; Zelle still opens Zelle", async () => {
  const { c, where } = await widget();
  const { SETTINGS_SECTIONS } = await part("src/admin/SettingsForm.jsx", { "../constants": c, "./CardStatus": { default: () => null }, "./CollectionCovers": { default: () => null }, "./SeasonsSettings": { default: () => null }, "./PayOnSwitch": { default: () => null }, "./PayPalSettings": { default: () => null }, "./CollectionPins": { default: () => null }, "./LookVotes": { default: () => null }, "./ShipsFrom": { default: () => null }, "./InstagramShop": { default: () => null }, "./TelegramSettings": { default: () => null }, "./AiReaderSettings": { default: () => null }, "../lib/shopSettings": { SETTINGS_UNREAD: {} } });
  const sections = SETTINGS_SECTIONS.map(([id]) => id);
  for (const [text, [kind, to]] of Object.entries(where)) if (kind === "settings") assert.ok(sections.includes(to), `${text}: ${to} is a Settings section`);
  assert.deepEqual(where["Confirm Zelle contact is correct"], ["settings", "zelle"]);
});
