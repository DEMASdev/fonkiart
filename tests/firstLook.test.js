// "Get first look at Aliana's next piece" on a sold piece (Andy, 2026-12-02, "120bm build it", to: "Next to
// 'Sold Out', one elegant line: 'Get first look at Aliana's next piece' plus an email box. Those people get
// the new-art email you just approved, with an unsubscribe link in every email."). All nine pieces in the
// shop are sold, so a visitor who loved one had no way to hear about the next. What is held here:
//  1. Only on a sold piece: one pink line on its card, "Sold · First look …" (a card is too small for a box
//     on a phone; "Sold Out" and the link were joined into that one line 2026-12-09), and the
//     line, the box and the button in its window, where the commission line stays.
//  2. A signup: a real email lands on Leads as "first-look", through the same checks as Request Access;
//     a wrong one is refused and nothing is kept; then "You're on the list. You'll hear first."
//  3. They are the "first look" groups Aliana can pick when she sends the new-art email: everyone, or those
//     who asked on a piece of the new piece's category (kept with their email), once each, never after
//     Unsubscribe.
// Each test fails on 6aa3172, where none of it exists. FAKE data only: nothing is sent, nothing is real.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { component, draw, part, settle } from "./parts/screen.js";
import { fakeDb, mailbox, quiet } from "./parts/newArtDb.js";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const has = (p) => assert.ok(existsSync(new URL(p, root)), `${p} is there`);
const load = async (p) => { has(p); return import(new URL(p, root).href); };
let fresh = 0; // each test its own copy of the words file, so "signed up on this visit" starts empty
const words = async () => { has("src/lib/firstLook.js"); return import(`${new URL("src/lib/firstLook.js", root).href}?t=${++fresh}`); };
process.env.SUPABASE_SERVICE_ROLE_KEY = ["made", "up", "for", "tests"].join("-");
const NOW = new Date("2026-12-02T20:00:00Z");
const LINE = "Sold · First look at Aliana's next piece";
const CONSENT = "An email when a new piece is ready. Unsubscribe anytime.";
const INVITE = "Be the first to see Aliana's next original.";
const THANKS = "Thank you. You're on the list: Aliana's next original will reach you first.";

// The box and the link as the site draws them, standing on a stand-in for the shop's server.
async function firstLook(answer = async () => ({ ok: true })) {
  const calls = [];
  const lib = await words();
  const storeCall = async (op, body) => { calls.push([op, body]); return answer(op, body); };
  const mod = await part("src/components/FirstLook.jsx", { "../lib/store": { storeCall }, "../lib/firstLook": lib });
  return { mod, lib, calls };
}
const SOLD = { id: 7, title: "Window at Dusk (test)", category: "Windows", description: "A test piece.", image: "https://img.example.test/w.jpg", price: 640, isSold: true };
const FOR_SALE = { ...SOLD, id: 8, title: "Tide (test)", isSold: false };
async function pieceWindow(FirstLook) {
  return component("src/components/ArtworkModal.jsx", { "./Pic": { default: () => null }, "./KlarnaLine": { default: () => null }, "../lib/klarnaLine": { priceCents: () => 0 },
    "./Shine": { Stars: () => null }, "./FirstLook": { default: FirstLook }, "./RequestYours": { default: () => null }, "../lib/a11y": await part("src/lib/a11y.js") });
}

// ── 1. where it shows ───────────────────────────────────────────

test("only on a sold piece: on its card one quiet line under 'Request yours', 'Sold · First look …', that opens the piece; in its window the line, the box and the button, and nothing after them (Option B, Aliana 2026-12-10)", async () => {
  const { mod, lib } = await firstLook();
  const Button = await component("src/components/ShopButton.jsx", { "./FirstLook": mod, "./RequestYours": { default: () => null } });
  const card = draw(Button, { item: SOLD, inCart: false, onAdd() {}, onAsk() {}, onCheckout() {} });
  assert.deepEqual(card.buttons(), [`${LINE} →`]);
  assert.equal(card.button(`${LINE} →`).props.disabled, undefined);
  let stopped = false;
  card.button(`${LINE} →`).props.onClick({ stopPropagation() { stopped = true; }, preventDefault() {} });
  assert.equal(stopped, false, "the tap goes on to the card, which opens the piece's window");
  assert.equal(lib.tookFirstLook(), true, "and asks that window to bring the box into view");
  assert.equal(lib.tookFirstLook(), false, "once");
  for (const item of [FOR_SALE, { ...FOR_SALE, price: null }]) {
    const other = draw(Button, { item, inCart: false, onAdd() {}, onAsk() {}, onCheckout() {} });
    assert.ok(!other.buttons().some((b) => b.includes("First look")), `not on a piece for sale: ${other.buttons()}`);
  }

  const Window = await pieceWindow(mod.default);
  const sold = draw(Window, { item: SOLD, onClose() {}, sold: true });
  assert.deepEqual(sold.find((n) => n.type === "input").length, 1);
  assert.match(sold.text(), new RegExp(`This piece has found its home ${INVITE} Notify me ${CONSENT}$`), "in that order, the box last");
  assert.doesNotMatch(sold.text(), /Commission a similar|Contact page/, "the Contact line is gone");
  const [box] = sold.find((n) => n.type === "input");
  assert.deepEqual([box.props.type, box.props["aria-label"], box.props.autoComplete], ["email", "Your email", "email"]);
  const open = draw(Window, { item: FOR_SALE, onClose() {}, onBuy() {} });
  assert.ok(!open.text().includes(LINE) && !open.find((n) => n.type === "input").length, "not in the window of a piece for sale");
  assert.match(read("src/pages/SoldPage.jsx"), /<ArtworkModal item=\{selected\} onClose=\{\(\) => setSelected\(null\)\} sold \/>/, "Past Works opens the same window");
});

// ── 2. a signup ─────────────────────────────────────────────────

test("a signup: a wrong email is refused on the spot; a right one goes to the shop once, then 'You're on the list. You'll hear first.' (and on every sold piece this visit)", async () => {
  let release;
  const { mod, calls } = await firstLook(() => new Promise((ok) => { release = () => ok({ ok: true }); }));
  const s = draw(mod.default, { piece: 7 });
  const box = () => s.find((n) => n.type === "input")[0];
  for (const wrong of ["", "fan", "fan@test", "fan @test.com", `${"x".repeat(250)}@t.co`]) {
    s.type(box(), wrong); s.press("Notify me"); await settle();
    assert.deepEqual(s.alerts(), ["Please enter a valid email address."], JSON.stringify(wrong).slice(0, 30));
  }
  assert.deepEqual(calls, [], "nothing went to the shop");
  s.type(box(), "  Fan.Test@Example.com ");
  assert.deepEqual(s.alerts(), [], "typing clears it");
  s.press("Notify me"); s.press("One moment…"); box().props.onKeyDown({ key: "Enter" });
  await settle();
  assert.deepEqual(calls, [["first-look", { email: "Fan.Test@Example.com", id: 7 }]], "once, however many presses, with the piece it was asked on");
  release(); await settle();
  assert.equal(s.text(), THANKS);
  assert.deepEqual(s.find((n) => n.props.role === "status").map((n) => n.children.join("")), [THANKS]);
  assert.equal(s.find((n) => n.type === "input").length, 0);
  const next = draw(mod.default);
  assert.equal(next.text(), THANKS, "another sold piece says so too, instead of asking again");
});

test("a signup that doesn't reach the shop: it says so, the email stays in the box, and nothing says 'on the list'", async () => {
  const { mod, lib, calls } = await firstLook(async () => { const e = new Error("Store 500"); e.status = 500; throw e; });
  const s = draw(mod.default);
  s.type(s.find((n) => n.type === "input")[0], "fan.test@example.com");
  await s.press("Notify me"); await settle();
  assert.deepEqual(s.alerts(), ["That didn't go through. Please try again."]);
  assert.equal(s.find((n) => n.type === "input")[0].props.value, "fan.test@example.com");
  assert.ok(!s.text().includes("on the list") && !lib.joinedFirstLook());
  assert.equal(calls.length, 1);
});

const lead = (id, email, source) => ({ id, email, source, coupon_code: null, coupon_used: false });
const shop = () => fakeDb({ Leads: [lead(1, "club.test@example.com", "collectors-section"), lead(2, "coupon.test@example.com", "welcome-popup"), lead(3, "buyer.test@example.com", "buyer-cart")],
  Artworks: [{ id: 21, title: "Tide Garden (test)", category: "Windows", image: "https://img.test/tide.jpg", isSold: false, isChildren: false },
    { id: 7, title: "Window at Dusk (test)", category: "Windows", image: "https://img.test/w.jpg", isSold: true }, { id: 9, title: "Heron (test)", category: "Birds", image: "https://img.test/h.jpg", isSold: true }] });
const noteOf = async (db, email) => JSON.parse(db.files[(await load("api/_lib/newArtEmail.js")).joinedFile(email)] || "null");

test("the shop keeps a signup as a 'first-look' lead, by the same checks as Request Access, and the kind of art it was asked on; nothing new twice; a wrong email or the shop's own is never kept", async () => {
  const { STORE_OPS } = await load("api/_lib/storeOps.js");
  assert.equal(typeof STORE_OPS["first-look"], "function", "the store action");
  assert.match(read("api/_lib/storeOps.js"), /"first-look": \(db, req\) => opCollectors\(db, req\.body \|\| \{\}, "first-look"\),/, "Request Access's own checks: emailField, and never the shop itself");
  const db = shop();
  const ask = (email, id) => STORE_OPS["first-look"](db, { body: { email, ...(id !== undefined && { id }) } });
  assert.deepEqual(await ask(" Fan.Test@Example.com ", 7), { ok: true });
  assert.deepEqual(db.tables.Leads.at(-1), { id: 500, email: "fan.test@example.com", source: "first-look", coupon_code: null, coupon_used: false });
  const note = await noteOf(db, "fan.test@example.com");
  assert.deepEqual([note.email, Object.keys(note.doors), note.likes], ["fan.test@example.com", ["first-look"], ["Windows"]], "the category, read by the shop");
  assert.ok(Number.isFinite(Date.parse(note.doors["first-look"])), "and when");
  const before = db.writes().length;
  await ask("fan.test@example.com", 7);
  await ask("fan.test@example.com", "7");
  await ask("fan.test@example.com");
  await ask("fonkiart@gmail.com", 9);
  assert.equal(db.writes().length, before, "again, again without a piece, or the shop itself: nothing new");
  await ask("club.test@example.com");
  assert.deepEqual([db.tables.Leads.filter((l) => l.email === "club.test@example.com").length, Object.keys((await noteOf(db, "club.test@example.com")).doors)], [1, ["first-look"]],
    "a Club member who asks too: on the first-look list as well, their row left as it is");
  await ask("fan.test@example.com", 9);
  assert.deepEqual((await noteOf(db, "fan.test@example.com")).likes, ["Windows", "Birds"], "another kind of art: added");
  await ask("x.test@example.com", "1; drop table");
  await ask("y.test@example.com", 999);
  assert.equal(await noteOf(db, "x.test@example.com"), null, "a made-up piece: joined, no kind noted");
  assert.equal(await noteOf(db, "y.test@example.com"), null);
  await ask("coupon.test@example.com", 9);
  assert.deepEqual([db.tables.Leads.find((l) => l.id === 2).source, (await noteOf(db, "coupon.test@example.com")).likes], ["welcome-popup", ["Birds"]], "on the list already for a coupon: kept in its own note, the row left alone");
  const after = db.writes().length;
  for (const wrong of ["", "fan", "fan@test", `${"x".repeat(250)}@t.co`, 42, null, undefined]) {
    await assert.rejects(ask(wrong, 7), (e) => e.status === 400, String(wrong).slice(0, 20));
  }
  await assert.rejects(STORE_OPS["first-look"](db, {}), (e) => e.status === 400, "no body at all");
  assert.equal(db.writes().length, after, "nothing kept for any of them");
});

test("a category that can't be read never stops someone joining", async () => {
  const { STORE_OPS } = await load("api/_lib/storeOps.js");
  const db = shop();
  db.readDown.Artworks = "Artworks is down";
  assert.deepEqual(await quiet(() => STORE_OPS["first-look"](db, { body: { email: "fan.test@example.com", id: 7 } })), { ok: true });
  assert.equal(db.tables.Leads.at(-1).source, "first-look");
});

// ── 3. who the new-art email goes to ────────────────────────────

test("first-look signups are Aliana's 'first look' groups: everyone, or those who asked on a piece of this kind; once each beside the collectors", async () => {
  const N = await load("api/_lib/newArtEmail.js");
  const { STORE_OPS } = await load("api/_lib/storeOps.js");
  const db = shop();
  const list = async (groups) => N.sendList(await N.audience(db, { id: 21, category: "Windows" }), { groups });
  assert.deepEqual(await list(["firstlook"]), [], "control: before anyone signs up");
  for (const [email, id] of [["fan.test@example.com", 7], ["Club.Test@example.com", 7], ["coupon.test@example.com", 9]]) await STORE_OPS["first-look"](db, { body: { email, id } });
  assert.deepEqual(await list(["firstlook"]), ["club.test@example.com", "coupon.test@example.com", "fan.test@example.com"]);
  assert.deepEqual(await list(["firstlook-same"]), ["club.test@example.com", "fan.test@example.com"], "asked on a Windows piece");
  assert.deepEqual(await list(["club", "firstlook"]), ["club.test@example.com", "coupon.test@example.com", "fan.test@example.com"], "the collector who also signed up: once");
  const mail = mailbox();
  const out = await N.newArtSend(db, { id: 21, choice: { groups: ["club", "firstlook"] }, count: 3 }, mail, NOW);
  assert.deepEqual([out.sent, out.count], [true, 3]);
  const { emailOf } = await load("api/_lib/unsubscribe.js");
  for (const m of mail.sent) assert.equal(emailOf(/[?&]unsubscribe=([A-Za-z0-9_-]+)/.exec(m.htmlContent)?.[1]), m.to, "each with their own Unsubscribe link");
});

test("a first-look signup who pressed Unsubscribe is skipped, and not counted; signing up again doesn't undo it", async () => {
  const N = await load("api/_lib/newArtEmail.js");
  const U = await load("api/_lib/unsubscribe.js");
  const { STORE_OPS } = await load("api/_lib/storeOps.js");
  const db = shop();
  await STORE_OPS["first-look"](db, { body: { email: "fan.test@example.com", id: 7 } });
  await STORE_OPS["first-look"](db, { body: { email: "fan2.test@example.com", id: 7 } });
  await U.opUnsubscribe(db, { token: /unsubscribe=([A-Za-z0-9_-]+)/.exec(U.linkFor("Fan.Test@example.com"))[1] }, NOW);
  const list = async () => N.sendList(await N.audience(db, { id: 21, category: "Windows" }), { groups: ["club", "firstlook"] });
  assert.deepEqual(await list(), ["club.test@example.com", "fan2.test@example.com"]);
  const mail = mailbox();
  await N.newArtSend(db, { id: 21, choice: { groups: ["club", "firstlook"] }, count: 2 }, mail, NOW);
  assert.ok(!mail.sent.some((m) => m.to === "fan.test@example.com"));
  await STORE_OPS["first-look"](db, { body: { email: "fan.test@example.com", id: 9 } });
  assert.ok(!(await list()).includes("fan.test@example.com"), "signing up again doesn't undo their Unsubscribe");
});

// ── the words ───────────────────────────────────────────────────

test("the words: the line, the promise under the box, the thanks; Privacy names it; nothing under 16px, no cream, no green, no shipping; no new function", async () => {
  const lib = await words();
  assert.deepEqual([lib.FIRST_LOOK_LINE, lib.FIRST_LOOK_INVITE, lib.FIRST_LOOK_CONSENT, lib.FIRST_LOOK_THANKS], [LINE, INVITE, CONSENT, THANKS]);
  assert.match(read("src/pages/PrivacyPage.jsx"), /If you ask for a first look at Aliana's next piece, we keep your email address and the kind of art you asked about, so that we can tell you when a new piece is ready\./);
  const css = read("src/firstLook.css");
  const sizes = [...css.matchAll(/font-size:(\d+)px/g)].map((m) => Number(m[1]));
  assert.ok(sizes.length >= 6 && Math.min(...sizes) >= 16, `nothing under 16px: ${sizes}`);
  const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, ""); // what is drawn, not what the comments say
  assert.doesNotMatch(code(css + read("src/components/FirstLook.jsx")), /#(f5f0e8|faf7f2|fffbf0|f5e6c8|fdf6e3)|beige|ivory|sand\b|green|#2e7d32|#27ae60/i);
  assert.doesNotMatch(read("src/components/FirstLook.jsx") + read("src/lib/firstLook.js"), /shipping|ships|free ship/i);
  assert.ok(readdirSync(new URL("api/", root)).filter((f) => f.endsWith(".js")).length <= 12, "within Vercel's 12 functions");
});
