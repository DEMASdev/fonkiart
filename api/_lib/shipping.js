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
// And what the same order would cost to send from Costa Rica (Andy, 2026-12-14: "We do want to know the cost of shipping
// from CR!! For admin to know only and each order to save separately ( $ this much if shipped from CR ) be it using dhl
// or fedex"): FedEx's and DHL's 2026 estimates for its box (DHL's since 2026-12-15: "i want to know also using DHL from
// CR"), and the real DHL or FedEx quote Aliana types, kept per order in ship-cr/<order>.json once it is saved or the
// order goes out (the freeze: src/lib/shipCost.js). Admin only, the same.
import { InputError } from "./errors.js";
import { claimNote, keepFile, listNotes, readFile, readNote, removeNotes, signedLink, writeNote } from "./systemNote.js";
import { PRINT_SCALE, smallerLabel } from "./labelPrint.js";
import { PAID_STATUSES } from "./artworks.js";
import { isHttpsLink } from "./adminOps.js";
import { PRESETS, SHIP_CARRIERS, carrierKey, carrierNotOn, carrierOffWords, extrasKey, insuredFor, parcelOf, ratesFor, shipDefaults, shipsFromOf, usCountry } from "../../src/lib/shipLabel.js";
import { PICKUP, TRACKING_NUMBER_RE, isPickup } from "../../src/lib/tracking.js";
import { LABEL_COST, costOf, crEstimate, crGoneOut, crQuoteOf, dhlEstimate, dhlZone } from "../../src/lib/shipCost.js";

export const FROM_NOTE = "ships-from.json";
const LABELS_DIR = "ship-labels";
const QUOTES_DIR = "ship-quotes";
// What a shipment sent without a label bought here cost, typed in Admin (erasePerson.js deletes it with an order it deletes).
export const COSTS_DIR = "ship-costs";
const labelFile = (id) => `${LABELS_DIR}/${id}.json`;
const quoteFile = (id) => `${QUOTES_DIR}/${id}.json`;
export const costFile = (id) => `${COSTS_DIR}/${id}.json`;
// The shop's own copy of each label bought (Andy, 2026-12-15, after his first real label: "plz make sure you save the
// labels in the system"). Shippo's PDF, kept in the same private Storage beside its note, so a label never hangs on
// Shippo's link alone. It shows the collector's name and address, so: private bucket only, opened only through a link
// that lasts LINK_SECONDS and only Admin can ask for (ship-label-link), and deleted by Admin -> Privacy's erase
// (erasePerson.js, eraseLabelCopies below). Keeping it never blocks or undoes a bought label (keepCopy).
export const LABEL_PDFS_DIR = "ship-label-pdfs";
export const labelPdfFile = (id) => `${LABEL_PDFS_DIR}/${id}.pdf`;
// The same label made 20% smaller to print (ship-label-print, labelPrint.js): made again at each "Print label", kept
// beside the copy under the same rules (private, a two-minute link, deleted by Admin -> Privacy's erase).
export const LABEL_PRINTS_DIR = "ship-label-prints";
export const labelPrintFile = (id) => `${LABEL_PRINTS_DIR}/${id}.pdf`;
const LINK_SECONDS = 120;
// A copy that failed is tried again, at most this often, when Admin opens the order's Ship window or the Orders list.
const COPY_RETRY_MS = 10 * 60 * 1000;
// The Orders list keeps at most this many missing copies per look, so it never waits on Shippo for long.
const COPIES_AT_ONCE = 2;
// At the buy, the copy is waited for this long at most, so the answer to "Buy label" is never held up for long.
const BUY_WAIT_MS = 4000;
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
// The label's sender: her name and, beside it, the shop's (Shippo's "company", Andy 2026-12-15: "FONKIART" on every
// label). Left off only when it is the name itself, so the label never prints it twice.
const fromAddress = (f) => ({
  name: f.name,
  ...(f.company && f.company.toLowerCase() !== f.name.toLowerCase() ? { company: f.company } : {}),
  street1: f.street, city: f.city, state: f.state, zip: f.zip, country: "US", phone: f.phone, email: f.email,
});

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
    return { state: "bought", carrier, carrierName: SHIP_CARRIERS[carrier] || "", service, trackingNumber, labelUrl: isHttpsLink(labelUrl) ? labelUrl : null, amount, insured: insured ?? null, signature: !!signature, boughtAt, kept: note.copy === "kept" };
  }
  if (note.state === "buying" && now - Date.parse(note.at || 0) < BUYING_MS) return { state: "buying" };
  return { state: "unsure", text: UNSURE };
}

// ship-status: is Shippo connected, is the Ships-from address in, and this order's label, if one was bought.
export async function shipStatus(db, body = {}, { shippo, now = Date.now() }) {
  const id = idOf(body.orderId);
  const [from, note] = await Promise.all([readNote(db, FROM_NOTE), readNote(db, labelFile(id), { strict: true })]);
  // A label bought before the shop kept copies (order #23, 2026-12-15), or one whose copy failed: kept now, once.
  const label = needsCopy(note, now) ? await keepCopy(db, id, { shippo, now }) : note;
  return { connected: shippo.connected(), shipsFrom: !!shipsFromOf(from).from, label: labelView(label, now) };
}

// ── The shop's copy of a label ──────────────────────────────────────────────────────────────────────────────────────
// A bought label with Shippo's https link and no copy yet ("erased": Admin -> Privacy took it away, never fetched again).
const needsCopy = (note, now) => note?.state === "bought" && note.copy !== "kept" && note.copy !== "erased" && isHttpsLink(note.labelUrl)
  && !(now - Date.parse(note.copyTried || 0) < COPY_RETRY_MS);

// Fetches the label's PDF from Shippo and keeps it in the private bucket, then marks its note copy: "kept". Never
// throws, and never touches the order: a failure only notes when it was tried (copyTried), so it is tried again later,
// and Shippo's own link stays. Answers the label's note as it now is.
async function keepCopy(db, id, { shippo, now = Date.now(), waitMs }) {
  const at = new Date(now).toISOString();
  try {
    const note = await readNote(db, labelFile(id), { strict: true });
    if (!needsCopy(note, now)) return note;
    const pdf = await shippo.labelPdf(note.labelUrl, { waitMs });
    await keepFile(db, labelPdfFile(id), pdf, "application/pdf", "label copy");
    const fresh = await readNote(db, labelFile(id), { strict: true });
    // Erased while it came (Admin -> Privacy): it goes again at once.
    if (fresh.state !== "bought" || fresh.copy === "erased") { await removeNotes(db, [labelPdfFile(id)]); return fresh; }
    const { copyTried, ...rest } = fresh; // eslint-disable-line no-unused-vars
    const kept = { ...rest, copy: "kept", copyAt: at };
    await writeNote(db, labelFile(id), kept, "shipping label");
    return kept;
  } catch (e) {
    console.warn(`ship label copy: order ${id}: not kept this time:`, e?.message || e);
    try {
      const fresh = await readNote(db, labelFile(id), { strict: true });
      if (fresh.state !== "bought" || fresh.copy === "kept" || fresh.copy === "erased") return fresh;
      const tried = { ...fresh, copyTried: at };
      await writeNote(db, labelFile(id), tried, "shipping label");
      return tried;
    } catch { return {}; }
  }
}

// ship-label-link: body { orderId }. "Print label": a link to the shop's own copy that works for LINK_SECONDS, or
// Shippo's link when there is no copy. Answers { url, ours }. Admin only (api/admin.js); no Shippo key needed.
export async function shipLabelLink(db, body = {}) {
  const id = idOf(body.orderId);
  const note = await readNote(db, labelFile(id), { strict: true });
  if (note.state !== "bought") throw new InputError("No label was bought for this order.", 404);
  const url = note.copy === "kept" ? await signedLink(db, labelPdfFile(id), LINK_SECONDS) : null;
  if (url) return { url, ours: true };
  if (isHttpsLink(note.labelUrl)) return { url: note.labelUrl, ours: false };
  throw new InputError("This label can't be opened from here. Print it from your Shippo account, under Transactions.", 404);
}

// ship-label-print: body { orderId }. "Print label", 20% smaller (labelPrint.js): the shop's own copy, or Shippo's
// label when there is no copy, redrawn at PRINT_SCALE and kept as the label to print, then a link to it that works for
// LINK_SECONDS. Answers { url, scale }. Admin only (api/admin.js). An erased copy is never made again. Anything wrong
// throws, and Admin falls back to ship-label-link: the label at its full size beats no label.
export async function shipLabelPrint(db, body = {}, { shippo } = {}) {
  const id = idOf(body.orderId);
  const note = await readNote(db, labelFile(id), { strict: true });
  if (note.state !== "bought") throw new InputError("No label was bought for this order.", 404);
  if (note.copy === "erased") throw new InputError("This label's copy was erased (Admin -> Privacy).", 404);
  let pdf = note.copy === "kept" ? await readFile(db, labelPdfFile(id)) : null;
  if (!pdf && isHttpsLink(note.labelUrl) && typeof shippo?.labelPdf === "function") pdf = await shippo.labelPdf(note.labelUrl);
  if (!pdf) throw new InputError("This label can't be opened from here. Print it from your Shippo account, under Transactions.", 404);
  await keepFile(db, labelPrintFile(id), await smallerLabel(pdf), "application/pdf", "label to print");
  // Erased while it was made: it goes again at once.
  const fresh = await readNote(db, labelFile(id), { strict: true });
  if (fresh.state !== "bought" || fresh.copy === "erased") {
    await removeNotes(db, [labelPrintFile(id)]);
    throw new InputError("This label's copy was erased (Admin -> Privacy).", 404);
  }
  const url = await signedLink(db, labelPrintFile(id), LINK_SECONDS);
  if (!url) throw new Error("the label to print has no link");
  return { url, scale: PRINT_SCALE };
}

// Admin -> Privacy (erasePerson.js), before a sale is cleared or an order deleted: the copies of these orders' labels
// go (they show the collector's name and address), and each label's note is marked copy: "erased" first, so no copy
// is ever fetched again. The note itself (carrier, tracking, cost) stays with the sale. Throws on any failure, so the
// erase stops before the order is cleared and can be run again. Answers how many copies went (the label to print too).
export async function eraseLabelCopies(db, ids) {
  const want = [...new Set(ids.map(String))];
  if (!want.length) return 0;
  const [pdfs, prints, notes] = await Promise.all([listNotes(db, LABEL_PDFS_DIR), listNotes(db, LABEL_PRINTS_DIR), listNotes(db, LABELS_DIR)]);
  const noted = new Set(notes), copied = new Set(pdfs), printed = new Set(prints);
  for (const id of want.filter((x) => noted.has(`${x}.json`))) {
    const note = await readNote(db, labelFile(id), { strict: true });
    if (note.state === "bought" && note.copy !== "erased") await writeNote(db, labelFile(id), { ...note, copy: "erased" }, "shipping label");
  }
  const files = [...want.filter((x) => copied.has(`${x}.pdf`)).map(labelPdfFile), ...want.filter((x) => printed.has(`${x}.pdf`)).map(labelPrintFile)];
  await removeNotes(db, files);
  return files.length;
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
  const coverOf = (on) => (on ? { insurance: { amount: insured.toFixed(2), currency: "USD", content: d.kind === "print" ? "Art print" : "Original artwork" } } : {});
  const cover = coverOf(insurance);
  const ask = (extra) => shippo.createShipment(Object.keys(extra).length ? { ...base, extra } : base);
  if (body.every === true) return everyRate(db, { id, now, d, insured, insurance, signature, parcel, coverOf, ask });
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

// ship-rates with every: true (the Ship dialog, Andy 2026-12-14: "let the admin decide that and have the correct info on
// whats going to be the cost"). The same parcel asked of Shippo with and without each extra, at once: insurance (only
// when the order has a price to insure) and the signature, so up to four price lists, keyed as src/lib/shipLabel.js
// extrasKey. Every rate of every list is kept for the buy with the extras it was priced with, so the label bought is
// exactly the price shown, insurance and signature included. Answers the lists (options) and, for the switches asked,
// the same rates as without every.
async function everyRate(db, { id, now, d, insured, insurance, signature, parcel, coverOf, ask }) {
  const combos = [];
  for (const ins of insured > 0 ? [false, true] : [false]) for (const sig of [false, true]) combos.push([ins, sig]);
  let answers;
  try {
    answers = await Promise.all(combos.map(([ins, sig]) => ask(sig ? { ...coverOf(ins), signature_confirmation: "STANDARD" } : coverOf(ins))));
  } catch (e) {
    console.warn("ship-rates: Shippo:", e?.message || e);
    throw new InputError(`The prices couldn't be had just now. ${e?.message || ""}`.trim(), 502);
  }
  const options = {}, kept = {};
  combos.forEach(([ins, sig], i) => {
    const list = pickRates(answers[i]?.rates, null).map(({ signature: _cost, cheapest: _c, ...r }) => r);
    options[extrasKey(ins, sig)] = list;
    for (const r of list) kept[r.id] = { ...r, withInsurance: ins ? insured : null, withSignature: sig };
  });
  const asked = combos.findIndex(([ins, sig]) => ins === insurance && sig === signature);
  const rates = ratesFor(options, insurance, signature);
  await writeNote(db, quoteFile(id), {
    at: new Date(now).toISOString(), shipment: typeof answers[asked]?.object_id === "string" ? answers[asked].object_id : null,
    insured: insurance ? insured : null, signature, parcel, every: true, rates: kept,
  }, "shipping prices");
  const said = Object.values(options).some((l) => l.length) ? null
    : words(answers.flatMap((a) => [].concat(a?.messages ?? [])).map((m) => m?.text).filter(Boolean).join(" "), 300) || null;
  return { rates, options, kind: d.kind, insurance, signature, insuredFor: insured, said };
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
    if (carrierNotOn(e?.message)) throw new InputError(carrierOffWords(SHIP_CARRIERS[rate.carrier]), 502);
    throw new InputError(`Shippo couldn't make this label, so nothing was bought. ${e?.message || ""}`.trim(), 502);
  }
  const number = typeof t?.tracking_number === "string" ? t.tracking_number.trim() : "";
  if (t?.status !== "SUCCESS" || !isHttpsLink(t?.label_url) || !number) {
    const said = words([].concat(t?.messages ?? []).map((m) => m?.text).filter(Boolean).join(" "), 300);
    if (t?.status === "ERROR") {
      await removeNotes(db, [labelFile(id)]);
      // A carrier not switched on in Shippo yet: said plainly, with the way to switch it on, never Shippo's raw text.
      if (carrierNotOn(said)) {
        console.warn(`ship-buy: order ${id}: ${SHIP_CARRIERS[rate.carrier] || rate.carrier} is not switched on in Shippo: ${said}`);
        throw new InputError(carrierOffWords(SHIP_CARRIERS[rate.carrier]), 502);
      }
      throw new InputError(`Shippo couldn't make this label, so nothing was bought.${said ? ` ${said}` : ""}`, 502);
    }
    console.warn(`ship-buy: order ${id}: Shippo answered ${words(t?.status, 20) || "nothing clear"}`);
    await writeNote(db, labelFile(id), { state: "unsure", at, rate: rateId }, "shipping label");
    throw new InputError(UNSURE, 502);
  }

  const label = {
    state: "bought", orderId: id, carrier: rate.carrier, service: rate.service, trackingNumber: number, labelUrl: t.label_url,
    // The extras this rate was priced with (every: true keeps them per rate), else the ones the prices were asked with.
    amount: rate.amount, currency: "USD",
    insured: "withInsurance" in rate ? rate.withInsurance ?? null : quote.insured ?? null,
    signature: "withSignature" in rate ? !!rate.withSignature : !!quote.signature,
    transaction: typeof t.object_id === "string" ? t.object_id : null, rate: rateId, boughtAt: at,
    // The box it went in, for its "From Costa Rica" estimate (the same box, priced from there).
    parcel: parcelOf(quote.parcel).parcel ?? null,
  };
  let notice = null;
  let noted = false;
  try {
    await writeNote(db, labelFile(id), label, "shipping label");
    noted = true;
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
  // Last, once the label and the tracking are safe: the shop's own copy of the PDF, waited for briefly. Never throws:
  // one not kept now is kept later (ship-status, ship-costs), and Shippo's link stays meanwhile.
  let saved = label;
  if (noted) {
    const copied = await keepCopy(db, id, { shippo, now, waitMs: BUY_WAIT_MS });
    if (copied.state === "bought") saved = copied;
  }
  return { label: labelView(saved, now), tracking, notice };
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
export async function shipCosts(db, body = {}, { shippo = null, now = Date.now() } = {}) {
  if (!Array.isArray(body.ids) || body.ids.length > MAX_ASKED) throw new InputError("Which orders?");
  const ids = [...new Set(body.ids.map(idOf))];
  const named = (names) => new Set(names.filter((n) => n.endsWith(".json")).map((n) => n.slice(0, -5)));
  const [labels, typed] = (await Promise.all([listNotes(db, LABELS_DIR), listNotes(db, COSTS_DIR)])).map(named);
  const todo = ids.filter((id) => labels.has(id) || typed.has(id));
  const costs = {};
  const copyLater = [];
  for (let i = 0; i < todo.length; i += AT_ONCE) {
    await Promise.all(todo.slice(i, i + AT_ONCE).map(async (id) => {
      if (labels.has(id)) {
        const label = await readNote(db, labelFile(id), { strict: true });
        if (shippo && needsCopy(label, now)) copyLater.push(id);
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
  // A label with no copy kept yet (one bought before the shop kept copies): a few kept now, as the Orders list opens,
  // so none waits for its Ship window to be opened. Never more than COPIES_AT_ONCE a look; never a failure here.
  for (const id of copyLater.sort().slice(0, COPIES_AT_ONCE)) await keepCopy(db, id, { shippo, now });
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

// ── From Costa Rica: Admin -> Orders ───────────────────────────────────────────────────────────────────────────────
// Each order's note (ship-cr/<order>.json) holds the figures KEPT with it: { orderId, box: { key, name, length, width,
// height, weight, from: "chosen" | "label" | "piece" }, estimate (FedEx's: crEstimate, or null for an address FedEx
// prices in another zone), dhl (DHL's: dhlEstimate, named by its list id, or null for an address outside DHL's zones 2
// and 3), quote: { carrier, amount, at } | null, keptAt, keptWhen: "saved" | "shipped" }. An order with no note isn't
// kept yet: its estimates are worked out on each read, by the current price lists (the rule: src/lib/shipCost.js).
// A note kept before DHL's figure was added (no `dhl` in it) gets DHL's priced ONCE, from its kept box, and written
// beside FedEx's, which is never touched; after that it is only read. erasePerson.js deletes the note with an order it
// deletes.
export const CR_DIR = "ship-cr";
export const crFile = (id) => `${CR_DIR}/${id}.json`;
const CR_NOTE = "Costa Rica estimate";
// FedEx prices the United States in zone B (crShipRates.js); Puerto Rico and the other territories are other zones.
const OTHER_ZONE = /^(pr|vi|gu|as|mp|um|puerto rico|(us |u\.s\. )?virgin islands|guam|american samoa|northern mariana islands)$/i;
const inZoneB = (o) => !!usCountry(o?.ship_country || "US") && !OTHER_ZONE.test(String(o?.ship_state ?? "").trim());
const AT_A_TIME = 200;

const presetBox = (key, from) => {
  const p = PRESETS.find((x) => x.key === key);
  return p ? { key: p.key, name: p.name, length: p.length, width: p.width, height: p.height, weight: p.weight, from } : null;
};
// The box a label bought here went in: kept on the label since 2026-12-14, else the prices it was bought from.
async function labelBox(db, id, label) {
  if (label?.state !== "bought") return null;
  let parcel = parcelOf(label.parcel).parcel;
  if (!parcel && typeof label.rate === "string") {
    const quote = await readNote(db, quoteFile(id));
    if (quote?.rates?.[label.rate]) parcel = parcelOf(quote.parcel).parcel;
  }
  return parcel ? { key: "label", name: "The label's box", ...parcel, from: "label" } : null;
}
const isCrNote = (n) => !!n && typeof n === "object" && !!n.box && typeof n.box === "object" && typeof n.keptAt === "string";
const okQuote = (q) => !!q && typeof q === "object" && asCost(q.amount) !== null && (q.carrier === "dhl" || q.carrier === "fedex");
// The note (or the live figure) as Admin -> Orders reads it. labelBox: offered as a choice when a label was bought.
const crView = (n, label) => ({
  box: n.box,
  estimate: n.estimate && typeof n.estimate === "object" ? n.estimate : null,
  dhl: n.dhl && typeof n.dhl === "object" ? n.dhl : null,
  quote: okQuote(n.quote) ? { carrier: n.quote.carrier, amount: asCost(n.quote.amount), at: n.quote.at || null } : null,
  kept: n.keptAt ? { at: n.keptAt, when: n.keptWhen === "shipped" ? "shipped" : "saved" } : null,
  labelBox: label || null,
});
// The box an order's estimate starts from: the label's, else the usual one for its piece (shipDefaults: a print, the
// tube; anything else, Medium).
const startBox = (label, art) => label || presetBox(shipDefaults(art).preset, "piece");

async function ordersById(db, ids) {
  const out = [];
  for (let i = 0; i < ids.length; i += AT_A_TIME) {
    const { data, error } = await db.from("Orders").select("id,item_title,status,ship_country,ship_state,ship_city,tracking_carrier,tracking_number,tracking_url").in("id", ids.slice(i, i + AT_A_TIME));
    if (error) throw new Error(`Orders: ${error.message || error}`);
    out.push(...(data || []));
  }
  return out;
}
// The pieces, by exact title (as artFor): a title two pieces share is no one piece (null).
async function piecesByTitle(db, titles) {
  const pieces = new Map();
  const list = [...new Set(titles.filter((t) => typeof t === "string" && t.trim()))];
  for (let i = 0; i < list.length; i += AT_A_TIME) {
    const { data, error } = await db.from("Artworks").select("title,category").in("title", list.slice(i, i + AT_A_TIME));
    if (error) { console.warn("ship-cr: couldn't read the pieces, so each starts in the Medium box:", error.message || error); return pieces; }
    for (const a of data || []) pieces.set(a.title, pieces.has(a.title) ? null : a);
  }
  return pieces;
}

// A note kept before DHL's figure was added: DHL's priced once, from the kept box, and written beside FedEx's (the rest
// of the note exactly as it was). Read again just before writing, so a box Aliana saved a moment ago is never written
// over; if it can't be written now, it is shown, and kept on the next read.
async function keepDhl(db, id, note, order) {
  const next = { ...note, dhl: dhlEstimate(note.box, dhlZone(order)) };
  try {
    const now = await readNote(db, crFile(id), { strict: true });
    // Changed since it was read (a box or quote saved a moment ago): show what is there now, write nothing.
    if (JSON.stringify(now) !== JSON.stringify(note)) return !isCrNote(now) ? next : "dhl" in now ? now : { ...now, dhl: dhlEstimate(now.box, dhlZone(order)) };
    await writeNote(db, crFile(id), next, CR_NOTE);
  } catch (e) {
    console.warn(`ship-cr: order ${id}: its DHL figure couldn't be kept just now (it is shown, and kept on the next read):`, e?.message || e);
  }
  return next;
}

// ship-cr: body { ids: [order ids] }. ONE request for the whole list. Answers { cr: { <order id>: { box, estimate,
// quote, kept, labelBox } } }; a pickup or hand delivery (no shipping at all) is left out. An order that has gone out
// and isn't kept yet is kept now, with this list's figure (a note claimed once: two tabs at once keep one).
export async function shipCr(db, body = {}, { now = Date.now() } = {}) {
  if (!Array.isArray(body.ids) || body.ids.length > MAX_ASKED) throw new InputError("Which orders?");
  const ids = [...new Set(body.ids.map(idOf))];
  if (!ids.length) return { cr: {} };
  const named = (names) => new Set(names.filter((n) => n.endsWith(".json")).map((n) => n.slice(0, -5)));
  const [orders, [kept, labels]] = await Promise.all([
    ordersById(db, ids),
    Promise.all([listNotes(db, CR_DIR), listNotes(db, LABELS_DIR)]).then((l) => l.map(named)),
  ]);
  const shipping = orders.filter((o) => !isPickup(o));
  const pieces = await piecesByTitle(db, shipping.filter((o) => !kept.has(String(o.id))).map((o) => o.item_title));
  const at = new Date(now).toISOString();
  const cr = {};
  for (let i = 0; i < shipping.length; i += AT_ONCE) {
    await Promise.all(shipping.slice(i, i + AT_ONCE).map(async (o) => {
      const id = String(o.id);
      const label = labels.has(id) ? await readNote(db, labelFile(id), { strict: true }) : null;
      const box = await labelBox(db, id, label);
      let note = kept.has(id) ? await readNote(db, crFile(id), { strict: true }) : null;
      if (!isCrNote(note)) {
        const start = startBox(box, pieces.get(o.item_title));
        const live = { orderId: id, box: start, estimate: inZoneB(o) ? crEstimate(start) : null, dhl: dhlEstimate(start, dhlZone(o)), quote: null };
        note = null;
        if (crGoneOut(o, label?.state === "bought")) {
          const keep = { ...live, keptAt: at, keptWhen: "shipped" };
          try {
            note = (await claimNote(db, crFile(id), keep, CR_NOTE)) === "taken" ? await readNote(db, crFile(id), { strict: true }) : keep;
            if (!isCrNote(note)) note = null;
          } catch (e) {
            console.warn(`ship-cr: order ${id}: its estimate couldn't be kept just now (it is shown, and kept on the next read):`, e?.message || e);
            note = null;
          }
        }
        cr[id] = crView(note || live, box);
        return;
      }
      if (!("dhl" in note)) note = await keepDhl(db, id, note, o);
      cr[id] = crView(note, box);
    }));
  }
  return { cr };
}

// ship-cr-set: body { orderId, box?: a preset's key or "label", quote?: { carrier: "dhl" | "fedex", amount } | null }.
// Saves either or both, and keeps the order's figures: a box chosen prices both again by the current lists (she
// asked); a quote alone leaves the kept estimates exactly as they were. An empty amount (or quote: null) takes the quote off.
// Refused for a pickup or hand delivery. Answers { cr }.
export async function shipCrSet(db, body = {}, { now = Date.now() } = {}) {
  const id = idOf(body.orderId);
  const wantsBox = body.box !== undefined && body.box !== null, wantsQuote = body.quote !== undefined;
  if (!wantsBox && !wantsQuote) throw new InputError("Choose a box or type a quote.");
  let quote = null;
  if (wantsQuote && body.quote !== null) {
    const q = typeof body.quote === "object" ? crQuoteOf(body.quote.carrier, body.quote.amount) : { problem: "Type the quote in dollars, like 98.00." };
    if (q.problem) throw new InputError(q.problem);
    quote = q.quote;
  }
  if (wantsBox && body.box !== "label" && !presetBox(body.box)) throw new InputError("Which box?");
  const order = await readOrder(db, id);
  if (isPickup(order)) throw new InputError("This one was picked up or delivered by hand, so it has no shipping to price.", 409);
  const label = await readNote(db, labelFile(id), { strict: true });
  const fromLabel = await labelBox(db, id, label);
  const had = await readNote(db, crFile(id), { strict: true });
  const was = isCrNote(had) ? had : null;
  const at = new Date(now).toISOString();
  let box = was?.box, estimate = was ? was.estimate ?? null : null, keptAt = was?.keptAt, keptWhen = was?.keptWhen;
  // DHL's figure: as kept; a note kept before DHL's was added gets it priced once, below, from its kept box.
  let dhl = was && "dhl" in was ? was.dhl : undefined;
  if (wantsBox) {
    box = body.box === "label" ? fromLabel : presetBox(body.box, "chosen");
    if (!box) throw new InputError("This order has no label bought here, so it has no label box to choose.", 409);
  }
  if (wantsBox || !was) {
    box ||= startBox(fromLabel, await artFor(db, order.item_title));
    estimate = inZoneB(order) ? crEstimate(box) : null;
    dhl = undefined;
    keptAt = at;
    keptWhen = "saved";
  }
  if (dhl === undefined) dhl = dhlEstimate(box, dhlZone(order));
  const next = {
    orderId: id, box, estimate, dhl,
    quote: wantsQuote ? (quote ? { ...quote, at } : null) : (okQuote(was?.quote) ? was.quote : null),
    keptAt, keptWhen,
  };
  await writeNote(db, crFile(id), next, CR_NOTE);
  return { cr: crView(next, fromLabel) };
}
