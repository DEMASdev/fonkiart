// DEMAS 1578, Andy 2026-12-02: Admin said the shop's own email "is waiting for access ... could not find
// where is and why is it there !! ... it is not intuitive at all". What the code does: the shop's "Request
// Access" form (src/components/AuthModal.jsx) emails a sign-in link at once, and the link opens the
// Collectors Room (src/lib/landing.js); it also notes the email in Leads as "collectors-request"
// (api/_lib/storeOps.js opCollectors). Admin -> Dashboard then called every one of those "Waiting for
// Access", though nobody waits and Admin has no way to let anyone in or refuse them. And the shop's own
// address was noted like anyone's, the moment the shop signed itself into its own Room.
// Now: the shop's own address is never noted, nor shown; the box says what happened and where they are.
// Each test but the controls fails on 1f60725. FAKE data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { component, draw, load, settle } from "./parts/screen.js";
import { fakeAdminDb } from "./parts/adminFake.js";
import { nothing } from "./parts/adminScreens.js";
import { opCollectors } from "../api/_lib/storeOps.js";
import { ADMIN_EMAIL as SERVER_ADMIN_EMAIL } from "../api/_lib/adminSecret.js";

test("Request Access: the shop's own address is never noted as somebody asking, in any capitals", async () => {
  for (const email of ["fonkiart@gmail.com", "FonkiArt@Gmail.com"]) {
    const db = fakeAdminDb({ Leads: [] });
    assert.deepEqual(await opCollectors(db.adminDb, { email, source: "collectors-request" }), { ok: true });
    assert.deepEqual(db.writes(), [], `${email}: nothing noted`);
  }
});

test("control: anyone else who asks is noted, once", async () => {
  const db = fakeAdminDb({ Leads: [] });
  await opCollectors(db.adminDb, { email: "ana@example.com", source: "collectors-request" });
  await opCollectors(db.adminDb, { email: "ana@example.com", source: "collectors-request" });
  assert.deepEqual(db.rows.Leads.map(l => [l.email, l.source]), [["ana@example.com", "collectors-request"]]);
});

async function dashboard(leads) {
  const db = fakeAdminDb({ Orders: [], Clients: [], Requests: [], Leads: leads });
  const Dash = await component("src/admin/DashboardTab.jsx", {
    "lucide-react": { RefreshCw: () => null },
    "../lib/adminDb": { adminDb: db.adminDb },
    "./AdminTasksWidget": nothing,
    "../lib/orderStatus": await load("src/lib/orderStatus.js"),
    "../lib/orderRow": await load("src/lib/orderRow.js"),
    "../lib/adminAuth": await load("src/lib/adminAuth.js"),
  });
  const went = [];
  const screen = draw(Dash, { goToTab: (t) => went.push(t), goToSettings() {} });
  await settle();
  return { screen, went };
}
const asked = (id, email) => ({ id, email, source: "collectors-request", created_at: "2026-12-01T12:00:00Z" });

test("Dashboard: the box says who asked for the Collectors Room and what happened, never 'waiting', never the shop itself", async () => {
  // Already in the database before this fix: the shop's own row stays there (nothing is deleted), unshown.
  const { screen, went } = await dashboard([asked(1, "fonkiart@gmail.com"), asked(2, "ana@example.com")]);
  const text = screen.text();
  assert.doesNotMatch(text, /fonkiart@gmail\.com/i, "the shop is not listed");
  assert.doesNotMatch(text, /waiting for access/i, "nobody waits");
  assert.match(text, /Waiting for Payment/, "control: the scan reads the Dashboard");
  assert.match(text, /1 person asked for the Collectors Room/);
  assert.match(text, /Each one was emailed a sign-in link right away\. The link lets them in: nobody has to approve them\./);
  assert.match(text, /ana@example\.com/);
  assert.match(text, /In Leads, their Source says collectors-request\./, "where they are");
  screen.press("View in Leads →");
  assert.deepEqual(went, ["leads"]);
  screen.close();
});

test("Dashboard: only the shop's own address asked: no box at all", async () => {
  const { screen } = await dashboard([asked(1, "FONKIART@gmail.com")]);
  assert.doesNotMatch(screen.text(), /Collectors Room|View in Leads/);
  screen.close();
});

test("control: two people, said as people", async () => {
  const { screen } = await dashboard([asked(1, "ana@example.com"), asked(2, "bo@example.com")]);
  assert.match(screen.text(), /2 people asked for the Collectors Room/);
  screen.close();
});

test("the browser's shop address is the server's", async () => {
  const { ADMIN_EMAIL } = await load("src/lib/adminAuth.js");
  assert.equal(ADMIN_EMAIL, SERVER_ADMIN_EMAIL);
});
