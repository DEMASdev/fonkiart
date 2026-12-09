import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { extractAll, extractFile, objectKeys, withDeclarations, withFakeArtworkField, FAKE_FIELD } from "../tools/schema-extract.mjs";
import { check, credentialsFrom } from "../tools/schema-check.mjs";

// The guard made after 2026-12-08, when Admin's "Add to Gallery" failed for six months: the code sent two columns
// (isCollectorsOnly, isEarlyAccess) the live Artworks table did not have. tools/schema-expected.json lists every
// table.column the code uses; this test (no network) keeps that list in step with the code, so a column added to the
// code cannot go in without being named there, and tools/schema-check.mjs then proves each one live before a push.

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const expected = JSON.parse(read("tools/schema-expected.json"));

// what the code uses (found + declared) that the expected file does not list: ["Table.column"]
function unlisted(readFn) {
  const found = extractAll(ROOT, readFn);
  const joined = withDeclarations(found, expected.opaque, readFn);
  const out = [];
  for (const [t, cols] of Object.entries(joined.tables)) {
    if (!expected.tables[t]) { out.push(`${t} (the whole table)`); continue; }
    for (const c of cols) if (!expected.tables[t].columns.includes(c)) out.push(`${t}.${c}`);
  }
  return { out, joined };
}

test("every table.column the code uses is listed in tools/schema-expected.json", () => {
  const { out, joined } = unlisted(read);
  assert.deepEqual(out, [], `the code uses these, the list does not name them (add them to tools/schema-expected.json AND run their SQL on the live database first): ${out.join(", ")}`);
  assert.deepEqual(joined.undeclared, [], `a write the reader cannot follow is not declared in tools/schema-expected.json "opaque": ${joined.undeclared.join(" | ")}`);
  assert.deepEqual(joined.stale, [], `declared in tools/schema-expected.json but no such write is left in the code: ${joined.stale.join(" | ")}`);
});

test("the list covers the tables and the columns that broke on 2026-12-08", () => {
  assert.ok(expected.tables.Artworks.columns.includes("isCollectorsOnly"));
  assert.ok(expected.tables.Artworks.columns.includes("isEarlyAccess"));
  assert.ok(expected.tables.Orders.columns.includes("paid_at"));
  for (const [t, v] of Object.entries(expected.tables)) assert.ok(v.columns.includes(v.control), `${t}: control column ${v.control} is not in its own list`);
  const sql = fs.readdirSync(path.join(ROOT, "db")).map(f => read(`db/${f}`)).join("\n");
  assert.match(sql, /"isCollectorsOnly"/);
  assert.match(sql, /"isEarlyAccess"/);
});

test("POSITIVE CONTROL: one invented field in cleanArtwork is caught, by name", () => {
  const { out } = unlisted(withFakeArtworkField(read));
  assert.deepEqual(out, [`Artworks.${FAKE_FIELD}`]);
});

test("NEGATIVE CONTROL: the unchanged code reports nothing", () => {
  assert.deepEqual(unlisted(read).out, []);
  assert.deepEqual(unlisted(withFakeArtworkField(read)).out.length, 1);
});

test("the reader understands the shapes the shop's queries use", () => {
  const src = `
    const COLS = "id,status";
    const a = await db.from("Orders").select(\`\${COLS},paid_at\`).eq("client_email", e).order("created_at", { ascending: false });
    await supabase
      .from('Leads')
      .insert([{ email, source: "x", coupon_used: false, nested: { notAColumn: 1 } }])
      .select();
    await db.from("Clients").update({ password: hashed, ...extra }).eq("id", 1);
    // db.from("Ghost").select("nope")
    await db.storage.from("artworks").remove([p]);
    const rows = Array.from({ length: 3 }); const b = Buffer.from("hex");
    const f = (x) => { const y = { t: 1 }; return { title: x.t, "salePrice": 2, shorthand }; };
    await db.from("Artworks").insert([f(item)]);
  `;
  const sites = extractFile("x.js", src);
  const by = Object.fromEntries(sites.map(s => [s.table, s]));
  assert.deepEqual(Object.keys(by).sort(), ["Artworks", "Clients", "Leads", "Orders"]);
  assert.deepEqual(by.Orders.columns, ["client_email", "created_at", "id", "paid_at", "status"]);
  assert.deepEqual(by.Leads.columns, ["coupon_used", "email", "nested", "source"]);
  assert.deepEqual(by.Clients.columns, ["id", "password"]);
  assert.deepEqual(by.Clients.opaque, ["...extra"]);
  assert.deepEqual(by.Artworks.columns, ["salePrice", "shorthand", "title"]);
  assert.deepEqual(objectKeys("{ a: 1, b, 'c': x ? { d: 1 } : 2, ...rest }"), { keys: ["a", "b", "c"], opaque: ["...rest"] });
});

test("a filtering helper's column is read, and a table chosen at run time must be declared", () => {
  const src = `
    const t = pick(); await db.from(t).select("*");
    await db.storage.from(bucket).remove([p]); const a = Array.from(rows); const b = Uint8Array.from(x);
    await withEmail(db.from("Clients").select("id"), "email", e).order("created_at", { ascending: false });
  `;
  assert.deepEqual(extractFile("x.js", src).map(s => [s.table, s.columns, s.opaque]), [["Clients", ["created_at", "email", "id"], []], ["*", [], ["from(t)"]]]);
  const found = { tables: { Clients: ["id"] }, opaque: [{ file: "x.js", line: 2, table: "*", what: "from(t)" }] };
  assert.deepEqual(withDeclarations(found, [], read).undeclared, ["x.js:2 * from(t)"]);
  const j = withDeclarations(found, [{ file: "x.js", table: "*", what: "from(t)", uses: { Leads: ["email", "id"] } }, { file: "gone.js", table: "Orders", what: "update(x)" }], read);
  assert.deepEqual([j.tables, j.undeclared, j.stale], [{ Clients: ["id"], Leads: ["email", "id"] }, [], ["gone.js Orders update(x)"]]);
});

test("an unreadable write is reported, never skipped", () => {
  const sites = extractFile("x.js", `await db.from("Orders").update(somethingElse(row)).eq("id", 1);`);
  assert.equal(sites[0].opaque.length, 1);
});

test("check(): names a missing column, a missing table, and goes blind when a control fails", async () => {
  const list = { T: { control: "id", columns: new Set(["id", "ok", "gone"]) }, U: { control: "id", columns: new Set(["id", "x"]) }, V: { control: "id", columns: new Set(["id", "y"]) } };
  const answers = {
    T: { id: "yes", zz_nope_col: "missing", ok: "yes", gone: "missing" },
    U: { id: "table-missing", zz_nope_col: "table-missing", x: "table-missing" },
    V: { id: "yes", zz_nope_col: "yes", y: "yes" },          // a made-up column "exists": this table cannot be trusted
  };
  const r = await check(list, async (t, c) => answers[t][c]);
  assert.deepEqual(r.missing, ["T.gone", "U (the whole table)"]);
  assert.equal(r.blind.length, 1);
  assert.match(r.blind[0], /^V: a made-up column/);
  const locked = await check({ L: { control: "id", columns: new Set(["id", "a"]) } }, async (t, c) => (c === "zz_nope_col" ? "missing" : "locked-yes"));
  assert.deepEqual([locked.missing, locked.blind], [[], []]);
});

test("credentialsFrom(): finds the address and the anon key in bundle text, and not a service key", () => {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const tok = (role) => `${b64({ alg: "x" })}.${b64({ role })}.sig_sig`;
  const text = `a="https://${"a".repeat(20)}.supabase.co";b="${tok("service_role")}";c="${tok("anon")}"`;
  const c = credentialsFrom(text);
  assert.equal(c.url, `https://${"a".repeat(20)}.supabase.co`);
  assert.equal(c.key, tok("anon"));
  assert.equal(credentialsFrom("nothing here"), null);
});

test("the live check only ever reads: no write verbs, no rpc, nothing printed from a response", () => {
  const src = read("tools/schema-check.mjs").split("\n").filter(l => !/^\s*\/\//.test(l)).join("\n");   // code only, not the header
  assert.doesNotMatch(src, /method:\s*["'`](?:POST|PATCH|PUT|DELETE)/i);
  assert.doesNotMatch(src, /\/rpc\//);
  assert.match(src, /limit=0/);
  for (const line of src.split("\n").filter(l => /console\.(?:log|error|warn)/.test(l)))
    assert.doesNotMatch(line, /\$\{[^}]*(?:\bkey\b|\burl\b|cred|apikey|\.key|\.url)|console\.\w+\(\s*(?:key|url|cred)/, `prints a secret: ${line.trim()}`);
  assert.doesNotMatch(src, /writeFile|appendFile/);
});
