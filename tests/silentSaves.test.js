// Saves that failed WITHOUT telling anyone (found 2026-12-08, the same kind of fault that hid a broken
// "Add to Gallery" for six months): a write's answer was thrown away, so a failure left no trace anywhere a
// person looks. Each test below makes the database refuse ONE write and asserts (1) the person it affects
// is told, in the way the server already tells the shop (an email to the shop's own address, or words on
// the Admin screen), and (2) for a buyer's path, the checkout still finishes. Every test fails on b799697
// (MEASURED, see the report). FAKE data only: the database and the mail sender are stand-ins, nothing is sent.
import { test } from "node:test";
import assert from "node:assert/strict";
import { component, draw, load, part, quiet, read, settle } from "./parts/screen.js";
import { fakeAdminDb } from "./parts/adminFake.js";
import { nothing } from "./parts/adminScreens.js";

// The shop's tables the way supabase-js reads and writes them. fail: { "Clients.insert": times } refuses that
// write that many times (Infinity: always). Private notes (Storage, systemNote.js) are kept in memory.
function fakeDb(tables = {}, { fail = {} } = {}) {
  const writes = [], left = { ...fail }, files = {};
  let id = 1000;
  const from = (table) => {
    const tests = [];
    let op = "select", payload = null, returning = false, single = false, lim = null;
    const q = {
      select: () => { if (op !== "select") returning = true; return q; },
      insert: (v) => { op = "insert"; payload = v; return q; },
      update: (v) => { op = "update"; payload = v; return q; },
      eq: (k, v) => { tests.push((r) => String(r[k]) === String(v)); return q; },
      neq: (k, v) => { tests.push((r) => String(r[k]) !== String(v)); return q; },
      ilike: (k, v) => { tests.push((r) => String(r[k] ?? "").toLowerCase() === String(v).toLowerCase()); return q; },
      in: (k, list) => { tests.push((r) => list.map(String).includes(String(r[k]))); return q; },
      is: (k, v) => { tests.push((r) => (v === null ? r[k] == null : r[k] === v)); return q; },
      not: (k, o, v) => { tests.push((r) => !(o === "is" && v === null ? r[k] == null : false)); return q; },
      order: () => q,
      limit: (n) => { lim = n; return q; },
      single: () => { single = true; return q; },
      maybeSingle: () => { single = true; return q; },
      then: (ok, bad) => Promise.resolve().then(() => {
        const key = `${table}.${op}`;
        if (left[key] > 0) { left[key] -= 1; return { data: null, error: { message: "down" } }; }
        const rows = (tables[table] ||= []);
        if (op === "insert") { const added = [].concat(payload).map((r) => ({ id: id++, ...r })); rows.push(...added); writes.push({ table, op, payload }); return { data: returning ? added.map((r) => ({ id: r.id })) : null, error: null }; }
        const hit = rows.filter((r) => tests.every((t) => t(r)));
        if (op === "update") { hit.forEach((r) => Object.assign(r, payload)); writes.push({ table, op, payload }); return { data: returning ? hit.map((r) => ({ id: r.id })) : null, error: null }; }
        const out = hit.slice(0, lim ?? undefined).map((r) => ({ ...r }));
        return { data: single ? out[0] ?? null : out, error: null };
      }).then(ok, bad),
    };
    return q;
  };
  const storage = { from: () => ({
    download: async (f) => (f in files ? { data: { text: async () => files[f] }, error: null } : { data: null, error: { statusCode: "404", message: "not found" } }),
    upload: async (f, blob) => { files[f] = await blob.text(); return { error: null }; },
  }) };
  return { from, tables, writes, files, storage, auth: { getUser: async (t) => ({ data: { user: tables.signedIn?.[t] || null }, error: null }) } };
}
const mailbox = (failSend = false) => { const sent = []; return { sender: "shop@fonkiart.com", sent, send: async (m) => { if (failSend) throw new Error("mail down"); sent.push(m); return { messageId: "<m@x>" }; } }; };
const toShop = (mail) => mail.sent.filter((m) => m.to === "shop@fonkiart.com");
const trouble = (mail) => toShop(mail).filter((m) => /^Needs a hand: /.test(m.subject));
const plain = (html) => String(html).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const store = () => load("api/_lib/storeOps.js");

const ART = [{ id: 1, title: "Ocean", price: 950, salePrice: null, isSold: false }];
const shop = (over = {}, opts) => fakeDb({ Settings: [{ id: 1, couponDiscount: 15 }], Leads: [{ id: 7, email: "ana@example.com", coupon_code: "FK-AAAA-BBBB", coupon_used: false }], Orders: [], Clients: [], Artworks: structuredClone(ART), ...over }, opts);
const buy = (over = {}) => ({
  customer: { firstName: "Ana", lastName: "Test", email: "ana@example.com", phone: "", address: "1 Main", city: "Miami", state: "FL", zip: "33101", country: "USA" },
  items: [{ title: "Ocean", amount: 950 }], total: 950, couponCode: "", ...over,
});

// ── 1. the buyer's Client card (storeOps.js clientOnce) ─────────────────────────────────────────
test("a checkout whose Client card can't be saved still finishes, and the shop is emailed who is missing from Clients", async () => {
  const { opOrder } = await store();
  const db = shop({}, { fail: { "Clients.insert": Infinity } }), mail = mailbox();
  const out = await quiet(() => opOrder(db, buy(), mail));
  assert.equal(out.saved, true, "the order is saved");
  assert.equal(mail.sent.filter((m) => m.to === "ana@example.com").length, 1, "the buyer still gets their email");
  assert.equal(toShop(mail).length - trouble(mail).length, 1, "and the shop its order email");
  const [t] = trouble(mail);
  assert.ok(t, "the shop is told");
  assert.match(plain(t.htmlContent), /could not make a client card for ana@example\.com/);
  assert.match(plain(t.htmlContent), /Admin → Clients/);
  assert.equal(db.tables.Clients.length, 0);
});
test("a Client card that fails once is tried again, and then nobody needs telling", async () => {
  const { opOrder } = await store();
  const db = shop({}, { fail: { "Clients.insert": 1 } }), mail = mailbox();
  await quiet(() => opOrder(db, buy(), mail));
  assert.equal(db.tables.Clients.length, 1, "the second try saved it");
  assert.equal(trouble(mail).length, 0);
});
test("an email that can't be sent never breaks what the checkout answers", async () => {
  const { opOrder } = await store();
  const out = await quiet(() => opOrder(shop({}, { fail: { "Clients.insert": Infinity } }), buy(), mailbox(true)));
  assert.equal(out.saved, true);
});
test("a Cart card order (its emails wait for payment) tells the shop about the missing Client card now", async () => {
  const { opOrder } = await store();
  const db = shop({}, { fail: { "Clients.insert": Infinity } }), mail = mailbox();
  const price = async (items, sizes) => ({ items, total: 950, size: sizes.at(-1) });
  const out = await quiet(() => opOrder(db, buy(), mail, { price }));
  assert.equal(out.saved, true);
  assert.equal(trouble(mail).length, 1, "the order emails wait, this one does not");
  assert.equal(mail.sent.length, 1);
});

// ── 2. the spent coupon ─────────────────────────────────────────────────────────────────────────
test("a coupon that can't be marked used is tried twice, then the shop is emailed and the order still goes through", async () => {
  const { opOrder } = await store();
  const body = buy({ couponCode: "FK-AAAA-BBBB", total: 807.5 });
  const once = shop({}, { fail: { "Leads.update": 1 } }), mail1 = mailbox();
  await quiet(() => opOrder(once, body, mail1));
  assert.equal(once.tables.Leads[0].coupon_used, true, "the second try marked it");
  assert.equal(trouble(mail1).length, 0);
  const db = shop({}, { fail: { "Leads.update": Infinity } }), mail = mailbox();
  const out = await quiet(() => opOrder(db, body, mail));
  assert.equal(out.saved, true);
  assert.equal(db.tables.Leads[0].coupon_used, false, "control: it really was not marked");
  const [t] = trouble(mail);
  assert.ok(t, "the shop is told");
  assert.match(plain(t.htmlContent), /used coupon FK-AAAA-BBBB on order FA-2710, but the website could not mark it used, so the same coupon works again/);
  assert.match(plain(t.htmlContent), /tap Mark used/);
});
test("Admin -> Leads has the Mark used the email points to: it asks first, saves, and a refusal is said on the row", async () => {
  const lead = () => ({ id: 7, email: "ana@example.com", coupon_code: "FK-AAAA-BBBB", coupon_used: false, source: "welcome", created_at: "2026-12-01T00:00:00Z" });
  const once = await part("src/lib/useOnce.js");
  const ask = (await part("src/admin/AskRow.jsx", { "../lib/useOnce": once })).default;
  const draws = async (fail) => {
    const db = fakeAdminDb({ Leads: [lead()] }, { fail });
    const Tab = await component("src/admin/LeadsTab.jsx", { "./AskRow": { default: ask }, "../lib/useOnce": once, "../lib/adminDb": { adminDb: db.adminDb, adminAction: async () => ({ emails: [] }) }, "../utils/helpers": { generateCouponCode() {} }, "../lib/couponSize": await load("src/lib/couponSize.js") });
    const screen = draw(Tab, { discount: 15 });
    await settle();
    return { db, screen };
  };
  const marks = (screen) => screen.find((x) => x.type === "button" && screen.text(x) === "Mark used");
  const { db, screen } = await draws({});
  assert.equal(marks(screen).length, 1, "a coupon that shows No can be marked used");
  marks(screen)[0].props.onClick(); await settle();
  assert.match(screen.text(), /Mark coupon FK-AAAA-BBBB for ana@example\.com as used\? It can't be used again\./);
  assert.deepEqual(db.writes(), [], "asked first");
  await marks(screen).at(-1).props.onClick(); await settle();
  assert.deepEqual(db.writes().map((w) => [w[0], w[1], w[2]]), [["update", "Leads", { coupon_used: true }]]);
  assert.match(screen.text(), /✓ Used/);
  const no = await draws({ "Leads.update": "denied" });
  marks(no.screen)[0].props.onClick(); await settle();
  await marks(no.screen).at(-1).props.onClick(); await settle();
  assert.deepEqual(no.screen.alerts(), ["That didn't work (denied). Nothing changed."]);
  assert.doesNotMatch(no.screen.text(), /✓ Used/, "not shown as used when it was not saved");
});

// ── 3. the signed-in buyer's Client card (storeOps.js opBuyer) ──────────────────────────────────
test("a signed-in buyer whose card can't be saved still sees their account; the shop hears once a day, not at every visit", async () => {
  const { opBuyer } = await store();
  const db = shop({ signedIn: { jwt: { email: "Bo@Example.com", email_confirmed_at: "2026-01-01", user_metadata: { name: "Bo" } } } }, { fail: { "Clients.insert": Infinity } });
  const mail = mailbox();
  const req = { headers: { authorization: "Bearer jwt" } };
  const out = await quiet(() => opBuyer(db, req, mail));
  assert.deepEqual(out.orders, [], "the account opens");
  assert.equal(trouble(mail).length, 1);
  assert.match(plain(trouble(mail)[0].htmlContent), /bo@example\.com signed in and opened their account, but the website could not make their client card/);
  await quiet(() => opBuyer(db, req, mail));
  assert.equal(trouble(mail).length, 1, "the second visit sends nothing more");
});

// ── 4. a request's "new" flag (threads.js) ──────────────────────────────────────────────────────
const TOKEN = "a".repeat(40);
const request = (over = {}) => ({ id: "r1", name: "Ana Lopez", email: "ana@example.com", message: "Do you paint dogs?", status: "in_progress", thread_token: TOKEN, created_at: "2026-11-10T10:00:00Z", ...over });
test("a customer's reply on the site: if the request can't be flagged New, the shop's email about the reply says so", async () => {
  const { opThreadReply } = await load("api/_lib/threads.js");
  const db = fakeDb({ Requests: [request()], RequestMessages: [] }, { fail: { "Requests.update": Infinity } }), mail = mailbox();
  assert.deepEqual(await quiet(() => opThreadReply(db, { token: TOKEN, message: "Yes please" }, mail)), { ok: true });
  assert.equal(db.tables.RequestMessages.length, 1, "the reply is saved");
  assert.equal(mail.sent.length, 1);
  assert.match(plain(mail.sent[0].htmlContent), /could not mark this request New, so it may not show as waiting in Admin → Requests/);
  const fine = fakeDb({ Requests: [request()], RequestMessages: [] }, { fail: { "Requests.update": 1 } }), mail2 = mailbox();
  await quiet(() => opThreadReply(fine, { token: TOKEN, message: "Yes please" }, mail2));
  assert.equal(fine.tables.Requests[0].status, "new", "tried again, it saved");
  assert.doesNotMatch(plain(mail2.sent[0].htmlContent), /could not mark/);
});
test("a customer's reply by email: the same, and if the reply itself can't be saved the email says it is the only copy", async () => {
  const { opInbound, inboundKey } = await load("api/_lib/threads.js");
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key";
  try {
    const item = { MessageId: "<g1@gmail.com>", From: { Address: "ana@example.com" }, To: [{ Address: `r-${TOKEN}@reply.fonkiart.com` }], ExtractedMarkdownMessage: "Yes please" };
    const db = fakeDb({ Requests: [request()], RequestMessages: [] }, { fail: { "Requests.update": Infinity, "RequestMessages.insert": Infinity } }), mail = mailbox();
    await quiet(() => opInbound(db, { query: { key: inboundKey() }, body: { items: [item] } }, mail));
    const text = plain(mail.sent[0].htmlContent);
    assert.match(text, /could not mark this request New/);
    assert.match(text, /could not save this reply with the request\. This email is the only copy/);
    assert.doesNotMatch(text, /It's saved with the request/);
  } finally { delete process.env.SUPABASE_SERVICE_ROLE_KEY; }
});
test("Admin's reply: if \"In progress\" can't be saved the screen is told, and the list does not pretend it changed", async () => {
  const { adminReply } = await load("api/_lib/threads.js");
  const db = fakeDb({ Requests: [request({ status: "new" })], RequestMessages: [] }, { fail: { "Requests.update": Infinity } });
  const out = await quiet(() => adminReply(db, { id: "r1", message: "Yes, I do" }, mailbox()));
  assert.deepEqual(out, { ok: true, statusSaved: false }, "sent and kept, but the server says the status was not saved");
  // The screen: Send says so, in 16px red words, and the list is not told the request moved.
  const once = await part("src/lib/useOnce.js");
  const ask = (await part("src/admin/AskRow.jsx", { "../lib/useOnce": once })).default;
  const make = async (answer) => {
    const adm = fakeAdminDb({ Requests: [{ id: 3, name: "Ana", email: "ana@example.com", message: "Hi", status: "new", created_at: null }] });
    const Tab = await component("src/admin/RequestsTab.jsx", { "./AskRow": { default: ask }, "../lib/useOnce": once, "../lib/adminDb": { adminDb: adm.adminDb, adminAction: async (kind) => (kind === "request-reply" ? answer : { messages: [] }) }, "../components/ThreadBubble": { default: () => null } });
    const screen = draw(Tab);
    await settle();
    screen.find((x) => x.type === "button" && /rq-card/.test(x.props.className))[0].props.onClick(); await settle();
    screen.type(screen.find((x) => x.type === "textarea")[0], "Yes, I do");
    await screen.find((x) => x.type === "button" && screen.text(x) === "Send")[0].props.onClick(); await settle();
    return screen;
  };
  const bad = await make({ ok: true, statusSaved: false });
  assert.match(bad.text(), /Sent to ana@example\.com\. But the request could not be marked In progress, so it still says New\. Change its status by hand\./);
  assert.doesNotMatch(bad.text(), /In progress<|"in_progress"/);
  const good = await make({ ok: true, statusSaved: true });
  assert.match(good.text(), /Sent to ana@example\.com\./);
  assert.doesNotMatch(good.text(), /could not be marked/);
  assert.match(read("src/threads.css"), /\.rq-result \{ font-size:16px/);
});

// ── 5. the payment date (paidAt.js) ─────────────────────────────────────────────────────────────
test("Admin marks an order paid but its payment date can't be saved: the save stands and the person is told on the screen", async () => {
  const { queryStampingPaid } = await load("api/_lib/paidAt.js");
  const chain = [{ m: "update", a: [{ status: "paid", paid_method: "zelle" }] }, { m: "eq", a: ["id", 21] }];
  const run = async (refuseDate) => {
    const row = { id: 21, status: "confirmed", item_title: "Test Manatee", paid_at: null };
    const db = fakeDb({ Orders: [row], Artworks: [] });
    const from = db.from;
    // The date is the second Orders write: refuse every write that names paid_at (always, or only the first try).
    let refused = 0;
    db.from = (t) => { const q = from(t); const u = q.update; q.update = (v) => (t === "Orders" && "paid_at" in v && refused++ < refuseDate ? Object.assign(q, { then: (ok) => Promise.resolve({ data: null, error: { message: "down" } }).then(ok) }) : u(v)); return q; };
    return { row, res: await quiet(() => queryStampingPaid(db, "Orders", chain)) };
  };
  const bad = await run(Infinity);
  assert.equal(bad.res.error, null, "the save itself stands");
  assert.equal(bad.row.status, "paid");
  assert.equal(bad.row.paid_at, null, "control: no date was saved");
  assert.match(bad.res.notice, /^Saved, but the day the money came in could not be saved\./);
  const retry = await run(1);
  assert.ok(retry.row.paid_at, "tried again, the date saved");
  assert.equal(retry.res.notice, undefined, "and nobody needs telling");
  // The screen: Admin -> Orders shows it in the same red box as a failed status, at 16px or more.
  assert.match(read("src/admin/OrdersTab.jsx"), /const \{ error, notice \} = await supabase\.from\("Orders"\)\.update\(change\)\.eq\("id",id\);[\s\S]*?if \(notice\) setStatusErr\(notice\);/);
  assert.match(read("src/admin/OrdersTab.jsx"), /\{statusErr && <div className="warn-msg" role="alert"/);
  assert.match(read("src/index.css"), /\.warn-msg\s*\{[^}]*font-size:\s*(1[6-9]|[2-9]\d)px/);
});

// ── 6. the art hold (artworks.js) ───────────────────────────────────────────────────────────────
test("a failed bank payment whose order can't be cleared of 'holding a piece': the piece is put back, the answer is \"stuck\", and the shop is emailed", async () => {
  const art = await load("api/_lib/artworks.js");
  const order = { id: 5, item_title: "Ocean", art_held: true, bank_page: "cs_1", status: "pending" };
  const db = fakeDb({ Orders: [{ ...order }], Artworks: [{ id: 1, title: "Ocean", isSold: true, category: "Original" }] }, { fail: { "Orders.update": Infinity } });
  assert.equal(await quiet(() => art.releaseArtForOrder(db, order)), "stuck");
  assert.equal(db.tables.Artworks[0].isSold, false, "the piece is for sale again");
  const mail = mailbox();
  await art.heldStuck(mail, order);
  const [t] = trouble(mail);
  assert.match(plain(t.htmlContent), /bank payment for “Ocean” \(order #5\) failed and the piece is dealt with, but the website could not clear the order&#39;s hold note/);
  assert.match(plain(t.htmlContent), /Tell Andy the order number, #5, so he can clear it/, "the email names the order it asks him to clear");
  const cart = trouble(await (async () => { const m = mailbox(); await art.heldStuck(m, { ...order, notes: "Order Ref: FA-2710 · Ana" }); return m; })())[0];
  assert.match(cart.subject, /^Needs a hand: Order FA-2710 still says it is holding a piece$/, "a Cart order by the number its buyer was given");
  const once = fakeDb({ Orders: [{ ...order }], Artworks: [{ id: 1, title: "Ocean", isSold: true, category: "Original" }] }, { fail: { "Orders.update": 1 } });
  assert.equal(await quiet(() => art.releaseArtForOrder(once, order)), "released", "tried again, it cleared");
  assert.equal(once.tables.Orders[0].art_held, false);
  for (const f of ["api/_lib/storeOps.js", "api/_lib/cartCheckout.js"]) assert.match(read(f), /heldStuck/, `${f} tells the shop`);
});
test("a bank payment's hold note that can't be saved: the shop is told the piece will not go back on sale by itself", async () => {
  const art = await load("api/_lib/artworks.js");
  const order = { id: 5, item_title: "Ocean", art_held: null, bank_page: null, status: "processing" };
  const db = fakeDb({ Orders: [{ ...order }], Artworks: [{ id: 1, title: "Ocean", isSold: false, category: "Original" }] }, { fail: { "Orders.update": Infinity } });
  const mail = mailbox();
  const out = await quiet(() => art.holdArtForOrder(db, order, { page: "cs_1", fresh: true, mail }));
  assert.equal(out.held, true);
  assert.match(plain(trouble(mail)[0].htmlContent), /could not note that this order is the one holding it/);
});

// ── 7. an Admin image remove (ItemList.jsx) ─────────────────────────────────────────────────────
test("Admin -> Artworks: deleting a piece whose photo can't be removed says so in words on the screen (the piece itself is deleted)", async () => {
  const PIECE = { id: "a1", title: "Ocean", category: "Art", image: "https://db.example/storage/v1/object/public/artworks/ocean.jpg", isNew: false, isSold: false };
  const once = await part("src/lib/useOnce.js");
  const ask = (await part("src/admin/AskRow.jsx", { "../lib/useOnce": once })).default;
  const gone = [];
  const adminDb = { storage: { from: () => ({ remove: async (p) => { gone.push(p); return { data: null, error: { message: "refused" } }; } }) } };
  const List = await component("src/admin/ItemList.jsx", { "./AskRow": { default: ask }, "../lib/useOnce": once, "../lib/supabase": { SUPABASE_URL: "https://db.example" }, "../lib/adminDb": { adminDb }, "../components/Pic": nothing, "./TellCollectors": nothing });
  const deleted = [];
  const screen = draw(List, { data: { items: [PIECE] }, deleteArtwork: async (id) => { deleted.push(id); }, patchArtwork: async () => {}, onEdit() {} });
  screen.press("Delete");
  await screen.find((x) => x.props.className === "tap ask-danger")[0].props.onClick(); await settle();
  assert.deepEqual(deleted, ["a1"]);
  assert.deepEqual(gone, [["ocean.jpg"]]);
  assert.deepEqual(screen.alerts(), ["“Ocean” was deleted, but its photo could not be removed from storage. It no longer shows in the shop and nothing else is needed. The file is still in the artworks bucket in Supabase Storage, and can be removed there."]);
});

// ── 8. "Paying by …" note (cartCheckout.js) and the order's own number (storeOps.js) ───────────
test("the order's own number can't be written: the shop is emailed that two orders may share it", async () => {
  const { opOrder } = await store();
  // The first Orders update (its own number) is refused; the guess the buyer's browser sent stays.
  const db = shop({}, { fail: { "Orders.update": Infinity } }), mail = mailbox();
  await quiet(() => opOrder(db, buy({ orderRef: "FA-5" }), mail));
  const [t] = trouble(mail);
  assert.ok(t, "the shop is told");
  assert.match(plain(t.htmlContent), /may share its number|saved with the number FA-5/);
});

// ── review fixes (2026-12-08): nothing repeats, nothing cries wolf, the order is named ───────────
test("the same buyer's missing Client card reaches the shop ONCE in 20 hours: a second checkout, and their account, send nothing more", async () => {
  const { opOrder, opBuyer } = await store();
  const db = shop({ signedIn: { jwt: { email: "ana@example.com", email_confirmed_at: "2026-01-01", user_metadata: { name: "Ana" } } } }, { fail: { "Clients.insert": Infinity } });
  const mail = mailbox();
  await quiet(() => opOrder(db, buy(), mail));
  assert.equal(trouble(mail).length, 1, "the first is told");
  const again = await quiet(() => opOrder(db, buy(), mail));
  assert.equal(again.saved, true, "the second order is saved");
  await quiet(() => opBuyer(db, { headers: { authorization: "Bearer jwt" } }, mail));
  assert.equal(trouble(mail).length, 1, "the same person is not emailed again");
  assert.equal(db.tables.Clients.length, 0, "control: the card really is still missing");
  assert.equal(Object.keys(db.files).filter((f) => f.startsWith("trouble/")).length, 1, "one private note, named by a fingerprint");
  assert.ok(Object.keys(db.files).every((f) => !/@/.test(f)), "never an email address in a note's name");
});
test("the same unmarked coupon reaches the shop ONCE, though a second order uses it again", async () => {
  const { opOrder } = await store();
  const body = buy({ couponCode: "FK-AAAA-BBBB", total: 807.5 });
  const db = shop({}, { fail: { "Leads.update": Infinity } }), mail = mailbox();
  await quiet(() => opOrder(db, body, mail));
  await quiet(() => opOrder(db, body, mail));
  assert.equal(trouble(mail).filter((m) => /Coupon FK-AAAA-BBBB was not marked used/.test(m.subject)).length, 1);
});
test("a signed-in buyer whose card a second tab made meanwhile is not a failure: nobody is emailed", async () => {
  const { opBuyer } = await store();
  const db = shop({ signedIn: { jwt: { email: "bo@example.com", email_confirmed_at: "2026-01-01", user_metadata: { name: "Bo" } } } }, { fail: { "Clients.insert": Infinity } });
  const from = db.from;
  db.from = (t) => { const q = from(t); if (t === "Clients") { const ins = q.insert; q.insert = (v) => { if (!db.tables.Clients.length) db.tables.Clients.push({ id: 1, name: "Bo", email: "bo@example.com" }); return ins(v); }; } return q; };
  const mail = mailbox();
  const out = await quiet(() => opBuyer(db, { headers: { authorization: "Bearer jwt" } }, mail));
  assert.equal(out.client?.email, "bo@example.com", "their card is there");
  assert.equal(trouble(mail).length, 0, "so the shop is not told it is missing");
});
test("the order's own number that fails once is tried again, and then nobody needs telling", async () => {
  const { opOrder } = await store();
  const db = shop({}, { fail: { "Orders.update": 1 } }), mail = mailbox();
  const out = await quiet(() => opOrder(db, buy({ orderRef: "FA-5" }), mail));
  assert.notEqual(out.ref, "FA-5", "the second try wrote the order's own number");
  assert.ok(db.tables.Orders.every((r) => r.notes.startsWith(`Order Ref: ${out.ref}`)));
  assert.equal(trouble(mail).length, 0);
});
test("Admin -> Requests: a reply refused because her sign-in ended says Not sent and keeps her words; a refresh that fails after a real send keeps \"Sent\"", async () => {
  const once = await part("src/lib/useOnce.js");
  const ask = (await part("src/admin/AskRow.jsx", { "../lib/useOnce": once })).default;
  const make = async (adminAction) => {
    const adm = fakeAdminDb({ Requests: [{ id: 3, name: "Ana", email: "ana@example.com", message: "Hi", status: "new", created_at: null }] });
    const Tab = await component("src/admin/RequestsTab.jsx", { "./AskRow": { default: ask }, "../lib/useOnce": once, "../lib/adminDb": { adminDb: adm.adminDb, adminAction }, "../components/ThreadBubble": { default: () => null } });
    const screen = draw(Tab);
    await settle();
    screen.find((x) => x.type === "button" && /rq-card/.test(x.props.className))[0].props.onClick(); await settle();
    screen.type(screen.find((x) => x.type === "textarea")[0], "Yes, I do");
    await screen.find((x) => x.type === "button" && screen.text(x) === "Send")[0].props.onClick(); await settle();
    return screen;
  };
  const signedOut = Object.assign(new Error("Admin sign-in ended: sign in again in the box on the screen"), { signedOut: true });
  const ended = await make(async (kind) => { if (kind === "request-reply") throw signedOut; return { messages: [] }; });
  assert.match(ended.text(), /Not sent: your Admin sign-in has ended\. Sign in again in the box on the screen, then press Send\. Everything you typed is still here\./);
  assert.equal(ended.find((x) => x.type === "textarea")[0].props.value, "Yes, I do", "her words are kept");
  let reads = 0;
  const later = await make(async (kind) => { if (kind === "request-reply") return { ok: true, statusSaved: true }; if (++reads > 1) throw new Error("Network error"); return { messages: [] }; });
  assert.match(later.text(), /Sent to ana@example\.com\./, "it was sent, so it still says so");
  assert.doesNotMatch(later.text(), /Not sent/);
});
test("Admin -> Artworks: a photo left behind because her sign-in ended says that, not a broken store", async () => {
  const PIECE = { id: "a1", title: "Ocean", category: "Art", image: "https://db.example/storage/v1/object/public/artworks/ocean.jpg", isNew: false, isSold: false };
  const once = await part("src/lib/useOnce.js");
  const ask = (await part("src/admin/AskRow.jsx", { "../lib/useOnce": once })).default;
  const adminDb = { storage: { from: () => ({ remove: async () => ({ data: null, count: null, error: { message: "Admin sign-in ended: sign in again in the box on the screen", signedOut: true } }) }) } };
  const List = await component("src/admin/ItemList.jsx", { "./AskRow": { default: ask }, "../lib/useOnce": once, "../lib/supabase": { SUPABASE_URL: "https://db.example" }, "../lib/adminDb": { adminDb }, "../components/Pic": nothing, "./TellCollectors": nothing });
  const screen = draw(List, { data: { items: [PIECE] }, deleteArtwork: async () => {}, patchArtwork: async () => {}, onEdit() {} });
  screen.press("Delete");
  await screen.find((x) => x.props.className === "tap ask-danger")[0].props.onClick(); await settle();
  assert.match(screen.alerts()[0], /^“Ocean” was deleted, but its photo was not removed from storage: your Admin sign-in has ended\./);
});
