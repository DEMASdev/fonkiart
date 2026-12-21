// Andy, 2026-12-02: "also in the admin 2 orders on top, does not go away !!". The red number on Admin's
// Orders tab counted every Pending order in the database, and a card checkout that never finished paying
// is one: it stays Pending for good, while Admin -> Orders keeps it out of its list, its counts and its
// chips (a week in "Didn't finish paying", then nowhere). So the number named orders nobody could see or
// clear. And it was counted only when a tab was picked, so an order moved on under Orders stayed in it.
// Now the number counts what the Orders list counts (src/lib/orderRow.js listedOrders), the Orders and
// Requests screens tell it the moment their own counts change, and the Dashboard counts the same orders.
// Each test but the controls fails on 1f60725. FAKE data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { component, draw, load, settle } from "./parts/screen.js";
import { fakeAdminDb, order, unfinished } from "./parts/adminFake.js";
import { DATA, nothing, ordersTab } from "./parts/adminScreens.js";

// Admin's frame (AdminPanel), its tabs standing in: each one's props are kept in `seen`.
async function panel(tables, tab = "dashboard", opts) {
  const db = fakeAdminDb(tables, opts);
  const seen = {};
  const keepProps = (name) => ({ default: (p) => { seen[name] = p; return null; } });
  const Panel = await component("src/admin/AdminPanel.jsx", {
    "../lib/adminDb": { adminDb: db.adminDb },
    "../lib/orderRow": await load("src/lib/orderRow.js"),
    "../components/ErrorBoundary": { default: ({ children }) => children },
    "./DashboardTab": nothing, "./LeadsTab": nothing, "./ClientsTab": nothing,
    "./ItemForm": nothing, "./ItemList": nothing, "./ArtFlipper": nothing,
    "./OrdersTab": keepProps("orders"), "./RequestsTab": keepProps("requests"),
    "./SettingsForm": { default: () => null, SETTINGS_GROUPS: [{ key: "payments", label: "Payments", sections: [["zelle", "Zelle"]] }] },
    "./PrivacyTab": nothing, // Admin -> Privacy (tests/erasePerson.test.js draws it)
    "../utils/hover": { mouseHover: () => ({}), mouseOnly: (fn) => fn },
  });
  const screen = draw(Panel, { data: DATA, tab, setTab() {} });
  await settle();
  return { db, seen, screen };
}
const tabWords = (screen, name) => screen.buttons().find(b => b.startsWith(name));

test("the Orders tab's red number: only orders its list shows; card checkouts that never finished paying are not in it", async () => {
  // Two checkouts started and never paid (one 10 days ago, one 2 days ago), and a shipped order: the
  // Orders list has no Pending order, so there is no number.
  const { screen } = await panel({ Orders: [unfinished(1, 10), unfinished(2, 2), order(3, "shipped")], Requests: [] });
  assert.equal(tabWords(screen, "Orders"), "Orders", "no red number");
  // A real Pending order is counted, and only it.
  const two = await panel({ Orders: [unfinished(1, 10), unfinished(2, 2), order(3, "pending"), order(4, "paid")], Requests: [] });
  assert.equal(tabWords(two.screen, "Orders"), "Orders1");
});

test("control: a Pending order of the list counts, and the scan reads the tab's number", async () => {
  const { screen } = await panel({ Orders: [order(1, "pending"), order(2, "pending")], Requests: [{ id: 1, status: "new" }] });
  assert.equal(tabWords(screen, "Orders"), "Orders2");
  assert.equal(tabWords(screen, "Requests"), "Requests1");
});

test("while Orders or Requests is open, the red number follows what that screen counts, at once", async () => {
  const { screen, seen } = await panel({ Orders: [order(1, "pending"), order(2, "pending")], Requests: [{ id: 1, status: "new" }] }, "orders");
  assert.equal(typeof seen.orders?.onPending, "function", "Orders is told where to say its Pending count");
  seen.orders.onPending(0);
  assert.equal(tabWords(screen, "Orders"), "Orders", "both moved on under Orders: the number goes at once");
  const r = await panel({ Orders: [], Requests: [{ id: 1, status: "new" }, { id: 2, status: "new" }] }, "requests");
  assert.equal(typeof r.seen.requests?.onNew, "function", "Requests is told where to say how many are New");
  r.seen.requests.onNew(1);
  assert.equal(tabWords(r.screen, "Requests"), "Requests1");
});

test("Orders says its Pending count, the one on its Pending chip, and says it again when an order moves on", async () => {
  const said = [];
  const { screen } = await ordersTab({ Orders: [unfinished(1, 10), unfinished(2, 2), order(3, "pending"), order(4, "paid")], Clients: [] }, { onPending: (n) => said.push(n) });
  assert.equal(said.at(-1), 1, "one Pending order in the list (the two unfinished checkouts are not)");
  assert.match(screen.text(), /Pending ?1/, "the same 1 on the Pending chip");
  const pending = screen.find(n => n.type === "select" && n.props["aria-label"] === "Status" && n.props.value === "pending");
  assert.equal(pending.length, 1, "the list's one Pending order");
  pending[0].props.onChange({ target: { value: "confirmed" } }); await settle();
  assert.equal(said.at(-1), 0, "moved on to Confirmed: nothing Pending");
});

test("Requests says how many are New, and says it again when one is answered", async () => {
  const db = fakeAdminDb({ Requests: [{ id: 1, name: "Ana Test", email: "ana@example.com", message: "Hello", status: "new" }, { id: 2, name: "Bo Test", email: "bo@example.com", message: "Hi", status: "completed" }] });
  const said = [];
  const Tab = await component("src/admin/RequestsTab.jsx", {
    "../lib/adminDb": { adminDb: db.adminDb, adminAction: async () => ({ messages: [] }) },
    "../components/ThreadBubble": nothing, "./AskRow": nothing,
  });
  const screen = draw(Tab, { onNew: (n) => said.push(n) });
  await settle();
  assert.equal(said.at(-1), 1);
  screen.find(n => n.type === "button" && n.props.className?.startsWith("rq-card"))[0].props.onClick(); await settle();
  screen.find(n => n.type === "select" && n.props.className === "rq-status")[0].props.onChange({ target: { value: "completed" } }); await settle();
  assert.equal(said.at(-1), 0, "marked Completed: none New");
  screen.close();
});

test("Dashboard: Total Orders and Pending count the orders the Orders list shows", async () => {
  const db = fakeAdminDb({ Orders: [unfinished(1, 10), unfinished(2, 2), order(3, "pending"), order(4, "paid", { amount: 500 })], Leads: [], Clients: [], Requests: [] });
  const Dash = await component("src/admin/DashboardTab.jsx", {
    "lucide-react": { RefreshCw: () => null },
    "../lib/adminDb": { adminDb: db.adminDb },
    "./AdminTasksWidget": nothing,
    "../lib/orderStatus": await load("src/lib/orderStatus.js"),
    "../lib/orderRow": await load("src/lib/orderRow.js"),
    "../lib/adminAuth": await load("src/lib/adminAuth.js"),
  });
  const screen = draw(Dash, { goToTab() {}, goToSettings() {} });
  await settle();
  assert.match(screen.text(), /Total Orders 2 1 pending · 0 confirmed · 1 paid/);
  assert.match(screen.text(), /Revenue \(All Time\) \$500/, "control: the money is as before");
  assert.match(screen.text(), /Pending 1 Confirmed 0 Paid 1/, "Orders by Status: the same 1 Pending");
  screen.close();
});

test("the rule itself: listedOrders is Admin -> Orders' main list, pendingCount its Pending chip", async () => {
  const { listedOrders, pendingCount } = await load("src/lib/orderRow.js");
  const all = [unfinished(1, 10), unfinished(2, 2), order(3, "pending"), order(4, "confirmed"), unfinished(5, 1, { status: "paid" })];
  assert.deepEqual(listedOrders(all).map(o => o.id), [3, 4, 5], "a paid card checkout is a normal order");
  assert.equal(pendingCount(all), 1);
  assert.equal(pendingCount(null), 0);

});
