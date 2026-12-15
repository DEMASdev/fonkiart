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
// using dhl or fedex"): FedEx's and DHL's own 2026 prices (src/lib/crShipRates.js), or the real quote Aliana types.
// Below.
import { isPaid } from "./orderStatus.js";
import { hasTrackingSaved, isPickup } from "./tracking.js";
import { CR_RATES, DHL_CR_RATES } from "./crShipRates.js";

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
// Each order's "From Costa Rica" figures, for Admin only, beside what it cost from the US. For knowing only (Andy,
// 2026-12-15: "that's just to know so we know how much would have cost"): never a price, a choice or a nudge.
//   - the ESTIMATES, one per carrier, for the order's box: FedEx International Economy (and Priority, faster) by FedEx's
//     2026 price list, and DHL Express Worldwide by DHL's 2026 price list (crShipRates.js, each number's page written
//     there). Before fuel and area charges: neither carrier publishes what they will be for an address, so neither is
//     guessed; the screen says what they are and, where the list prints one, up to how much.
//   - a real QUOTE: what DHL or FedEx actually quoted, typed by Aliana. It is that carrier's figure that counts; its
//     estimate stays in its "?".
// KEPT (the freeze): until an order goes out, its estimate follows the current price list. It is kept with the order,
// in its own private note, never priced again, from the first of: Aliana saves a box or a quote for it, or the order
// has gone out (Shipped or Delivered, tracking saved, or a label bought here). After that only Aliana choosing another
// box prices it again, by the list in force that day. A newer price list never changes a kept figure. DHL's figure is
// kept the same way, beside FedEx's; an order kept before DHL's was added gets it priced ONCE, from its kept box.
// What a FedEx estimate from Costa Rica leaves out, in words (Andy's live test, 2026-12-14: "the surcharge amount is
// never stated"; the fee standard: how much, what, why, up to how much). From the price list's own page 21 and 22.
export const CR_LEAVES_OUT = `before FedEx's weekly fuel charge and an area charge of up to $${CR_RATES.area.upTo}`;
export const CR_ON_TOP = `FedEx adds a fuel charge it sets each week (its price list prints no figure) and, for some US addresses, an area charge of $${CR_RATES.area.from} to $${CR_RATES.area.upTo}`;
// Said under "From Costa Rica" so nobody reads it as this order's label: it is what the same box would cost from there.
export const CR_COMPARE = "For comparison only: what this piece would cost to send from Costa Rica. Not the price of a label here.";
// DHL's, the same way (its list, pages 11 and 21): the fuel charge is set each MONTH and has no printed figure; the
// remote-area charge is $0.70 a kilo, at least $39, and which US addresses are remote the list does not say.
export const DHL_LEAVES_OUT = `before DHL's monthly fuel charge and, for a remote address, an area charge of at least $${DHL_CR_RATES.area.min}`;
// The area charges' figures, for the screen's words: FedEx $4 to $45 (its page 21); DHL at least $39 (its page 21).
export const CR_AREA = { fedex: { from: CR_RATES.area.from, upTo: CR_RATES.area.upTo }, dhl: { min: DHL_CR_RATES.area.min, perKg: DHL_CR_RATES.area.perKg } };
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
export const crList = (id) => (id === CR_RATES.id ? CR_RATES : id === DHL_CR_RATES.id ? DHL_CR_RATES : null);

// ── DHL from Costa Rica ──
// The DHL zone of an order's address (DHL's list, page 23): 2 for Miami, 3 for the rest of the United States and
// Puerto Rico; null for anywhere else (the other US territories are DHL's zone 7, not taken here; another country).
// "Miami" is the city as typed on the order, in Florida: the guide names the city and nothing more, so a neighbour
// (Miami Beach, Coral Gables) is priced as zone 3, the higher one.
const DHL_ZONE_7 = /^(vi|gu|as|mp|um|(us |u\.s\. )?virgin islands|guam|american samoa|northern mariana islands|united states minor outlying islands)$/i;
const words = (t) => String(t ?? "").trim().toLowerCase().replace(/\./g, "").replace(/\s+/g, " ");
export function dhlZone(order) {
  const country = words(order?.ship_country || "US");
  if (!/^(us|usa|united states|united states of america|estados unidos)$/.test(country)) return null;
  const state = words(order?.ship_state);
  if (DHL_ZONE_7.test(state)) return null;
  return words(order?.ship_city) === "miami" && (state === "fl" || state === "florida") ? 2 : 3;
}
export const DHL_ZONE_WORDS = { 2: "Miami", 3: "the US outside Miami" };

// The weight DHL bills a box at (pages 15 and 26): the greater of its real weight and its volumetric weight (L x W x H
// in centimetres / 5,000), to the NEAREST half kilo up to 30 kg (at least 0.5 kg), then to the nearest kilo, as the
// page says ("al 0.5kg más cercano ... y después al kilogramo más cercano"). parcel: inches and pounds. null if no box.
export function dhlBilledKg(parcel, divisor = DHL_CR_RATES.divisor) {
  const [l, w, h, lb] = ["length", "width", "height", "weight"].map((k) => Number(parcel?.[k]));
  if (![l, w, h, lb].every((n) => Number.isFinite(n) && n > 0)) return null;
  const actualKg = lb * POUND_KG;
  const dimKg = (l * INCH_CM) * (w * INCH_CM) * (h * INCH_CM) / divisor;
  const raw = Math.max(actualKg, dimKg);
  // The tiny 1e-9: a float's dust never tips a weight to the step below (2.25 kg stays a tie, which goes up).
  const billed = raw <= 30 ? Math.max(0.5, Math.round(raw * 2 + 1e-9) / 2) : Math.round(raw + 1e-9);
  return { actualKg: kilos(actualKg), dimKg: kilos(dimKg), billedKg: billed };
}

// Express Worldwide's price for a billed weight in a zone (pages 25 and 26): the table's own row, else the printed row
// below it plus its rate for each extra half kilo (10.5 to 30 kg) or kilo (above 30 kg). Up to 3,000 kg, then null.
export function dhlPrice(zone, kg, rates = DHL_CR_RATES) {
  const z = rates.zones?.[zone];
  if (!z || !(kg > 0) || kg > 3000) return null;
  const rate = (list) => list.find((b) => kg >= b.from && kg <= b.to)?.usd ?? null;
  if (kg <= 10) return z.upTo[Math.round(kg * 2) - 1] ?? null;
  if (kg <= 30) {
    const whole = Math.floor(kg), row = whole === 10 ? z.upTo[19] : z.kilos[whole - 11];
    return kg === whole ? row : cents(row + rate(z.half));
  }
  if (kg <= 70) {
    const at = Math.floor(kg / 10) * 10, row = at === 30 ? z.kilos[19] : z.tens[at / 10 - 4];
    return cents(row + rate(z.perKg) * (kg - at));
  }
  const at70 = z.tens[3], to300 = z.perKg[1].usd;
  return kg <= 300 ? cents(at70 + to300 * (kg - 70)) : cents(at70 + to300 * 230 + z.perKg[2].usd * (kg - 300));
}

// The charges DHL adds for the box itself (page 21, defined on page 11), each with its figure: over 70 kg real or
// volumetric; else a side over 100 cm or a second side over 80 cm; else 25 to 70 kg real. At most one: the guide says
// the size and handling charges never apply to a piece already charged for its weight (or its size).
export function dhlBoxCharges(parcel, w, rates = DHL_CR_RATES) {
  const sides = ["length", "width", "height"].map((k) => Number(parcel?.[k]) * INCH_CM).sort((a, b) => b - a);
  if (w.actualKg > rates.overweight.overKg || w.dimKg > rates.overweight.overKg) return [{ what: "overweight", usd: rates.overweight.usd }];
  if (sides[0] > rates.oversize.longestCm || sides[1] > rates.oversize.secondCm) return [{ what: "oversize", usd: rates.oversize.usd }];
  if (w.actualKg >= rates.handling.fromKg && w.actualKg <= rates.handling.toKg) return [{ what: "handling", usd: rates.handling.usd }];
  return [];
}

// DHL's estimate for a box to a zone: { list, zone, actualKg, dimKg, billedKg, worldwide (the table's price), extras
// (the box's own charges), total }, or null (not a box, or no zone).
export function dhlEstimate(parcel, zone, rates = DHL_CR_RATES) {
  const w = dhlBilledKg(parcel, rates.divisor);
  if (!w || !rates.zones?.[zone]) return null;
  const worldwide = dhlPrice(zone, w.billedKg, rates);
  if (worldwide === null) return null;
  const extras = dhlBoxCharges(parcel, w, rates);
  return { list: rates.id, zone: Number(zone), ...w, worldwide, extras, total: cents(worldwide + extras.reduce((t, x) => t + x.usd, 0)) };
}
// The remote-area charge DHL would add for this weight, if the address is a remote one (page 21): $0.70 a kilo, at
// least $39.
export const dhlAreaCharge = (kg, rates = DHL_CR_RATES) => cents(Math.max(rates.area.min, rates.area.perKg * (Number(kg) || 0)));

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

// The figure that counts for one carrier on an order (cr: as the server answers it): her quote when it is that
// carrier's, else that carrier's estimate (FedEx: International Economy; DHL: Express Worldwide, with any charge its box
// triggers). { amount, from: "quote" | "estimate" } or null.
const usd = (n) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? n : null);
export function crFigure(cr, carrier) {
  if (!Object.hasOwn(CR_CARRIERS, carrier)) return null;
  const q = cr?.quote;
  if (q && q.carrier === carrier && costAmount(q) !== null) return { amount: q.amount, from: "quote" };
  const e = usd(carrier === "dhl" ? cr?.dhl?.total : cr?.estimate?.economy);
  return e === null ? null : { amount: e, from: "estimate" };
}
// The lower of the two carriers' figures, marked quietly on the screen: "fedex", "dhl", or null (only one, or equal).
export function crLower(cr) {
  const f = crFigure(cr, "fedex")?.amount, d = crFigure(cr, "dhl")?.amount;
  return f == null || d == null || f === d ? null : f < d ? "fedex" : "dhl";
}

// "Shipping so far", for comparison: THE SAME orders, those with a US cost there and a figure from BOTH carriers, three
// ways: what the US cost, and what FedEx and DHL from Costa Rica would have, each by the figure that counts.
// { orders, us: { total, average }, fedex: { total, average, times, quotes }, dhl: { ... } }; times: total / US total.
export function crSoFar(orders, costs = {}, crs = {}) {
  let n = 0, us = 0;
  const by = { fedex: { total: 0, quotes: 0 }, dhl: { total: 0, quotes: 0 } };
  for (const o of Array.isArray(orders) ? orders : []) {
    const cost = costs?.[o?.id];
    const amount = costAmount(cost);
    if (amount === null || !shipsCounted(o, cost)) continue;
    const f = { fedex: crFigure(crs?.[o.id], "fedex"), dhl: crFigure(crs?.[o.id], "dhl") };
    if (!f.fedex || !f.dhl) continue;
    n++;
    us += amount;
    for (const k of ["fedex", "dhl"]) { by[k].total += f[k].amount; if (f[k].from === "quote") by[k].quotes++; }
  }
  us = cents(us);
  const avg = (t) => (n ? cents(t / n) : null);
  const carrier = (k) => { const total = cents(by[k].total); return { total, average: avg(total), times: n && us > 0 ? total / us : null, quotes: by[k].quotes }; };
  return { orders: n, us: { total: us, average: avg(us) }, fedex: carrier("fedex"), dhl: carrier("dhl") };
}
