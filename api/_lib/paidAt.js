// Orders.paid_at: the day the money came in. Andy, 2026-12-03, on Admin's "Revenue (This Month)": "the day
// the money came in ! .... bird in hand not flying !". The column is added by db/2026-12-03-paid-at.sql
// (Andy runs it); Admin -> Dashboard counts revenue by it (src/lib/revenue.js).
// It is written ONCE, by the server, by the write that turns an order paid (Paid, Shipped or Delivered, from
// Pending, Confirmed or Payment processing):
//  - Stripe says a card, Klarna or bank payment is paid: storeOps.js markCardPaid (an invoice) and
//    cartCheckout.js settleCart (a Cart order) put paidAtFor() into the same write that marks it Paid;
//  - Admin -> Orders: "✓ Mark paid", the Status menus (Paid, Shipped or Delivered on an unpaid order) and
//    "+ Add Order" saved as Paid, Shipped or Delivered: queryStampingPaid() below, the admin's query door.
// It never moves after: a later status change (Paid -> Shipped -> Delivered, or back to Pending and paid
// again) keeps the first one; an order that was paid before the column existed is never given today's date
// later (it stays empty and counts on its order date, said on the Dashboard); and nothing the browser sends
// may write it (a 400).
// Until the SQL is run the column isn't there, and NOTHING changes: no write names it, every payment and
// every Admin save is recorded exactly as before, and one line in the log says it wasn't recorded.
import { InputError } from "./errors.js";
import { validateChain } from "./adminOps.js";
import { PAID_STATUSES, queryMarkingSold } from "./artworks.js";
import { lacksPaidAt, PAID_AT_SQL } from "../../src/lib/revenue.js";
import { tryTwice } from "./shopTrouble.js";

const notThere = (where) => console.warn(`paid_at (${where}): not recorded, the column isn't there yet (${PAID_AT_SQL})`);

// For a Stripe write that turns these order rows paid, the rows as read with select("*"): { paid_at: at }
// when the column is there (every row has it) and none of them has one yet, else nothing. A row that has
// one was paid before (then set back to unpaid by hand): it keeps its first date. In the rare Cart where
// only some rows have one, none is given a date now, and those without count on their order date.
export function paidAtFor(rows, at = new Date().toISOString()) {
  const list = [].concat(rows ?? []);
  if (list.length === 0 || !list.every(r => r && Object.hasOwn(r, "paid_at"))) return {};
  return list.every(r => r.paid_at == null) ? { paid_at: at } : {};
}

const FILTERS = new Set(["eq", "neq", "gt", "gte", "lt", "lte", "in", "is", "like", "ilike"]);
const CUTS = new Set(["limit", "range"]);
const WRITES = new Set(["insert", "update", "upsert"]);
const turnsPaid = (row) => !!row && typeof row === "object" && PAID_STATUSES.has(row.status);

// The admin's query (api/admin.js), as queryMarkingSold (artworks.js: the write, then SOLD), plus paid_at
// for the orders it turns paid:
//  - update (Mark paid, a Status menu): which orders it reaches, and whether each is unpaid with no date
//    yet, is read BEFORE the write; once the write is saved, exactly those get today's date (only where
//    they still have none and are paid). Paid -> Shipped dates nothing: that order didn't just get paid.
//  - insert (+ Add Order): a row saved as Paid, Shipped or Delivered gets today's date in the same write,
//    once the column is known to be there.
//  - upsert: Admin never sends one for Orders; it saves as before, with no date.
//  - a write cut short (limit, range) can't be told beforehand: no date, a line in the log.
// The date is never a reason to refuse a save: if it can't be written, the save stands, the order counts
// on its order date, the log says why, and the answer carries a `notice` in plain words that Admin -> Orders
// shows on screen (OrdersTab.jsx updateStatus): Dashboard revenue would otherwise land on the wrong day
// with nothing to say so. (No email: the admin's save path is never handed the mailer, on purpose, and
// tests/shipAddressEmail.test.js holds it to that.)
export async function queryStampingPaid(db, table, chain) {
  validateChain(table, chain);
  const [first, ...rest] = chain;
  if (table !== "Orders" || !WRITES.has(first.m)) return queryMarkingSold(db, table, chain);
  const rows = [].concat(first.a?.[0] ?? []);
  if (rows.some(r => r && typeof r === "object" && Object.hasOwn(r, "paid_at"))) {
    throw new InputError("The date an order was paid is kept by the shop itself");
  }
  const at = new Date().toISOString();

  if (first.m === "insert" && rows.some(turnsPaid)) {
    if (!(await columnThere(db, "+ Add Order"))) return queryMarkingSold(db, table, chain);
    const dated = rows.map(r => (turnsPaid(r) ? { ...r, paid_at: at } : r));
    const args = [Array.isArray(first.a[0]) ? dated : dated[0], ...first.a.slice(1)];
    return queryMarkingSold(db, table, [{ ...first, a: args }, ...rest]);
  }

  let turning = [];
  if (first.m === "update" && turnsPaid(rows[0])) {
    if (rest.some(({ m }) => CUTS.has(m))) console.warn("paid_at: an Orders write with a limit turns orders paid; no date recorded");
    else turning = await aboutToTurnPaid(db, rest);
  }
  const result = await queryMarkingSold(db, table, chain);
  const unread = turning.failed === true;
  const unsaved = !result.error && turning.length ? await stamp(db, turning, at) : null;
  if (!result.error && (unread || unsaved)) {
    return { ...result, notice: "Saved, but the day the money came in could not be saved. Until it is, Dashboard revenue counts this sale on the day the order was made, which may be the wrong month. Tell Andy, so the date can be added." };
  }
  return result;
}

// Is Orders.paid_at there? A one-row read naming it: the database refuses a column it doesn't have.
async function columnThere(db, where) {
  try {
    const { error } = await db.from("Orders").select("paid_at").limit(1);
    if (!error) return true;
    if (lacksPaidAt(error)) notThere(where);
    else console.error(`paid_at (${where}): couldn't check for the column, no date recorded:`, error.message);
  } catch (e) {
    console.error(`paid_at (${where}): couldn't check for the column, no date recorded:`, e?.message || e);
  }
  return false;
}

// The ids of the orders this update reaches that are unpaid now and have no date: the ones it turns paid.
// Read twice before it counts as unread (failed: true), which the screen is then told about.
async function aboutToTurnPaid(db, modifiers) {
  try {
    const read = () => {
      let q = db.from("Orders").select("id,status,paid_at");
      for (const { m, a = [] } of modifiers) if (FILTERS.has(m)) q = q[m](...a);
      return q;
    };
    const { data, error } = await tryTwice(read);
    if (error) {
      if (lacksPaidAt(error)) notThere("Admin");
      else console.error("paid_at (Admin): couldn't read the orders before they turn paid, no date recorded:", error.message);
      return lacksPaidAt(error) ? [] : Object.assign([], { failed: true });
    }
    const list = Array.isArray(data) ? data : [];
    // A database that answered without the column (only a stand-in does): treated as not there.
    if (!list.every(o => Object.hasOwn(o, "paid_at"))) return [];
    return list.filter(o => !PAID_STATUSES.has(o.status) && o.paid_at == null).map(o => o.id);
  } catch (e) {
    console.error("paid_at (Admin): couldn't read the orders before they turn paid, no date recorded:", e?.message || e);
    return Object.assign([], { failed: true });
  }
}

// Today's date on exactly these orders, only where they still have none and are paid now.
// Tried twice. true when the date could not be saved (the column missing is not that: notThere says so).
async function stamp(db, ids, at) {
  const { error } = await tryTwice(() => db.from("Orders").update({ paid_at: at }).in("id", ids).is("paid_at", null).in("status", [...PAID_STATUSES]));
  if (!error) return false;
  if (lacksPaidAt(error)) { notThere("Admin"); return false; }
  console.error("paid_at (Admin): the order is saved, but its payment date couldn't be:", error?.message || error);
  return true;
}
