// Admin's "Revenue (This Month)" counted a sale in the month its ORDER was made (DashboardTab:
// paid.filter(o => o.created_at >= monthStart)), so an order placed Nov 30 and paid Dec 2 counted in
// November. Andy, 2026-12-03: "the day the money came in ! .... bird in hand not flying !".
// Now Orders.paid_at (db/2026-12-03-paid-at.sql) keeps the day an order turned paid, written once by the
// server (api/_lib/paidAt.js: Stripe's flips in storeOps.js / cartCheckout.js, and the admin's query door),
// never moved after, and the Dashboard counts by it (src/lib/revenue.js). Until the SQL is run nothing
// changes but the box's small line, which says it counts by order date.
// The tests marked "fails before" fail on 229d713. FAKE data only: Stripe and Supabase are stand-ins, no
// email is sent, nothing real is read or written.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { component, draw, load, settle } from "./parts/screen.js";
import { fakeAdminDb, order } from "./parts/adminFake.js";
import { nothing } from "./parts/adminScreens.js";
import { STORE_OPS } from "../api/_lib/storeOps.js";
import { issueAdminToken } from "../api/_lib/adminToken.js";
import adminHandler from "../api/admin.js";
import { recordQuery } from "../src/lib/adminQuery.js";
import { statusChange } from "../src/lib/orderStatus.js";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const realFetch = globalThis.fetch;
const realConsole = { log: console.log, warn: console.warn, error: console.error };
let logs;
beforeEach(() => {
  logs = [];
  console.log = console.warn = console.error = (...a) => logs.push(a.map(String).join(" "));
});
afterEach(() => {
  globalThis.fetch = realFetch;
  Object.assign(console, realConsole);
});
const isoNear = (value, before, after) => typeof value === "string" && Date.parse(value) >= before && Date.parse(value) <= after;

// ── the rule: src/lib/revenue.js ────────────────────────────────────────────────────────
const local = (y, m, d, h = 12) => new Date(y, m - 1, d, h).toISOString();
const DEC_3 = new Date(2026, 11, 3, 15);

test("fails before: an order made Nov 30 and paid Dec 2 counts in December, not November; an unpaid order counts nowhere", async () => {
  const { revenueOf } = await load("src/lib/revenue.js");
  const orders = [
    { id: 1, status: "paid", amount: 400, created_at: local(2026, 11, 30), paid_at: local(2026, 12, 2, 10) },
    { id: 2, status: "shipped", amount: 900, created_at: local(2026, 11, 2), paid_at: local(2026, 11, 3) },
    // Unpaid, whatever dates it carries: Confirmed, Pending, a bank payment still clearing, and one paid then set back by hand.
    { id: 3, status: "confirmed", amount: 700, created_at: local(2026, 12, 1), paid_at: null },
    { id: 4, status: "pending", amount: 50, created_at: local(2026, 12, 2), paid_at: local(2026, 12, 2) },
    { id: 5, status: "processing", amount: 60, created_at: local(2026, 12, 2), paid_at: null },
  ];
  const dec = revenueOf(orders, { now: DEC_3 });
  assert.deepEqual([dec.month, dec.allTime, dec.byOrderDate, dec.note], [400, 1300, 0, "By date of payment"]);
  const nov = revenueOf(orders, { now: new Date(2026, 10, 30, 23) });
  assert.equal(nov.month, 900, "November: only what was paid in November");
  assert.equal(revenueOf(orders.slice(2), { now: DEC_3 }).allTime, 0, "unpaid: in no month, and not in All Time");
});

test("a sale paid before payment dates were kept counts on its order date, and the line says how many; no column: all by order date, said", async () => {
  const { revenueOf, revenueNote } = await load("src/lib/revenue.js");
  const old = { id: 6, status: "delivered", amount: 250, created_at: local(2026, 12, 1), paid_at: null };
  const fresh = { id: 7, status: "paid", amount: 100, created_at: local(2026, 11, 28), paid_at: local(2026, 12, 2) };
  const both = revenueOf([old, fresh], { now: DEC_3 });
  assert.deepEqual([both.month, both.byOrderDate, both.note], [350, 1, "By date of payment (order date for 1 earlier sale)"]);
  assert.equal(revenueNote({ dated: true, byOrderDate: 2 }), "By date of payment (order date for 2 earlier sales)");
  const notThere = revenueOf([{ ...fresh, paid_at: undefined }, old], { now: DEC_3, dated: false });
  assert.deepEqual([notThere.month, notThere.note], [250, "By order date: payment dates are not yet recorded"], "the Nov 28 order counts in November, as before");
  for (const note of [both.note, notThere.note, revenueNote({ dated: true })]) assert.doesNotMatch(note, /\b(you|your|we|don't|isn't)\b|!/i, `said plainly: ${note}`);
});

// ── the Dashboard box, drawn ────────────────────────────────────────────────────────────
async function dashboard(db) {
  const Dash = await component("src/admin/DashboardTab.jsx", {
    "lucide-react": { RefreshCw: () => null },
    "../lib/adminDb": { adminDb: db },
    "./AdminTasksWidget": nothing,
    "../lib/orderStatus": await load("src/lib/orderStatus.js"),
    "../lib/orderRow": await load("src/lib/orderRow.js"),
    "../lib/adminAuth": await load("src/lib/adminAuth.js"),
  });
  const screen = draw(Dash, { goToTab() {}, goToSettings() {} });
  await settle();
  return screen;
}
const NOW = new Date();
const Y = NOW.getFullYear(), M = NOW.getMonth() + 1;
const lastMonthsLastDay = local(Y, M, 0); // day 0 of this month: the last day of last month
const thisMonthsFirst = local(Y, M, 1, 1);
const MONTH = NOW.toLocaleString("default", { month: "long", year: "numeric" });

test("fails before: the Dashboard's This Month counts an order made last month and paid this month; All Time is unchanged; unpaid counts nowhere", async () => {
  const db = fakeAdminDb({
    Orders: [
      order(1, "paid", { amount: 400, created_at: lastMonthsLastDay, paid_at: thisMonthsFirst }),
      order(2, "shipped", { amount: 900, created_at: local(Y, M - 1, 2), paid_at: local(Y, M - 1, 3) }),
      order(3, "confirmed", { amount: 700, created_at: thisMonthsFirst, paid_at: null }),
      order(4, "pending", { amount: 50, created_at: thisMonthsFirst, paid_at: thisMonthsFirst }),
    ],
    Leads: [], Clients: [], Requests: [],
  });
  const screen = await dashboard(db.adminDb);
  const text = screen.text();
  assert.match(text, new RegExp(`Revenue \\(This Month\\) \\$400 Paid, shipped \\+ delivered · ${MONTH} By date of payment`));
  assert.match(text, /Revenue \(All Time\) \$1,300 Paid, shipped \+ delivered/, "every paid sale, as before");
  assert.match(text, /Waiting for Payment \$700/, "the confirmed one waits, as before");
  screen.close();
});

test("until db/2026-12-03-paid-at.sql is run: the Dashboard loads, counts by order date, and says so", async () => {
  const base = fakeAdminDb({
    Orders: [order(1, "paid", { amount: 400, created_at: lastMonthsLastDay }), order(2, "delivered", { amount: 150, created_at: thisMonthsFirst })],
    Leads: [], Clients: [], Requests: [],
  });
  const asked = [];
  const db = { from(table) {
    const q = base.adminDb.from(table);
    const select = q.select;
    q.select = (cols, o) => {
      asked.push([table, cols]);
      if (table === "Orders" && /paid_at/.test(String(cols))) {
        return { then: (ok, bad) => Promise.resolve({ data: null, count: null, error: { code: "42703", message: "column Orders.paid_at does not exist" } }).then(ok, bad) };
      }
      return select(cols, o);
    };
    return q;
  } };
  const screen = await dashboard(db);
  const text = screen.text();
  assert.doesNotMatch(text, /Could not load dashboard/);
  assert.match(text, /Revenue \(This Month\) \$150 .* By order date: payment dates are not yet recorded/);
  assert.match(text, /Revenue \(All Time\) \$550/);
  assert.deepEqual(asked.filter(([t]) => t === "Orders"), [["Orders", "id,status,amount,created_at,notes,paid_at"], ["Orders", "id,status,amount,created_at,notes"]]);
  screen.close();
  // Control: any other failure is still said as one, never shown as $0.
  const broken = fakeAdminDb({ Orders: [order(1, "paid")], Leads: [], Clients: [], Requests: [] }, { fail: { "Orders.select": "timeout" } });
  const down = await dashboard(broken.adminDb);
  assert.match(down.text(), /Could not load dashboard/);
  down.close();
});

// ── Stripe: an invoice or a Cart order paid by card, Klarna or bank (stand-ins as tests/paid-method.test.js) ──
const TOKEN = "85d82763-0000-4000-8000-0000000000ab";
const SK = ["rk", "test", "FAKEKEYFORTESTS"].join("_"); // in pieces: no key-shaped text in the repo
const INVOICE_PAGE = "cs_test_paidatinvoice00001";
const CART_PAGE = "cs_test_paidatcart00000001";
const PAYMENT = "pi_paidat000000000000001";
function fakeStripe(pages) {
  globalThis.fetch = async (url) => {
    const u = new URL(String(url));
    const reply = (status, json) => ({ ok: status < 400, status, json: async () => json });
    const [, kind, id] = u.pathname.match(/^\/v1\/(checkout\/sessions|payment_intents)\/([^/]+)$/) || [];
    if (kind === "checkout/sessions" && pages[id]) return reply(200, { id, object: "checkout.session", ...pages[id] });
    if (kind === "payment_intents" && id === PAYMENT) {
      return reply(200, { id, object: "payment_intent", status: "succeeded", payment_method: { id: "pm_fakemethod0000001", object: "payment_method", type: "card" } });
    }
    return reply(404, { error: { code: "resource_missing", message: "No such thing" } });
  };
}
function stripeDb(tables) {
  const writes = [];
  const from = (table) => {
    const rows = (tables[table] ||= []);
    const tests = [];
    let payload = null, returning = false, single = false, lim = null;
    const q = {
      select: () => { if (payload) returning = true; return q; },
      update: (v) => { payload = v; return q; },
      eq: (k, v) => { tests.push(r => String(r[k]) === String(v)); return q; },
      in: (k, list) => { tests.push(r => list.map(String).includes(String(r[k]))); return q; },
      not: (k, o, v) => { tests.push(r => r[k] !== v); return q; },
      limit: (n) => { lim = n; return q; },
      maybeSingle: () => { single = true; return q; },
      then: (ok, bad) => Promise.resolve().then(() => {
        const hit = rows.filter(r => tests.every(t => t(r)));
        if (!payload) { const out = hit.slice(0, lim ?? undefined).map(r => ({ ...r })); return { data: single ? (out[0] ?? null) : out, error: null }; }
        hit.forEach(r => Object.assign(r, payload));
        writes.push({ table, payload, ids: hit.map(r => r.id) });
        return { data: returning ? hit.map(r => ({ id: r.id })) : null, error: null };
      }).then(ok, bad),
    };
    return q;
  };
  return { from, tables, writes };
}
const mailbox = () => { const sent = []; return { sender: "shop@fonkiart.com", sent, send: async (m) => { sent.push(m); } }; };
const invoice = (over = {}) => ({
  id: 21, invoice_token: TOKEN, invoice_approved: true, status: "confirmed", item_title: "Test Manatee", amount: 450,
  client_name: "Ana Sample", client_email: "ana.sample@example.com", payment_methods: "zelle,stripe",
  created_at: "2026-11-30T21:19:56.080514+00:00", paid_method: null, paid_at: null, ...over,
});
const cartRows = (over = {}) => [
  { id: 41, status: "pending", item_title: "Test Manatee", amount: 500, client_email: "jo.sample@example.com", ship_name: "Jo Sample", paid_method: null, paid_at: null, ...over },
  { id: 42, status: "pending", item_title: "Test Mango", amount: 300, client_email: "jo.sample@example.com", ship_name: "Jo Sample", paid_method: null, paid_at: null, ...over },
];
const invoicePage = { status: "complete", payment_status: "paid", amount_total: 45000, currency: "usd", metadata: { invoice_token: TOKEN }, payment_intent: PAYMENT };
const cartPage = { status: "complete", payment_status: "paid", amount_total: 80000, currency: "usd", metadata: { order_ids: "41,42", cart_ref: "FA-1752" }, payment_intent: PAYMENT };
const message = (id) => ({ body: { type: "checkout.session.completed", data: { object: { id } } } });
const INVOICE_WAYS = [
  ["back from paying (card-paid)", (db, mail) => STORE_OPS["card-paid"](db, { body: { token: TOKEN, session: INVOICE_PAGE } }, mail)],
  ["the page found paid before (card-checkout's last)", (db, mail) => STORE_OPS["card-checkout"](db, { body: { token: TOKEN, last: INVOICE_PAGE } }, mail)],
  ["Stripe's message (stripe-event)", (db, mail) => STORE_OPS["stripe-event"](db, message(INVOICE_PAGE), mail)],
];
const CART_WAYS = [
  ["back from paying (cart-paid)", (db, mail) => STORE_OPS["cart-paid"](db, { body: { ref: "FA-1752", session: CART_PAGE } }, mail)],
  ["Stripe's message (stripe-event)", (db, mail) => STORE_OPS["stripe-event"](db, message(CART_PAGE), mail)],
];
const withStripe = async (fn) => {
  process.env.STRIPE_SECRET_KEY = SK;
  try { return await fn(); } finally { delete process.env.STRIPE_SECRET_KEY; }
};

test("fails before: Stripe says an invoice or a Cart order is paid: the same write that marks it Paid keeps the day, in every place a payment is recorded", async () => {
  await withStripe(async () => {
    for (const [label, run] of INVOICE_WAYS) {
      fakeStripe({ [INVOICE_PAGE]: invoicePage });
      const db = stripeDb({ Orders: [invoice()] });
      const before = Date.now();
      await run(db, mailbox());
      const row = db.tables.Orders[0];
      assert.equal(row.status, "paid", label);
      assert.ok(isoNear(row.paid_at, before, Date.now()), `${label}: paid_at is today, not the order's Nov 30 (${row.paid_at})`);
      const orderWrites = db.writes.filter(w => w.table === "Orders");
      assert.equal(orderWrites.length, 1, `${label}: one write, the one that marks it Paid`);
      assert.equal(orderWrites[0].payload.paid_at, row.paid_at, label);
    }
    for (const [label, run] of CART_WAYS) {
      fakeStripe({ [CART_PAGE]: cartPage });
      const db = stripeDb({ Orders: cartRows() });
      const before = Date.now();
      await run(db, mailbox());
      const [a, b] = db.tables.Orders;
      assert.deepEqual([a.status, b.status], ["paid", "paid"], label);
      assert.ok(isoNear(a.paid_at, before, Date.now()) && a.paid_at === b.paid_at, `${label}: both pieces, the same day`);
      assert.equal(db.writes.filter(w => w.table === "Orders").length, 1, label);
    }
  });
});

test("Stripe: an order that already has a payment date keeps it; with no column yet, no write names it and the payment is recorded as before", async () => {
  await withStripe(async () => {
    const FIRST = "2026-11-03T15:00:00.000Z";
    for (const [label, run] of INVOICE_WAYS) {
      fakeStripe({ [INVOICE_PAGE]: invoicePage });
      // Paid on Nov 3, set back to Confirmed by hand, then paid again by card: the first day stays.
      const db = stripeDb({ Orders: [invoice({ paid_at: FIRST })] });
      await run(db, mailbox());
      assert.deepEqual([db.tables.Orders[0].status, db.tables.Orders[0].paid_at], ["paid", FIRST], label);
      assert.ok(!("paid_at" in db.writes[0].payload), `${label}: the write doesn't name it`);
    }
    const strip = (row) => { delete row.paid_at; return row; };
    for (const [label, run, cart] of [...INVOICE_WAYS.map(w => [...w, false]), ...CART_WAYS.map(w => [`Cart: ${w[0]}`, w[1], true])]) {
      fakeStripe(cart ? { [CART_PAGE]: cartPage } : { [INVOICE_PAGE]: invoicePage });
      const db = stripeDb({ Orders: cart ? cartRows().map(strip) : [strip(invoice())] });
      const mail = mailbox();
      await run(db, mail);
      assert.ok(db.tables.Orders.every(r => r.status === "paid" && !("paid_at" in r)), `${label}: Paid, no paid_at`);
      assert.ok(db.writes.every(w => !("paid_at" in (w.payload || {}))), `${label}: no write names the column`);
      assert.equal(mail.sent.length, 2, `${label}: both emails, as before`);
    }
  });
});

// ── Admin: the real door (api/admin.js), the real database client, a stand-in for Supabase's REST API ──
const ENV = { SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: ["sb", "secret", "madeupfortests"].join("_"), ADMIN_PASSWORD: "test-only-admin-password", VITE_SUPABASE_URL: undefined };
const ALL_PAID = "in.(paid,shipped,delivered)";
// paidAtColumn false: Orders as before db/2026-12-03-paid-at.sql (PostgREST refuses a read naming paid_at
// with 42703, and a write with PGRST204).
function fakeRest(tables, { paidAtColumn = true } = {}) {
  const seen = [];
  let nextId = 9000;
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(String(url));
    const table = decodeURIComponent(u.pathname.split("/rest/v1/")[1] || "");
    const method = String(init.method || "GET").toUpperCase();
    const params = Object.fromEntries(u.searchParams);
    const body = init.body ? JSON.parse(init.body) : undefined;
    seen.push({ method, table, params, body });
    const reply = (status, json) => new Response(json === undefined ? null : JSON.stringify(json), { status, headers: { "content-type": "application/json" } });
    if (!tables[table]) return reply(404, { code: "PGRST205", message: `Could not find the table 'public.${table}' in the schema cache` });
    const filters = [...u.searchParams].filter(([k]) => !["select", "limit", "order", "columns"].includes(k));
    if (table === "Orders" && !paidAtColumn) {
      if (/\bpaid_at\b/.test(params.select || "") || filters.some(([k]) => k === "paid_at")) return reply(400, { code: "42703", message: "column Orders.paid_at does not exist" });
      if (body && [].concat(body).some(r => Object.hasOwn(r, "paid_at"))) return reply(400, { code: "PGRST204", message: "Could not find the 'paid_at' column of 'Orders' in the schema cache" });
    }
    const tests = filters.map(([k, v]) => {
      const [, not, op, val] = /^(not\.)?(eq|neq|is|in)\.(.*)$/.exec(v) || [];
      assert.ok(op, `the stand-in reads ${k}=${v}`);
      const list = op === "in" ? val.replace(/^\(|\)$/g, "").split(",").map(s => s.replace(/^"|"$/g, "")) : null;
      const hit = op === "eq" ? (r) => String(r[k]) === val : op === "neq" ? (r) => String(r[k]) !== val
        : op === "in" ? (r) => list.includes(String(r[k])) : (r) => (val === "null" ? r[k] == null : r[k] === JSON.parse(val));
      return not ? (r) => !hit(r) : hit;
    });
    const rows = tables[table].filter(r => tests.every(t => t(r)));
    const pick = (r) => (params.select && params.select !== "*" ? Object.fromEntries(params.select.split(",").map(c => [c, r[c] ?? null])) : r);
    const back = /return=representation/.test(new Headers(init.headers).get("prefer") || "");
    if (method === "GET") return reply(200, rows.slice(0, Number(params.limit) || undefined).map(pick));
    if (method === "PATCH") { rows.forEach(r => Object.assign(r, body)); return back ? reply(200, rows.map(pick)) : reply(204); }
    if (method === "POST") {
      const added = [].concat(body).map(r => ({ id: ++nextId, created_at: new Date().toISOString(), ...(paidAtColumn ? { paid_at: null } : {}), ...r }));
      tables[table].push(...added);
      return back ? reply(201, added.map(pick)) : reply(201);
    }
    return reply(405, { message: "not in this stand-in" });
  };
  return seen;
}
// A query exactly as Admin -> Orders sends it (src/lib/adminQuery.js), through JSON like the real request.
async function chainOf(build) {
  let seen = null;
  await build(recordQuery("Orders", async (p) => { seen = p; return {}; }));
  return JSON.parse(JSON.stringify(seen.chain));
}
const markPaid = (id, method = "zelle") => chainOf(q => q.update(statusChange("paid", method)).eq("id", id));
const setStatus = (id, status) => chainOf(q => q.update(statusChange(status)).eq("id", id));
async function door(chain, tables, opts) {
  const seen = fakeRest(tables, opts);
  const res = { code: null, body: null, status(c) { res.code = c; return res; }, json(b) { res.body = b; return res; } };
  await adminHandler({ method: "POST", headers: { authorization: `Bearer ${issueAdminToken(ENV.ADMIN_PASSWORD)}` }, body: { kind: "query", table: "Orders", chain } }, res);
  return { res, seen: seen.filter(s => s.table !== "admin_auth") };
}
const withEnv = async (fn) => {
  const before = Object.fromEntries(Object.keys(ENV).map(k => [k, process.env[k]]));
  const put = (vals) => { for (const [k, v] of Object.entries(vals)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } };
  put(ENV);
  try { return await fn(); } finally { put(before); }
};
const adminOrder = (over = {}) => ({ id: 21, status: "confirmed", item_title: "Test Manatee", amount: 450, client_email: "ana.sample@example.com", created_at: "2026-11-30T21:00:00.000Z", paid_method: null, paid_at: null, ...over });

test("fails before: Admin's ✓ Mark paid keeps today as the day paid; Shipped, Delivered, back to Pending and Paid again never move it", async () => {
  await withEnv(async () => {
    const row = adminOrder();
    const tables = { Orders: [row], Artworks: [] };
    const before = Date.now();
    const paid = await door(await markPaid(21), tables);
    assert.equal(paid.res.code, 200);
    assert.deepEqual(paid.res.body, { data: null, count: null, error: null });
    assert.equal(row.status, "paid");
    assert.ok(isoNear(row.paid_at, before, Date.now()), `today, not the order's Nov 30 (${row.paid_at})`);
    const date = paid.seen.filter(s => s.table === "Orders" && s.method === "PATCH" && s.body && "paid_at" in s.body);
    assert.deepEqual(date.map(s => s.params), [{ id: "in.(21)", paid_at: "is.null", status: ALL_PAID }], "only where it has none and is paid");
    const first = row.paid_at;
    for (const status of ["shipped", "delivered", "pending", "confirmed"]) {
      const { res } = await door(await setStatus(21, status), tables);
      assert.equal(res.code, 200, status);
      assert.equal(row.status, status);
      assert.equal(row.paid_at, first, `${status}: the first day stays`);
    }
    await door(await markPaid(21, "cash"), tables);
    assert.deepEqual([row.status, row.paid_at], ["paid", first], "paid again: still the first day");
  });
});

test("Admin: an order paid before payment dates were kept is never given today's date later; Paid -> Shipped writes no date", async () => {
  await withEnv(async () => {
    const row = adminOrder({ status: "paid", paid_method: "zelle", paid_at: null });
    const { res, seen } = await door(await setStatus(21, "shipped"), { Orders: [row], Artworks: [] });
    assert.equal(res.code, 200);
    assert.deepEqual([row.status, row.paid_at], ["shipped", null]);
    assert.ok(seen.every(s => !(s.body && "paid_at" in s.body)), "no write names it");
  });
});

test("Admin: + Add Order saved as Paid, Shipped or Delivered gets today's date in the same write; Pending or Confirmed gets none", async () => {
  await withEnv(async () => {
    for (const status of ["paid", "shipped", "delivered", "pending", "confirmed"]) {
      const tables = { Orders: [], Artworks: [] };
      const chain = await chainOf(q => q.insert([{ client_email: "ana.sample@example.com", item_title: "Test Manatee", amount: 450, ...statusChange(status, status === "paid" ? "cash" : undefined) }]));
      const before = Date.now();
      const { res, seen } = await door(chain, tables);
      assert.equal(res.code, 200, status);
      const [saved] = tables.Orders;
      assert.equal(saved.status, status);
      const posts = seen.filter(s => s.method === "POST" && s.table === "Orders");
      assert.equal(posts.length, 1, `${status}: one write`);
      if (["paid", "shipped", "delivered"].includes(status)) assert.ok(isoNear(saved.paid_at, before, Date.now()), status);
      else assert.equal(saved.paid_at, null, status);
    }
  });
});

test("Admin: nothing the browser sends may write the date (400, nothing saved)", async () => {
  await withEnv(async () => {
    for (const chain of [
      await chainOf(q => q.update({ paid_at: "2026-01-01T00:00:00.000Z" }).eq("id", 21)),
      await chainOf(q => q.update({ status: "paid", paid_method: "zelle", paid_at: null }).eq("id", 21)),
      await chainOf(q => q.insert([{ item_title: "Test Manatee", amount: 1, status: "paid", paid_at: "2026-01-01T00:00:00.000Z" }])),
    ]) {
      const row = adminOrder({ status: "paid", paid_at: "2026-11-03T15:00:00.000Z" });
      const tables = { Orders: [row], Artworks: [] };
      const { res, seen } = await door(chain, tables);
      assert.equal(res.code, 400, JSON.stringify(chain));
      assert.match(res.body.error.message, /kept by the shop itself/);
      assert.deepEqual(seen.filter(s => s.method !== "GET"), [], "nothing written");
      assert.deepEqual([tables.Orders.length, row.paid_at], [1, "2026-11-03T15:00:00.000Z"]);
    }
  });
});

test("Admin, until db/2026-12-03-paid-at.sql is run: Mark paid and + Add Order save exactly as before, no write names the column, the log says why", async () => {
  await withEnv(async () => {
    const row = adminOrder();
    delete row.paid_at;
    const tables = { Orders: [row], Artworks: [] };
    const paid = await door(await markPaid(21), tables, { paidAtColumn: false });
    assert.deepEqual([paid.res.code, paid.res.body.error, row.status, "paid_at" in row], [200, null, "paid", false]);
    const added = await door(await chainOf(q => q.insert([{ item_title: "Test Mango", amount: 300, ...statusChange("paid", "cash") }])), tables, { paidAtColumn: false });
    assert.deepEqual([added.res.code, added.res.body.error, tables.Orders.length, tables.Orders[1].status], [200, null, 2, "paid"]);
    for (const s of [...paid.seen, ...added.seen]) assert.ok(!(s.body && [].concat(s.body).some(r => "paid_at" in r)), "no write names it");
    assert.equal(logs.filter(l => /paid_at .*not recorded, the column isn't there yet \(db\/2026-12-03-paid-at\.sql\)/.test(l)).length, 2);
  });
});

// ── guards ─────────────────────────────────────────────────────────────────────────────
test("fails before: every server write that marks an order Paid keeps its date, and Admin's query door is the one that dates", () => {
  const files = [];
  const walk = (dir) => { for (const f of readdirSync(new URL(`../${dir}`, import.meta.url))) { const p = `${dir}/${f}`; if (statSync(new URL(`../${p}`, import.meta.url)).isDirectory()) walk(p); else if (p.endsWith(".js")) files.push(p); } };
  walk("api");
  const flips = files.flatMap(f => (read(f).match(/\.update\(\{\s*status:\s*"paid"[^)]*\)/g) || []).map(w => [f, w]));
  assert.ok(flips.length >= 2, "found Stripe's two (control)");
  for (const [f, w] of flips) assert.match(w, /\.\.\.paidAtFor\(/, `${f}: ${w}`);
  assert.match(read("api/admin.js"), /body\.kind === "query"\) return res\.status\(200\)\.json\(await queryStampingPaid\(db, body\.table, body\.chain\)\)/);
  const sql = read("db/2026-12-03-paid-at.sql");
  assert.match(sql, /^alter table public\."Orders" add column if not exists paid_at timestamptz;$/m);
  assert.doesNotMatch(sql.replace(/^--.*$/gm, ""), /\b(update|delete|drop|insert)\b/i, "it only adds the column");
});
