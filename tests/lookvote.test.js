// The look icon, the vote for the shop's look and its Giveaway (Andy, 2026-12-09: "there should be a toggle for V1,
// V2, V3 , and whomever clicks there can give their email and enter ... for a free mini baby florecita ! / Voting is
// through May 15"; "And Giveaway yes!"; 2026-12-10: "better an icon there with V1 in gold and if you touch it goes to
// V2 but then it's when it asks you if you want to participate then V3 then back to V1").
//  1. The icon turns V1 -> V2 -> V3 -> V1, and keeps the choice.
//  2. The invitation: once per browser, only on the first V1 -> V2; "Keep exploring" is remembered.
//  3. One entry per email, named by a fingerprint of the email; entering again changes the vote, never adds one.
//  4. A vote counts only once its email's link is tapped.
//  5. The close (May 15, 2027, 11:59 pm ET) is the server's.
//  6. The draw: Admin only, after the close only, once.
//  7. Admin -> Privacy erases the entry, the vote and the winner's email.
//  8. The buyer's word is "Giveaway": the other word appears nowhere a buyer can read.
// FAKE data only: every email is made up; the database, Storage and the mail are stand-ins, nothing is sent.
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { readdirSync } from "node:fs";
import { part, component, draw, read, load, settle, quiet } from "./parts/screen.js";

const OPEN = new Date("2026-12-10T15:00:00Z");
const LAST_MINUTE = new Date("2027-05-16T03:59:59Z"); // May 15, 2027, 11:59:59 pm EDT
const CLOSED = new Date("2027-05-16T04:00:00Z");      // midnight, ET
const ANA = "ana@example.com";
const BOB = "bob@example.com";
const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");

// ── stand-ins ───────────────────────────────────────────────────

// The browser's keep (src/lib/keep.js), as a Map; and the page's look (<html data-look>).
const keepOf = (m = new Map()) => ({ keep: { get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => m.set(k, String(v)), remove: (k) => m.delete(k) }, m });
const looksWith = (keep) => part("src/looks/looks.js", { "../lib/keep": { keep } });
const showing = (look) => { globalThis.document = { documentElement: { getAttribute: () => look } }; };

// supabase-js as the server uses it: tables, the private notes (upsert: false is refused when a note is there,
// as Storage does), and sign-ins.
function fakeDb(tables = {}, { notes = {} } = {}) {
  const db = { tables: structuredClone(tables), files: { ...notes }, users: [], log: [] };
  db.from = (table) => {
    let op = "select", payload = null, lim = null;
    const tests = [];
    const q = {
      select() { return q; }, order() { return q; }, range() { return q; },
      update(v) { op = "update"; payload = v; return q; },
      delete() { op = "delete"; return q; },
      insert(v) { op = "insert"; payload = v; return q; },
      eq(k, v) { tests.push((r) => String(r[k]) === String(v)); return q; },
      in(k, vs) { tests.push((r) => vs.map(String).includes(String(r[k]))); return q; },
      ilike(k, p) { tests.push((r) => String(r[k] ?? "").toLowerCase() === p.replace(/\\(.)/g, "$1").toLowerCase()); return q; },
      limit(n) { lim = n; return q; },
      then(ok, bad) { return Promise.resolve().then(run).then(ok, bad); },
    };
    function run() {
      db.log.push([op, table]);
      const list = (db.tables[table] ||= []);
      const hits = list.filter((r) => tests.every((t) => t(r)));
      if (op === "select") return { data: structuredClone(lim ? hits.slice(0, lim) : hits), error: null };
      if (op === "insert") { list.push(...structuredClone(payload).map((r, i) => ({ id: list.length + i + 1, ...r }))); return { data: null, error: null }; }
      if (op === "update") { hits.forEach((r) => Object.assign(r, structuredClone(payload))); return { data: null, error: null }; }
      db.tables[table] = list.filter((r) => !hits.includes(r));
      return { data: null, error: null };
    }
    return q;
  };
  const gone = { data: null, error: { statusCode: "404", message: "Object not found" } };
  db.storage = {
    from: () => ({
      async download(file) { return file in db.files ? { data: { text: async () => db.files[file] }, error: null } : gone; },
      async upload(file, blob, { upsert } = {}) {
        if (upsert === false && file in db.files) return { data: null, error: { statusCode: "409", message: "The resource already exists" } };
        db.log.push(["upload", file]); db.files[file] = await blob.text(); return { data: { path: file }, error: null };
      },
      async remove(files) { db.log.push(["remove", files]); files.forEach((f) => delete db.files[f]); return { data: [], error: null }; },
      async list(dir) {
        const names = new Set(Object.keys(db.files).filter((f) => f.startsWith(`${dir}/`)).map((f) => f.slice(dir.length + 1).split("/")[0]));
        return { data: [...names].map((name) => ({ name })), error: null };
      },
    }),
    createBucket: async () => ({ error: null }),
  };
  db.auth = { admin: { async listUsers() { return { data: { users: [] }, error: null }; }, async deleteUser() { return { data: {}, error: null }; } } };
  return db;
}
const mailbox = () => { const sent = []; return { sent, sender: "shop@example.com", send: async (m) => { sent.push(m); } }; };
const vote = () => load("api/_lib/lookVote.js");
const linkIn = (m) => decodeURIComponent(m.htmlContent.match(/\?giveaway=([0-9a-f]{64}\.[A-Za-z0-9_-]{43})/)[1]);
const later = (d, min) => new Date(d.getTime() + min * 60 * 1000);

// ── 1. the icon ─────────────────────────────────────────────────

test("the icon turns V1 -> V2 -> V3 -> V1, each choice kept in this browser", async () => {
  const { keep, m } = keepOf();
  const looks = await looksWith(keep);
  assert.deepEqual(["v1", "v2", "v3"].map(looks.nextLook), ["v2", "v3", "v1"]);
  const went = [];
  const where = { href: "https://fonkiart.test/", replace: (u) => went.push(u), reload: () => went.push("reload") };
  const turned = [];
  let at = "v1";
  for (let i = 0; i < 4; i++) { at = looks.stepLook(at, (l) => looks.chooseLook(l, where)); turned.push(at); }
  assert.deepEqual(turned, ["v2", "v3", "v1", "v2"]);
  assert.equal(m.get("fonkiart-look"), "v2", "kept by the shop's own chooseLook");
  assert.equal(went.length, 4, "each tap opens the page in the next look");
  // The icon itself hands its tap to stepLook, from the look you are in (tests/looks.test.js draws it).
  const Icon = (await part("src/looks/LookSwitcher.jsx", { "./looks": { ...looks, LOOK_SWITCHER_ON: true } })).default;
  const asked = [];
  const on = draw(Icon, { current: "v3", step: (l) => asked.push(l) });
  assert.equal(on.text(), "V3");
  on.press("V3");
  assert.deepEqual(asked, ["v3"]);
  assert.match(read("src/looks/LookSwitcher.jsx"), /step = stepLook/, "the shop's own turn by default");
});

// ── 2. the invitation ───────────────────────────────────────────

test("the invitation: only on the first V1 -> V2, once V2 has loaded, once per browser; \"Keep exploring\" is remembered", async () => {
  const { keep, m } = keepOf();
  const looks = await looksWith(keep);
  const choose = (l) => l;
  // V2 -> V3 and V3 -> V1 never ask.
  looks.stepLook("v2", choose); looks.stepLook("v3", choose);
  assert.equal(m.get(looks.INVITE_KEY), undefined, "no invitation from V2 or V3");
  // The first V1 -> V2: waiting for V2.
  looks.stepLook("v1", choose);
  assert.equal(m.get(looks.INVITE_KEY), "due");
  showing("v1"); assert.equal(looks.inviteDue(), false, "not before V2 has loaded");
  showing("v2"); assert.equal(looks.inviteDue(), true, "V2 has loaded: it opens");
  looks.inviteSeen("shown");
  assert.equal(looks.inviteDue(), false, "opened once: never again on its own");
  looks.stepLook("v3", choose); looks.stepLook("v1", choose);
  assert.equal(m.get(looks.INVITE_KEY), "shown", "a later V1 -> V2 only turns the look");
  // "Keep exploring": remembered, and nothing asks again.
  looks.inviteSeen("exploring");
  looks.stepLook("v1", choose);
  assert.equal(m.get(looks.INVITE_KEY), "exploring");
  assert.equal(looks.inviteDue(), false);
  delete globalThis.document;

  // The shop opens it a moment after V2 has drawn, notes it opened first, and remembers how it closed.
  const app = read("src/App.jsx");
  assert.match(app, /if \(!LOOK_SWITCHER_ON \|\| !inviteDue\(\) \|\| LINK_PAGES\.has\(pageRef\.current\)\) return undefined;\n\s*const t = setTimeout\(\(\) => \{ inviteSeen\("shown"\); setInvite\(true\); \}, \d+\);/);
  assert.match(app, /<GiveawayInvite current=\{lookNow\(\)\} onClose=\{\(how\) => \{ inviteSeen\(how\); setInvite\(false\); \}\}/);

  // The sheet: the shop's own (never the browser's pop-up), the two choices, the form inside it.
  const lv = await load("src/lib/lookVote.js");
  const Form = await component("src/components/GiveawayForm.jsx", { "../lib/store": { storeCall: async () => ({ sent: true }) }, "../lib/lookVote": lv });
  const Invite = await component("src/components/GiveawayInvite.jsx", { "../lib/a11y": { useDialog: () => ({ current: null }) }, "../lib/lookVote": lv, "./GiveawayForm": { default: Form } });
  const closed = [];
  const s = draw(Invite, { current: "v2", onClose: (how) => closed.push(how), onRules() {} });
  assert.match(s.text(), /Three looks, one gallery\. Vote for your favourite and enter our Giveaway to win a mini baby florecita, an original by Aliana Fonseca\./);
  assert.deepEqual(s.find((n) => n.props.role === "dialog").length, 1);
  assert.ok(s.has("Count me in") && s.has("Keep exploring"));
  s.press("Keep exploring");
  assert.deepEqual(closed, ["exploring"]);
  s.press("Count me in");
  assert.ok(s.has("Enter the Giveaway"), "\"Count me in\": the entry form");
  assert.match(s.text(), /Your email.*Your favourite look.*I am 18 or older and live in the US.*Email me which look wins/);
  s.close();
  for (const f of ["src/components/GiveawayInvite.jsx", "src/components/GiveawayForm.jsx", "src/pages/GiveawayPage.jsx", "src/admin/LookVotes.jsx"]) {
    assert.doesNotMatch(read(f), /\b(?:window\.)?(?:alert|confirm|prompt)\(/, `${f}: never the browser's pop-up`);
  }
  const css = read("src/giveaway.css").replace(/\/\*[\s\S]*?\*\//g, "");
  for (const [, size] of css.matchAll(/font-size\s*:\s*([\d.]+)px/g)) assert.ok(+size >= 16, `${size}px`);
});

test("the entry form: the look you are in chosen already, the 18+ tick asked for, then \"Check your email to confirm your entry.\"", async () => {
  const lv = await load("src/lib/lookVote.js");
  const calls = [];
  const Form = await component("src/components/GiveawayForm.jsx", { "../lib/store": { storeCall: async (op, p) => { calls.push([op, p]); return { sent: true }; } }, "../lib/lookVote": lv });
  const f = draw(Form, { current: "v2", now: () => OPEN.getTime() });
  const radio = (l) => f.find((n) => n.props.role === "radio" && n.children.join("") === l)[0];
  assert.equal(radio("V2").props["aria-checked"], true, "the look you are in");
  f.type(f.find((n) => n.type === "input" && n.props.type === "email")[0], ANA);
  f.press("Enter the Giveaway");
  assert.deepEqual(f.alerts(), ["Please confirm you are 18 or older and live in the US."]);
  assert.equal(calls.length, 0, "nothing sent without the tick");
  const [adult] = f.find((n) => n.type === "input" && n.props.type === "checkbox");
  adult.props.onChange({ target: { checked: true } });
  radio("V3").props.onClick();
  f.press("Enter the Giveaway");
  await settle();
  assert.deepEqual(calls, [["look-vote", { email: ANA, look: "v3", adult: true, news: false }]]);
  assert.match(f.text(), /^Check your email to confirm your entry\./);
  f.close();
  // After the close: the gracious line, no form.
  const shut = draw(Form, { current: "v1", now: () => CLOSED.getTime() });
  assert.match(shut.text(), /^Voting has closed\./);
  assert.deepEqual(shut.buttons(), []);
  shut.close();
});

// ── 3–5. the server ─────────────────────────────────────────────

test("one entry per email, named by a fingerprint of the email; entering again changes the vote, never adds an entry", async () => {
  const v = await vote();
  const db = fakeDb();
  const mail = mailbox();
  assert.deepEqual(await v.opLookVote(db, { email: ` ${ANA.toUpperCase()} `, look: "v2", adult: true }, mail, "https://fonkiart.test", OPEN), { sent: true });
  const file = `look-vote/${sha(ANA)}.json`;
  assert.deepEqual(Object.keys(db.files).filter((f) => f.startsWith("look-vote/")), [file], "named by the email's fingerprint, lower case");
  assert.ok(!Object.keys(db.files).some((f) => f.includes("@") || f.includes("ana")), "never the email in a note's name");
  assert.equal(mail.sent.length, 1);
  assert.equal(mail.sent[0].to, ANA);
  assert.match(mail.sent[0].subject, /Giveaway/);
  assert.match(mail.sent[0].htmlContent, /Confirm my entry/);
  // Again, the same email (another look, other capitals), after the 10 minutes: the same one entry.
  await v.opLookVote(db, { email: ANA, look: "v3", adult: true }, mail, "https://fonkiart.test", later(OPEN, 11));
  assert.deepEqual(Object.keys(db.files).filter((f) => f.startsWith("look-vote/")), [file], "still one entry");
  assert.equal(JSON.parse(db.files[file]).pending, "v3", "the latest choice is the one to confirm");
  // Confirmed, then changed: the vote moves, never counts twice.
  await v.opLookVoteConfirm(db, { token: linkIn(mail.sent[1]) }, later(OPEN, 12));
  assert.deepEqual(Object.keys(db.files).filter((f) => f.startsWith("look-vote-by/")), [`look-vote-by/v3/${sha(ANA)}`]);
  await v.opLookVote(db, { email: ANA, look: "v1", adult: true }, mail, "https://fonkiart.test", later(OPEN, 30));
  await v.opLookVoteConfirm(db, { token: linkIn(mail.sent[2]) }, later(OPEN, 31));
  assert.deepEqual(Object.keys(db.files).filter((f) => f.startsWith("look-vote-by/")), [`look-vote-by/v1/${sha(ANA)}`], "moved to V1");
  const t = await v.adminLookVotes(db, later(OPEN, 32));
  assert.deepEqual([t.votes, t.entries, t.confirmed], [{ v1: 1, v2: 0, v3: 0 }, 1, 1]);
  // Within 10 minutes nothing more goes to that inbox, and the screen says the same.
  assert.deepEqual(await v.opLookVote(db, { email: ANA, look: "v2", adult: true }, mail, "https://fonkiart.test", later(OPEN, 33)), { sent: true });
  assert.equal(mail.sent.length, 3, "one email per 10 minutes at most");
  // The checks: a look, an email, the tick.
  for (const [body, words] of [[{ email: ANA, look: "v9", adult: true }, /look/], [{ email: "nope", look: "v1", adult: true }, /valid email/], [{ email: BOB, look: "v1" }, /18 or older/]]) {
    await assert.rejects(v.opLookVote(db, body, mail, "https://fonkiart.test", OPEN), (e) => e.status === 400 && words.test(e.message));
  }
});

test("a vote counts only once its email's link is tapped; a used or wrong link counts nothing", async () => {
  const v = await vote();
  const db = fakeDb();
  const mail = mailbox();
  await v.opLookVote(db, { email: ANA, look: "v2", adult: true, news: true }, mail, "https://fonkiart.test", OPEN);
  await v.opLookVote(db, { email: BOB, look: "v3", adult: true }, mail, "https://fonkiart.test", OPEN);
  let t = await v.adminLookVotes(db, OPEN);
  assert.deepEqual([t.votes, t.entries, t.confirmed], [{ v1: 0, v2: 0, v3: 0 }, 2, 0], "two entries, no vote yet");
  const link = linkIn(mail.sent[0]);
  assert.ok(!JSON.stringify(db.files).includes(link.split(".")[1]), "the link's secret is kept only as a fingerprint");
  const wrong = `${link.split(".")[0]}.${"A".repeat(43)}`;
  await assert.rejects(v.opLookVoteConfirm(db, { token: wrong }, OPEN), (e) => e.status === 404);
  assert.deepEqual(await v.opLookVoteConfirm(db, { token: link }, OPEN), { ok: true, look: "v2" });
  await assert.rejects(v.opLookVoteConfirm(db, { token: link }, OPEN), (e) => e.status === 404, "used once");
  t = await v.adminLookVotes(db, OPEN);
  assert.deepEqual([t.votes, t.entries, t.confirmed], [{ v1: 0, v2: 1, v3: 0 }, 2, 1], "Ana's counts; Bob's waits for his link");
  assert.equal(t.winner, null);
  assert.ok(!JSON.stringify(t).includes("@"), "no email in the count");
  // "Email me which look wins": the shop's own list, by the door "look-vote", once confirmed.
  assert.deepEqual(db.tables.Leads.map((l) => [l.email, l.source]), [[ANA, "look-vote"]]);
});

test("the close is the server's: May 15, 2027, 11:59 pm ET", async () => {
  const v = await vote();
  const lv = await load("src/lib/lookVote.js");
  assert.equal(lv.voteOpen(LAST_MINUTE), true);
  assert.equal(lv.voteOpen(CLOSED), false);
  assert.equal(lv.CLOSES_WORDS, "May 15, 2027, 11:59 pm ET");
  const db = fakeDb();
  const mail = mailbox();
  await v.opLookVote(db, { email: ANA, look: "v1", adult: true }, mail, "https://fonkiart.test", LAST_MINUTE);
  await assert.rejects(v.opLookVote(db, { email: BOB, look: "v1", adult: true }, mail, "https://fonkiart.test", CLOSED), (e) => e.status === 410);
  await assert.rejects(v.opLookVoteConfirm(db, { token: linkIn(mail.sent[0]) }, CLOSED), (e) => e.status === 410, "a link tapped after the close counts nothing");
  assert.equal(mail.sent.length, 1);
  assert.deepEqual((await v.adminLookVotes(db, CLOSED)).votes, { v1: 0, v2: 0, v3: 0 });
});

// ── 6. the draw ─────────────────────────────────────────────────

test("the draw: Admin only, after the close only, once, from confirmed entries; the winner's email only to Admin", async () => {
  const v = await vote();
  const db = fakeDb();
  const mail = mailbox();
  for (const email of [ANA, BOB, "cy@example.com"]) await v.opLookVote(db, { email, look: "v2", adult: true }, mail, "https://fonkiart.test", OPEN);
  await v.opLookVoteConfirm(db, { token: linkIn(mail.sent[0]) }, OPEN);
  await v.opLookVoteConfirm(db, { token: linkIn(mail.sent[1]) }, OPEN);
  await assert.rejects(v.adminLookVoteDraw(db, LAST_MINUTE), (e) => e.status === 409 && /closed/.test(e.message), "not before the close");
  const picks = [];
  const out = await v.adminLookVoteDraw(db, CLOSED, (n) => { picks.push(n); return n - 1; });
  assert.deepEqual(picks, [2], "from the two confirmed entries only");
  const expected = [ANA, BOB].sort((a, b) => sha(a).localeCompare(sha(b)))[1];
  assert.equal(out.winner.email, expected);
  assert.equal(out.winner.from, 2);
  const again = await v.adminLookVoteDraw(db, later(CLOSED, 5), () => 0);
  assert.equal(again.winner.email, expected, "once: the same winner");
  assert.match(read("api/_lib/lookVote.js"), /adminLookVoteDraw\(db, now = new Date\(\), pick = crypto\.randomInt\)/, "crypto.randomInt on the server");
  // Admin only: behind api/admin.js's sign-in, and never a store (public) action.
  const admin = read("api/admin.js");
  const gate = admin.indexOf('return res.status(401)'), draws = admin.indexOf('body.kind === "look-vote-draw"'), counts = admin.indexOf('body.kind === "look-votes"');
  assert.ok(gate > 0 && draws > gate && counts > gate, "after the admin gate");
  const { STORE_OPS } = await load("api/_lib/storeOps.js");
  assert.deepEqual(Object.keys(STORE_OPS).filter((k) => /look-vote/.test(k)).sort(), ["look-vote", "look-vote-confirm"], "the public can enter and confirm, nothing else");
});

// ── 7. erase ────────────────────────────────────────────────────

test("Admin -> Privacy erases their entry, their vote and, if they won, their email from the draw; nobody else's", async () => {
  const v = await vote();
  const m = await load("api/_lib/erasePerson.js");
  const db = fakeDb();
  const mail = mailbox();
  await v.opLookVote(db, { email: ANA, look: "v3", adult: true }, mail, "https://fonkiart.test", OPEN);
  await v.opLookVote(db, { email: BOB, look: "v1", adult: true }, mail, "https://fonkiart.test", OPEN);
  await v.opLookVoteConfirm(db, { token: linkIn(mail.sent[0]) }, OPEN);
  await v.opLookVoteConfirm(db, { token: linkIn(mail.sent[1]) }, OPEN);
  await v.adminLookVoteDraw(db, CLOSED, (n) => [ANA, BOB].map(sha).sort().indexOf(sha(ANA)) % n);
  assert.equal(JSON.parse(db.files["look-vote-draw.json"]).email, ANA, "the instrument: Ana won");
  const found = await m.personFind(db, { email: ANA }, { now: CLOSED });
  const out = await quiet(() => m.personErase(db, { email: ANA, plan: found.plan }, { now: CLOSED }));
  assert.ok(out.steps.find((s) => s.key === "notes").ok, JSON.stringify(out.steps));
  const left = Object.keys(db.files);
  assert.ok(!left.some((f) => f.includes(sha(ANA))), `nothing named for Ana is left: ${left.join(", ")}`);
  assert.ok(left.includes(`look-vote/${sha(BOB)}.json`) && left.includes(`look-vote-by/v1/${sha(BOB)}`), "Bob's entry and vote stay");
  const drawn = JSON.parse(db.files["look-vote-draw.json"]);
  assert.deepEqual([drawn.email, drawn.erased, !!drawn.at], ["", true, true], "the draw stays drawn; her email goes");
  assert.ok(!JSON.stringify(db.files).includes(ANA), "her email is nowhere in the notes");
  const t = await v.adminLookVotes(db, CLOSED);
  assert.deepEqual([t.votes, t.entries], [{ v1: 1, v2: 0, v3: 0 }, 1]);
  const { NOTES } = m;
  for (const n of ["look-vote/", "look-vote-by/", "look-vote-draw.json", "look-vote-mail/"]) assert.ok(n in NOTES, `${n} is accounted for`);
});

// ── 8. the word ─────────────────────────────────────────────────

test("the buyer's word is \"Giveaway\": the other word is nowhere in the shop, its emails or its server", () => {
  const walk = (dir) => readdirSync(new URL(`../${dir}/`, import.meta.url), { withFileTypes: true })
    .flatMap((d) => (d.isDirectory() ? walk(`${dir}/${d.name}`) : /\.(jsx?|css|html|json)$/.test(d.name) ? [`${dir}/${d.name}`] : []));
  const files = [...walk("src"), ...walk("api"), "index.html"];
  assert.ok(files.includes("src/components/GiveawayInvite.jsx") && files.includes("api/_lib/emails.js") && files.length > 100, `the scan reads the shop (${files.length} files)`);
  const word = new RegExp(["r", "a", "f", "f", "l", "e"].join(""), "i");
  assert.deepEqual(files.filter((f) => word.test(read(f))), []);
  assert.ok(word.test("The R" + "AFFLE"), "control: the scan sees the word");
  // The rules, in the gallery's words, with IslaMorada's own spelling anywhere a place is named.
  const page = read("src/pages/GiveawayPage.jsx");
  for (const line of ["No purchase necessary.", "Open to US residents 18 and older.", "One entry per email.", "Ends {CLOSES_WORDS}.", "The prize: one mini baby florecita, an original by Aliana Fonseca, shipped free in the US.", "The winner is drawn at random from confirmed entries and contacted by email.", "The look with the most votes becomes the shop&apos;s look."]) {
    assert.ok(page.includes(line), line);
  }
  assert.doesNotMatch(files.map(read).join("\n"), /Isla Morada/);
  // A quiet "Giveaway" in the footer opens the rules page, which carries the same form.
  assert.match(read("src/components/Footer.jsx"), /\{onGiveaway && <button className="track-order-btn" onClick=\{onGiveaway\}>Giveaway<\/button>\}/);
  assert.match(read("src/App.jsx"), /onGiveaway=\{\(\) => goToPage\("giveaway"\)\}/);
  assert.match(page, /<GiveawayForm current=\{current\} \/>/);
});
