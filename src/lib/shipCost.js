// What shipping really costs the shop, order by order, and "Shipping so far" (Andy, 2026-12-14: "for now we pay
// shipping, we WANT to know the cost of shipping before we ship ... first free for the client ... but admin see's it
// to know how much is going to cost, then after a few orders we'll decide to either do flat cost or put shipping cost
// or free shipping", and "that cost should be saved on each order ... the real shipping cost! but do not display to
// the client"). The rules, shared by Admin -> Orders (src/admin/ShipCost.jsx) and the server (api/_lib/shipping.js).
// ADMIN ONLY: no buyer's page, email or feed imports this file (tests/shipCost.test.js).
//
// Two ways a cost is known:
//   - "label": a label bought in Admin (Orders -> Ship this piece). Its cost is Shippo's rate amount, the whole price
//     the shop pays for it: Shippo puts the insurance and the signature asked for INSIDE that amount. Never typed.
//   - "hand": a piece sent any other way; Aliana types what it cost, and may correct it.
import { isPaid } from "./orderStatus.js";
import { hasTrackingSaved, isPickup } from "./tracking.js";

export const MAX_SHIP_COST = 5000;
export const LABEL_COST = "This order's label was bought here, so its cost is Shippo's own charge and can't be changed by hand.";

const cents = (n) => Math.round(n * 100) / 100;

// What she typed in "Shipping cost (USD)": { amount } in dollars and cents, { amount: null } for an empty box (no cost
// kept), or { problem } in words. "$24.10", "24.1", "1,024" and "0" are fine; three decimals, words or a minus are not.
export function costOf(typed) {
  // "$ 1,024.00", "USD 7", "24.10 usd": the dollar sign and the letters only around the number, commas only
  // between its digits ("12$5" and "1,,0" are not prices).
  const s = String(typed ?? "").replace(/\s/g, "").replace(/^(usd)?\$?|(usd)?$/gi, "").replace(/(\d),(?=\d{3}(\D|$))/g, "$1");
  if (!String(typed ?? "").trim()) return { amount: null };
  if (!/^(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(s)) return { problem: "Type the cost in dollars, like 24.10." };
  const amount = cents(Number(s));
  if (!(amount <= MAX_SHIP_COST)) return { problem: "That is more than $5,000. Type what this one shipment cost." };
  return { amount };
}

// A cost as the server answers it ({ amount, source, ... }), or null when it isn't one.
export const costAmount = (cost) => (cost && typeof cost.amount === "number" && Number.isFinite(cost.amount) && cost.amount >= 0 ? cost.amount : null);

// The order went out to a collector by a carrier, so it has (or should have) a shipping cost: a label bought here
// always; otherwise a paid order that is Shipped or Delivered, has its tracking saved, or already has a cost typed.
// A pickup or hand delivery has none.
export function shipsCounted(order, cost) {
  if (!order) return false;
  if (cost?.source === "label") return true;
  if (isPickup(order) || !isPaid(order.status)) return false;
  return order.status === "shipped" || order.status === "delivered" || hasTrackingSaved(order) || costAmount(cost) !== null;
}

// "Shipping so far", over the orders shown: how many went out, how many of them have a cost, what they cost in all and
// on average, and that as a share of the same orders' sales (only the orders with a cost, so the share is true).
export function shippingSoFar(orders, costs = {}) {
  let shipped = 0, counted = 0, total = 0, sales = 0;
  for (const o of Array.isArray(orders) ? orders : []) {
    const cost = costs?.[o?.id];
    if (!shipsCounted(o, cost)) continue;
    shipped++;
    const amount = costAmount(cost);
    if (amount === null) continue;
    counted++;
    total += amount;
    sales += Number(o.amount) > 0 ? Number(o.amount) : 0;
  }
  total = cents(total);
  sales = cents(sales);
  return {
    shipped, counted, missing: shipped - counted, total,
    average: counted ? cents(total / counted) : null,
    sales, share: counted && sales > 0 ? total / sales : null,
  };
}
