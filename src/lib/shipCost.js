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
// And what the same order would cost to send from Costa Rica (Andy, 2026-12-14: "We do want to know the cost of
// shipping from CR!! For admin to know only and each order to save separately ( $ this much if shipped from CR ) be it
// using dhl or fedex"): FedEx's own 2026 prices (src/lib/crShipRates.js), or the real quote Aliana types. Below.
import { isPaid } from "./orderStatus.js";
import { hasTrackingSaved, isPickup } from "./tracking.js";
import { CR_RATES } from "./crShipRates.js";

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

// ── From Costa Rica ────────────────────────────────────────────────────────────────────────────────────────────────
// Each order's "From Costa Rica" figure, for Admin only, beside what it cost from the US:
//   - the ESTIMATE: FedEx International Economy and International Priority from Costa Rica to the United States, by
//     FedEx's 2026 price list (crShipRates.js, each number's page written there), for the order's box. Before fuel and
//     area surcharge: neither has a figure FedEx publishes for it, so neither is guessed.
//   - a real QUOTE: what DHL or FedEx actually quoted, typed by Aliana. When there is one, it is the figure that counts;
//     the estimate stays beside it, smaller.
// KEPT (the freeze): until an order goes out, its estimate follows the current price list. It is kept with the order,
// in its own private note, never priced again, from the first of: Aliana saves a box or a quote for it, or the order
// has gone out (Shipped or Delivered, tracking saved, or a label bought here). After that only Aliana choosing another
// box prices it again, by the list in force that day. A newer price list never changes a kept figure.
// What a FedEx estimate from Costa Rica leaves out, in words (Andy's live test, 2026-12-14: "the surcharge amount is
// never stated"; the fee standard: how much, what, why, up to how much). From the price list's own page 21 and 22.
export const CR_LEAVES_OUT = `before FedEx's weekly fuel charge and an area charge of up to $${CR_RATES.area.upTo}`;
export const CR_ON_TOP = `FedEx adds a fuel charge it sets each week (its price list prints no figure) and, for some US addresses, an area charge of $${CR_RATES.area.from} to $${CR_RATES.area.upTo}`;
// Said under "From Costa Rica" so nobody reads it as this order's label: it is what the same box would cost from there.
export const CR_COMPARE = "For comparison only: what this piece would cost to send from Costa Rica. Not the price of a label here.";
export const CR_CARRIERS = { dhl: "DHL", fedex: "FedEx" };
const INCH_CM = 2.54;
const POUND_KG = 0.45359237;
const HALF_KILOS_UP_TO = 20.5;
// Up to the next step (0.5 kg, or a whole kilo); the tiny 1e-9 keeps 2.0000000001 (a float's dust) at 2.
const upTo = (x, step) => Math.ceil(x / step - 1e-9) * step;
const kilos = (n) => Math.round(n * 1000) / 1000;

// The weight FedEx bills a box at (pages 30 and 31): the greater of its real weight, up to the next weight in the
// table, and its dimensional weight (L x W x H in centimetres / 5,000), up to the next whole kilo; above 20.5 kg, whole
// kilos. parcel: inches and pounds, as the shop's boxes are. null when it isn't a box.
export function billedKg(parcel, divisor = CR_RATES.divisor) {
  const [l, w, h, lb] = ["length", "width", "height", "weight"].map((k) => Number(parcel?.[k]));
  if (![l, w, h, lb].every((n) => Number.isFinite(n) && n > 0)) return null;
  const actualKg = lb * POUND_KG;
  const dimKg = (l * INCH_CM) * (w * INCH_CM) * (h * INCH_CM) / divisor;
  let billed = Math.max(upTo(actualKg, 0.5), upTo(dimKg, 1));
  if (billed > HALF_KILOS_UP_TO) billed = upTo(billed, 1);
  return { actualKg: kilos(actualKg), dimKg: kilos(dimKg), billedKg: billed };
}

// One service's price for a billed weight: the table's own row up to 20.5 kg, then its band's rate x the whole weight.
export function crPrice(service, kg) {
  if (!(kg > 0) || !service) return null;
  if (kg <= HALF_KILOS_UP_TO) return service.upTo[Math.round(kg / 0.5) - 1] ?? null;
  const band = service.perKg.find((b) => kg >= b.from && (b.to == null || kg <= b.to));
  return band ? cents(band.usd * kg) : null;
}

// The estimate for a box: { list, effective, actualKg, dimKg, billedKg, economy, priority }, or null.
export function crEstimate(parcel, rates = CR_RATES) {
  const w = billedKg(parcel, rates.divisor);
  if (!w) return null;
  const economy = crPrice(rates.services.economy, w.billedKg), priority = crPrice(rates.services.priority, w.billedKg);
  if (economy === null || priority === null) return null;
  return { list: rates.id, effective: rates.effective, ...w, economy, priority };
}
// The price list an estimate came from, when it is the one this shop knows (for its name and link), else null.
export const crList = (id) => (id === CR_RATES.id ? CR_RATES : null);

// What she typed for a real quote: { quote: { carrier, amount } }, { quote: null } for an empty box (no quote), or
// { problem } in words.
export function crQuoteOf(carrier, typed) {
  if (!String(typed ?? "").trim()) return { quote: null };
  if (!Object.hasOwn(CR_CARRIERS, carrier)) return { problem: "Choose DHL or FedEx." };
  const { amount, problem } = costOf(typed);
  if (problem) return { problem: problem.replace("Type what this one shipment cost.", "Type what this one quote is.") };
  return { quote: { carrier, amount } };
}

// The order has gone out, so its Costa Rica figure is kept: Shipped or Delivered, its tracking saved, or a label bought
// here. Never a pickup or hand delivery (it has no shipping at all).
export const crGoneOut = (order, labelBought = false) =>
  !!order && !isPickup(order) && (!!labelBought || order.status === "shipped" || order.status === "delivered" || hasTrackingSaved(order));

// The figure that counts for an order (cr: as the server answers it): her quote when there is one, else FedEx Economy's
// estimate. { amount, from: "quote" | "estimate", carrier? } or null.
export function crFigure(cr) {
  const q = cr?.quote;
  if (q && costAmount(q) !== null && Object.hasOwn(CR_CARRIERS, q.carrier)) return { amount: q.amount, from: "quote", carrier: q.carrier };
  const e = cr?.estimate?.economy;
  return typeof e === "number" && Number.isFinite(e) && e > 0 ? { amount: e, from: "estimate" } : null;
}

// "Shipping so far"'s Costa Rica line: THE SAME orders that have a US cost there, each by the figure that counts.
// { orders, total, us (those orders' US cost), quotes (how many by a real quote), times (total / us) }.
export function crSoFar(orders, costs = {}, crs = {}) {
  let n = 0, total = 0, us = 0, quotes = 0;
  for (const o of Array.isArray(orders) ? orders : []) {
    const cost = costs?.[o?.id];
    const amount = costAmount(cost);
    if (amount === null || !shipsCounted(o, cost)) continue;
    const f = crFigure(crs?.[o.id]);
    if (!f) continue;
    n++;
    total += f.amount;
    us += amount;
    if (f.from === "quote") quotes++;
  }
  total = cents(total);
  us = cents(us);
  return { orders: n, total, us, quotes, times: n && us > 0 ? total / us : null };
}
