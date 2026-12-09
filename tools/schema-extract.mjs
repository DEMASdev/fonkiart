// Finds every database table + column the shop's code reads or writes (src/ and api/), by reading the source.
// Used by tools/schema-check.mjs (proves them live) and tests/schemaExpected.test.js (offline, keeps
// tools/schema-expected.json in step with the code).  No network, no keys, nothing written.
//
// What it understands: every  .from("Table")  chain, with
//   - select("a,b"), and  `${CONST},x`  when CONST is a string constant in the same file;
//   - eq / neq / gt / gte / lt / lte / like / ilike / is / in / order / contains / not  (first argument = a column);
//   - insert / update / upsert with an object (or an array of objects, or items.map(i => ({...}))): its keys;
//   - insert / update / upsert with a name or a call: followed to a  const NAME = {..}  or a function's
//     returned object in the same file (cleanArtwork), or  useState(NAME)  for a form's state;
//   - a chain handed to a helper that filters it, withEmail(db.from("T")..., "column", email), and what is
//     chained after that helper;
//   - .from(name) with a variable instead of a table name: reported as table "*" (which table cannot be read).
// Anything it cannot follow is reported as "opaque" (never silently skipped): the test then fails until a human
// lists it in tools/schema-expected.json, so a new unreadable write cannot slip in.
import fs from "node:fs";
import path from "node:path";

const EXT = /\.(?:js|jsx|mjs|cjs)$/;
const SKIP_DIRS = new Set(["node_modules", "dist", ".git"]);

export function listSources(root, dirs = ["src", "api", "scripts"]) {
  const out = [];
  const walkDir = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (SKIP_DIRS.has(e.name)) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walkDir(p);
      else if (EXT.test(e.name)) out.push(path.relative(root, p).split(path.sep).join("/"));
    }
  };
  for (const d of dirs) if (fs.existsSync(path.join(root, d))) walkDir(path.join(root, d));
  return out.sort();
}

// ---- a character walker that skips comments, strings, template literals and regex literals -------------------
function skipTemplate(src, i) {
  let j = i + 1;
  while (j < src.length) {
    if (src[j] === "\\") { j += 2; continue; }
    if (src[j] === "`") return j + 1;
    if (src[j] === "$" && src[j + 1] === "{") {
      let depth = 1; j += 2;
      while (j < src.length && depth > 0) {
        if (src[j] === "`") { j = skipTemplate(src, j); continue; }
        if (src[j] === '"' || src[j] === "'") { j = skipString(src, j); continue; }
        if (src[j] === "{") depth++;
        else if (src[j] === "}") depth--;
        j++;
      }
      continue;
    }
    j++;
  }
  return j;
}
function skipString(src, i) {
  const q = src[i]; let j = i + 1;
  while (j < src.length && src[j] !== q) { if (src[j] === "\\") j++; j++; }
  return j + 1;
}
function skipRegex(src, i) {
  let j = i + 1, cls = false;
  while (j < src.length && src[j] !== "\n") {
    if (src[j] === "\\") { j += 2; continue; }
    if (src[j] === "[") cls = true; else if (src[j] === "]") cls = false;
    else if (src[j] === "/" && !cls) return j + 1;
    j++;
  }
  return -1;
}
// yields { i, ch } for each code character, { i, lit, end } for each string/template/regex
function* walk(src, from = 0, to = src.length) {
  let i = from, prev = "";
  while (i < to) {
    const c = src[i], n = src[i + 1];
    if (c === "/" && n === "/") { while (i < to && src[i] !== "\n") i++; continue; }
    if (c === "/" && n === "*") { const e = src.indexOf("*/", i + 2); i = e < 0 ? to : e + 2; continue; }
    if (c === '"' || c === "'") { const e = skipString(src, i); yield { i, lit: src.slice(i, e), end: e }; i = e; prev = "a"; continue; }
    if (c === "`") { const e = skipTemplate(src, i); yield { i, lit: src.slice(i, e), end: e }; i = e; prev = "a"; continue; }
    if (c === "/" && (prev === "" || "(,=:[!&|?{};".includes(prev))) {
      const e = skipRegex(src, i);
      if (e > 0) { yield { i, lit: src.slice(i, e), end: e }; i = e; prev = "a"; continue; }
    }
    yield { i, ch: c };
    if (!/\s/.test(c)) prev = c;
    i++;
  }
}
// index of the bracket closing the one at src[open]
function closing(src, open) {
  let depth = 0;
  for (const t of walk(src, open)) {
    if (t.ch === "(" || t.ch === "[" || t.ch === "{") depth++;
    else if (t.ch === ")" || t.ch === "]" || t.ch === "}") { depth--; if (depth === 0) return t.i; }
  }
  return -1;
}
function splitArgs(text) {
  const args = []; let depth = 0, start = 0;
  for (const t of walk(text)) {
    if (t.ch === "(" || t.ch === "[" || t.ch === "{") depth++;
    else if (t.ch === ")" || t.ch === "]" || t.ch === "}") depth--;
    else if (t.ch === "," && depth === 0) { args.push(text.slice(start, t.i)); start = t.i + 1; }
  }
  const last = text.slice(start);
  if (last.trim() || args.length) args.push(last);
  return args.map(a => a.trim());
}
const lineOf = (src, i) => src.slice(0, i).split("\n").length;

// ---- reading what an argument says --------------------------------------------------------------------------
function constants(src) {
  const map = new Map();
  for (const m of src.matchAll(/\bconst\s+([A-Za-z_$][\w$]*)\s*=\s*(["'`])((?:(?!\2)[^\\]|\\.)*)\2\s*;/g)) map.set(m[1], m[3]);
  return map;
}
function stringValue(arg, consts) {
  if (/^[A-Za-z_$][\w$]*$/.test(arg)) return consts.has(arg) ? consts.get(arg) : null;
  const m = /^(["'`])((?:(?!\1)[^\\]|\\.)*)\1$/s.exec(arg);
  if (!m) return null;
  let v = m[2], ok = true;
  if (m[1] === "`") v = v.replace(/\$\{\s*([A-Za-z_$][\w$]*)\s*\}/g, (all, name) => { if (consts.has(name)) return consts.get(name); ok = false; return all; });
  return ok ? v : null;
}

// Keys of the object literals found in `text` that are not inside another object. { keys, opaque }.
export function objectKeys(text) {
  const keys = new Set(), opaque = [];
  const stack = [];                       // "obj" | "other"
  let expectKey = false, skipTo = -1, prevSig = "";
  const topObj = () => stack.length > 0 && stack[stack.length - 1] === "obj" && !stack.slice(0, -1).includes("obj");
  for (const t of walk(text)) {
    if (t.i < skipTo) continue;
    if (expectKey && topObj()) {
      const rest = text.slice(t.i);
      let m;
      if (t.lit !== undefined && (m = /^(["'])([^"'\\]+)\1\s*:/.exec(rest))) { keys.add(m[2]); expectKey = false; skipTo = t.i + m[0].length; continue; }
      if (t.ch !== undefined && /\s/.test(t.ch)) continue;
      if ((m = /^\.\.\.\s*([A-Za-z_$][\w$.]*(?:\([^)]*\))?)/.exec(rest))) { opaque.push(`...${m[1]}`); expectKey = false; skipTo = t.i + m[0].length; continue; }
      if ((m = /^([A-Za-z_$][\w$]*)\s*(?=[:,}])/.exec(rest))) { keys.add(m[1]); expectKey = false; skipTo = t.i + m[0].length; continue; }
      if (t.ch === "[") { opaque.push("[computed key]"); expectKey = false; stack.push("other"); continue; }
      if (t.ch === "}") { /* end of object, handled below */ } else { expectKey = false; }
    }
    if (t.ch === undefined) { prevSig = "a"; continue; }
    if (t.ch === "{") {
      const isBlock = prevSig === ")" || prevSig === ">" ;
      if (isBlock || stack.includes("other") && !stack.includes("obj") && false) stack.push("other");
      else { stack.push("obj"); if (topObj()) expectKey = true; }
    } else if (t.ch === "(" || t.ch === "[") stack.push("other");
    else if (t.ch === ")" || t.ch === "]" || t.ch === "}") { stack.pop(); }
    else if (t.ch === "," && topObj()) expectKey = true;
    if (!/\s/.test(t.ch)) prevSig = t.ch;
  }
  return { keys: [...keys], opaque };
}

// the object a name stands for, or what a function returns, in the same file
function resolveName(src, expr) {
  const call = /^([A-Za-z_$][\w$]*)\s*\(/.exec(expr);
  const name = call ? call[1] : /^[A-Za-z_$][\w$]*$/.test(expr) ? expr : null;
  if (!name) return null;
  if (call) {
    const def = new RegExp(`(?:const|let)\\s+${name}\\s*=\\s*(?:async\\s*)?\\([^)]*\\)\\s*=>\\s*\\{|function\\s+${name}\\s*\\([^)]*\\)\\s*\\{`).exec(src);
    if (!def) return null;
    const bodyOpen = def.index + def[0].length - 1;
    const bodyEnd = closing(src, bodyOpen);
    const body = src.slice(bodyOpen, bodyEnd);
    const ret = /\breturn\s*\{/.exec(body);
    if (!ret) return null;
    const open = bodyOpen + ret.index + ret[0].length - 1;
    return { text: src.slice(open, closing(src, open) + 1), at: open };
  }
  let m = new RegExp(`\\b(?:const|let)\\s+${name}\\s*=\\s*\\{`).exec(src);
  if (m) { const open = m.index + m[0].length - 1; return { text: src.slice(open, closing(src, open) + 1), at: open, mutated: mutations(src, name) }; }
  // a form's state:  const [form, setForm] = useState(blank)   /   useState({ ... })
  m = new RegExp(`const\\s*\\[\\s*${name}\\s*,\\s*\\w+\\s*\\]\\s*=\\s*useState\\(\\s*(\\{|[A-Za-z_$][\\w$]*)`).exec(src);
  if (m) {
    if (m[1] === "{") { const open = m.index + m[0].length - 1; return { text: src.slice(open, closing(src, open) + 1), at: open }; }
    return resolveName(src, m[1]);
  }
  return null;
}
const mutations = (src, name) => [...src.matchAll(new RegExp(`\\b${name}\\.([A-Za-z_$][\\w$]*)\\s*=(?!=)`, "g"))].map(m => m[1]);

const FILTERS = new Set(["eq", "neq", "gt", "gte", "lt", "lte", "like", "ilike", "is", "in", "order", "contains", "not"]);
const WRITES = new Set(["insert", "update", "upsert"]);
// Helpers that take a query and filter it on a column: name -> which argument is the column.
const WRAPPERS = { withEmail: 1 };   // api/_lib/sameEmail.js withEmail(query, column, email)
const NOT_A_TABLE = /(?:^|[^\w$])(?:storage|Buffer|[A-Za-z0-9]*Array|Object|Set|Map)\s*$/;   // storage.from(bucket), Array.from(x) ...
const commentedOut = (src, i) => /\/\/|^\s*\*|\/\*/.test(src.slice(src.lastIndexOf("\n", i) + 1, i));

// reads the .method(...) calls chained from pos onto site; returns where the chain ends
function readChain(site, pos, src, consts) {
  for (;;) {
    let j = pos;
    for (;;) {   // whitespace and comments
      while (j < src.length && /\s/.test(src[j])) j++;
      if (src.startsWith("//", j)) { while (j < src.length && src[j] !== "\n") j++; continue; }
      if (src.startsWith("/*", j)) { const e = src.indexOf("*/", j + 2); j = e < 0 ? src.length : e + 2; continue; }
      break;
    }
    const cm = /^\??\.\s*([A-Za-z_$][\w$]*)\s*\(/.exec(src.slice(j, j + 80));
    if (!cm) return pos;
    const open = j + cm[0].length - 1, end = closing(src, open);
    if (end < 0) return pos;
    const method = cm[1], args = splitArgs(src.slice(open + 1, end));
    applyCall(site, method, args, src, consts, open);
    pos = end + 1;
  }
}

// usage: [{ file, line, table, columns: [..], opaque: [..] }]
export function extractFile(file, src) {
  const sites = [];
  const consts = constants(src);
  const re = /\.from\(\s*(["'`])([A-Za-z_][A-Za-z0-9_]*)\1\s*\)/g;
  for (let m; (m = re.exec(src));) {
    if (commentedOut(src, m.index) || NOT_A_TABLE.test(src.slice(Math.max(0, m.index - 40), m.index))) continue;
    const site = { file, line: lineOf(src, m.index), table: m[2], columns: new Set(), opaque: [] };
    readChain(site, m.index + m[0].length, src, consts);
    // handed to a filtering helper:  withEmail(db.from("T").select(..), "column", email).limit(..)
    const from = Math.max(0, m.index - 80);
    const w = /([A-Za-z_$][\w$]*)\(\s*[A-Za-z_$][\w$.]*\s*$/.exec(src.slice(from, m.index));
    if (w && Object.hasOwn(WRAPPERS, w[1])) {
      const open = from + w.index + w[1].length, end = closing(src, open);
      const arg = end > 0 ? splitArgs(src.slice(open + 1, end))[WRAPPERS[w[1]]] ?? "" : "";
      const v = stringValue(arg, consts);
      if (v && /^[A-Za-z_][A-Za-z0-9_]*$/.test(v)) site.columns.add(v); else site.opaque.push(`${w[1]}(${arg.slice(0, 40)})`);
      if (end > 0) readChain(site, end + 1, src, consts);
    }
    sites.push(site);
  }
  // .from(name): a table chosen at run time. Which table cannot be read here, so it is reported (table "*"), and
  // tools/schema-expected.json must declare it, with the tables and columns it can reach ("uses").
  for (const m of src.matchAll(/\.from\(\s*([A-Za-z_$][\w$]*)\s*\)/g)) {
    if (commentedOut(src, m.index) || NOT_A_TABLE.test(src.slice(Math.max(0, m.index - 40), m.index))) continue;
    sites.push({ file, line: lineOf(src, m.index), table: "*", columns: new Set(), opaque: [`from(${m[1]})`] });
  }
  return sites.map(s => ({ ...s, columns: [...s.columns].sort() }));
}

function applyCall(site, method, args, src, consts, at) {
  if (method === "select") {
    if (args.length === 0 || args[0] === "") return;
    const v = stringValue(args[0], consts);
    if (v === null) { site.opaque.push(`select(${args[0].slice(0, 40)})`); return; }
    for (const part of v.split(",").map(p => p.trim()).filter(Boolean)) {
      if (part === "*") continue;
      if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(part)) site.columns.add(part); else site.opaque.push(`select ${part}`);
    }
  } else if (FILTERS.has(method)) {
    const v = stringValue(args[0] ?? "", consts);
    if (v && /^[A-Za-z_][A-Za-z0-9_]*$/.test(v)) site.columns.add(v);
    else site.opaque.push(`${method}(${(args[0] ?? "").slice(0, 40)})`);
  } else if (method === "or" || method === "match" || method === "filter") {
    site.opaque.push(`${method}(...)`);
  } else if (WRITES.has(method)) {
    let arg = args[0] ?? "";
    const wrapped = /^\[\s*([\s\S]*?)\s*\]$/.exec(arg);       // insert([row]) = insert(row)
    if (wrapped && !/^[{]/.test(wrapped[1]) && splitArgs(wrapped[1]).length === 1) arg = wrapped[1];
    if (/[{]/.test(arg) && !/^[A-Za-z_$][\w$]*\s*\(/.test(arg)) {
      take(site, objectKeys(arg), src, at);
    } else {
      const r = resolveName(src, arg);
      if (r) { const o = objectKeys(r.text); (r.mutated || []).forEach(k => o.keys.push(k)); take(site, o, src, at); }
      else site.opaque.push(`${method}(${arg.slice(0, 40)})`);
    }
  }
}
function take(site, { keys, opaque }, src, at) {
  keys.forEach(k => site.columns.add(k));
  for (const o of opaque) {
    const name = /^\.\.\.([A-Za-z_$][\w$]*)$/.exec(o)?.[1];
    const r = name ? resolveName(src, name) : null;
    if (r) { const inner = objectKeys(r.text); inner.keys.forEach(k => site.columns.add(k)); (r.mutated || []).forEach(k => site.columns.add(k)); inner.opaque.forEach(x => site.opaque.push(x)); }
    else site.opaque.push(o);
  }
}

// Everything under root: { tables: { Table: [col..] }, sites, opaque: [{file,line,table,what}] }.
// read(rel) may be replaced (the self-test feeds it a copy of the code with one invented field).
export function extractAll(root, read = (rel) => fs.readFileSync(path.join(root, rel), "utf8"), files = listSources(root)) {
  const tables = {}, sites = [], opaque = [];
  for (const f of files) {
    for (const s of extractFile(f, read(f))) {
      sites.push(s);
      if (s.table !== "*") { (tables[s.table] ||= new Set()); s.columns.forEach(c => tables[s.table].add(c)); }
      s.opaque.forEach(what => opaque.push({ file: s.file, line: s.line, table: s.table, what }));
    }
  }
  return { tables: Object.fromEntries(Object.entries(tables).map(([t, c]) => [t, [...c].sort()])), sites, opaque };
}

// A copy of the code with one invented field added to what cleanArtwork sends (the fault of 2026-12-08, made on purpose).
export const FAKE_FIELD = "zzSchemaCheckFake";
export function withFakeArtworkField(read) {
  return (rel) => {
    const src = read(rel);
    const def = /(?:const|let)\s+cleanArtwork\s*=\s*\([^)]*\)\s*=>\s*\{/.exec(src);
    if (!def) return src;
    const ret = /\breturn\s*\{/.exec(src.slice(def.index));
    if (!ret) return src;
    const at = def.index + ret.index + ret[0].length;
    return `${src.slice(0, at)} ${FAKE_FIELD}: !!item.${FAKE_FIELD},${src.slice(at)}`;
  };
}

// ---- the writes the reader cannot follow, declared by a human in tools/schema-expected.json ------------------
// declaration: { file, table, what, why, columns?: [..], except?: [..], keysFrom?: { file, anchor }, stringsFrom?: { file, anchor } }
//   table "*" (a .from(name) chosen at run time): uses: { Table: [columns it reads or writes there] }
//   keysFrom:    the keys of the first { ... } after the anchor (a regex source) in that file;
//   stringsFrom: the string literals in the first [ ... ] after the anchor.
function afterAnchor(src, anchor, open) {
  const a = new RegExp(anchor).exec(src);
  if (!a) return null;
  const at = src.indexOf(open, a.index + a[0].length);
  return at < 0 ? null : src.slice(at, closing(src, at) + 1);
}
export function declaredColumns(decl, read) {
  const out = new Set(decl.columns || []);
  if (decl.keysFrom) {
    const t = afterAnchor(read(decl.keysFrom.file), decl.keysFrom.anchor, "{");
    if (t === null) throw new Error(`schema-expected: anchor not found for ${decl.table} (${decl.what}): ${decl.keysFrom.anchor}`);
    objectKeys(t).keys.forEach(k => out.add(k));
  }
  if (decl.stringsFrom) {
    const t = afterAnchor(read(decl.stringsFrom.file), decl.stringsFrom.anchor, "[");
    if (t === null) throw new Error(`schema-expected: anchor not found for ${decl.table} (${decl.what}): ${decl.stringsFrom.anchor}`);
    for (const m of t.matchAll(/["']([A-Za-z_][A-Za-z0-9_]*)["']/g)) out.add(m[1]);
  }
  (decl.except || []).forEach(c => out.delete(c));
  return [...out];
}

// Joins the declarations to what extractAll found. { tables, undeclared: [..], stale: [..] }
// undeclared: an opaque write nobody listed (the test fails on it); stale: a declaration that matches no write any more.
export function withDeclarations(found, declarations, read) {
  const tables = Object.fromEntries(Object.entries(found.tables).map(([t, c]) => [t, new Set(c)]));
  const used = new Set(), undeclared = [];
  for (const o of found.opaque) {
    const i = declarations.findIndex(d => d.file === o.file && d.table === o.table && d.what === o.what);
    if (i < 0) { undeclared.push(`${o.file}:${o.line} ${o.table} ${o.what}`); continue; }
    used.add(i);
    if (o.table === "*") {   // a table chosen at run time: the declaration names what it can reach
      for (const [t, cols] of Object.entries(declarations[i].uses || {})) { (tables[t] ||= new Set()); cols.forEach(c => tables[t].add(c)); }
      continue;
    }
    (tables[o.table] ||= new Set());
    declaredColumns(declarations[i], read).forEach(c => tables[o.table].add(c));
  }
  const stale = declarations.filter((_, i) => !used.has(i)).map(d => `${d.file} ${d.table} ${d.what}`);
  return { tables: Object.fromEntries(Object.entries(tables).map(([t, c]) => [t, [...c].sort()])), undeclared, stale };
}
