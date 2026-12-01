// The monthly check email for Brevo's SMTP key "supabase-auth" (Andy, 2026-12-01: "monthly email
// CHECK !" and "of course ONLY FOR ME that MONTLY CHECK"): api/keepalive.js?what=auth. One reset
// email through Supabase Auth to Andy's test login, at most one every 20 days however often the
// public path is hit, and nothing at all when that can't be checked. Fakes only: no real Supabase,
// no real email. Each check has a control that shows it can fail.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const { authEmail, AUTH_GAP_DAYS, AUTH_NOTE, default: handler } = await import(new URL("api/keepalive.js", root).href);

const TEST = "andy+keycare@example.com";
const DAY = 24 * 60 * 60 * 1000;
const at = (days) => new Date(Date.parse("2026-12-02T10:41:00Z") + days * DAY);

// Supabase, as far as this path uses it: the private notes, the sign-ins, and the reset email.
function fakeDb({ users = [], down = false, full = false, refuse = null } = {}) {
  const files = {}, sent = [], made = [], marked = [];
  const db = {
    files, sent, made, marked, users,
    storage: { from: () => ({
      download: async (f) => (down ? { data: null, error: { statusCode: "500", message: "Storage is down" } }
        : f in files ? { data: { text: async () => files[f] }, error: null } : { data: null, error: { statusCode: "404", message: "not found" } }),
      upload: async (f, blob) => { if (full) return { error: { message: "Storage is full" } }; files[f] = await blob.text(); return { error: null }; },
    }) },
    auth: {
      admin: {
        listUsers: async () => ({ data: { users }, error: null }),
        createUser: async (u) => { made.push(u); users.push({ id: `u-${users.length + 1}`, email: u.email, user_metadata: u.user_metadata }); return { data: { user: users.at(-1) }, error: null }; },
        updateUserById: async (id, change) => { marked.push([id, change]); Object.assign(users.find((u) => u.id === id), change); return { data: {}, error: null }; },
      },
      resetPasswordForEmail: async (email, opts) => { if (refuse) return { error: { message: refuse } }; sent.push([email, opts]); return { data: {}, error: null }; },
    },
  };
  return db;
}

test("the monthly check: the first time, the test login is made (a buyer, marked for the banner) and ONE reset email goes to it", async () => {
  const db = fakeDb();
  const [code, body] = await authEmail(db, TEST, at(0));
  assert.equal(code, 200);
  assert.deepEqual([body.ok, body.sent], [true, true]);
  assert.deepEqual(db.made, [{ email: TEST, email_confirm: true, user_metadata: { role: "buyer", keycare: true } }]);
  assert.deepEqual(db.sent, [[TEST, { redirectTo: "https://fonkiart.com" }]], "control: it really goes, to the test login only");
  assert.deepEqual(JSON.parse(db.files[AUTH_NOTE]), { at: at(0).toISOString() });
  assert.doesNotMatch(JSON.stringify(body), /andy|example/, "the answer never names the address");
});

test("the monthly check: hit again and again, at most one email every 20 days", async () => {
  const db = fakeDb();
  await authEmail(db, TEST, at(0));
  for (const d of [0, 0.01, 1, 10, AUTH_GAP_DAYS - 0.01]) {
    const [code, body] = await authEmail(db, TEST, at(d));
    assert.deepEqual([code, body.ok, body.sent], [200, true, false], `${d} days later`);
  }
  assert.equal(db.sent.length, 1, "nothing more inside 20 days");
  assert.equal((await authEmail(db, TEST, at(AUTH_GAP_DAYS)))[1].sent, true);
  assert.equal(db.sent.length, 2, "control: 20 days on, once more");
  assert.equal(db.made.length, 1, "the test login is made once");
  assert.equal(AUTH_GAP_DAYS, 20);
});

test("the monthly check: a note that can't be read or written sends nothing", async () => {
  const blind = fakeDb({ down: true });
  await assert.rejects(authEmail(blind, TEST, at(0)), /can't read/);
  assert.deepEqual([blind.sent, blind.made], [[], []], "unreadable: nothing made, nothing sent");
  const full = fakeDb({ full: true });
  await assert.rejects(authEmail(full, TEST, at(0)), /Storage is full/);
  assert.deepEqual(full.sent, [], "can't be noted: nothing sent");
  assert.equal((await authEmail(fakeDb(), TEST, at(0)))[1].sent, true, "control: the same with Storage working");
});

test("the monthly check: a refused email is said, and the next hit may try again", async () => {
  const db = fakeDb({ refuse: "Error sending recovery email" });
  const [code, body] = await authEmail(db, TEST, at(0));
  assert.deepEqual([code, body.ok], [502, false]);
  assert.match(body.error, /reset email refused: Error sending recovery email/);
  assert.deepEqual(JSON.parse(db.files[AUTH_NOTE]), {}, "the note goes back to before");
  db.auth.resetPasswordForEmail = async (email) => { db.sent.push([email]); return { error: null }; };
  assert.equal((await authEmail(db, TEST, at(0.01)))[1].sent, true, "the next hit sends");
});

test("the monthly check: a test login that is there already is only marked, never made twice; a marked one is left alone", async () => {
  const db = fakeDb({ users: [{ id: "u-9", email: TEST, user_metadata: { role: "buyer" } }] });
  await authEmail(db, TEST, at(0));
  assert.deepEqual([db.made, db.marked], [[], [["u-9", { user_metadata: { role: "buyer", keycare: true } }]]]);
  const done = fakeDb({ users: [{ id: "u-9", email: TEST, user_metadata: { role: "buyer", keycare: true } }] });
  await authEmail(done, TEST, at(0));
  assert.deepEqual([done.made, done.marked, done.sent.length], [[], [], 1]);
});

test("the public path: no test address set, nothing happens; the address is never in this public repo", async () => {
  const keep = process.env.KEYCARE_TEST_EMAIL;
  delete process.env.KEYCARE_TEST_EMAIL;
  try {
    let status = 0, json = null;
    const res = { status: (c) => { status = c; return res; }, json: (j) => { json = j; return res; }, setHeader() {} };
    await handler({ method: "GET", query: { what: "auth" } }, res);
    assert.deepEqual([status, json], [500, { ok: false, error: "KEYCARE_TEST_EMAIL not configured" }]);
  } finally { if (keep === undefined) delete process.env.KEYCARE_TEST_EMAIL; else process.env.KEYCARE_TEST_EMAIL = keep; }
  // No "+keycare" address anywhere in the repo's own files (this test's made-up one aside).
  const files = [];
  (function walk(dir) {
    for (const n of readdirSync(new URL(dir, root))) {
      if (["node_modules", ".git", "dist"].includes(n)) continue;
      const p = `${dir}${n}`;
      if (statSync(new URL(p, root)).isDirectory()) walk(`${p}/`); else files.push(p);
    }
  })("");
  const hits = files.filter((f) => f !== "tests/keepalive.test.js" && /\.(js|jsx|json|ya?ml|md|cjs|html)$/.test(f) && /\+keycare@/i.test(read(f)));
  assert.deepEqual(hits, []);
  assert.ok(files.includes("api/keepalive.js"), "control: the walk sees the repo");
  assert.match(read("api/keepalive.js"), /process\.env\.KEYCARE_TEST_EMAIL/);
  // Key care calls it every 30 days.
  const k = JSON.parse(read(".github/keys.json")).keys.find((x) => x.id === "brevo-smtp-supabase-auth");
  assert.deepEqual(k.keepalive, { url: "https://fonkiart.com/api/keepalive?what=auth", everyDays: 30 });
  assert.ok(new RegExp(k.neededIf.pattern).test(read("src/components/BuyerAuthModal.jsx")), "it is needed: sign-up codes go through it");
});
