#!/usr/bin/env node
// Proves, against the LIVE database, that every table and column the shop's code reads or writes exists.
// Made after 2026-12-08: Admin's "Add to Gallery" failed for six months because the code sent two columns
// (isCollectorsOnly, isEarlyAccess) that the live Artworks table did not have, and nothing compared the two.
//
//   node tools/schema-check.mjs [--bundle <dir> | --live] [--prove] [--list]
//     --bundle <dir>  read the database address and public key from the built site's JS files in <dir>
//                     (default: dist/assets when it exists); a build made without the VITE_SUPABASE_* settings
//                     has neither, and then the live site, fonkiart.com, is read instead
//     --live          read them from the live site's own JS
//     --prove         also run the check on a copy of the code with one invented field in cleanArtwork:
//                     that run MUST fail, naming Artworks.zzSchemaCheckFake (the instrument proving it can see)
//     --list          print the table.column list that would be checked, and stop (no network)
//   Exit 0: every one exists.  1: something is missing (named table.column).  2: the check could not tell
//   (blind: a control failed, the key was not found, a network or server error). Both non-zero stop a push.
//
// How: GET <url>/rest/v1/<Table>?select=<column>&limit=0 with the site's public (anon) key.
//   200 = exists · 400 code 42703 = column missing · 404 PGRST205 = table missing ·
//   401/403 (42501) = exists but this key may not read it (the column check runs before the permission check).
//   Controls, per table: its control column must exist, and a made-up column must answer 42703; if not, that
//   table's answers cannot be trusted and the run is blind (exit 2), never green.
// Safety: GET only (never POST/PATCH/DELETE, never /rpc/), limit=0 so no row ever comes back, the key and
//   address are held in memory only: never printed, never written, never in an error message.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { extractAll, withDeclarations, withFakeArtworkField, FAKE_FIELD } from "./schema-extract.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const NOPE = "zz_nope_col";
const LIVE_SITE = "https://fonkiart.com/";

export function wanted(root = ROOT, read = (r) => fs.readFileSync(path.join(root, r), "utf8")) {
  const expected = JSON.parse(fs.readFileSync(path.join(root, "tools/schema-expected.json"), "utf8"));
  const found = withDeclarations(extractAll(root, read), expected.opaque, read);
  const list = {};
  for (const [t, v] of Object.entries(expected.tables)) list[t] = { control: v.control, columns: new Set(v.columns) };
  for (const [t, cols] of Object.entries(found.tables)) {
    list[t] ||= { control: "id", columns: new Set() };
    cols.forEach(c => list[t].columns.add(c));
  }
  return { list, undeclared: found.undeclared };
}

async function getText(url) {
  const r = await fetch(url, { method: "GET", redirect: "follow" });
  if (!r.ok) throw new Error(`GET ${new URL(url).pathname} -> ${r.status}`);
  return r.text();
}

// { url, key } from JS text. Never logged.
export function credentialsFrom(text) {
  const url = /https:\/\/[a-z0-9]{20}\.supabase\.co/.exec(text)?.[0];
  let key = null;
  for (const m of text.matchAll(/eyJ[A-Za-z0-9_-]+\.([A-Za-z0-9_-]+)\.[A-Za-z0-9_-]+/g)) {
    try {
      const body = JSON.parse(Buffer.from(m[1], "base64url").toString());
      if (body.role === "anon") { key = m[0]; break; }
    } catch { /* not a token */ }
  }
  return url && key ? { url, key } : null;
}
async function credentials(args) {
  // A build made without the project's VITE_SUPABASE_* settings (the push worktree's) has no address or key in it:
  // then the live site's own JS is the source, exactly what every visitor's browser is given.
  let dir = args.bundle;
  if (!args.live && !dir && fs.existsSync(path.join(ROOT, "dist/assets"))) dir = path.join(ROOT, "dist/assets");
  if (dir && !args.live) {
    let text = "";
    for (const f of fs.readdirSync(dir)) if (f.endsWith(".js")) text += fs.readFileSync(path.join(dir, f), "utf8");
    const c = credentialsFrom(text);
    if (c) return c;
  }
  let text = "";
  const html = await getText(LIVE_SITE);
  for (const a of new Set(html.match(/\/assets\/[^"' ]+\.js/g) || [])) text += await getText(new URL(a, LIVE_SITE).href);
  return credentialsFrom(text);
}

// "yes" | "missing" | "table-missing" | "locked-yes" | "blind:<why>"   (no body, key or address ever leaves here)
function makeProbe({ url, key }) {
  const cache = new Map();
  const once = async (table, col) => {
    const u = `${url}/rest/v1/${encodeURIComponent(table)}?select=${encodeURIComponent(col)}&limit=0`;
    let r;
    try { r = await fetch(u, { method: "GET", headers: { apikey: key, Authorization: `Bearer ${key}` } }); }
    catch { return "blind:network"; }
    if (r.status === 200) return "yes";
    let code = "";
    try { code = String((await r.json())?.code ?? ""); } catch { /* no json */ }
    if (r.status === 400 && code === "42703") return "missing";
    if (r.status === 404 && code === "PGRST205") return "table-missing";
    if ((r.status === 401 || r.status === 403) && (code === "42501" || code === "")) return "locked-yes";
    return `blind:http-${r.status}${code ? "-" + code : ""}`;
  };
  return async (table, col) => {
    const k = `${table}\u0000${col}`;
    if (cache.has(k)) return cache.get(k);
    let a = await once(table, col);
    if (a.startsWith("blind:")) a = await once(table, col);        // one retry for a hiccup
    cache.set(k, a);
    return a;
  };
}

// Runs the whole check on `list`. { missing: ["T.c"], blind: ["why"], checked: n }
export async function check(list, probe) {
  const missing = [], blind = []; let checked = 0;
  for (const [table, { control, columns }] of Object.entries(list)) {
    const pos = await probe(table, control), neg = await probe(table, NOPE);
    if (pos === "table-missing") { missing.push(`${table} (the whole table)`); continue; }
    if (!["yes", "locked-yes"].includes(pos)) { blind.push(`${table}: control column ${control} answered ${pos}`); continue; }
    if (neg !== "missing") { blind.push(`${table}: a made-up column answered ${neg}, not "missing", so this table's answers cannot be trusted`); continue; }
    for (const c of [...columns].sort()) {
      const a = await probe(table, c); checked++;
      if (a === "missing") missing.push(`${table}.${c}`);
      else if (a === "table-missing") missing.push(`${table} (the whole table)`);
      else if (a.startsWith("blind:")) blind.push(`${table}.${c}: ${a}`);
    }
  }
  return { missing: [...new Set(missing)], blind, checked };
}

function report(label, r) {
  console.log(`${label}: ${r.checked} columns checked, ${r.missing.length} missing, ${r.blind.length} blind`);
  r.missing.forEach(m => console.log(`  MISSING  ${m}`));
  r.blind.forEach(b => console.log(`  BLIND    ${b}`));
}

async function main() {
  const argv = process.argv.slice(2);
  const args = { live: argv.includes("--live"), prove: argv.includes("--prove"), list: argv.includes("--list") };
  const bi = argv.indexOf("--bundle"); if (bi >= 0) args.bundle = argv[bi + 1];
  const real = wanted();
  if (real.undeclared.length) { console.log("STOP: the code writes something this check cannot read, and tools/schema-expected.json does not list it:"); real.undeclared.forEach(u => console.log("  " + u)); process.exit(2); }
  const n = Object.values(real.list).reduce((s, t) => s + t.columns.size, 0);
  if (args.list) { for (const [t, v] of Object.entries(real.list)) console.log(`${t}: ${[...v.columns].sort().join(", ")}`); process.exit(0); }
  const cred = await credentials(args).catch(e => { console.log(`BLIND: could not read the site (${e.message})`); return null; });
  if (!cred) { console.log("BLIND: no database address / public key found in the JS (nothing was checked)"); process.exit(2); }
  const probe = makeProbe(cred);
  const r = await check(real.list, probe);
  if (r.checked === 0) r.blind.push("no column was checked at all");   // an empty list is never a pass
  report(`schema-check (${Object.keys(real.list).length} tables, ${n} columns in the code)`, r);
  let code = r.blind.length ? 2 : r.missing.length ? 1 : 0;
  if (args.prove) {
    // The instrument proving it can see: the same check on a copy of the code with one invented field in cleanArtwork.
    const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
    const fake = wanted(ROOT, withFakeArtworkField(read));
    const had = fake.list.Artworks?.columns.has(FAKE_FIELD);
    if (!had) { console.log(`PROVE: BLIND, the invented field did not reach the list (cleanArtwork not found)`); process.exit(2); }
    const f = await check(fake.list, probe);
    // caught = the invented column is named, and it is the only thing added to what the real run found
    // (so a real missing column stays exit 1, "missing", and is not turned into exit 2, "blind")
    const caught = f.missing.includes(`Artworks.${FAKE_FIELD}`) && f.missing.length === r.missing.length + 1;
    console.log(`PROVE: copy of the code with Artworks.${FAKE_FIELD} added -> ${caught ? "FAILED as it must (named Artworks." + FAKE_FIELD + ")" : "NOT CAUGHT: " + JSON.stringify(f.missing)}`);
    if (!caught) code = 2;
  }
  console.log(code === 0 ? "schema-check: PASS" : `schema-check: FAIL (exit ${code})`);
  process.exit(code);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
