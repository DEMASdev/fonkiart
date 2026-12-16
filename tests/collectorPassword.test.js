// Collectors Room passwords (2026-12-09): kept only as a salted slow scramble, checked on the server in constant
// time, never sent to any browser (Admin's included), and set or reset by Admin, who sees one ONCE to give to the
// collector. Older kinds still sign in, and are replaced by the scramble at that moment. FAKE data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { readdirSync } from "node:fs";
import { passwordKind, checkCollectorPassword, opClientPassword } from "../api/_lib/collectorPassword.js";
import { checkPassword, hashPassword } from "../api/_lib/adminSecret.js";
import { validateChain, runQuery, scrubClients, PASSWORD_REFUSED } from "../api/_lib/adminOps.js";
import * as store from "../api/_lib/storeOps.js";
import { InputError } from "../api/_lib/errors.js";
import { makePassword, collectorNote } from "../src/lib/newPassword.js";
import { pwRulesMet } from "../src/lib/pwRules.js";
import { component, draw, read, root, settle, quiet } from "./parts/screen.js";
import { addressBits } from "./parts/adminScreens.js";

// The Clients table, as the service key sees it: what was written, and the rows themselves.
function clientsDb(rows) {
  const writes = [];
  const from = (table) => {
    let op = "select", payload = null, returning = false;
    const where = [];
    const q = {
      select() { if (op !== "select") returning = true; return q; },
      update(v) { op = "update"; payload = v; return q; },
      eq(k, v) { where.push([k, v]); return q; },
      ilike(k, v) { where.push([k, String(v).toLowerCase(), "i"]); return q; },
      limit() { return q; },
      then(ok, bad) {
        return Promise.resolve().then(() => {
          assert.equal(table, "Clients");
          const hit = rows.filter((r) => where.every(([k, v, i]) => (i ? String(r[k]).toLowerCase() === v : String(r[k]) === String(v))));
          if (op === "update") { writes.push({ payload, where: [...where] }); hit.forEach((r) => Object.assign(r, payload)); return { data: returning ? hit.map((r) => ({ id: r.id })) : null, error: null }; }
          return { data: hit.map((r) => ({ ...r })), error: null };
        }).then(ok, bad);
      },
    };
    return q;
  };
  return { from, writes, rows };
}

// What db/2026-12-09-collectors-passwords.sql writes, made the way that file makes it: PBKDF2-HMAC-SHA256 of the
// password's SHA-256 fingerprint, 310,000 rounds, the four 64-bit pieces turned to hex as Postgres's to_hex does.
const sqlFile = read("db/2026-12-09-collectors-passwords.sql");
function asTheSqlDoes(stored, salt, rounds = 310000) {
  const fp = /^[0-9a-f]{64}$/.test(stored) ? stored : crypto.createHash("sha256").update(stored, "utf8").digest("hex");
  const hmac = (key, msg) => crypto.createHmac("sha256", key).update(msg).digest();
  const pw = Buffer.from(fp, "utf8");
  let u = hmac(pw, Buffer.concat([salt, Buffer.from([0, 0, 0, 1])]));
  const t = Buffer.from(u);
  for (let i = 2; i <= rounds; i++) { u = hmac(pw, u); for (let k = 0; k < 32; k++) t[k] ^= u[k]; }
  // substring(t from k*64+1 for 64)::bit(64)::bigint is signed; to_hex of a negative bigint is its two's complement.
  const hex = [0, 1, 2, 3].map((k) => { const n = t.readBigInt64BE(k * 8); return (n < 0n ? n + (1n << 64n) : n).toString(16).padStart(16, "0"); }).join("");
  return `pbkdf2$${rounds}$${salt.toString("hex")}$${hex}`;
}

test("the scrambler: a password set by Admin comes back right, a wrong one never, and each scramble is salted", () => {
  const a = hashPassword("Gallery-Key-7"), b = hashPassword("Gallery-Key-7");
  assert.match(a, /^scrypt\$[\w-]+\$[\w-]+$/);
  assert.notEqual(a, b, "a salt of its own each time");
  assert.equal(checkCollectorPassword("Gallery-Key-7", a), true);
  for (const wrong of ["gallery-key-7", "Gallery-Key-", "Gallery-Key-77", "", a]) assert.equal(checkCollectorPassword(wrong, a), false, wrong);
});

test("every kind a password has been kept as: the right one opens, a wrong one and the stored text itself never do", () => {
  const pw = "Ocean-Room-42";
  const kinds = {
    scrypt: hashPassword(pw),
    pbkdf2: asTheSqlDoes(pw, crypto.randomBytes(16), 1000),
    sha256: crypto.createHash("sha256").update(pw, "utf8").digest("hex"),
    plain: pw,
  };
  for (const [kind, stored] of Object.entries(kinds)) {
    assert.equal(passwordKind(stored), kind);
    assert.equal(checkCollectorPassword(pw, stored), true, `${kind}: right`);
    assert.equal(checkCollectorPassword("Ocean-Room-43", stored), false, `${kind}: wrong`);
    assert.equal(checkCollectorPassword("", stored), false, `${kind}: empty`);
    if (kind !== "plain") assert.equal(checkCollectorPassword(stored, stored), false, `${kind}: the stored text typed in is refused`);
  }
  for (const none of [null, undefined, "", 5]) assert.equal(checkCollectorPassword(pw, none), false);
  // A pbkdf2 line out of shape, or with rounds out of bounds, opens nothing.
  const good = kinds.pbkdf2;
  for (const bad of [good.replace("$1000$", "$999$"), good.replace("$1000$", "$2000001$"), good.slice(0, -2), `${good}00`, good.replace(/\$[0-9a-f]{32}\$/, "$zz$")]) {
    assert.equal(checkCollectorPassword(pw, bad), false, bad.slice(0, 20));
  }
});

test("sign-in: the password itself, kept from before, opens the room once and is scrambled at that moment", async () => {
  const db = clientsDb([{ id: 3, name: "Ana", email: "ana@example.com", password: "Old-plain-1" }]);
  assert.deepEqual(await store.opLegacyLogin(db, { email: "ANA@example.com", password: "Old-plain-1" }), { ok: true, client: { id: 3, name: "Ana", email: "ana@example.com" } });
  const row = db.rows[0];
  assert.equal(passwordKind(row.password), "scrypt");
  assert.equal(checkPassword("Old-plain-1", row.password), true);
  assert.doesNotMatch(row.password, /Old-plain-1/);
  // Only if it was still that same one: a reset meanwhile wins.
  assert.deepEqual(db.writes[0].where, [["id", 3], ["password", "Old-plain-1"]]);
  // Next time it is the scramble that is checked, and nothing more is written.
  assert.equal((await store.opLegacyLogin(db, { email: "ana@example.com", password: "Old-plain-1" })).ok, true);
  assert.equal((await store.opLegacyLogin(db, { email: "ana@example.com", password: "Old-plain-2" })).ok, false);
  assert.equal(db.writes.length, 1);
});

test("sign-in: the old unsalted fingerprint opens with the password, never with the fingerprint itself", async () => {
  const fp = store.sha256hex("Blue-Hour-9");
  const db = clientsDb([{ id: 4, name: "Bo", email: "bo@example.com", password: fp }]);
  assert.deepEqual(await store.opLegacyLogin(db, { email: "bo@example.com", password: fp }), { ok: false }, "pass-the-hash is refused");
  assert.equal(db.rows[0].password, fp, "and nothing was changed by it");
  assert.equal((await store.opLegacyLogin(db, { email: "bo@example.com", password: "Blue-Hour-9" })).ok, true);
  assert.equal(passwordKind(db.rows[0].password), "scrypt");
  assert.equal(checkPassword("Blue-Hour-9", db.rows[0].password), true);
});

test("the SQL file: its own test answers are standard PBKDF2, and what it writes signs in, then becomes scrypt", async () => {
  for (const [c, want] of [[1, "120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b"], [2, "ae4d0c95af6b46d32d0adff928f06dd02a303f8ef3c251dfd6e2d85a95474c43"], [4096, "c5e478d59288c841aa530db6845c4c8d962893a001ce4e11a4963873aa98134a"]]) {
    assert.equal(crypto.pbkdf2Sync("password", "salt", c, 32, "sha256").toString("hex"), want, `c=${c}`);
    assert.ok(sqlFile.includes(`'salt'::bytea, ${c}), 'hex') <> '${want}'`), `the SQL proves itself on c=${c}`);
  }
  assert.match(sqlFile, /'pbkdf2\$310000\$' \|\| encode\(salt, 'hex'\) \|\| '\$' \|\| encode\(pg_temp\.fk_pbkdf2\(convert_to\(fp, 'UTF8'\), salt, 310000\), 'hex'\)/);
  assert.match(sqlFile, /when r\.password ~ '\^\[0-9a-f\]\{64\}\$' then r\.password/, "a fingerprint is kept as the fingerprint");
  assert.match(sqlFile, /password not like 'scrypt\$%' and password not like 'pbkdf2\$%'/);
  assert.match(sqlFile, /revoke all on table public\."Clients" from anon, authenticated;/);
  assert.match(sqlFile, /^begin;$/m); assert.match(sqlFile, /^commit;$/m);
  // The way the file turns bits to hex is the standard one, even where a piece reads as a negative number.
  const salt = Buffer.from("00112233445566778899aabbccddeeff", "hex");
  for (const pw of ["Plain-one-1", store.sha256hex("Hex-one-2")]) {
    const made = asTheSqlDoes(pw, salt, 2000);
    const fp = /^[0-9a-f]{64}$/.test(pw) ? pw : store.sha256hex(pw);
    assert.equal(made.split("$")[3], crypto.pbkdf2Sync(fp, salt, 2000, 32, "sha256").toString("hex"));
  }
  // And a row the SQL scrambled: the password signs in, and is scrypt from then on.
  const db = clientsDb([{ id: 9, name: "Cy", email: "cy@example.com", password: asTheSqlDoes("Studio-Light-5", crypto.randomBytes(16), 1000) }]);
  assert.equal((await store.opLegacyLogin(db, { email: "cy@example.com", password: "Studio-Light-6" })).ok, false);
  assert.equal((await store.opLegacyLogin(db, { email: "cy@example.com", password: "Studio-Light-5" })).ok, true);
  assert.equal(passwordKind(db.rows[0].password), "scrypt");
});

test("Admin sets a password: saved scrambled, and the answer carries neither the password nor its scramble", async () => {
  const db = clientsDb([{ id: 5, name: "Ana", email: "ana@example.com", password: null }]);
  const out = await opClientPassword(db, { id: 5, password: "Kp7m-Xr4t-Wq9z" });
  assert.deepEqual(out, { ok: true });
  const stored = db.rows[0].password;
  assert.equal(passwordKind(stored), "scrypt");
  assert.equal(checkPassword("Kp7m-Xr4t-Wq9z", stored), true);
  assert.doesNotMatch(JSON.stringify(out), /Kp7m|scrypt/);
  // Reset: the new one opens, the old one no longer does.
  await opClientPassword(db, { id: "5", password: "New-Room-Key-8" });
  assert.equal((await store.opLegacyLogin(db, { email: "ana@example.com", password: "Kp7m-Xr4t-Wq9z" })).ok, false);
  assert.equal((await store.opLegacyLogin(db, { email: "ana@example.com", password: "New-Room-Key-8" })).ok, true);
  // Refused before anything is written: a weak password, no client, a bad id.
  const before = db.writes.length;
  await assert.rejects(opClientPassword(db, { id: 5, password: "short" }), (e) => e instanceof InputError && /requirements/.test(e.message) && !/short/.test(e.message));
  await assert.rejects(opClientPassword(db, { id: 5, password: `Aa1-${"x".repeat(200)}` }), InputError);
  for (const id of [0, -1, 1.5, "5; drop", null, undefined, {}]) await assert.rejects(opClientPassword(db, { id, password: "Good-Pass-1" }), InputError, String(id));
  assert.equal(db.writes.length, before);
  await assert.rejects(opClientPassword(db, { id: 77, password: "Good-Pass-1" }), (e) => e instanceof InputError && e.status === 404);
});

test("Admin can never read a password back: a query naming it is refused, and rows come back without it", async () => {
  const refused = [
    [{ m: "select", a: ["password"] }],
    [{ m: "select", a: ["id,name,password"] }],
    [{ m: "select", a: ["*"] }, { m: "eq", a: ["password", "x"] }],
    [{ m: "select", a: ["*"] }, { m: "like", a: ["password", "a%"] }],
    [{ m: "select", a: ["*"] }, { m: "order", a: ["password"] }],
    [{ m: "select", a: ["*"] }, { m: "is", a: ["password", null] }],
    [{ m: "update", a: [{ password: "plain" }] }, { m: "eq", a: ["id", 1] }],
    [{ m: "update", a: [{ name: "Ana", Password: "plain" }] }, { m: "eq", a: ["id", 1] }],
    [{ m: "insert", a: [[{ name: "Ana", email: "a@example.com", password: "plain" }]] }],
    [{ m: "upsert", a: [{ id: 1, password: "plain" }] }],
  ];
  for (const chain of refused) assert.throws(() => validateChain("Clients", chain), (e) => e instanceof InputError && e.message === PASSWORD_REFUSED, JSON.stringify(chain));
  // Control: what the Admin screens really send still goes through, a note about a password included.
  for (const chain of [
    [{ m: "select", a: ["*"] }, { m: "order", a: ["created_at", { ascending: false }] }],
    [{ m: "select", a: ["id", { count: "exact", head: true }] }],
    [{ m: "insert", a: [[{ name: "Ana", email: "a@example.com", notes: "asked about her password" }]] }, { m: "select", a: ["id"] }],
    [{ m: "update", a: [{ phone: "1" }] }, { m: "eq", a: ["id", 1] }],
    [{ m: "select", a: ["*"] }, { m: "ilike", a: ["notes", "%password%"] }],
    [{ m: "delete" }, { m: "eq", a: ["id", 1] }],
  ]) assert.doesNotThrow(() => validateChain("Clients", chain), JSON.stringify(chain));

  const secret = hashPassword("Room-Key-1");
  const rows = [{ id: 1, name: "Ana", password: secret }, { id: 2, name: "Bo", password: "" }, { id: 3, name: "Cy", password: null }, { id: 4, name: "Di" }];
  const db = { from: () => { const q = { select: () => q, order: () => q, single: () => q, then: (ok) => Promise.resolve({ data: structuredClone(q.one ? rows[0] : rows), error: null, count: null }).then(ok) }; q.single = () => { q.one = true; return q; }; return q; } };
  const many = await runQuery(db, "Clients", [{ m: "select", a: ["*"] }, { m: "order", a: ["name"] }]);
  assert.deepEqual(many.data.map((r) => [r.id, r.password_set, "password" in r]), [[1, true, false], [2, false, false], [3, false, false], [4, undefined, false]]);
  const one = await runQuery(db, "Clients", [{ m: "select", a: ["*"] }, { m: "single" }]);
  assert.deepEqual(one.data, { id: 1, name: "Ana", password_set: true });
  assert.doesNotMatch(JSON.stringify([many, one]), new RegExp(secret.split("$")[2].slice(0, 12).replace(/[-]/g, "\\-")));
  assert.equal(scrubClients(null), null);
  // Control: other tables are not touched by it.
  const art = await runQuery(db, "Artworks", [{ m: "select", a: ["*"] }]);
  assert.equal(art.data[0].password, secret);
});

test("no browser code makes, keeps or reads a password scramble; Admin's screens never send one in a Clients write", () => {
  const files = [];
  const walk = (dir) => { for (const d of readdirSync(new URL(`${dir}/`, root), { withFileTypes: true })) { if (d.isDirectory()) walk(`${dir}/${d.name}`); else if (/\.jsx?$/.test(d.name)) files.push(`${dir}/${d.name}`); } };
  walk("src");
  assert.ok(files.length > 60, "control: the files are read");
  assert.deepEqual(files.filter((f) => /crypto\.subtle|hashPassword|sha256/i.test(read(f))), []);
  assert.deepEqual(files.filter((f) => /\.password\b/.test(read(f)) && /from\("Clients"\)/.test(read(f)) && f !== "src/admin/ClientsTab.jsx"), []);
  // The Clients tab reads password_set only; the form's password goes to the server's own action.
  const tab = read("src/admin/ClientsTab.jsx");
  assert.doesNotMatch(tab, /c\.password\b/);
  assert.match(tab, /adminAction\("client-password", \{ id, password \}\)/);
});

test("Make one for me: three groups of four, every rule met, no look-alike letters, fairly drawn", () => {
  const made = new Set();
  for (let i = 0; i < 300; i++) {
    const pw = makePassword();
    assert.match(pw, /^[A-HJ-NP-Za-km-z2-9]{4}-[A-HJ-NP-Za-km-z2-9]{4}-[A-HJ-NP-Za-km-z2-9]{4}$/);
    assert.equal(pwRulesMet(pw), true);
    made.add(pw);
  }
  assert.equal(made.size, 300);
  // Bytes 224 and up are skipped (56 letters, 224 = 4 x 56): fed only those, it never settles on a letter.
  assert.throws(() => makePassword((n) => new Uint8Array(n).fill(250)), /type one instead/);
  // The note for the collector: their email, the password, and how to change it.
  const note = collectorNote({ email: "ana@example.com", password: "Kp7m-Xr4t-Wq9z" });
  assert.match(note, /ana@example\.com/); assert.match(note, /Kp7m-Xr4t-Wq9z/); assert.match(note, /Login \/ Sign Up/); assert.match(note, /Forgot password\?/);
});

// Admin -> Clients, drawn with a fake Admin database.
async function clientsTab({ rows = [], action = async () => ({ ok: true }), newId = 41 } = {}) {
  const did = [], asked = [], copied = [];
  const from = (table) => {
    let op = "select", payload, where = [], back = false;
    const q = {
      select: () => { if (op !== "select") back = true; return q; }, order: () => q,
      insert: (v) => { op = "insert"; payload = v; return q; }, update: (v) => { op = "update"; payload = v; return q; }, delete: () => { op = "delete"; return q; },
      eq: (k, v) => { where.push([k, v]); return q; },
      then: (ok, bad) => Promise.resolve().then(() => {
        did.push([op, table, payload, where]);
        if (op === "select") return { data: structuredClone(rows), error: null };
        return { data: op === "insert" && back ? [{ id: newId }] : null, error: null };
      }).then(ok, bad),
    };
    return q;
  };
  const pwBox = (p) => ({ type: "input", props: { ...p, "data-password": true } });
  const nothing = { default: () => null };
  const Tab = await component("src/admin/ClientsTab.jsx", {
    ...(await addressBits()),
    "../lib/adminDb": { adminDb: { from }, adminAction: async (kind, payload) => { asked.push([kind, payload]); return action(kind, payload); } },
    "../components/PasswordInput": { default: pwBox }, "../components/PasswordRules": nothing,
    "../components/CopyButton": { default: (p) => { copied.push(p.text); return { type: "button", props: { children: p.caption } }; } },
    "../lib/pwRules": { pwRulesMet }, "../lib/newPassword": { makePassword: () => "Kp7m-Xr4t-Wq9z", collectorNote },
    "./AskRow": nothing, "../lib/useOnce": { useOnce: () => (fn) => fn() },
  });
  const screen = draw(Tab);
  await settle();
  const pwInput = () => screen.find((n) => n.props["data-password"])[0];
  return { screen, did, asked, copied, pwInput, writes: () => did.filter(([op]) => op !== "select") };
}

test("Admin -> Clients: a new client with a password; it is shown once to give them, never written to the card", async () => {
  await quiet(async () => {
    const t = await clientsTab();
    t.screen.press("+ Add Client");
    const [name, email] = t.screen.find((x) => x.type === "input" && x.props.type !== "file");
    t.screen.type(name, "Ana Test"); t.screen.type(email, "Ana@Example.com");
    t.screen.press("Make one for me");
    assert.equal(t.pwInput().props.value, "Kp7m-Xr4t-Wq9z");
    await t.screen.press("Save Client"); await settle();
    const [insert] = t.writes();
    assert.equal(insert[0], "insert");
    assert.equal("password" in insert[2][0], false, "the card is saved without it");
    assert.deepEqual(t.asked, [["client-password", { id: 41, password: "Kp7m-Xr4t-Wq9z" }]]);
    const text = t.screen.text();
    assert.match(text, /New password for Ana Test/);
    assert.match(text, /Kp7m-Xr4t-Wq9z/);
    assert.match(text, /Shown once: copy it now and give it to them\./);
    assert.match(text, /After Done it can't be shown again, not even here/);
    assert.ok(t.copied.some((c) => /Kp7m-Xr4t-Wq9z/.test(c) && /ana@example\.com/.test(c)), "the note for them carries both");
    t.screen.press("Done");
    assert.doesNotMatch(t.screen.text(), /Kp7m-Xr4t-Wq9z/, "gone from the screen after Done");
  });
});

test("Admin -> Clients: editing shows only that a password is set; Reset password replaces it; a failure says so and keeps it typed", async () => {
  await quiet(async () => {
    let fail = true;
    const t = await clientsTab({ rows: [{ id: 7, name: "Bo Test", email: "bo@example.com", password_set: true }], action: async () => { if (fail) throw new Error("Admin login required"); return { ok: true }; } });
    assert.match(t.screen.text(), /✓ Set/);
    t.screen.press("Edit");
    assert.match(t.screen.text(), /A password is set\. It is kept scrambled, so it can't be shown, only replaced\./);
    assert.equal(t.pwInput(), undefined, "no box to read it from");
    t.screen.press("Reset password");
    t.screen.type(t.pwInput(), "Fresh-Key-22");
    await t.screen.press("Update Client"); await settle();
    assert.equal("password" in t.writes().at(-1)[2], false);
    assert.deepEqual(t.screen.alerts(), ["Bo Test is saved, but the Collectors Room password isn't yet (Admin login required). Press Update Client to try again."]);
    assert.equal(t.pwInput().props.value, "Fresh-Key-22", "still typed, to try again");
    fail = false;
    await t.screen.press("Update Client"); await settle();
    assert.deepEqual(t.asked.at(-1), ["client-password", { id: 7, password: "Fresh-Key-22" }]);
    assert.match(t.screen.text(), /New password for Bo Test/);
    // Keep the current one: nothing about the password is sent.
    t.screen.press("Done");
    t.screen.press("Edit"); t.screen.press("Reset password"); t.screen.press("Keep the current one");
    const before = t.asked.length;
    await t.screen.press("Update Client"); await settle();
    assert.equal(t.asked.length, before);
  });
});

test("api/admin.js: setting a password needs the admin login; without it nothing of Clients is touched", async () => {
  const { issueAdminToken } = await import("../api/_lib/adminToken.js");
  const handler = (await import("../api/admin.js")).default;
  const env = { SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: ["sb", "secret", "madeupfortests"].join("_"), ADMIN_PASSWORD: "test-only-admin-password", VITE_SUPABASE_URL: undefined };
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
      await handler({ method: "POST", headers: authorization ? { authorization } : {}, body }, res);
      return res;
    };
    for (const auth of [null, "Bearer nope", `Bearer ${issueAdminToken("some other password")}`]) {
      const res = await call(auth, { kind: "client-password", id: 1, password: "Good-Pass-1" });
      assert.deepEqual([res.code, res.body], [401, { error: { message: "Admin login required" } }], String(auth));
    }
    assert.ok(asked.length > 0 && asked.every((p) => p === "/rest/v1/admin_auth"), `only the admin login was read: ${asked.join(", ")}`);
    // Control: with the login it reaches the action, which checks the password before any write.
    const weak = await call(`Bearer ${issueAdminToken(env.ADMIN_PASSWORD)}`, { kind: "client-password", id: 1, password: "weak" });
    assert.equal(weak.code, 400);
    assert.match(weak.body.error.message, /does not meet the requirements/);
    assert.ok(asked.every((p) => p === "/rest/v1/admin_auth"), "still nothing of Clients");
  } finally {
    globalThis.fetch = keepFetch;
    put(keepEnv);
  }
});
