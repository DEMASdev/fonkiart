// The shop's database, Storage and mailbox as the new-art email tests use them (tests/newArtEmail.test.js,
// tests/firstLook.test.js). The name keeps it out of the test run: npm test takes tests/*.test.js.
// FAKE: every row, note and email here is made up, and nothing is sent anywhere.

// Runs fn with the console caught: what it said is in quiet.said afterwards.
export async function quiet(fn) {
  const keep = { log: console.log, warn: console.warn, error: console.error };
  const said = [];
  for (const k of Object.keys(keep)) console[k] = (...a) => said.push(a.map(String).join(" "));
  try { return await fn(); } finally { Object.assign(console, keep); quiet.said = said.join("\n"); }
}

// supabase-js as the shop uses it: rows, sign-ins, and Storage with the server's private notes. down:
// Storage refuses reads; full: it refuses writes; leadsDown: the Leads table refuses reads; readDown:
// { Table: why } that table refuses reads; usersDown: the sign-ins can't be read. A note written with upsert
// false where one is already: refused, as Storage does (one file per name), checked and kept at once.
// users: the sign-ins ({ email, last_sign_in_at, user_metadata }).
export function fakeDb(tables = {}, files = {}, users = []) {
  const log = [];
  const db = { tables, files, users, log, down: null, full: null, leadsDown: null, readDown: {}, usersDown: null };
  let nextId = 500;
  db.from = (table) => {
    let op = "select", payload = null, lim = null, single = false, range = null, sort = null;
    const tests = [];
    const b = {
      select() { return b; },
      insert(v) { op = "insert"; payload = v; return b; },
      eq(k, v) { tests.push((r) => String(r[k]) === String(v)); return b; },
      in(k, vs) { tests.push((r) => vs.map(String).includes(String(r[k]))); return b; },
      not(k, op, v) { if (op !== "is" || v !== null) throw new Error(`not(${k}, ${op}) is not in this stand-in`); tests.push((r) => r[k] != null); return b; },
      order(k) { sort = k; return b; },
      range(from, to) { range = [from, to]; return b; },
      limit(n) { lim = n; return b; },
      maybeSingle() { single = true; return b; },
      then(ok, bad) { return Promise.resolve().then(run).then(ok, bad); },
    };
    function run() {
      log.push(`${op} ${table}`);
      if (table === "Leads" && op === "select" && db.leadsDown) return { data: null, error: { message: db.leadsDown } };
      if (op === "select" && db.readDown[table]) return { data: null, error: { message: db.readDown[table] } };
      const rows = (tables[table] ||= []);
      if (op === "insert") { rows.push(...[].concat(payload).map((r) => ({ id: nextId++, ...r }))); return { data: null, error: null }; }
      let hit = rows.filter((r) => tests.every((t) => t(r)));
      if (sort) hit = [...hit].sort((x, y) => Number(x[sort]) - Number(y[sort]));
      if (range) hit = hit.slice(range[0], range[1] + 1);
      const out = hit.slice(0, lim ?? undefined).map((r) => structuredClone(r));
      return { data: single ? out[0] ?? null : out, error: null };
    }
    return b;
  };
  db.storage = {
    async createBucket() { log.push("bucket"); return { data: {}, error: null }; },
    from: () => ({
      async download(path) {
        if (db.down) return { data: null, error: { message: db.down, statusCode: "500" } };
        return files[path] == null ? { data: null, error: { message: "Object not found", statusCode: "404" } } : { data: new Blob([files[path]]), error: null };
      },
      async list(dir, { limit = 100, offset = 0 } = {}) {
        if (db.down) return { data: null, error: { message: db.down, statusCode: "500" } };
        const names = Object.keys(files).filter((f) => f.startsWith(`${dir}/`)).map((f) => ({ name: f.slice(dir.length + 1) })).sort((a, c) => (a.name < c.name ? -1 : 1));
        return { data: names.slice(offset, offset + limit), error: null };
      },
      upload(path, blob, { upsert } = {}) {
        log.push(`upload ${path}`);
        if (db.full) return Promise.resolve({ data: null, error: { message: db.full, statusCode: "500" } });
        if (!upsert && files[path] != null) return Promise.resolve({ data: null, error: { message: "The resource already exists", statusCode: "409" } });
        files[path] = "{}";
        return blob.text().then((t) => { files[path] = t; return { data: { path }, error: null }; });
      },
    }),
  };
  db.auth = { admin: {
    async listUsers({ page = 1, perPage = 50 } = {}) {
      log.push(`users ${page}`);
      if (db.usersDown) return { data: null, error: { message: db.usersDown } };
      return { data: { users: structuredClone(db.users.slice((page - 1) * perPage, page * perPage)) }, error: null };
    },
  } };
  db.writes = () => log.filter((l) => /^(insert|upload|bucket)/.test(l));
  return db;
}
export const mailbox = () => { const mail = { sent: [], fail: new Set(), send: async (m) => { if (mail.fail.has(m.to)) throw new Error(`Brevo 400: bad address ${m.to}`); mail.sent.push(m); } }; return mail; };
