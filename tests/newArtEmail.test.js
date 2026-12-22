// "Tell collectors" (Andy, 2026-12-02, his yes to: "Collectors Room members get one short, elegant email
// with the new piece's picture and a link. Every email has an unsubscribe link. You see pictures before
// anything goes live." -> "112bm build it yes ! good catch !"), and Aliana picking who gets it each time
// (Andy, 2026-12-09: "Aliana should be able to select A or B or All or etc etc !!"). Before this, nothing
// emailed anyone when new art was added. What is held here:
//  1. Who is in each group: exactly what the shop's records show, each person once however many groups
//     they are in; never the shop itself, a welcome coupon alone, a cart, a checkout, a lead typed by hand
//     or someone who only wrote; never someone who said no (counted as skipped, so Admin sees it).
//  2. The piece's category: "only people who like it" and "first look: asked on a piece of this kind".
//  3. The counts Admin shows ARE the send list, for every mix of groups.
//  4. Nothing goes without Aliana's press: once per piece, nothing when anything can't be read, a changed
//     number sends nothing, a test copy only ever to the shop's own inbox; and no network in these tests.
//  5. The Unsubscribe link in it is theirs alone; the email itself; Admin's box with the picker.
// FAKE data only: every person, email, piece and key here is made up; the database, Storage, sign-ins and
// Brevo are stand-ins, and nothing is sent anywhere.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { component, draw, settle } from "./parts/screen.js";
import { fakeDb, mailbox, quiet } from "./parts/newArtDb.js";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const load = async (p) => { assert.ok(existsSync(new URL(p, root)), `${p} is there`); return import(new URL(p, root).href); };
const newArt = () => load("api/_lib/newArtEmail.js");
const lib = () => load("src/lib/newArt.js");
process.env.SUPABASE_SERVICE_ROLE_KEY = ["made", "up", "for", "tests"].join("-");
delete process.env.BREVO_API_KEY;
const NOW = new Date("2026-12-02T20:00:00Z");

// No network, for the whole file: anything that tried to reach Brevo (or anywhere) is caught here.
const reached = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url) => { reached.push(String(url)); throw new Error("no network in tests"); };
after(() => { globalThis.fetch = realFetch; });

const PIECE = { id: 21, title: "Tide Garden (test)", category: "Seascapes", medium: "Acrylic on canvas", dimensions: "24 × 36 in.", price: 900, image: "https://img.test/tide.jpg", isSold: false, isNew: true, isChildren: false };
const lead = (id, email, source, over = {}) => ({ id, email, source, coupon_code: null, coupon_used: false, ...over });
const ago = (d) => new Date(NOW.getTime() - d * 864e5).toISOString();
const ARTWORKS = () => [structuredClone(PIECE),
  { ...PIECE, id: 22, title: "Old Sold (test)", isSold: true, isNew: false },
  { ...PIECE, id: 30, title: "Pink Heron (test)", category: "Birds", isSold: true, isNew: false },
  { ...PIECE, id: 31, title: "Reef Study (test)", isNew: false },
  { ...PIECE, id: 32, title: "No Kind (test)", category: "", isNew: true }];
// Everyone the shop's records hold, and how they came. Who is in which group is written beside each.
const LEADS = () => [
  lead(1, "club.test@example.com", "collectors-section"),                       // club (and bought, below)
  lead(2, "room.test@example.com", "collectors-request"),                       // asked
  lead(3, "coupon.test@example.com", "welcome-popup", { coupon_code: "FK-TEST-AAAA" }), // none: a coupon alone
  lead(4, "buyer.test@example.com", "buyer-cart", { cart: [{ id: 31 }] }),      // bought; the cart: likes Seascapes
  lead(5, "signedin.test@example.com", "collector-cart", { cart: [{ id: 31 }] }), // none: a cart alone
  lead(6, "manual.test@example.com", "manual"),                                 // none: typed in by hand
  lead(7, "left.test@example.com", "left-in-cart"),                             // none
  lead(8, "unpaid.test@example.com", "unfinished-checkout"),                    // none
  lead(9, "fonkiart@gmail.com", "collectors-request"),                          // the shop itself, never
  lead(10, "Club.Test@Example.com", "collectors-section"),                      // the same person, in capitals
  lead(11, "fan.test@example.com", "first-look"),                               // first look, on a Seascapes piece
  lead(12, "fan2.test@example.com", "first-look"),                              // first look, on a Birds piece
];
const ORDERS = () => [
  { id: 1, client_email: "buyer.test@example.com", item_title: "Old Sold (test)", status: "delivered" },
  { id: 2, client_email: "Club.Test@example.com", item_title: "Pink Heron (test)", status: "paid" },
  { id: 3, client_email: "unpaid.test@example.com", item_title: "Old Sold (test)", status: "pending" }, // never paid
  { id: 4, client_email: "fonkiart@gmail.com", item_title: "Old Sold (test)", status: "paid" },
  { id: 5, client_email: "", item_title: "Old Sold (test)", status: "delivered" },                      // erased: kept, no email
];
const CLIENTS = () => [{ id: 1, email: "vip.test@example.com", password: "scrypt$made$up" }, { id: 2, email: "nopass.test@example.com", password: null }];
const USERS = () => [
  { email: "member.test@example.com", last_sign_in_at: ago(3), user_metadata: {} },      // room
  { email: "room.test@example.com", last_sign_in_at: null, user_metadata: {} },          // asked, never came in
  { email: "buyer.test@example.com", last_sign_in_at: ago(1), user_metadata: { role: "buyer" } },
  { email: "fonkiart@gmail.com", last_sign_in_at: ago(1), user_metadata: {} },
];
const JOINED = async (N) => ({
  [N.joinedFile("fan.test@example.com")]: JSON.stringify({ email: "fan.test@example.com", doors: { "first-look": ago(5) }, likes: ["Seascapes"] }),
  [N.joinedFile("fan2.test@example.com")]: JSON.stringify({ email: "fan2.test@example.com", doors: { "first-look": ago(4) }, likes: ["Birds"] }),
});
const shop = async (N) => fakeDb({ Leads: LEADS(), Artworks: ARTWORKS(), Orders: ORDERS(), Clients: CLIENTS(),
  Requests: [{ id: 1, name: "Asker", email: "question.test@example.com", message: "Is it framed?" }] }, await JOINED(N), USERS());
const tokenIn = (text) => /[?&]unsubscribe=([A-Za-z0-9_-]+)/.exec(text)?.[1];
const ALL = ["bought", "room", "asked", "club", "firstlook", "firstlook-same"];
const EVERYONE = ["buyer.test@example.com", "club.test@example.com", "fan.test@example.com", "fan2.test@example.com", "member.test@example.com", "room.test@example.com", "vip.test@example.com"];
// A person's groups, from their number.
const groupsOf = (L, m) => [...L.GROUPS.filter((g) => m & g.bit).map((g) => g.key), ...(m & L.LIKES ? ["likes"] : []), ...(m & L.UNSUB ? ["unsub"] : [])];

// ── 1. who is in each group ─────────────────────────────────────

test("the groups hold exactly who the records show; never the shop, a welcome coupon, a cart, a checkout, a hand-typed lead or someone who only wrote", async () => {
  const N = await newArt(), L = await lib();
  const masks = await N.audience(await shop(N), PIECE);
  assert.deepEqual(Object.fromEntries([...masks].sort().map(([e, m]) => [e, groupsOf(L, m)])), {
    "buyer.test@example.com": ["bought", "likes"],                     // bought a Seascapes piece, and one in the cart
    "club.test@example.com": ["bought", "club"],                       // bought a Birds piece: no like
    "fan.test@example.com": ["firstlook", "firstlook-same", "likes"],
    "fan2.test@example.com": ["firstlook"],
    "member.test@example.com": ["room"],
    "room.test@example.com": ["asked"],
    "vip.test@example.com": ["room"],
  });
  assert.deepEqual(L.GROUPS.map((g) => g.key), ALL);
  assert.deepEqual(L.GROUPS.map((g) => g.label), ["Bought before", "Collectors Room members", "Asked into the Collectors Room", "Collectors Club", "First look: everyone on the list", "First look: asked on a piece of this kind"]);
});

test("dedupe: someone in several groups is counted once and gets ONE email; each group's own count beside it", async () => {
  const N = await newArt(), L = await lib();
  const db = await shop(N);
  const prev = await N.newArtPreview(db, { id: 21 });
  assert.equal(prev.ready, true);
  assert.ok(prev.people.every((p) => typeof p === "number"), "Admin gets one number per person, never an email");
  assert.doesNotMatch(JSON.stringify(prev.people), /@/);
  const all = L.tally(prev.people, { groups: ALL });
  assert.deepEqual(all.per, { bought: 2, room: 2, asked: 1, club: 1, firstlook: 2, "firstlook-same": 1 });
  assert.equal(Object.values(all.per).reduce((a, b) => a + b), 9, "nine places in groups ...");
  assert.deepEqual([all.to, all.skipped], [7, 0], "... seven people");
  const mail = mailbox();
  const out = await N.newArtSend(db, { id: 21, choice: { groups: ALL }, count: 7 }, mail, NOW);
  assert.deepEqual([out.sent, out.count, out.failed, out.noted], [true, 7, 0, true]);
  assert.deepEqual(mail.sent.map((m) => m.to).sort(), EVERYONE, "one email each");
  const { emailOf } = await load("api/_lib/unsubscribe.js");
  for (const m of mail.sent) assert.equal(emailOf(tokenIn(m.htmlContent)), m.to, "each with their own Unsubscribe link");
});

test("unsubscribed people are never sent to, in any group, and Admin sees how many were skipped", async () => {
  const N = await newArt(), L = await lib(), U = await load("api/_lib/unsubscribe.js");
  const db = await shop(N);
  for (const who of ["Club.Test@example.com", "fan.test@example.com"]) assert.deepEqual(await U.opUnsubscribe(db, { token: tokenIn(U.linkFor(who)) }, NOW), { ok: true });
  const { people } = await N.newArtPreview(db, { id: 21 });
  const all = L.tally(people, { groups: ALL });
  assert.deepEqual([all.to, all.skipped], [5, 2]);
  assert.deepEqual(all.per, { bought: 1, room: 2, asked: 1, club: 0, firstlook: 1, "firstlook-same": 0 }, "never counted in a group either");
  assert.deepEqual(L.tally(people, { groups: ["asked"] }), { per: all.per, to: 1, skipped: 0 }, "skipped counts only those picked");
  const mail = mailbox();
  await N.newArtSend(db, { id: 21, choice: { groups: ALL }, count: 5 }, mail, NOW);
  assert.deepEqual(mail.sent.map((m) => m.to).sort(), EVERYONE.filter((e) => !/^(club|fan)\.test/.test(e)));
});

// ── 2. the piece's category ─────────────────────────────────────

test("category: 'only people who like Seascapes' (bought, asked on, or saved one) and 'first look: asked on a Seascapes piece'", async () => {
  const N = await newArt();
  const db = await shop(N);
  const list = async (art, choice) => N.sendList(await N.audience(db, art), choice);
  assert.deepEqual(await list(PIECE, { groups: ALL, likes: true }), ["buyer.test@example.com", "fan.test@example.com"]);
  assert.deepEqual(await list(PIECE, { groups: ["firstlook-same"] }), ["fan.test@example.com"]);
  assert.deepEqual(await list(PIECE, { groups: ["firstlook"] }), ["fan.test@example.com", "fan2.test@example.com"]);
  assert.deepEqual(await list(PIECE, { groups: ["club", "asked"], likes: true }), [], "neither of them likes Seascapes");
  const heron = { ...PIECE, id: 40, category: " birds " };
  assert.deepEqual(await list(heron, { groups: ALL, likes: true }), ["club.test@example.com", "fan2.test@example.com"], "another kind: other people, any capitals");
  assert.deepEqual(await list(heron, { groups: ["firstlook-same"] }), ["fan2.test@example.com"]);
  const none = { ...PIECE, category: "" };
  assert.deepEqual(await list(none, { groups: ALL, likes: true }), [], "no category: nobody 'likes' it");
  assert.deepEqual(await list(none, { groups: ["firstlook-same"] }), []);
  assert.equal((await list(none, { groups: ALL })).length, 7, "control: the groups themselves still hold everyone else");
  assert.equal((await N.newArtPreview(db, { id: 32 })).category, "", "Admin is told the piece has none");
});

// ── 3. the counts are the send list ─────────────────────────────

test("the counts Admin shows are the send list, for every mix of groups, with and without the category", async () => {
  const N = await newArt(), L = await lib(), U = await load("api/_lib/unsubscribe.js");
  const db = await shop(N);
  await U.opUnsubscribe(db, { token: tokenIn(U.linkFor("vip.test@example.com")) }, NOW);
  const { people } = await N.newArtPreview(db, { id: 21 });
  const masks = await N.audience(db, PIECE);
  let mixes = 0;
  for (let k = 1; k < 1 << ALL.length; k++) {
    for (const likes of [false, true]) {
      const choice = { groups: ALL.filter((_, i) => k & (1 << i)), likes };
      assert.equal(L.tally(people, choice).to, N.sendList(masks, choice).length, JSON.stringify(choice));
      mixes += 1;
    }
  }
  assert.equal(mixes, 126);
  for (const choice of [{ groups: ["bought", "club"] }, { groups: ["room"] }, { groups: ALL, likes: true }]) {
    const fresh = await shop(N), mail = mailbox();
    await U.opUnsubscribe(fresh, { token: tokenIn(U.linkFor("vip.test@example.com")) }, NOW);
    const count = L.tally((await N.newArtPreview(fresh, { id: 21 })).people, choice).to;
    const out = await N.newArtSend(fresh, { id: 21, choice, count }, mail, NOW);
    assert.deepEqual([out.sent, out.count], [true, count], JSON.stringify(choice));
    assert.deepEqual(mail.sent.map((m) => m.to).sort(), N.sendList(masks, choice), "the very people counted");
  }
});

// ── 4. only on her press ────────────────────────────────────────

test("a piece goes once: a second Send, or two at once, sends nothing more, and says when it went; her groups are offered next time", async () => {
  const N = await newArt(), L = await lib();
  const db = await shop(N), mail = mailbox();
  assert.deepEqual((await N.newArtPreview(db, { id: 21 })).choice, L.FIRST_CHOICE, "before the first: those who joined a collectors list");
  const choice = { groups: ["bought", "room"], likes: false };
  const [a, b] = await Promise.all([N.newArtSend(db, { id: 21, choice, count: 4 }, mail, NOW), N.newArtSend(db, { id: "21", choice, count: 4 }, mail, NOW)]);
  assert.deepEqual([a.sent, b.sent].sort(), [false, true], "of two at once, one");
  const lost = a.sent ? b : a;
  assert.deepEqual([lost.why, lost.sent], ["already", false], "the other is told, and never reads as sent");
  assert.equal(mail.sent.length, 4);
  const note = { started: NOW.toISOString(), at: NOW.toISOString(), to: 4, sent: 4, failed: 0, choice };
  assert.deepEqual(await N.newArtSend(db, { id: 21, choice: { groups: ALL }, count: 7 }, mail, NOW), { sent: false, why: "already", note });
  assert.equal(mail.sent.length, 4, "not even to other groups");
  assert.deepEqual((await N.newArtStatus(db)).sent, { 21: note });
  const next = await N.newArtPreview(db, { id: 31 });
  assert.deepEqual(next.choice, choice, "the next piece starts from what she picked last");
  assert.doesNotMatch(db.files["newart-sent/21.json"], /@/, "the note names nobody");
});

test("nothing is sent when it can't be sure: any group's list, the 'no more' list or the note can't be read or written, or there is no key", async () => {
  const N = await newArt();
  const choice = { groups: ALL };
  for (const [why, spoil] of [
    ["Storage can't be read", (db) => { db.down = "Storage is down"; }],
    ["Leads can't be read", (db) => { db.leadsDown = "Leads is down"; }],
    ["Orders can't be read", (db) => { db.readDown.Orders = "Orders is down"; }],
    ["Clients can't be read", (db) => { db.readDown.Clients = "Clients is down"; }],
    ["Artworks' categories can't be read", (db) => { db.readDown.Artworks = "Artworks is down"; }],
    ["the sign-ins can't be read", (db) => { db.usersDown = "Auth is down"; }],
    ["the note can't be written", (db) => { db.full = "Storage is full"; }],
  ]) {
    const db = await shop(N), mail = mailbox();
    spoil(db);
    await quiet(async () => {
      await assert.rejects(N.newArtSend(db, { id: 21, choice, count: 7 }, mail, NOW), (e) => e.status === 503 || /new-art note|Artworks read/.test(e.message), why);
      if (!db.full && !db.readDown.Artworks) assert.equal((await N.newArtPreview(db, { id: 21 })).ready, false, `${why}: the preview says so`);
    });
    assert.deepEqual([mail.sent.length, db.files["newart-sent/21.json"]], [0, undefined], `${why}: nothing sent, nothing claimed`);
  }
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  try {
    const db = await shop(N), mail = mailbox();
    await quiet(async () => {
      await assert.rejects(N.newArtSend(db, { id: 21, choice, count: 7 }, mail, NOW), (e) => e.status === 503);
      assert.equal((await N.newArtStatus(db)).ready, false);
    });
    assert.deepEqual([mail.sent.length, db.writes()], [0, []], "no key for the links: nothing");
  } finally { process.env.SUPABASE_SERVICE_ROLE_KEY = key; }
  const ok = await shop(N), mail = mailbox();
  await N.newArtSend(ok, { id: 21, choice, count: 7 }, mail, NOW);
  assert.equal(mail.sent.length, 7, "control: the same, healthy, sends");
});

test("the number must be the one Admin showed for those groups: else nothing sent, and the new number said; no groups ticked: nothing", async () => {
  const N = await newArt();
  const db = await shop(N), mail = mailbox();
  for (const count of [5, undefined, "7x", null]) {
    assert.deepEqual(await N.newArtSend(db, { id: 21, choice: { groups: ALL }, count }, mail, NOW), { sent: false, why: "count", count: 7 }, String(count));
  }
  for (const choice of [undefined, {}, { groups: [] }, { groups: ["everyone", "welcome-popup"] }, { groups: "bought" }]) {
    await assert.rejects(N.newArtSend(db, { id: 21, choice, count: 7 }, mail, NOW), (e) => e.status === 400 && /Tick at least one group/.test(e.message), JSON.stringify(choice));
  }
  assert.deepEqual([mail.sent.length, db.writes()], [0, []]);
  mail.fail.add("room.test@example.com");
  const out = await quiet(() => N.newArtSend(db, { id: 21, choice: { groups: ["asked", "club"] }, count: 2 }, mail, NOW));
  assert.deepEqual([out.sent, out.count, out.failed], [true, 1, 1]);
  assert.ok(!quiet.said.includes("room.test"), "the log names nobody");
  assert.match(quiet.said, /didn't go through: Brevo 400: bad address \[email\]/);
});

test("a test copy goes to the shop's own inbox only, marked, with a link that stops nobody; it never counts as the send", async () => {
  const N = await newArt(), U = await load("api/_lib/unsubscribe.js");
  const db = await shop(N), mail = mailbox();
  assert.deepEqual(await N.newArtTest(db, { id: 21 }, mail), { sent: true, to: "shop" });
  assert.deepEqual(mail.sent.map((m) => [m.to, m.subject]), [["fonkiart@gmail.com", "Test copy · New from Aliana: Tide Garden (test)"]]);
  assert.match(mail.sent[0].htmlContent, /Unsubscribe<\/a>/);
  await assert.rejects(U.opUnsubscribe(db, { token: tokenIn(mail.sent[0].htmlContent) }, NOW), (e) => e.status === 404, "its link changes nothing");
  assert.deepEqual(db.writes(), [], "nothing claimed, nothing noted");
  await assert.rejects(N.newArtTest(db, { id: 22 }, mail), (e) => e.status === 409, "a sold piece: no test either");
  const out = await N.newArtSend(db, { id: 21, choice: { groups: ALL }, count: 7 }, mail, NOW);
  assert.deepEqual([out.sent, out.count], [true, 7], "the real Send is still there");
});

test("only a piece for sale, with a picture, Aliana's own: else nothing is sent, and it says why", async () => {
  const N = await newArt();
  const db = await shop(N);
  db.tables.Artworks.push({ ...PIECE, id: 23, image: "" }, { ...PIECE, id: 24, isChildren: true });
  const mail = mailbox();
  for (const [id, said] of [[22, /sold/], [23, /no picture/], [24, /children/], [99, /isn't in the shop/], ["x", /Bad piece/], [undefined, /Bad piece/]]) {
    await assert.rejects(N.newArtSend(db, { id, choice: { groups: ALL }, count: 7 }, mail, NOW), (e) => e.status >= 400 && e.status < 500 && said.test(e.message), String(id));
  }
  assert.deepEqual([mail.sent.length, db.writes()], [0, []]);
});

test("nothing is automatic: only Admin's Send, behind the admin login, ever sends it; no timer; the box is the page's own; no network here", () => {
  const walk = (dir) => readdirSync(new URL(`${dir}/`, root), { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(`${dir}/${d.name}`) : /\.jsx?$/.test(d.name) ? [`${dir}/${d.name}`] : []));
  const files = [...walk("api"), ...walk("src")].sort();
  const code = (f) => read(f).replace(/^\s*\/\/.*$/gm, ""); // what runs, not what the comments say
  assert.ok(files.includes("api/_lib/storeOps.js") && files.includes("src/admin/ItemForm.jsx"), "the scan reads the shop's files");
  assert.deepEqual(files.filter((f) => /\bnewArtSend\b/.test(code(f))), ["api/_lib/newArtEmail.js", "api/admin.js"]);
  assert.deepEqual(files.filter((f) => /\bnewArtTest\b/.test(code(f))), ["api/_lib/newArtEmail.js", "api/admin.js"]);
  assert.deepEqual(files.filter((f) => /"newart-(send|test)"/.test(code(f))), ["api/admin.js", "src/admin/TellCollectors.jsx"]);
  assert.deepEqual(files.filter((f) => /\bT\.newArt\(/.test(code(f))), ["api/_lib/newArtEmail.js"]);
  const door = read("api/admin.js");
  const login = door.indexOf("Admin login required");
  for (const kind of ["newart-status", "newart-preview", "newart-test", "newart-send"]) assert.ok(login > 0 && door.indexOf(`body.kind === "${kind}"`) > login, `${kind}: behind the admin login`);
  // The one timer added since, the daily look at carrier scans (2026-12-21, "303A"), only reads tracking and sends the
  // shipped/delivered email; it never reaches this one.
  assert.deepEqual(JSON.parse(read("vercel.json")).crons.map((c) => c.path), ["/api/cron/reminders", "/api/ship-track", "/api/ship-track", "/api/ship-track"], "no new timer");
  assert.doesNotMatch(read("api/ship-track.js") + read("api/_lib/shipTrack.js"), /newart/i, "the carrier look never sends it");
  assert.doesNotMatch(read("src/admin/ItemForm.jsx") + read("src/App.jsx") + read("api/_lib/reminders.js"), /newart/i, "saving a piece, or the daily job, never sends it");
  const box = read("src/admin/TellCollectors.jsx");
  assert.equal((box.match(/adminAction\("newart-send"/g) || []).length, 1, "one Send");
  assert.match(box, /const send = async \(\) => \{\n\s+if \(going\.current \|\| !mail\?\.ready \|\| !count\.to\) return;/, "Send runs only from its own button");
  assert.match(box, /onClick=\{send\}/);
  assert.doesNotMatch(box.replace(/onClick=\{send\}/, ""), /\bsend\(\)|=\{send\}/, "and from nothing else: no effect, no timer");
  assert.doesNotMatch(box, /\b(alert|confirm|prompt)\s*\(|setTimeout|setInterval/);
  assert.ok(readdirSync(new URL("api/", root)).filter((f) => f.endsWith(".js")).length <= 12, "within Vercel's 12 functions");
});

// ── 5. the Unsubscribe link, and the email ──────────────────────

test("the link in the email: theirs alone; one made up, changed, or made with another key is refused and changes nothing", async () => {
  const N = await newArt(), U = await load("api/_lib/unsubscribe.js");
  const db = await shop(N), mail = mailbox();
  await N.newArtSend(db, { id: 21, choice: { groups: ["asked", "club"] }, count: 2 }, mail, NOW);
  const token = tokenIn(mail.sent.find((m) => m.to === "club.test@example.com").htmlContent);
  const changed = token.slice(0, -2) + (token.at(-2) === "A" ? "B" : "A") + token.at(-1);
  const before = db.writes().length;
  for (const forged of [changed, "preview", "x".repeat(60), Buffer.from("room.test@example.com").toString("base64url"), "", undefined]) {
    await assert.rejects(U.opUnsubscribe(db, { token: forged }, NOW), (e) => e.status === 404, String(forged).slice(0, 20));
  }
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = "another-made-up-key";
  const other = tokenIn(U.linkFor("room.test@example.com"));
  process.env.SUPABASE_SERVICE_ROLE_KEY = key;
  await assert.rejects(U.opUnsubscribe(db, { token: other }, NOW), (e) => e.status === 404, "made with another key");
  assert.equal(db.writes().length, before, "nobody was unsubscribed");
  const list = async () => N.sendList(await N.audience(db, PIECE), { groups: ["asked", "club"] });
  assert.deepEqual(await list(), ["club.test@example.com", "room.test@example.com"]);
  await U.opUnsubscribe(db, { token }, NOW);
  assert.deepEqual(await list(), ["room.test@example.com"], "control: the real one stops that person only");
});

test("the email: the piece big and whole, its title, one warm line, what it is, its size and price, ONE button, the shop's email, and Unsubscribe; never shipping", async () => {
  const N = await newArt();
  const { SHOP_EMAIL } = await load("src/lib/shopEmail.js");
  const { subject, htmlContent: html } = N.emailFor(PIECE, "https://fonkiart.com/?unsubscribe=abc");
  assert.equal(subject, "New from Aliana: Tide Garden (test)");
  assert.match(html, /<h1[^>]*>New from Aliana<\/h1>/);
  assert.match(html, /Fresh from the studio, and you're among the first to see it\./);
  assert.match(html, /<img src="https:\/\/fonkiart\.com\/_vercel\/image\?url=https%3A%2F%2Fimg\.test%2Ftide\.jpg&amp;w=640&amp;q=75"[^>]*style="display:block;width:100%;max-width:\d+px;height:auto;/, "that very piece, at its own shape");
  assert.doesNotMatch(html, /object-fit|<!--ART/, "never cropped, and no slot left for another piece");
  assert.match(html, /“Tide Garden \(test\)”/);
  assert.match(html, /Acrylic on canvas &middot; 24 × 36 in\.<\/p><p[^>]*>\$900<\/p>/, "what it is, its size, its price");
  assert.equal((html.match(/>View the piece<\/a>/g) || []).length, 1, "ONE button");
  assert.doesNotMatch(html, />See it</);
  const sale = N.emailFor({ ...PIECE, salePrice: 750, medium: "", dimensions: " " }, "https://fonkiart.com/?unsubscribe=abc").htmlContent;
  assert.match(sale, /line-through;">\$900<\/span>&nbsp; \$750<\/p>/, "a sale shows the price it replaces");
  assert.doesNotMatch(sale, /&middot; <|<p[^>]*>\s*<\/p>/, "nothing said when there is nothing to say");
  assert.match(N.emailFor({ ...PIECE, price: null }, "https://fonkiart.com/?unsubscribe=abc").htmlContent, />Price on request<\/p>/);
  assert.match(N.emailFor({ ...PIECE, salePrice: 950 }, "https://fonkiart.com/?unsubscribe=abc").htmlContent, />\$900<\/p>/, "a 'sale' above the price is no sale");
  assert.equal((html.match(/https:\/\/fonkiart\.com\/\?artwork=21/g) || []).length >= 2, true, "the button and the picture go to the piece");
  assert.ok(html.includes(`mailto:${SHOP_EMAIL}`) && SHOP_EMAIL === "support@fonkiart.com");
  // A gallery's voice (Andy, 12-03), and the place as he writes it: "IslaMorada".
  assert.match(html, /Questions\? Contact us at <a href="mailto:support@fonkiart\.com"/);
  assert.match(html, /Original art by Aliana · IslaMorada, Florida Keys/);
  assert.doesNotMatch(html, /Isla Morada|[Ww]rite to|Don't want/);
  assert.match(html, /You are receiving this because you are on Aliana's new-art list\. <a href="https:\/\/fonkiart\.com\/\?unsubscribe=abc"[^>]*>Unsubscribe<\/a>/);
  assert.doesNotMatch(html, /shipping|ships|free ship/i);
  const sizes = [...html.matchAll(/font-size:(\d+)px/g)].map((m) => Number(m[1]));
  assert.ok(sizes.length > 5 && Math.min(...sizes) >= 16, `no words under 16px: ${Math.min(...sizes)}`);
  assert.doesNotMatch(html, /#(f5f0e8|faf7f2|fffbf0|f5e6c8|fdf6e3)|green|#2e7d32|#27ae60/i, "no cream, no green");
  const { withArt } = await load("api/_lib/emailArt.js");
  const untouched = { from() { throw new Error("the send must not look up any piece"); }, storage: { from() { throw new Error("nor Storage"); } } };
  assert.equal(await withArt(untouched, html), html, "the send (withArt) leaves it as it is: never another piece, never a random one");
  const T = await load("api/_lib/emails.js");
  for (const none of [undefined, "", "http://x", "javascript:alert(1)"]) assert.throws(() => T.newArt({ art: PIECE, unsubscribe: none, contact: SHOP_EMAIL }), /needs its Unsubscribe link/);
});

// ── Admin's box ─────────────────────────────────────────────────

// Admin's row and box, drawn by itself. adminAction answers as the server does.
async function row(item, answers) {
  const calls = [];
  const adminAction = async (kind, body = {}) => { calls.push([kind, structuredClone(body)]); const a = answers[kind]; if (a instanceof Error) throw a; return typeof a === "function" ? a(body) : structuredClone(a); };
  const Tell = await component("src/admin/TellCollectors.jsx", { "../lib/adminDb": { adminAction }, "../lib/newArt": await lib() });
  const screen = draw(Tell, { item });
  await settle();
  return { screen, calls };
}
// The picker as Admin sees it: [name, count, ticked] per row ("" when a row shows no count).
const nameIn = (l) => l.children.find((c) => c.type === "span" && c.props.className === "newart-name").children.filter((c) => typeof c === "string").join("");
const picker = (screen) => screen.find((n) => n.type === "label").map((l) => {
  const [n] = l.children.filter((c) => c.type === "span" && c.props.className === "newart-n");
  const [box] = l.children.filter((c) => c.type === "input");
  return [nameIn(l), n ? Number(n.children.join("")) : "", box.props.checked];
});
const tick = (screen, name) => {
  const [l] = screen.find((n) => n.type === "label" && nameIn(n) === name);
  assert.ok(l, `a tick for "${name}"`);
  l.children.find((c) => c.type === "input").props.onChange();
};
const NEW = { ...PIECE, created_at: new Date(Date.now() - 2 * 864e5).toISOString(), isNew: false };
const STATUS = { ready: true, sent: {} };
const previewOf = async (over = {}) => {
  const N = await newArt();
  const p = await N.newArtPreview(await shop(N), { id: 21 });
  return { ...p, html: "<p>the email</p>", ...over };
};

test("Admin: the picker shows each group with its count, the total each person once, who was skipped; Send carries what she ticked", async () => {
  for (const [item, shown] of [[NEW, true], [{ ...NEW, isNew: true, created_at: "2025-01-01T00:00:00Z" }, true], [{ ...NEW, created_at: "2025-01-01T00:00:00Z" }, false],
    [{ ...NEW, isSold: true }, false], [{ ...NEW, image: "" }, false], [{ ...NEW, isChildren: true }, false]]) {
    const { screen } = await row(item, { "newart-status": STATUS });
    assert.equal(screen.has("✉ Tell collectors"), shown, JSON.stringify(item).slice(0, 90));
  }
  const L = await lib();
  const PREVIEW = await previewOf({ people: [...(await previewOf()).people, 8 | L.UNSUB, 16 | L.UNSUB] }); // two more, who said no
  const at = "2026-12-02T20:00:00.000Z";
  const { screen, calls } = await row(NEW, { "newart-status": STATUS, "newart-preview": PREVIEW, "newart-send": (b) => ({ sent: true, at, count: b.count, failed: 0, noted: true, choice: b.choice }), "newart-test": { sent: true, to: "shop" } });
  assert.deepEqual(calls.map((c) => c[0]), ["newart-status"], "opening Admin sends nothing");
  screen.press("✉ Tell collectors"); await settle();
  const [frame] = screen.find((n) => n.type === "iframe");
  assert.deepEqual([frame.props.srcDoc, frame.props.sandbox], ["<p>the email</p>", ""], "the email itself, unable to run anything");
  // First time: those who joined a collectors list are ticked.
  assert.deepEqual(picker(screen), [
    ["All of the above", "", false],
    ["Bought before", 2, false], ["Collectors Room members", 2, false], ["Asked into the Collectors Room", 1, true], ["Collectors Club", 1, true],
    ["First look: everyone on the list", 2, true], ["First look: asked on a Seascapes piece", 1, false],
    ["Only people who like Seascapes", "", false],
  ]);
  const said = () => screen.text();
  assert.match(said(), /This email goes to 4 people ?, each once, each with their own Unsubscribe link\. It can be sent only once for this piece\./);
  assert.match(said(), /2 skipped: unsubscribed\./);
  tick(screen, "All of the above"); await settle();
  assert.ok(picker(screen).slice(0, 7).every((r) => r[2] === true), "All ticks every group");
  assert.match(said(), /This email goes to 7 people/, "seven, not the nine places in groups");
  tick(screen, "Only people who like Seascapes"); await settle();
  assert.match(said(), /This email goes to 2 people/);
  assert.deepEqual(picker(screen).map((r) => r[1]), ["", 1, 0, 0, 0, 1, 1, ""], "each group's count with the category on");
  tick(screen, "Only people who like Seascapes"); tick(screen, "All of the above"); await settle();
  assert.match(said(), /Tick who gets it\./);
  assert.ok(!screen.buttons().some((b) => /^Send to/.test(b)), "nothing ticked: no Send");
  tick(screen, "Bought before"); tick(screen, "Collectors Club"); await settle();
  assert.match(said(), /This email goes to 2 people/, "the buyer who is also in the Club: once");
  await screen.press("Send me a test copy"); await settle();
  assert.deepEqual(calls.at(-1), ["newart-test", { id: 21 }]);
  assert.match(said(), /✓ A test copy went to the shop's inbox\. It doesn't count as sending\./);
  assert.ok(screen.has("Send to 2 people"), "still there after the test");
  await screen.press("Send to 2 people"); await settle();
  assert.deepEqual(calls.at(-1), ["newart-send", { id: 21, choice: { groups: ["bought", "club"], likes: false }, count: 2 }]);
  assert.match(said(), /✓ Sent to 2 people on Dec 2, 2026\./);
  assert.ok(!screen.has("Send to 2 people") && screen.has("Close"), "no second Send");
  screen.press("Close"); await settle();
  assert.equal(screen.text(), "✓ Sent to 2 people on Dec 2, 2026.");
  assert.equal(calls.filter((c) => c[0] === "newart-send").length, 1);
});

test("Admin: her last choice comes ticked; a piece with no category offers neither category tick; can't be sure, sent before, a changed number", async () => {
  const N = await newArt();
  const last = await row(NEW, { "newart-status": STATUS, "newart-preview": await previewOf({ choice: { groups: ["room"], likes: true } }) });
  last.screen.press("✉ Tell collectors"); await settle();
  assert.deepEqual(picker(last.screen).filter((r) => r[2]).map((r) => r[0]), ["Collectors Room members", "Only people who like Seascapes"]);
  assert.match(last.screen.text(), /Nobody in the groups ticked\./, "two Room members, neither likes Seascapes");
  const plain = await row(NEW, { "newart-status": STATUS, "newart-preview": await previewOf({ category: "", choice: { groups: ["firstlook-same", "club"], likes: true } }) });
  plain.screen.press("✉ Tell collectors"); await settle();
  assert.deepEqual(picker(plain.screen).map((r) => r[0]), ["All of the above", "Bought before", "Collectors Room members", "Asked into the Collectors Room", "Collectors Club", "First look: everyone on the list"]);
  assert.match(plain.screen.text(), /This email goes to 1 person ?,/, "only the Club: the rest of her last choice needs a category");
  const down = await row(NEW, { "newart-status": { ready: false, sent: {} }, "newart-preview": { ready: false, why: N.NOT_READY, subject: "s", html: "<p>x</p>" } });
  down.screen.press("✉ Tell collectors"); await settle();
  assert.deepEqual(down.screen.alerts(), [N.NOT_READY]);
  assert.ok(!down.screen.buttons().some((b) => /^Send to/.test(b)) && !down.screen.find((n) => n.type === "fieldset").length);
  const sent = await row({ ...NEW, isSold: true }, { "newart-status": { ready: true, sent: { 21: { at: "2026-11-30T15:00:00Z", sent: 3, failed: 1 } } } });
  assert.equal(sent.screen.text(), "✓ Sent to 3 people on Nov 30, 2026. 1 didn't go through.");
  let fresh = 0;
  const moved = await row(NEW, { "newart-status": STATUS, "newart-preview": async () => (fresh++ ? previewOf({ people: [8, 8, 8, 4] }) : previewOf()), "newart-send": { sent: false, why: "count", count: 4 } });
  moved.screen.press("✉ Tell collectors"); await settle();
  await moved.screen.press("Send to 4 people"); await settle();
  assert.match(moved.screen.alerts()[0], /these groups hold 4 people now\. Nothing was sent\. The counts below are fresh/);
  assert.equal(moved.calls.filter((c) => c[0] === "newart-preview").length, 2, "the counts were asked again");
  assert.deepEqual(picker(moved.screen).find((r) => r[0] === "Collectors Club"), ["Collectors Club", 3, true]);
  const other = await row(NEW, { "newart-status": STATUS, "newart-preview": await previewOf(), "newart-send": { sent: false, why: "already", note: { at: "2026-12-01T18:00:00Z", sent: 2, failed: 0 } } });
  other.screen.press("✉ Tell collectors"); await settle();
  await other.screen.press("Send to 4 people"); await settle();
  assert.match(other.screen.text(), /Already done: ✓ Sent to 2 people on Dec 1, 2026\./, "sent from another tab: said, never sent again");
  assert.ok(!other.screen.buttons().some((b) => /^Send to/.test(b)));
});

test("what they were told: Request Access says it before they ask, the Club already did, Privacy names the groups and the unsubscribe", () => {
  assert.match(read("src/components/AuthModal.jsx"), /We'll also email you when Aliana has new art\. Unsubscribe anytime\./);
  assert.match(read("src/components/CollectorsSection.jsx"), /get first access to new works[\s\S]*Unsubscribe anytime\./);
  const privacy = read("src/pages/PrivacyPage.jsx");
  assert.match(privacy, /If you join our collectors[^"]*so (that )?you hear about new art(work)? first\./);
  assert.match(privacy, /Once you have bought from us, we may also tell you by email when Aliana has a new piece\./);
  assert.match(privacy, /"Coupon and new-art emails", "A new-art email goes to those who joined our collectors, asked for a first look, or bought from us, and we may choose by the kind of art you bought, asked about or saved in your cart\. Every coupon email and every new-art email includes an Unsubscribe link/);
  assert.match(read("src/pages/UnsubscribePage.jsx"), /You will no longer receive new-art emails or coupons\./);
  const css = read("src/newArt.css");
  const sizes = [...css.matchAll(/font-size:(\d+)px/g)].map((m) => Number(m[1]));
  assert.ok(sizes.length && Math.min(...sizes) >= 16, "Admin's box: nothing under 16px");
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ""), /#(f5f0e8|faf7f2|fffbf0|f5e6c8|fdf6e3|e8dcc0)|beige|ivory|green|#2e7d32|#27ae60/i, "no cream, sand or green");
});

test("no network was reached by any test here: every email went to the stand-in mailbox", () => {
  assert.deepEqual(reached, []);
  assert.equal(process.env.BREVO_API_KEY, undefined, "and there is no Brevo key to send with");
});
