// Admin -> Dashboard's revenue, counted on the day the money came in. Andy, 2026-12-03, on "Revenue (This
// Month)": "the day the money came in ! .... bird in hand not flying !". It counted a sale in the month its
// ORDER was made, so an order placed Nov 30 and paid Dec 2 counted in November.
// The day the money came in is Orders.paid_at (db/2026-12-03-paid-at.sql), written once by the server at the
// moment an order turns paid, and never moved after (api/_lib/paidAt.js). A sale paid before that date was
// kept has none: it counts on its order date (created_at), the best honest date the shop has (no Stripe
// payment date is stored anywhere), and the box says how many it counted that way.
// Used by src/admin/DashboardTab.jsx (through ./orderRow.js) and by the server (api/_lib/paidAt.js).
import { isPaid } from "./orderStatus.js";

export const PAID_AT_SQL = "db/2026-12-03-paid-at.sql";

// The database saying Orders has no paid_at column yet (db/2026-12-03-paid-at.sql not run): PostgREST
// answers 42703 ("column Orders.paid_at does not exist") to a read naming it, and PGRST204 ("Could not
// find the 'paid_at' column of 'Orders' in the schema cache") to a write naming it.
export function lacksPaidAt(error) {
  if (!error) return false;
  const words = `${error.message ?? ""} ${error.details ?? ""} ${error.hint ?? ""}`;
  return /paid_at/.test(words) && (error.code === "42703" || error.code === "PGRST204" || /does not exist|could not find/i.test(words));
}

// The date a paid sale counts on: the day payment was received, else (a sale from before payment dates
// were kept) its order date.
export const saleDate = (order) => order?.paid_at || order?.created_at || null;

// The small line under "Revenue (This Month)": which date it counts by.
//  - dated false: the paid_at column isn't there yet, so every sale counts on its order date;
//  - byOrderDate: how many of this month's sales had no payment date and counted on their order date.
export function revenueNote({ dated, byOrderDate = 0 }) {
  if (!dated) return "By order date: payment dates are not yet recorded";
  if (byOrderDate > 0) return `By date of payment (order date for ${byOrderDate} earlier ${byOrderDate === 1 ? "sale" : "sales"})`;
  return "By date of payment";
}

// Revenue from orders (each { status, amount, created_at, paid_at? }), as of `now` (local time, the
// month the admin is in). Only money received counts: Paid, Shipped, Delivered (isPaid); a pending,
// confirmed or clearing order counts nowhere, whatever dates it carries. All time: every paid sale (its
// total doesn't depend on the date). This month: the paid sales whose saleDate falls in now's month.
// dated: false when the orders were read without paid_at (the column isn't there yet): every sale then
// counts on its order date, even one that somehow carries a paid_at.
export function revenueOf(orders, { now = new Date(), dated = true } = {}) {
  const paid = (orders || []).filter(o => o && isPaid(o.status));
  const dateOf = (o) => (dated ? saleDate(o) : o.created_at);
  const from = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const to = new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime();
  const month = paid.filter(o => { const t = Date.parse(dateOf(o) ?? ""); return t >= from && t < to; });
  const sum = (list) => list.reduce((total, o) => total + Number(o.amount || 0), 0);
  const byOrderDate = dated ? month.filter(o => !o.paid_at).length : month.length;
  return { allTime: sum(paid), month: sum(month), byOrderDate, note: revenueNote({ dated, byOrderDate }) };
}
