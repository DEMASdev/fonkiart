// Admin -> Orders -> "Ship this piece": USPS, UPS and FedEx labels through Shippo, every price seen before one is
// bought (Andy, 2026-12-08: "also i want the site to be able to create labels automatically for UPS , USPS , Fedex ,
// and know the prices beforehand !"; 2026-12-10, Shippo). Only behind the admin sign-in (api/admin.js), and Shippo
// only through shippo.js, which the tests replace.
//  - A label is bought ONLY for a paid order (Andy, 2026-12-02: "if a customer doesn't pay we do not ship period"),
//    checked here on the server on both the prices and the buy, whatever the screen shows.
//  - The shop pays the postage and the buyer is told nothing about it (2026-12-02): nothing here touches the checkout.
//  - An original goes insured for its price and signed for; a print, neither, unless she says so (2026-12-02,
//    "use the highest standarts when shipping art"; src/lib/shipLabel.js shipDefaults).
//  - Always tracked (2026-12-08): the tracking number and carrier go onto the order's own tracking columns, the ones
//    Admin -> Orders, the collector's invoice page and the "shipped" email already use (src/lib/tracking.js). The
//    collector is emailed only when Admin marks it Shipped, through that same, existing question; never from here.
//  - One label per order, ever: the label's note is CLAIMED before Shippo is asked (systemNote.js claimNote), so a
//    second tap, a second tab or a retry is refused, and nothing is paid for twice.
// Kept in the server's private Storage, so no database change: the Ships-from address (ships-from.json), the last
// prices seen for an order (ship-quotes/<order>.json) and its label (ship-labels/<order>.json: carrier, service,
// tracking, the label's link, its cost, when it was bought).
// And what each shipment really cost the shop, for Admin -> Orders' "Shipping so far" (Andy, 2026-12-14: "that cost
// should be saved on each order ... the real shipping cost! but do not display to the client"): a label bought here
// keeps its own cost in its label note, never typed; a piece sent any other way gets the cost Aliana types, in
// ship-costs/<order>.json. Read and written only here, behind the admin sign-in; no buyer's response carries it.
import { InputError } from "./errors.js";
import { claimNote, listNotes, readNote, removeNotes, writeNote } from "./systemNote.js";
import { PAID_STATUSES } from "./artworks.js";
import { isHttpsLink } from "./adminOps.js";
import { SHIP_CARRIERS, carrierKey, insuredFor, parcelOf, shipDefaults, shipsFromOf, usCountry } from "../../src/lib/shipLabel.js";
import { PICKUP, TRACKING_NUMBER_RE } from "../../src/lib/tracking.js";
import { LABEL_COST, costOf } from "../../src/lib/shipCost.js";

export const FROM_NOTE = "ships-from.json";
const LABELS_DIR = "ship-labels";
const QUOTES_DIR = "ship-quotes";
// What a shipment sent without a label bought here cost, typed in Admin (erasePerson.js deletes it with an order it deletes).
export const COSTS_DIR = "ship-costs";
const labelFile = (id) => `${LABELS_DIR}/${id}.json`;
const quoteFile = (id) => `${QUOTES_DIR}/${id}.json`;
export const costFile = (id) => `${COSTS_DIR}/${id}.json`;
// Prices are bought within this long of being seen; after it, she asks for them again.
const QUOTE_MS = 6 * 60 * 60 * 1000;
// A buy that has not finished after this long ended without saying how (the server stopped): unsure.
const BUYING_MS = 2 * 60 * 1000;

export const NOT_CONNECTED = "Shipping is not connected yet.";
export const NEEDS_FROM = "Add your Ships-from address in Settings first.";
export const UNPAID = "Ships once payment is received. A label can be bought only for a paid order.";
export const ALREADY = "A label was already bought for this order.";
export const HAS_TRACKING = "This order already has tracking saved. To buy a label for it, remove that tracking first.";
export const STALE = "Those prices have changed. Tap See prices again.";
export const UNSURE = "Shippo didn't say whether this label was bought. Look in your Shippo account under Transactions before buying again: if the label is there, print it from Shippo and add its tracking with “Shipped with a carrier”.";

const idOf = (v) => {
  const s = String(v ?? "");
  if (!/^\d{1,18}$/.test(s) && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) throw new InputError("Which order?");
  return s;
};
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };
const cents = (n) => Math.round(n * 100) / 100;
const words = (s, max = 120) => String(s ?? "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim().slice(0, max);

async function readOrder(db, id) {
  const { data, error } = await db.from("Orders").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`Orders: ${error.message || error}`);
  if (!data) throw new InputError("That order isn't there any more.", 404);
  return data;
}
const refuseUnpaid = (order) => { if (!PAID_STATUSES.has(order.status)) throw new InputError(UNPAID, 409); };
const hasTracking = (o) => !!(o.tracking_carrier || o.tracking_number || o.tracking_url);

// The piece the order is for, by its exact title (as the shop marks a piece Sold): null when it isn't one piece.
async function artFor(db, title) {
  if (typeof title !== "string" || !title.trim()) return null;
  const { data, error } = await db.from("Artworks").select("title,category").eq("title", title).limit(2);
  if (error) { console.warn("ship: couldn't read the piece, so it ships as an original:", error.message || error); return null; }
  return Array.isArray(data) && data.length === 1 ? data[0] : null;
}

// Where it goes: the order's own shipping address, in the United States.
function toAddress(order) {
  const country = usCountry(order.ship_country || "US");
  if (!order.ship_name || !order.ship_address || !order.ship_city || !order.ship_zip) {
    throw new InputError("Add the collector's shipping address first (Ship to → Add).", 409);
  }
  if (!country) throw new InputError("Labels here are for addresses in the United States. For this one, make the label in Shippo itself and add its tracking with “Shipped with a carrier”.", 409);
  const to = { name: order.ship_name, street1: order.ship_address, city: order.ship_city, state: order.ship_state || "", zip: order.ship_zip, country };
  if (order.ship_phone) to.phone = order.ship_phone;
  return to;
}
const fromAddress = (f) => ({ name: f.name, street1: f.street, city: f.city, state: f.state, zip: f.zip, country: "US", phone: f.phone, email: f.email });

// Shippo's rates -> the three carriers only, cheapest first, with what insurance and the signature add to each.
// plain: the same parcel's rates without the signature, when the signature is on (its cost is the difference).
export function pickRates(rates, plain) {
  const before = new Map();
  for (const r of [].concat(plain ?? [])) {
    const k = carrierKey(r?.provider), a = num(r?.amount);
    if (k && a != null) before.set(`${k}|${r?.servicelevel?.token ?? r?.servicelevel?.name}`, a);
  }
  const list = [];
  for (const r of [].concat(rates ?? [])) {
    const carrier = carrierKey(r?.provider);
    const amount = num(r?.amount);
    if (!carrier || !(amount > 0) || String(r?.currency || "USD").toUpperCase() !== "USD") continue;
    if (typeof r?.object_id !== "string" || !/^[A-Za-z0-9_-]{6,64}$/.test(r.object_id)) continue;
    const insurance = num(r?.included_insurance_price);
    const without = before.get(`${carrier}|${r?.servicelevel?.token ?? r?.servicelevel?.name}`);
    list.push({
      id: r.object_id,
      carrier,
      carrierName: SHIP_CARRIERS[carrier],
      service: words(r?.servicelevel?.name, 80) || SHIP_CARRIERS[carrier],
      days: Number.isInteger(r?.estimated_days) && r.estimated_days > 0 ? r.estimated_days : null,
      amount: cents(amount),
      insurance: insurance > 0 ? cents(insurance) : null,
      signature: plain && without != null && amount >= without ? cents(amount - without) : null,
    });
  }
  list.sort((a, b) => a.amount - b.amount || (a.days ?? 99) - (b.days ?? 99));
  return list.map((r, i) => ({ ...r, cheapest: i === 0 }));
}

// The label as Admin sees it. A buy that never finished (or ended unclear) is "unsure".
export function labelView(note, now = Date.now()) {
  if (!note || typeof note !== "object" || !note.state) return null;
  if (note.state === "bought") {
    const { carrier, service, trackingNumber, labelUrl, amount, insured, signature, boughtAt } = note;
    return { state: "bought", carrier, carrierName: SHIP_CARRIERS[carrier] || "", service, trackingNumber, labelUrl: isHttpsLink(labelUrl) ? labelUrl : null, amount, insured: insured ?? null, signature: !!signature, boughtAt };
  }
  if (note.state === "buying" && now - Date.parse(note.at || 0) < BUYING_MS) return { state: "buying" };
  return { state: "unsure", text: UNSURE };
}

// ship-status: is Shippo connected, is the Ships-from address in, and this order's label, if one was bought.
export async function shipStatus(db, body = {}, { shippo }) {
  const id = idOf(body.orderId);
  const [from, label] = await Promise.all([readNote(db, FROM_NOTE), readNote(db, labelFile(id), { strict: true })]);
  return { connected: shippo.connected(), shipsFrom: !!shipsFromOf(from).from, label: labelView(label) };
}

// ships-from / ships-from-set: the shop's Ships-from address (Admin -> Settings -> Ships from).
export async function shipsFromRead(db) {
  const { from } = shipsFromOf(await readNote(db, FROM_NOTE, { strict: true }));
  return { from: from || null };
}
export async function shipsFromSet(db, body = {}) {
  const { from, problem } = shipsFromOf(body.from);
  if (problem) throw new InputError(problem);
  await writeNote(db, FROM_NOTE, from, "ships-from address");
  return { from };
}

// ship-rates: body { orderId, parcel: { length, width, height, weight }, insurance?, signature? } (a switch left out
// is the piece's default). Answers the prices, cheapest first, and keeps them for the buy.
export async function shipRates(db, body = {}, { shippo, now = Date.now() }) {
  if (!shippo.connected()) throw new InputError(NOT_CONNECTED, 503);
  const id = idOf(body.orderId);
  const order = await readOrder(db, id);
  refuseUnpaid(order);
  const { from } = shipsFromOf(await readNote(db, FROM_NOTE, { strict: true }));
  if (!from) throw new InputError(NEEDS_FROM, 409);
  const to = toAddress(order);
  const { parcel, problem } = parcelOf(body.parcel);
  if (problem) throw new InputError(problem);
  const d = shipDefaults(await artFor(db, order.item_title));
  const insured = insuredFor(order);
  const insurance = (typeof body.insurance === "boolean" ? body.insurance : d.insurance) && insured > 0;
  const signature = typeof body.signature === "boolean" ? body.signature : d.signature;

  const base = {
    address_from: fromAddress(from),
    address_to: to,
    parcels: [{ length: String(parcel.length), width: String(parcel.width), height: String(parcel.height), distance_unit: "in", weight: String(parcel.weight), mass_unit: "lb" }],
    async: false,
    metadata: `Fonkiart order ${id}`,
  };
  const cover = insurance ? { insurance: { amount: insured.toFixed(2), currency: "USD", content: d.kind === "print" ? "Art print" : "Original artwork" } } : {};
  const ask = (extra) => shippo.createShipment(Object.keys(extra).length ? { ...base, extra } : base);
  let main, plain;
  try {
    [main, plain] = await Promise.all([ask(signature ? { ...cover, signature_confirmation: "STANDARD" } : cover), signature ? ask(cover) : null]);
  } catch (e) {
    console.warn("ship-rates: Shippo:", e?.message || e);
    throw new InputError(`The prices couldn't be had just now. ${e?.message || ""}`.trim(), 502);
  }
  const rates = pickRates(main?.rates, signature ? plain?.rates ?? [] : null);
  await writeNote(db, quoteFile(id), {
    at: new Date(now).toISOString(), shipment: typeof main?.object_id === "string" ? main.object_id : null,
    insured: insurance ? insured : null, signature, parcel, rates: Object.fromEntries(rates.map((r) => [r.id, r])),
  }, "shipping prices");
  const said = rates.length ? null : words([].concat(main?.messages ?? []).map((m) => m?.text).filter(Boolean).join(" "), 300) || null;
  return { rates, kind: d.kind, insurance, signature, insuredFor: insured, said };
}

// ship-buy: body { orderId, rateId }. Buys that label, once, for a paid order with no tracking yet, and saves its
// tracking on the order. Answers { label, tracking, notice? }.
export async function shipBuy(db, body = {}, { shippo, now = Date.now() }) {
  if (!shippo.connected()) throw new InputError(NOT_CONNECTED, 503);
  const id = idOf(body.orderId);
  const rateId = String(body.rateId ?? "");
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(rateId)) throw new InputError("Which price? Tap one, then Buy label.");
  const order = await readOrder(db, id);
  refuseUnpaid(order);
  const prior = labelView(await readNote(db, labelFile(id), { strict: true }), now);
  if (prior) throw new InputError(prior.state === "unsure" ? UNSURE : ALREADY, 409);
  if (hasTracking(order)) throw new InputError(HAS_TRACKING, 409);
  const quote = await readNote(db, quoteFile(id), { strict: true });
  const rate = quote?.rates?.[rateId];
  if (!rate || !(now - Date.parse(quote.at || 0) < QUOTE_MS)) throw new InputError(STALE, 409);

  const at = new Date(now).toISOString();
  if ((await claimNote(db, labelFile(id), { state: "buying", at, rate: rateId }, "shipping label")) === "taken") throw new InputError(ALREADY, 409);
  let t;
  try {
    t = await shippo.createTransaction({ rate: rateId, label_file_type: "PDF", async: false, metadata: `Fonkiart order ${id}` });
  } catch (e) {
    console.warn("ship-buy: Shippo:", e?.message || e);
    if (e?.sure === false) {
      await writeNote(db, labelFile(id), { state: "unsure", at, rate: rateId }, "shipping label");
      throw new InputError(UNSURE, 502);
    }
    await removeNotes(db, [labelFile(id)]);
    throw new InputError(`Shippo couldn't make this label, so nothing was bought. ${e?.message || ""}`.trim(), 502);
  }
  const number = typeof t?.tracking_number === "string" ? t.tracking_number.trim() : "";
  if (t?.status !== "SUCCESS" || !isHttpsLink(t?.label_url) || !number) {
    const said = words([].concat(t?.messages ?? []).map((m) => m?.text).filter(Boolean).join(" "), 300);
    if (t?.status === "ERROR") {
      await removeNotes(db, [labelFile(id)]);
      throw new InputError(`Shippo couldn't make this label, so nothing was bought.${said ? ` ${said}` : ""}`, 502);
    }
    console.warn(`ship-buy: order ${id}: Shippo answered ${words(t?.status, 20) || "nothing clear"}`);
    await writeNote(db, labelFile(id), { state: "unsure", at, rate: rateId }, "shipping label");
    throw new InputError(UNSURE, 502);
  }

  const label = {
    state: "bought", orderId: id, carrier: rate.carrier, service: rate.service, trackingNumber: number, labelUrl: t.label_url,
    amount: rate.amount, currency: "USD", insured: quote.insured ?? null, signature: !!quote.signature,
    transaction: typeof t.object_id === "string" ? t.object_id : null, rate: rateId, boughtAt: at,
  };
  let notice = null;
  try {
    await writeNote(db, labelFile(id), label, "shipping label");
  } catch (e) {
    console.error(`ship-buy: order ${id}: the label is BOUGHT but its note couldn't be saved:`, e?.message || e);
    notice = "The label is bought, but the shop couldn't keep its details. Print it now: Shippo also keeps it under Transactions.";
  }
  // Always tracked: onto the order's own tracking columns (the shape src/lib/tracking.js and adminOps.js allow).
  let tracking = null;
  if (TRACKING_NUMBER_RE.test(number)) {
    const { error } = await db.from("Orders").update({ tracking_carrier: rate.carrier, tracking_number: number }).eq("id", id);
    if (error) {
      console.error(`ship-buy: order ${id}: the tracking couldn't be saved on the order:`, error.message || error);
      notice ||= "The label is bought, but its tracking couldn't be saved on the order. Add it with “Shipped with a carrier”.";
    } else tracking = { tracking_carrier: rate.carrier, tracking_number: number, tracking_url: null };
  } else notice ||= "The label is bought. Its tracking number has a shape the order can't keep, so add it by hand with “Shipped with a carrier”.";
  return { label: labelView(label, now), tracking, notice };
}

// ── What shipping really cost: Admin -> Orders ─────────────────────────────────────────────────────────────────────
// A label bought here: Shippo's rate amount, kept on the label when it was bought (shipBuy above). That amount is the
// whole charge: Shippo's Rate object says its included_insurance_price "is already included in the amount", and the
// signature is priced into the same rate (the rates are asked for with signature_confirmation on; pickRates shows
// the signature as the difference from the same rate without it).
const asCost = (v) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? cents(v) : null);
const MAX_ASKED = 5000;
const AT_ONCE = 8;

// ship-costs: body { ids: [order ids] }. ONE request for the whole list: the two folders are listed once each, and
// only the notes of the orders asked for that are there are read. Answers { costs: { <order id>: { amount, source:
// "label" | "hand", carrier?, service?, at } } }; an order with no cost is left out.
export async function shipCosts(db, body = {}) {
  if (!Array.isArray(body.ids) || body.ids.length > MAX_ASKED) throw new InputError("Which orders?");
  const ids = [...new Set(body.ids.map(idOf))];
  const named = (names) => new Set(names.filter((n) => n.endsWith(".json")).map((n) => n.slice(0, -5)));
  const [labels, typed] = (await Promise.all([listNotes(db, LABELS_DIR), listNotes(db, COSTS_DIR)])).map(named);
  const todo = ids.filter((id) => labels.has(id) || typed.has(id));
  const costs = {};
  for (let i = 0; i < todo.length; i += AT_ONCE) {
    await Promise.all(todo.slice(i, i + AT_ONCE).map(async (id) => {
      if (labels.has(id)) {
        const label = await readNote(db, labelFile(id), { strict: true });
        const amount = label.state === "bought" ? asCost(label.amount) : null;
        if (amount !== null) {
          costs[id] = { amount, source: "label", carrier: SHIP_CARRIERS[label.carrier] || null, service: words(label.service, 80) || null, at: label.boughtAt || null };
          return;
        }
      }
      if (typed.has(id)) {
        const note = await readNote(db, costFile(id), { strict: true });
        const amount = asCost(note.amount);
        if (amount !== null) costs[id] = { amount, source: "hand", at: note.at || null };
      }
    }));
  }
  return { costs };
}

// ship-cost-set: body { orderId, amount }. Keeps what a paid order's shipping cost, typed in "Shipping cost (USD)"; an
// empty amount takes it off. Refused for a pickup or hand delivery, and for an order whose label was bought here (its
// cost is Shippo's own). Answers { cost } (null when taken off).
export async function shipCostSet(db, body = {}, { now = Date.now() } = {}) {
  const id = idOf(body.orderId);
  const { amount, problem } = costOf(body.amount);
  if (problem) throw new InputError(problem);
  const order = await readOrder(db, id);
  if (!PAID_STATUSES.has(order.status)) throw new InputError("A shipping cost is kept for a paid order.", 409);
  if (order.tracking_carrier === PICKUP) throw new InputError("This one was picked up or delivered by hand, so it has no shipping cost.", 409);
  const label = await readNote(db, labelFile(id), { strict: true });
  if (label.state === "bought") throw new InputError(LABEL_COST, 409);
  if (amount === null) {
    await removeNotes(db, [costFile(id)]);
    return { cost: null };
  }
  const at = new Date(now).toISOString();
  await writeNote(db, costFile(id), { orderId: id, amount, currency: "USD", at }, "shipping cost");
  return { cost: { amount, source: "hand", at } };
}
