// Admin's lists said "No orders", "No clients yet", "No requests yet", "No leads yet" and the Dashboard
// showed $0 and 0s when they could not be read at all: Admin's database (src/lib/adminDb.js) answers a
// failure with { error } and never throws, and each screen read only `data`. The Dashboard even had
// "Could not load dashboard" built, which could never show. Now each one says it couldn't load, keeps
// "Try again" in reach, and never shows a failure as an empty list. Each test but the controls fails on
// 1f60725. FAKE data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { component, draw, load, part, quiet, settle } from "./parts/screen.js";
import { fakeAdminDb, order } from "./parts/adminFake.js";
import { addressBits, nothing, ordersTab } from "./parts/adminScreens.js";

const once = () => part("src/lib/useOnce.js");
const askRow = async () => ({ default: (await part("src/admin/AskRow.jsx", { "../lib/useOnce": await once() })).default });

async function screenOf(file, given, props = {}) {
  const Tab = await component(file, given);
  const screen = draw(Tab, props);
  await settle();
  return screen;
}
const retry = async (screen) => { await screen.press("Try again"); await settle(); };

test("Orders: a list that couldn't be read is said, never 'No orders'; Try again reads it; its count is not told until then", async () => {
  await quiet(async () => {
    const fail = { "Orders.select": "timeout" };
    const said = [];
    const { screen } = await ordersTab({ Orders: [order(1, "pending")], Clients: [] }, { opts: { fail }, onPending: (n) => said.push(n) });
    assert.deepEqual(screen.alerts().map(a => a.replace(/ Try again$/, "")), ["⚠ The orders couldn't be loaded just now (timeout)."]);
    assert.doesNotMatch(screen.text(), /No orders match/);
    assert.deepEqual(said, [], "no count from a list that wasn't read");
    delete fail["Orders.select"];
    await retry(screen);
    assert.deepEqual(screen.alerts(), []);
    assert.match(screen.text(), /Test Piece 1/);
    assert.deepEqual(said, [1]);
  });
});

test("Requests, Clients and Leads: a list that couldn't be read is said, never as empty; Try again reads it", async () => {
  await quiet(async () => {
    const cases = [
      ["Requests", "src/admin/RequestsTab.jsx", (db) => ({ "../lib/adminDb": { adminDb: db, adminAction: async () => ({ messages: [] }) }, "../components/ThreadBubble": nothing, "./AskRow": nothing }),
        { id: 1, name: "Ana Test", email: "ana@example.com", message: "Hello", status: "new" }, /No requests yet/, /Ana Test/],
      ["Clients", "src/admin/ClientsTab.jsx", async (db) => ({ ...(await addressBits()), "../lib/adminDb": { adminDb: db, adminAction: async () => ({ ok: true }) }, "../components/PasswordInput": nothing, "../components/PasswordRules": nothing,
        "../components/CopyButton": nothing, "../lib/pwRules": { pwRulesMet: () => true }, "../lib/newPassword": { makePassword: () => "", collectorNote: () => "" }, "./AskRow": await askRow(), "../lib/useOnce": await once() }),
        { id: 1, name: "Bo Test", email: "bo@example.com" }, /No clients yet/, /Bo Test/],
      ["Leads", "src/admin/LeadsTab.jsx", async (db) => ({ "../lib/adminDb": { adminDb: db, adminAction: async () => ({ emails: [] }) }, "./AskRow": await askRow(), "../lib/useOnce": await once(),
        "../utils/helpers": { generateCouponCode() {} }, "../lib/couponSize": await load("src/lib/couponSize.js") }),
        { id: 1, email: "cy@example.com", coupon_code: null }, /No leads yet/, /cy@example\.com/],
    ];
    for (const [table, file, given, row, empty, shown] of cases) {
      const fail = { [`${table}.select`]: "timeout" };
      const db = fakeAdminDb({ [table]: [row] }, { fail });
      const screen = await screenOf(file, await given(db.adminDb), table === "Leads" ? { discount: 15 } : {});
      assert.equal(screen.alerts().length, 1, `${table}: one message`);
      assert.match(screen.alerts()[0], new RegExp(`The ${table.toLowerCase()} couldn't be loaded just now \\(timeout\\)\\.`), table);
      assert.doesNotMatch(screen.text(), empty, `${table}: not shown as empty`);
      delete fail[`${table}.select`];
      await retry(screen);
      assert.deepEqual(screen.alerts(), [], `${table}: read now`);
      assert.match(screen.text(), shown, table);
      screen.close();
    }
  });
});

test("Dashboard: counts that couldn't be read say 'Could not load dashboard', never $0 and 0s; retry reads them", async () => {
  await quiet(async () => {
    const fail = { "Orders.select": "timeout" };
    const db = fakeAdminDb({ Orders: [order(1, "paid", { amount: 700 })], Leads: [], Clients: [], Requests: [] }, { fail });
    const screen = await screenOf("src/admin/DashboardTab.jsx", { "lucide-react": { RefreshCw: () => null }, "../lib/adminDb": { adminDb: db.adminDb }, "./AdminTasksWidget": nothing,
      "../lib/orderStatus": await load("src/lib/orderStatus.js"), "../lib/orderRow": await load("src/lib/orderRow.js"), "../lib/adminAuth": await load("src/lib/adminAuth.js") }, { goToTab() {}, goToSettings() {} });
    assert.match(screen.text(), /Could not load dashboard/);
    assert.doesNotMatch(screen.text(), /Revenue/);
    delete fail["Orders.select"];
    await screen.press("retry"); await settle();
    assert.match(screen.text(), /Revenue \(All Time\) \$700/);
    screen.close();
  });
});
