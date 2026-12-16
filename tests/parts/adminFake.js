// A stand-in for Admin's database (src/lib/adminDb.js), for the tests that draw an Admin screen: the rows
// each table holds, what it was asked, and a table that can be told to fail. FAKE data only. The name keeps
// it out of the test run (npm test takes tests/*.test.js).
export function fakeAdminDb(tables = {}, { fail = {} } = {}) {
  const rows = structuredClone(tables);
  const did = [];
  let nextId = 9000;
  const from = (table) => {
    let op = "select", payload, opts = {}, single = false;
    const where = [];
    const q = {
      select: (_cols, o) => { if (op === "select") opts = o || {}; return q; },
      order: () => q, limit: () => q,
      insert: (v) => { op = "insert"; payload = v; return q; },
      update: (v) => { op = "update"; payload = v; return q; },
      delete: () => { op = "delete"; return q; },
      eq: (k, v) => { where.push([k, v]); return q; },
      ilike: (k, v) => { where.push([k, v]); return q; },
      single: () => { single = true; return q; },
      then: (ok, bad) => Promise.resolve().then(() => {
        did.push([op, table, payload, where]);
        const no = fail[`${table}.${op}`];
        // A word, or the database's own answer as an object (e.g. Postgres 23502 with its code).
        if (no) return { data: null, count: null, error: typeof no === "object" ? { ...no } : { message: no } };
        const list = rows[table] ||= [];
        const hits = list.filter(r => where.every(([k, v]) => r[k] === v));
        if (op === "select") {
          return { data: opts.head ? null : structuredClone(hits), count: opts.count ? hits.length : null, error: null };
        }
        if (op === "update") { for (const r of hits) Object.assign(r, payload); return { data: null, error: null }; }
        if (op === "delete") { rows[table] = list.filter(r => !hits.includes(r)); return { data: null, error: null }; }
        const added = [].concat(payload).map(r => ({ id: ++nextId, created_at: "2026-12-01T12:00:00Z", ...r }));
        list.push(...added);
        return { data: single ? structuredClone(added[0]) : structuredClone(added), error: null };
      }).then(ok, bad),
    };
    return q;
  };
  return { adminDb: { from }, rows, did, writes: () => did.filter(([op]) => op !== "select") };
}

// Orders, made up. An unfinished card checkout: a Cart card checkout still Pending, its notes ending
// " · Paying by card" (src/lib/orderRow.js unfinishedCard), started `days` ago.
const DAY = 24 * 60 * 60 * 1000;
export const ago = (days, now = Date.now()) => new Date(now - days * DAY).toISOString();
export const unfinished = (id, days, more = {}) => ({ id, status: "pending", client_email: `buyer${id}@example.com`, item_title: `Test Print ${id}`, amount: 100,
  notes: `Order Ref: FA-90${id} · Test Print ${id} · Ship to Testville · Paying by card`, created_at: ago(days), ...more });
export const order = (id, status, more = {}) => ({ id, status, client_email: `client${id}@example.com`, item_title: `Test Piece ${id}`, amount: 200, notes: "", created_at: ago(2), ...more });
