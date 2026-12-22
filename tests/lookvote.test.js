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
//  2b. Each look's button shows its picture (Andy, 2026-12-14, "287a Yes, add pictures"): framed, whole, named.
// FAKE data only: every email is made up; the database, Storage and the mail are stand-ins, nothing is sent.
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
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
  const nameOf = (n) => n.children.filter((c) => typeof c === "object" && c.props.className === "giveaway-look-name").map((c) => c.children.join("")).join("");
  const radio = (l) => f.find((n) => n.props.role === "radio" && nameOf(n) === l)[0];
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

// ── 2b. the pictures on the look buttons ────────────────────────
// The top of the home page in each look on a phone (tools/look-pictures.mjs takes them), on its button, so a collector
// who never stepped to V3 still votes for a look, not a name.
const PICS = ["v1", "v2", "v3"].map((l) => [l, `public/looks/${l}.webp`]);
// A WebP's own size, from its header (lossy "VP8 ", lossless "VP8L" or extended "VP8X").
function webpSize(buf) {
  assert.equal(buf.toString("ascii", 0, 4), "RIFF"); assert.equal(buf.toString("ascii", 8, 12), "WEBP");
  const kind = buf.toString("ascii", 12, 16);
  if (kind === "VP8X") return [1 + buf.readUIntLE(24, 3), 1 + buf.readUIntLE(27, 3)];
  if (kind === "VP8 ") return [buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff];
  if (kind === "VP8L") { const b = buf.readUInt32LE(21); return [1 + (b & 0x3fff), 1 + ((b >> 14) & 0x3fff)]; }
  throw new Error(`not a WebP picture (${kind})`);
}

test("each look's button shows its picture, framed and whole, named \"The V1 look\" for a screen reader, the name under it", async () => {
  const lv = await load("src/lib/lookVote.js");
  const Form = await component("src/components/GiveawayForm.jsx", { "../lib/store": { storeCall: async () => ({ sent: true }) }, "../lib/lookVote": lv });
  const f = draw(Form, { current: "v2", now: () => OPEN.getTime() });
  const radios = f.find((n) => n.props.role === "radio");
  assert.equal(radios.length, 3, "three looks");
  for (const [i, [l]] of PICS.entries()) {
    const r = radios[i];
    const [pic, name] = r.children;
    assert.equal(pic.type, "img", `${l}: the picture first`);
    assert.deepEqual([pic.props.src, pic.props.alt, pic.props.className], [`/looks/${l}.webp`, `The ${l.toUpperCase()} look`, "giveaway-look-pic"]);
    assert.deepEqual([pic.props.width, pic.props.height], [360, 482], `${l}: its size given, so nothing jumps while it arrives`);
    assert.deepEqual([name.type, name.props.className, name.children.join(""), name.props["aria-hidden"]], ["span", "giveaway-look-name", l.toUpperCase(), "true"], `${l}: the name under it`);
    assert.equal(r.children.length, 2, `${l}: the picture and its name, nothing else`);
  }
  f.close();
  // On the page: a gold hairline round each picture, the whole picture (contain, never cover), three across.
  const css = read("src/giveaway.css").replace(/\/\*[\s\S]*?\*\//g, "");
  const rule = (sel) => (css.match(new RegExp(`(?:^|\\n)${sel.replace(/[.]/g, "\\.")} \\{([^}]*)\\}`)) || [])[1] || "";
  assert.match(rule(".giveaway-look-pic"), /object-fit:contain/);
  assert.doesNotMatch(css, /object-fit:\s*cover/);
  assert.match(rule(".giveaway-look-pic"), /outline:1px solid #b8923f/, "the gold hairline");
  assert.match(rule(".giveaway-look-pic"), /aspect-ratio:360 \/ 482/, "the box keeps the picture's own shape");
  assert.match(rule(".giveaway-looks"), /display:flex/);
  assert.match(rule(".giveaway-look"), /flex:1 1 0;min-width:0/, "three equal, side by side");
  assert.match(rule(".giveaway-look.is-on"), /background:#b8923f/, "the one chosen turns gold, as before");
});

test("choosing a look by its picture: the one tapped is chosen, the others not, and the entry carries it", async () => {
  const lv = await load("src/lib/lookVote.js");
  const calls = [];
  const Form = await component("src/components/GiveawayForm.jsx", { "../lib/store": { storeCall: async (op, p) => { calls.push([op, p]); return { sent: true }; } }, "../lib/lookVote": lv });
  const f = draw(Form, { current: "v3", now: () => OPEN.getTime() });
  const chosen = () => f.find((n) => n.props.role === "radio").map((n) => [n.children[0].props.alt, n.props["aria-checked"], / is-on$/.test(n.props.className)]);
  assert.deepEqual(chosen(), [["The V1 look", false, false], ["The V2 look", false, false], ["The V3 look", true, true]], "the look you are in");
  f.find((n) => n.props.role === "radio")[0].props.onClick();
  assert.deepEqual(chosen(), [["The V1 look", true, true], ["The V2 look", false, false], ["The V3 look", false, false]], "V1 tapped");
  f.type(f.find((n) => n.type === "input" && n.props.type === "email")[0], BOB);
  f.find((n) => n.type === "input" && n.props.type === "checkbox")[0].props.onChange({ target: { checked: true } });
  f.press("Enter the Giveaway");
  await settle();
  assert.deepEqual(calls, [["look-vote", { email: BOB, look: "v1", adult: true, news: false }]]);
  assert.match(f.text(), /Its link counts your vote for V1 ?\./);
  f.close();
});

test("the three pictures are there: WebP, 360 x 482, each under 25 KB, and the tool that takes them says how", () => {
  const CAP = 25 * 1024;
  for (const [l, file] of PICS) {
    const at = new URL(`../${file}`, import.meta.url);
    const bytes = statSync(at).size;
    assert.ok(bytes > 2 * 1024, `${file}: a real picture (${bytes} bytes)`);
    assert.ok(bytes < CAP, `${file}: ${bytes} bytes, under ${CAP}`);
    assert.deepEqual(webpSize(readFileSync(at)), [360, 482], `${l}: 360 x 482`);
  }
  // Three different pictures, not one copied three times.
  const sums = PICS.map(([, file]) => crypto.createHash("sha256").update(readFileSync(new URL(`../${file}`, import.meta.url))).digest("hex"));
  assert.equal(new Set(sums).size, 3);
  // The controls: the size check reads a real header, and refuses what is not a WebP.
  assert.deepEqual(webpSize(Buffer.from("RIFF\0\0\0\0WEBPVP8X\0\0\0\0\0\0\0\0\x67\x01\0\xe1\x01\0", "latin1")), [360, 482]);
  assert.throws(() => webpSize(Buffer.from("\x89PNG\r\n\x1a\n\0\0\0\0WEBP", "latin1")));
  const tool = read("tools/look-pictures.mjs");
  assert.match(tool, /public\/looks\/v1\.webp, v2\.webp\s*\/\/ and v3\.webp/);
  assert.match(tool, /node tools\/look-pictures\.mjs http:\/\/localhost:4173/);
  assert.match(tool, /const CAP = 25 \* 1024;/);
  assert.match(read("src/components/GiveawayForm.jsx"), /tools\/look-pictures\.mjs/);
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
  assert.deepEqual(await v.opLookVoteConfirm(db, { token: link }, OPEN), { ok: true, look: "v2", email: ANA, name: "" }, "the shop doesn't know Ana's name: no name");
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
  assert.match(page, /<GiveawayForm current=\{current\} onEntered=\{backToTop\} \/>/);
});

// ── 9. the result ───────────────────────────────────────────────
// Once voting has closed and the winner is drawn, Aliana sends the result ONCE (api/_lib/lookVoteResult.js): the
// winner their email, each other confirmed voter who asked to hear which look wins theirs. Never the unsubscribed,
// never an unconfirmed entry. The mail is a stand-in: nothing is sent.

const CY = "cy@example.com", DEE = "dee@example.com", EVE = "eve@example.com";
const result = () => load("api/_lib/lookVoteResult.js");
// The Unsubscribe links are sealed with the server's key: a made-up one for these tests, put back after.
async function withKey(fn) {
  const was = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = ["made", "up", "for", "tests"].join("-");
  try { return await fn(); } finally { if (was === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY; else process.env.SUPABASE_SERVICE_ROLE_KEY = was; }
}
// Five entries: Ana, Bob and Dee vote V2 and asked to hear which look wins; Cy votes V1 and didn't ask; Eve never
// confirms. Dee then unsubscribes, by her own link. Voting closes; Ana is drawn.
async function votedAndClosed({ draw = true } = {}) {
  const v = await vote();
  const u = await load("api/_lib/unsubscribe.js");
  const db = fakeDb({ Clients: [{ id: 1, name: "ana lucia testa", email: "Ana@Example.com" }] });
  const mail = mailbox();
  const entries = [[ANA, "v2", true], [BOB, "v2", true], [CY, "v1", false], [DEE, "v2", true], [EVE, "v3", true]];
  for (const [email, look, news] of entries) await v.opLookVote(db, { email, look, adult: true, news }, mail, "https://fonkiart.test", OPEN);
  for (const m of mail.sent.slice(0, 4)) await v.opLookVoteConfirm(db, { token: linkIn(m) }, OPEN);
  await u.opUnsubscribe(db, { token: new URL(u.linkFor(DEE)).searchParams.get("unsubscribe") });
  if (draw) await v.adminLookVoteDraw(db, CLOSED, (n) => [ANA, BOB, CY, DEE].map(sha).sort().indexOf(sha(ANA)) % n);
  mail.sent.length = 0;
  return { v, db, mail };
}
const resultBox = (calls, answers) => ({ adminAction: async (kind, payload) => { calls.push([kind, payload]); return typeof answers[kind] === "function" ? answers[kind](payload) : answers[kind]; } });
const panel = async (answers, calls = []) => {
  const lv = await load("src/lib/lookVote.js");
  const LookVotes = await component("src/admin/LookVotes.jsx", { "../lib/adminDb": resultBox(calls, answers), "../lib/lookVote": lv });
  const s = draw(LookVotes);
  await settle();
  return s;
};
const tally = (more) => ({ votes: { v1: 1, v2: 3, v3: 0 }, confirmed: 4, entries: 5, open: false, winner: { email: ANA, at: CLOSED.toISOString(), from: 4, erased: false }, ...more });

test("the result: not before the close, not before the draw; the button is there, off, with its one-line reason", () => withKey(async () => {
  const r = await result();
  const lv = await load("src/lib/lookVote.js");
  // Before the close: refused, nothing sent, nothing written.
  const early = await votedAndClosed({ draw: false });
  assert.deepEqual(await r.adminLookVoteResult(early.db, LAST_MINUTE), { ready: false, why: lv.RESULT_WAITS_CLOSE });
  await assert.rejects(r.adminLookVoteResultSend(early.db, { count: 2 }, early.mail, LAST_MINUTE), (e) => e.status === 409 && e.message === lv.RESULT_WAITS_CLOSE);
  // Closed, but nobody drawn yet: refused the same way.
  assert.deepEqual(await r.adminLookVoteResult(early.db, CLOSED), { ready: false, why: lv.RESULT_WAITS_DRAW });
  await assert.rejects(r.adminLookVoteResultSend(early.db, { count: 2 }, early.mail, CLOSED), (e) => e.status === 409 && e.message === lv.RESULT_WAITS_DRAW);
  assert.equal(early.mail.sent.length, 0, "nothing sent");
  assert.ok(!(r.RESULT_FILE in early.db.files), "nothing noted");
  // The panel: the button is there, off, with the reason; it doesn't even ask the server.
  for (const [v, why] of [[tally({ open: true, winner: null }), lv.RESULT_WAITS_CLOSE], [tally({ winner: null }), lv.RESULT_WAITS_DRAW]]) {
    const calls = [];
    const s = await panel({ "look-votes": v }, calls);
    const [btn] = s.find((n) => n.type === "button" && n.children.join("") === "Send the result");
    assert.ok(btn, "the action is shown");
    assert.equal(btn.props.disabled, true, "and off");
    assert.ok(s.text().includes(why), why);
    assert.deepEqual(calls.map(([k]) => k), ["look-votes"], "who it goes to isn't asked before it can go");
    s.close();
  }
}));

test("the result: the winner gets the winner email, the others who asked get the result; the unsubscribed, the unconfirmed and those who didn't ask get nothing; once", () => withKey(async () => {
  const r = await result();
  const { db, mail } = await votedAndClosed();
  const before = Object.fromEntries(Object.entries(db.files));
  // What Admin sees first: the look, its share, how many, why the others don't get it, and the winner's name if the
  // shop knows it (Admin -> Clients). No email.
  const status = await r.adminLookVoteResult(db, CLOSED);
  assert.deepEqual(status, { ready: true, look: "v2", share: 75, count: 2, voters: 1, skipped: { didNotAsk: 1, unsubscribed: 1 }, name: "Ana T." });
  // The number changed since Admin counted: nothing goes.
  assert.deepEqual(await r.adminLookVoteResultSend(db, { count: 5, name: "Ana T." }, mail, CLOSED), { sent: false, why: "count", count: 2 });
  assert.equal(mail.sent.length, 0);
  assert.ok(!(r.RESULT_FILE in db.files));
  // Sent, on her press, with the name as she kept it (cut to first name and last initial whatever was typed).
  const out = await r.adminLookVoteResultSend(db, { count: 2, name: "ana lucia testa" }, mail, later(CLOSED, 60));
  assert.deepEqual([out.sent, out.count, out.failed, out.winner, out.noted], [true, 2, 0, true, true]);
  assert.deepEqual(mail.sent.map((m) => m.to).sort(), [ANA, BOB], "the winner and Bob; never Cy (didn't ask), Dee (unsubscribed) or Eve (never confirmed)");
  const won = mail.sent.find((m) => m.to === ANA);
  assert.equal(won.subject, "You won the Fonkiart Giveaway");
  assert.equal(won.replyTo, "support@fonkiart.com", "their reply reaches the shop's inbox");
  assert.match(won.htmlContent, /You won the Giveaway/);
  assert.match(won.htmlContent, /A mini baby florecita, an original by Aliana Fonseca, is yours\./);
  assert.match(won.htmlContent, /reply to this email with your full name and your shipping address/);
  assert.match(won.htmlContent, /Thank you/);
  const told = mail.sent.find((m) => m.to === BOB);
  assert.equal(told.subject, "V2 is the Fonkiart gallery's new look");
  assert.match(told.htmlContent, /The winning look/);
  assert.match(told.htmlContent, />V2</);
  assert.match(told.htmlContent, /75%/);
  assert.match(told.htmlContent, /The Giveaway's winner is Ana T\., who receives a mini baby florecita/);
  assert.match(told.htmlContent, /Thank you for voting/);
  assert.match(told.htmlContent, /Visit the collection/);
  assert.doesNotMatch(told.htmlContent, /ana@|lucia|testa/i, "the winner: first name and last initial, nothing more");
  assert.match(told.htmlContent, /https:\/\/fonkiart\.com\/\?unsubscribe=[A-Za-z0-9_-]{40,}/, "Bob's own Unsubscribe link");
  const u = await load("api/_lib/unsubscribe.js");
  assert.equal(u.emailOf(new URL(told.htmlContent.match(/https:\/\/fonkiart\.com\/\?unsubscribe=[A-Za-z0-9_-]+/)[0]).searchParams.get("unsubscribe")), BOB, "his, nobody else's");
  for (const m of mail.sent) for (const [, size] of m.htmlContent.matchAll(/font-size:\s*([\d.]+)px/g)) assert.ok(+size >= 16, `${m.subject}: ${size}px`);
  // One marker, holding nobody; the tally, the votes, the entries and the draw exactly as they were.
  const note = JSON.parse(db.files[r.RESULT_FILE]);
  assert.deepEqual(note, { started: later(CLOSED, 60).toISOString(), at: later(CLOSED, 60).toISOString(), look: "v2", share: 75, to: 2, sent: 2, failed: 0, winner: true });
  assert.ok(!db.files[r.RESULT_FILE].includes("@") && !/ana/i.test(db.files[r.RESULT_FILE]));
  assert.deepEqual(Object.fromEntries(Object.entries(db.files).filter(([f]) => f !== r.RESULT_FILE)), before, "nothing else written");
  // A second send is refused, and nothing more goes.
  await assert.rejects(r.adminLookVoteResultSend(db, { count: 2, name: "Ana T." }, mail, later(CLOSED, 61)), (e) => e.status === 409 && /goes once/.test(e.message));
  assert.equal(mail.sent.length, 2);
  const after = await r.adminLookVoteResult(db, later(CLOSED, 62));
  assert.equal(after.ready, false);
  assert.deepEqual([after.sent.sent, after.sent.to], [2, 2]);
  // Admin -> Privacy knows the marker, and it holds nobody.
  const { NOTES } = await load("api/_lib/erasePerson.js");
  assert.match(NOTES[r.RESULT_FILE], /^holds nobody/);
}));

test("the result: the winner's own email is never refused by it; a tie, an erased winner or an unreadable list sends nothing", () => withKey(async () => {
  const r = await result();
  // No name known, and none typed: the voters read only that the winner was drawn and told.
  const { db, mail } = await votedAndClosed();
  db.tables.Clients = [];
  assert.equal((await r.adminLookVoteResult(db, CLOSED)).name, "");
  await r.adminLookVoteResultSend(db, { count: 2, name: "  " }, mail, CLOSED);
  assert.match(mail.sent.find((m) => m.to === BOB).htmlContent, /The Giveaway's winner has been drawn and told by email/);
  // Level on votes: no single look to announce.
  const tie = await votedAndClosed();
  tie.db.files[`look-vote-by/v1/${sha(BOB)}`] = "{}";
  delete tie.db.files[`look-vote-by/v2/${sha(BOB)}`];
  tie.db.files[`look-vote/${sha(BOB)}.json`] = JSON.stringify({ ...JSON.parse(tie.db.files[`look-vote/${sha(BOB)}.json`]), look: "v1" });
  const level = await r.adminLookVoteResult(tie.db, CLOSED);
  assert.deepEqual([level.ready, /V1 and V2 are level/.test(level.why)], [false, true], level.why);
  await assert.rejects(r.adminLookVoteResultSend(tie.db, { count: 2 }, tie.mail, CLOSED), (e) => e.status === 409);
  // The winner erased at their request (Admin -> Privacy): nothing can go from here.
  const gone = await votedAndClosed();
  gone.db.files["look-vote-draw.json"] = JSON.stringify({ ...JSON.parse(gone.db.files["look-vote-draw.json"]), email: "", hash: "", erased: true });
  assert.match((await r.adminLookVoteResult(gone.db, CLOSED)).why, /erased at their request/);
  // The "no more emails" list can't be read: nothing goes.
  const blind = await votedAndClosed();
  const list = blind.db.storage.from;
  blind.db.storage.from = () => ({ ...list(), list: async (dir) => (dir === "unsub" ? { data: null, error: { statusCode: "500", message: "down" } } : list().list(dir)) });
  assert.deepEqual(await quiet(() => r.adminLookVoteResult(blind.db, CLOSED)), { ready: false, why: r.NOT_READY });
  await assert.rejects(quiet(() => r.adminLookVoteResultSend(blind.db, { count: 2 }, blind.mail, CLOSED)), (e) => e.status === 503);
  assert.equal([tie, gone, blind].reduce((n, x) => n + x.mail.sent.length, 0), 0, "nothing sent in any of them");
  assert.ok(![tie, gone, blind].some((x) => r.RESULT_FILE in x.db.files), "nothing noted");
}));

test("the result: Admin only. Without the admin login api/admin.js answers 401 and sends nothing", async () => {
  const { issueAdminToken } = await load("api/_lib/adminToken.js");
  const handler = (await load("api/admin.js")).default;
  const env = { SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: ["sb", "secret", "madeupfortests"].join("_"), ADMIN_PASSWORD: "test-only-admin-password", VITE_SUPABASE_URL: undefined, BREVO_API_KEY: undefined };
  const keepEnv = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
  const put = (vals) => { for (const [k, v] of Object.entries(vals)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } };
  const keepFetch = globalThis.fetch;
  const asked = [];
  globalThis.fetch = async (url) => {
    asked.push(new URL(String(url)).pathname);
    return new Response(JSON.stringify({ code: "PGRST205", message: "Could not find the table 'public.admin_auth' in the schema cache" }), { status: 404, headers: { "content-type": "application/json" } });
  };
  put(env);
  try {
    const call = async (authorization, body) => {
      const res = { code: null, body: null, status(c) { res.code = c; return res; }, json(b) { res.body = b; return res; } };
      await quiet(() => handler({ method: "POST", headers: authorization ? { authorization } : {}, body }, res));
      return res;
    };
    for (const kind of ["look-vote-result", "look-vote-result-send"]) {
      for (const auth of [null, "Bearer nope", `Bearer ${issueAdminToken("some other password")}`]) {
        const res = await call(auth, { kind, count: 2, name: "Ana T." });
        assert.deepEqual([res.code, res.body], [401, { error: { message: "Admin login required" } }], `${kind} with ${auth}`);
      }
    }
    assert.ok(asked.length > 0 && asked.every((p) => p === "/rest/v1/admin_auth"), `only the admin login was read: ${asked.join(", ")}`);
    // The control: with the login, the same door reaches the result, which waits for the close (voting is open now).
    const ok = await call(`Bearer ${issueAdminToken(env.ADMIN_PASSWORD)}`, { kind: "look-vote-result-send", count: 2 });
    assert.deepEqual([ok.code, ok.body], [409, { error: { message: (await load("src/lib/lookVote.js")).RESULT_WAITS_CLOSE } }]);
    assert.ok(asked.every((p) => p === "/rest/v1/admin_auth"), "still nothing else read, and no email");
    const admin = read("api/admin.js");
    const gate = admin.indexOf("return res.status(401)");
    assert.ok(gate > 0 && admin.indexOf('body.kind === "look-vote-result"') > gate && admin.indexOf('body.kind === "look-vote-result-send"') > gate, "after the admin gate");
    const { STORE_OPS } = await load("api/_lib/storeOps.js");
    assert.deepEqual(Object.keys(STORE_OPS).filter((k) => /result/.test(k)), [], "never a public action");
  } finally {
    globalThis.fetch = keepFetch;
    put(keepEnv);
  }
});

test("the panel: the look, how many will receive it, the winner's name to keep or change; Send asks once more in the page, then sends once", async () => {
  const calls = [];
  const s = await panel({
    "look-votes": tally(),
    "look-vote-result": { ready: true, look: "v2", share: 75, count: 2, voters: 1, skipped: { didNotAsk: 1, unsubscribed: 1 }, name: "Ana T." },
    "look-vote-result-send": { sent: true, at: CLOSED.toISOString(), count: 2, failed: 0, winner: true, noted: true },
  }, calls);
  assert.deepEqual(calls.map(([k]) => k), ["look-votes", "look-vote-result"]);
  assert.match(s.text(), /V2 won, with 75% of the votes\./);
  assert.match(s.text(), /2 people will receive it: the winner, and 1 voter who asked to hear which look wins\./);
  assert.match(s.text(), /Not sent to 1 who didn't ask to hear which look wins, nor to 1 who asked for no more emails\./);
  const [name] = s.find((n) => n.type === "input" && n.props.id === "look-result-name");
  assert.equal(name.props.value, "Ana T.", "the shop's own record of the name, offered");
  s.type(name, "ana lucia testa");
  assert.match(s.text(), /Voters read: “The Giveaway's winner is Ana T\.” First name and last initial only\./, "what voters will read, as she types");
  s.press("Send the result");
  assert.equal(calls.length, 2, "the first press only asks");
  assert.match(s.text(), /Send the result to 2 people now\? It goes once, and can't be taken back\./);
  assert.ok(s.has("Yes, send it") && s.has("Not yet"));
  s.press("Not yet");
  assert.ok(!s.has("Yes, send it"), "\"Not yet\" puts the question away");
  s.press("Send the result");
  const yes = s.button("Yes, send it");
  yes.props.onClick(); yes.props.onClick(); // a double tap
  await settle();
  assert.deepEqual(calls.slice(2), [["look-vote-result-send", { count: 2, name: "ana lucia testa" }]], "sent once, with the count she saw");
  assert.match(s.text(), /Sent\. 2 people received the result\. The winner has their email, and their reply comes to the shop's inbox\./);
  assert.ok(!s.has("Send the result"), "nothing left to press");
  s.close();
  // Sent already (another day, another tab): it says when, and offers nothing.
  const again = await panel({ "look-votes": tally(), "look-vote-result": { ready: false, why: "The result went on May 16, 2027. It goes once.", sent: { started: CLOSED.toISOString(), at: CLOSED.toISOString(), look: "v2", to: 2, sent: 2, failed: 0 } } });
  assert.match(again.text(), /The result went on May 16, 2027\. It goes once\. 2 people received it\./);
  assert.ok(!again.has("Send the result"));
  again.close();
  const css = read("src/giveaway.css").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.match(css, /\.look-result-name \{[^}]*font-size:18px/);
});

// ── 9. the rules page in one screen ─────────────────────────────
// The owner, 2026-12-21: "in a computer or phone should be a back to top , also in a computer you need to rethink and
// reorganize that page so there's no need to scroll ( both pages filling in form and when submitted )".
test("the rules page: once sent, back to the top (its note leads on a phone); on a computer, rules left and entry right", () => {
  const page = read("src/pages/GiveawayPage.jsx");
  assert.match(page, /const backToTop = \(\) => \{ setEntered\(true\); window\.scrollTo\(0, 0\); \};/);
  assert.match(page, /className=\{`giveaway-page\$\{entered \? " is-entered" : ""\}`\}/);
  assert.match(page, /<div className="giveaway-about">[\s\S]*<\/ul>\s*<\/div>\s*<section className="giveaway-enter"/, "the rules in one column, the entry in the other");
  const css = read("src/giveaway.css").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.match(css, /\.giveaway-page\.is-entered \.giveaway-enter \{ order:-1;/, "a phone: the sent note leads the page");
  assert.match(css, /@media \(min-width:900px\) \{\s*\.giveaway-page \{ display:grid;grid-template-columns:minmax\(0,1fr\) 440px;/, "a computer: two columns");
  const invite = read("src/components/GiveawayInvite.jsx");
  assert.match(invite, /onEntered=\{\(\) => \{ setEntered\(true\); box\.current\?\.closest\?\.\("\.modal-bg"\)\?\.scrollTo\?\.\(0, 0\); \}\}/, "the invitation's sheet back to its top too");
});

// ── 10. the confirmed page names the email, and thanks them by name ─
// Andy, 2026-12-21: "It should say that plus , you have registered your email: email here ! Thank you ( client name
// here if we have it if not nothing just Thank You)".
test("confirmed: the page shows the email it registered, then Thank you, <first name> when the shop knows them", async () => {
  const v = await vote();
  // Ana is a client; Bob only ever shipped a gift to someone else; Cy has an order in his own name, in capitals.
  const db = fakeDb({
    Clients: [{ name: "ana maría gonzález", email: "Ana@Example.com" }],
    Orders: [{ client_name: "", ship_name: "Grandma Rose", client_email: BOB }, { client_name: "CY SMITH", ship_name: "Cy Smith", client_email: "cy@example.com" }],
  });
  const mail = mailbox();
  for (const [email, look] of [[ANA, "v3"], [BOB, "v1"], ["cy@example.com", "v2"]]) await v.opLookVote(db, { email, look, adult: true }, mail, "https://fonkiart.test", OPEN);
  const said = [];
  for (const m of mail.sent) said.push(await v.opLookVoteConfirm(db, { token: linkIn(m) }, OPEN));
  assert.deepEqual(said, [
    { ok: true, look: "v3", email: ANA, name: "Ana" },
    { ok: true, look: "v1", email: BOB, name: "" },
    { ok: true, look: "v2", email: "cy@example.com", name: "Cy" },
  ], "the first name only, never in capitals; a gift's shipping name is never theirs");
  // The page: the same confirmation, then the email, then the thanks; a plain "Thank you." without a name.
  const page = read("src/pages/GiveawayPage.jsx");
  assert.match(page, /setConfirm\(\{ state: "ok", look: r\.look, email: r\.email \|\| "", name: r\.name \|\| "" \}\)/);
  assert.match(page, /Your entry is confirmed\. Your vote for \$\{lookName\(confirm\.look\)\} counts, and you are in the Giveaway\. Good luck!/);
  assert.match(page, /\{confirm\.email && <span className="giveaway-confirm-line">You have registered your email: <strong className="giveaway-confirm-email">\{confirm\.email\}<\/strong><\/span>\}/);
  assert.match(page, /\{confirm\.name \? `Thank you, \$\{confirm\.name\}\.` : "Thank you\."\}/);
  assert.match(read("src/giveaway.css"), /\.giveaway-confirm-email \{ font-weight:600;overflow-wrap:anywhere; \}/, "a long email wraps inside the box on a phone");
});
