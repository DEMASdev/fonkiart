import crypto from "crypto";
import { InputError } from "./errors.js";
import { intakeNotesOf } from "./telegram.js";
import { ADMIN_EMAIL, isMissingTable } from "./adminSecret.js";
import { findAuthUser } from "./customerReset.js";
import { lowerEmail, onlyTheirs, withEmail } from "./sameEmail.js";
import { listNotes, readNote, removeNotes, writeNote } from "./systemNote.js";
// Admin's own reader of the "said no" list (Leads uses it too): who on a list asked for no more coupons.
import { unsubscribedLeads } from "./leadsCoupon.js";
import { EMAIL_ONLY_KINDS, emailOnlyFile } from "./emailOnly.js";
import { joinedFile } from "./newArtEmail.js";
import { DRAW_FILE as LOOK_DRAW, forgetWinner, lookVoteNotesOf } from "./lookVote.js";
import { invoiceNumber } from "./invoiceNumber.js";
import { PAID_STATUSES } from "./artworks.js";
// Where a typed shipping cost, and the "From Costa Rica" figure, are kept for an order (Admin -> Orders): they go with an
// order the erase deletes.
import { COSTS_DIR, CR_DIR, costFile, crFile, eraseLabelCopies } from "./shipping.js";
// The same rules as Admin -> Orders, imported, never copied.
import { cartRef, unfinishedCard } from "../../src/lib/orderRow.js";
import { SHOP_EMAIL } from "../../src/lib/shopEmail.js";

// Admin -> Privacy: "Find a person", then erase them (Andy, 2026-12-02: "build it yes ... but dig
// deeper first"). The Privacy page promises: "Write to us with the email you gave us. We'll show you
// what we keep about you, fix it or erase it. We may have to keep the record of a sale for our taxes."
// This is the shop's half of that promise: type an email, see everything the shop keeps for it, place
// by place, then erase it in one go. Admin-only (api/admin.js, behind the admin login).
//
// What happens to each place (personFind lists it, personErase does it):
//  - Orders PAID and SENT (Shipped, Delivered): KEPT, as the record of a sale (US tax law: IRS 3+
//    years, Florida sales tax 3 years), but with no name, email, phone, street or city: the piece, the
//    amount, the date, how it was paid, the state / ZIP / country it went to (Florida's sales tax goes
//    by where it was delivered) and the tracking (proof it left Florida) stay. The notes keep only the
//    order number, the coupon and how it was paid. The invoice link they were emailed stops opening
//    (a new one is made; the invoice NUMBER is the order's date, so it never changes).
//  - Orders never paid (Pending, Confirmed, a card checkout never finished): DELETED, no sale.
//  - A conversation or message to the shop (Requests, and their RequestMessages): DELETED.
//  - Their coupon, saved cart and collectors ask (Leads), their client card (Clients), a password
//    reset link (customer_resets) and their sign-in (Supabase Auth): DELETED.
//  - The shop's own notes that name them (when a coupon went to them, the daily email naming their
//    cart, when Track My Order or the welcome code was last emailed to them): their part DELETED.
//  - "Said no to coupons" (unsubscribe.js): KEPT, on purpose and for good: it is what stops the shop
//    emailing them a coupon again, and it holds a fingerprint of the email, never the email itself.
// It refuses, and changes NOTHING, while an order is still under way: Paid but not sent yet (the
// address is needed to send it), a bank payment still clearing, a piece held for one, or a card
// checkout less than a day old (its Stripe page can still be paid for a day). Finish or refund first.
// personErase does only what personFind showed: the browser sends back the "plan" it was shown, and
// if anything changed since (a new order came in), nothing is done and Admin is asked to look again.
// Every step is done as "find, then act on exactly those rows", so running it again is always safe:
// what was done is not found again, what failed is found and done. A step that fails is said, by name;
// it never says "erased" unless every step was done.
// Found by email only: what someone sent from another email is not found (Admin is told so).

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const READ_MAX = 1000;

// Every table the shop's code reads or writes, and what it holds about a person. tests/erasePerson.test.js
// checks this list against every .from("...") in api/ and src/: a new table must be added here first.
export const TABLES = {
  Orders: "kept as a sale (paid and sent), else deleted",
  RequestMessages: "deleted (with their request)",
  Requests: "deleted",
  Leads: "deleted",
  Clients: "deleted",
  customer_resets: "deleted",
  Artworks: "holds nobody: the art",
  Settings: "holds nobody: the shop's own details",
  admin_auth: "holds nobody: the admin's own password",
};

// The shop's private notes (systemNote.js, bucket "system") and what each holds about a person. The
// test checks this against every note named in api/.
export const NOTES = {
  "coupons-sent.json": "a coupon sent: its key (a checkout's FA- number, or the cart's EMAIL) and to whom (EMAIL)",
  "reminders.json": "the daily email: who it named, a cart by its EMAIL (cart:<email>)",
  "unsub/": "said no to coupons: a fingerprint of the email, KEPT for good",
  "keycare/auth-email.json": "holds nobody: when the shop's own test email went",
  ...Object.fromEntries(EMAIL_ONLY_KINDS.map(k => [`${k}/`, "when that email last went to them: a fingerprint of the email, deleted"])),
  "newart-joined/": "joined the new-art email by a door their Leads row doesn't show, and the kind of art a first look was asked on: their EMAIL, deleted",
  "newart-sent/": "holds nobody: each piece the collectors were told about, when, how many and the groups picked",
  "collection-covers.json": "holds nobody: the cover photo chosen for each collection",
  "collection-pins.json": "holds nobody: the collections pinned to the top of the shop, in their order",
  "seasons.json": "holds nobody: the seasons switched on or off for the shop",
  "pay-ways.json": "holds nobody: the shop's own ways to pay (Zelle, Venmo, Cash App, PayPal) switched off at checkout, and the shop's own PayPal the collectors send to",
  "ships-from.json": "holds nobody: the shop's own Ships-from address for its shipping labels",
  "ship-quotes/": "holds no email or name: the last label prices seen for an order, by the order's number (shipping.js)",
  "ship-labels/": "holds no email or name: the label bought for an order, by the order's number: carrier, tracking number, cost and Shippo's link to the label (the label itself, kept at Shippo, shows the address it went to); kept with the sale, marked so the shop's copy (ship-label-pdfs/) is never fetched again (shipping.js)",
  "ship-label-pdfs/": "the shop's own copy of a shipping label bought here, a PDF by the order's number: it shows their NAME and ADDRESS; DELETED by the erase, with a kept sale and a deleted order alike (shipping.js eraseLabelCopies)",
  "ship-label-prints/": "the same label made 20% smaller to print (shipping.js shipLabelPrint): it shows their NAME and ADDRESS; DELETED by the erase with the copy (eraseLabelCopies)",
  "ship-track.json": "holds no email or name: when the carrier scans were last looked at, and the labels (carrier and tracking number) Shippo's webhook named in the last day (shipTrack.js)",
  "ship-costs/": "holds no email or name: what shipping an order cost the shop, typed in Admin when it went without a label bought here, by the order's number (shipping.js); kept with the sale, deleted with an order the erase deletes",
  "ship-cr/": "holds no email or name: what an order would cost to send from Costa Rica (its box, FedEx's and DHL's estimates, a DHL or FedEx quote typed in Admin), by the order's number (shipping.js); kept with the sale, deleted with an order the erase deletes",
  "look-vote/": "their Giveaway entry and vote for the shop's look (lookVote.js): their EMAIL, deleted",
  "look-vote-by/": "their confirmed vote, one marker per look: a fingerprint of the email, deleted",
  "look-vote-draw.json": "the Giveaway's draw: the winner's EMAIL, taken out (that the draw happened stays)",
  "look-vote-result.json": "holds nobody: when the Giveaway's result went, the winning look and how many it went to (lookVoteResult.js)",
  "order-arts/": "holds no email or name: which artwork (its id and title) each row of a Cart order is, by the order's number (artworks.js); kept with the sale",
  "holds/": "a piece held for one collector while they pay (pieceHold.js): a fingerprint of their email made with the piece's id, never the email; it lets go by itself within 48 hours",
  "telegram.json": "holds no collector: the shop's own Telegram bot, the Admin chats paired to it (Andy's and Aliana's first names) and a fingerprint of the pairing code (telegram.js)",
  "intake/": "a collector's details sent to the shop's Telegram bot, waiting in Admin to be checked (telegram.js): their NAME, EMAIL, PHONE and ADDRESS as typed, or a PICTURE of them; deleted when Admin saves or discards it, and DELETED by the erase, picture and all",
};
const COUPONS_NOTE = "coupons-sent.json";
const REMINDERS_NOTE = "reminders.json";

// The email Admin typed: lower case, one real address, never the shop's own.
export function personEmail(value) {
  const email = lowerEmail(value);
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) throw new InputError("Type the person's email address.");
  if (email === ADMIN_EMAIL || email === SHOP_EMAIL) throw new InputError("That is the shop's own email, not a person's.");
  return email;
}

const day = (iso) => (Date.parse(iso || "") ? new Date(iso).toISOString().slice(0, 10) : "no date");
const money = (n) => (Number.isFinite(Number(n)) ? `$${Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 })}` : "no amount");
const short = (s, n = 90) => { const t = String(s ?? "").replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const STATUS = { pending: "Pending", confirmed: "Confirmed", paid: "Paid", processing: "Bank payment clearing", shipped: "Shipped", delivered: "Delivered" };
const statusOf = (o) => o.status || "pending";
export const orderNumber = (o) => (o.invoice_token ? invoiceNumber(o) : cartRef(o) || `#${o.id}`);

// What an order is: "keep" (a sale: paid and sent), "delete" (no money ever came), or a reason it
// can't be erased yet (a "wait").
export function orderFate(o, now = new Date()) {
  const status = statusOf(o);
  if (PAID_STATUSES.has(status) && status !== "paid") return { keep: true }; // Shipped, Delivered
  if (status === "paid") return { wait: "Paid but not sent yet: send it (or refund it) first, then erase." };
  if (status === "processing") return { wait: "Its bank payment is still clearing: wait until it is paid or fails." };
  // A status the shop doesn't know: never deleted on a guess (money may have come).
  if (status !== "pending" && status !== "confirmed") return { wait: `Its status is “${short(status, 30)}”: set it to Pending (no money came) or Delivered (a sale) first.` };
  if (o.art_held === true) return { wait: "It is holding a piece (marked Sold while a bank payment cleared): release it in Orders first." };
  if (unfinishedCard(o) && now.getTime() - (Date.parse(o.created_at || "") || 0) < DAY_MS) {
    return { wait: "A card checkout started less than a day ago: its card page can still be paid. Erase tomorrow." };
  }
  return { delete: true };
}

// A kept sale's notes: only the order number, the coupon, how it was paid and the shop's own warnings
// about price or a piece sold already, then the date its personal details were erased. Everything
// else (the name, phone and address the checkout wrote, and any words typed by hand) goes.
const KEEP_BITS = [
  /^Order Ref: FA-\d{1,9}$/,
  /^(?:\d{1,2}(?:\.\d+)?%|\$(?:0|[1-9]\d{0,2}(?:,\d{3})*)) coupon applied$/,
  /^Paying by (?:card|Zelle|Venmo|Cash App|PayPal|Klarna|Link|bank)$/i,
  /^⚠ (?:Their screen said \$[\d,.]+|Prices not checked by the website|“[^”]{1,300}” was sold already)$/,
];
const ERASED_BIT = /^Personal details erased on request \d{4}-\d{2}-\d{2}$/;
export function cutNotes(notes, now = new Date()) {
  const bits = String(notes ?? "").split(" · ").map(s => s.trim()).filter(Boolean);
  const kept = bits.filter(b => KEEP_BITS.some(re => re.test(b)));
  const was = bits.find(b => ERASED_BIT.test(b));
  return [...kept, was || `Personal details erased on request ${now.toISOString().slice(0, 10)}`].join(" · ");
}

// The columns a kept sale loses. ship_state, ship_zip, ship_country and the tracking stay (above).
const BLANKED = ["client_name", "ship_name", "ship_phone", "ship_address", "ship_city"];
export function blankedSale(row, now = new Date()) {
  const change = { client_email: "", notes: cutNotes(row.notes, now) };
  for (const column of BLANKED) if (Object.hasOwn(row, column)) change[column] = null;
  if (row.invoice_token) change.invoice_token = crypto.randomUUID();
  return change;
}

// ── reading what the shop keeps ───────────────────────────────

async function rowsByEmail(db, table, column, email) {
  const { data, error } = await withEmail(db.from(table).select("*"), column, email).limit(READ_MAX);
  if (error) throw new Error(`${table}: ${error.message || error}`);
  return onlyTheirs(data, column, email);
}

async function messagesOf(db, requestIds) {
  if (!requestIds.length) return [];
  const { data, error } = await db.from("RequestMessages").select("id,request_id,direction,created_at").in("request_id", requestIds).limit(READ_MAX);
  if (error) {
    if (isMissingTable(error)) return [];
    throw new Error(`RequestMessages: ${error.message || error}`);
  }
  return data || [];
}

async function resetsOf(db, email) {
  const { data, error } = await db.from("customer_resets").select("email,requested_at").eq("email", email).limit(5);
  if (error) {
    if (isMissingTable(error)) return []; // never switched on: nothing kept
    throw new Error(`customer_resets: ${error.message || error}`);
  }
  return data || [];
}

// The shop's notes that name them: [{ file, keys? , line }]. keys: the entries of a shared note.
async function notesOf(db, email) {
  const found = [];
  const coupons = await readNote(db, COUPONS_NOTE, { strict: true });
  const couponKeys = Object.entries(coupons).filter(([k, v]) => lowerEmail(k) === email || lowerEmail(v?.to) === email);
  if (couponKeys.length) found.push({ file: COUPONS_NOTE, keys: couponKeys.map(([k]) => k), line: couponKeys.map(([k, v]) => `A coupon emailed ${day(v?.at)}${/^FA-/.test(k) ? ` for checkout ${k}` : " for their cart"}${v?.said ? ` (${short(v.said, 40)})` : ""}`).join("; ") });
  const reminders = await readNote(db, REMINDERS_NOTE, { strict: true });
  const cartKey = `cart:${email}`;
  if (reminders?.named && Object.hasOwn(reminders.named, cartKey)) found.push({ file: REMINDERS_NOTE, keys: [cartKey], line: `Named in the shop's daily email on ${day(reminders.named[cartKey])} (art left in their cart)` });
  for (const kind of EMAIL_ONLY_KINDS) {
    const file = emailOnlyFile(kind, email);
    const note = await readNote(db, file, { strict: true });
    if (Object.keys(note).length) found.push({ file, line: `When ${kind === "track" ? "Track My Order" : kind === "welcome-again" ? "their welcome code" : kind === "look-vote-mail" ? "their Giveaway entry's link" : kind} was last emailed to them: ${day(note.at)}` });
  }
  const joined = await readNote(db, joinedFile(email), { strict: true });
  if (Object.keys(joined).length) {
    const likes = Array.isArray(joined.likes) ? joined.likes.filter(Boolean) : [];
    found.push({ file: joinedFile(email), line: `On the new-art email list${likes.length ? `, asked for a first look at: ${short(likes.join(", "), 60)}` : ""}` });
  }
  found.push(...await lookVoteNotesOf(db, email));
  // A draft from the shop's Telegram bot (telegram.js), with its picture (more).
  found.push(...await intakeNotesOf(db, email));
  return found;
}

// Everything the shop keeps for this email, read once. A place that can't be read is { error }.
async function gather(db, email, now) {
  const place = async (fn) => { try { return { rows: await fn() }; } catch (e) { return { error: String(e?.message || e).slice(0, 300) }; } };
  const orders = await place(() => rowsByEmail(db, "Orders", "client_email", email));
  const requests = await place(() => rowsByEmail(db, "Requests", "email", email));
  const messages = requests.rows ? await place(() => messagesOf(db, requests.rows.map(r => r.id))) : { error: "not read: the requests couldn't be" };
  const leads = await place(() => rowsByEmail(db, "Leads", "email", email));
  const clients = await place(() => rowsByEmail(db, "Clients", "email", email));
  const resets = await place(() => resetsOf(db, email));
  const signin = await place(async () => { const u = await findAuthUser(db, email); return u ? [u] : []; });
  const notes = await place(() => notesOf(db, email));
  const saidNo = await place(async () => ((await unsubscribedLeads(db, { emails: [email] })).emails.length ? [{ file: "unsub/" }] : []));
  return { email, now, orders, requests, messages, leads, clients, resets, signin, notes, saidNo };
}

// The plan: exactly which rows each place has, as a short fingerprint. Erasing needs the same one.
function planOf(g) {
  const ids = (p, key = "id") => (p.error ? ["unreadable"] : p.rows.map(r => String(r[key] ?? r.file ?? "")).sort());
  const parts = {
    orders: g.orders.error ? ["unreadable"] : g.orders.rows.map(o => `${o.id}:${statusOf(o)}`).sort(),
    requests: ids(g.requests), messages: ids(g.messages), leads: ids(g.leads), clients: ids(g.clients),
    resets: ids(g.resets, "email"), signin: ids(g.signin), notes: g.notes.error ? ["unreadable"] : g.notes.rows.map(n => `${n.file}:${(n.keys || []).join(",")}`).sort(),
  };
  return crypto.createHash("sha256").update(JSON.stringify([g.email, parts])).digest("hex").slice(0, 16);
}

const orderLine = (o) => `${day(o.created_at)} · “${short(o.item_title, 60)}” · ${money(o.amount)} · ${STATUS[statusOf(o)] || statusOf(o)} · ${orderNumber(o)}`;
const SOURCES = {
  "welcome-popup": "the welcome coupon", "collectors-section": "joined the collectors", "collectors-request": "asked into the Collectors Room",
  "first-look": "asked for a first look at Aliana's next piece", "buyer-cart": "a signed-in cart", "collector-cart": "a signed-in cart", "left-in-cart": "a coupon for their cart", "unfinished-checkout": "a coupon for a checkout",
};
function leadLine(l) {
  const bits = [`Since ${day(l.created_at)}${l.source ? `, from ${SOURCES[l.source] || l.source}` : ""}`];
  if (l.coupon_code) bits.push(`coupon ${l.coupon_code}${l.coupon_used ? " (used)" : ""}`);
  const pieces = Array.isArray(l.cart) ? l.cart.filter(p => p && p.id).length : 0;
  if (pieces) bits.push(`${pieces} ${pieces === 1 ? "piece" : "pieces"} in their saved cart`);
  return bits.join(" · ");
}
const clientLine = (c) => [c.name, c.phone, [c.address, c.city, c.state, c.zip, c.country].filter(Boolean).join(", "), c.password ? "a Collectors Room password" : "", c.notes ? `notes: “${short(c.notes, 50)}”` : ""].filter(Boolean).join(" · ") || "A client card";
const userLine = (u) => [`Account made ${day(u.created_at)}`, u.user_metadata?.role ? `as a ${u.user_metadata.role}` : "", u.last_sign_in_at ? `last signed in ${day(u.last_sign_in_at)}` : "never signed in", u.user_metadata?.name ? `name: ${u.user_metadata.name}` : ""].filter(Boolean).join(" · ");

// The answer Admin's screen shows: every place, in the order it is erased, with what will happen.
function describe(g) {
  const out = { email: g.email, plan: planOf(g), waits: [], places: [], unreadable: [] };
  const add = (key, title, act, p, line, why) => {
    if (p.error) { out.unreadable.push({ key, title, error: p.error }); out.places.push({ key, title, act, count: null, items: [], error: p.error, why }); return; }
    out.places.push({ key, title, act, count: p.rows.length, items: p.rows.map(r => ({ id: String(r.id ?? r.file ?? r.email ?? ""), line: line(r) })), why });
  };
  if (!g.orders.error) {
    for (const o of g.orders.rows) { const f = orderFate(o, g.now); if (f.wait) out.waits.push({ id: String(o.id), line: orderLine(o), why: f.wait }); }
  }
  const fate = (o) => orderFate(o, g.now);
  const kept = g.orders.error ? g.orders : { rows: g.orders.rows.filter(o => fate(o).keep) };
  const gone = g.orders.error ? g.orders : { rows: g.orders.rows.filter(o => fate(o).delete) };
  add("sales", "Sales (paid and sent)", "blank", kept, orderLine,
    "Kept for taxes: the piece, amount, date, how it was paid, the state, ZIP and country it went to, and the tracking. Their name, email, phone, street and city are erased, the shop's copy of the shipping label (it shows them) is deleted, and the invoice link they were emailed stops opening.");
  add("orders", "Orders never paid", "delete", gone, orderLine, "No money came, so nothing needs keeping.");
  const msgs = g.messages.rows || [];
  add("requests", "Messages to the shop", "delete", g.requests,
    (r) => { const n = msgs.filter(m => String(m.request_id) === String(r.id)).length; return `${day(r.created_at)} · “${short(r.message, 80)}”${n ? ` · ${n} ${n === 1 ? "reply" : "replies"} in the conversation` : ""}`; },
    "Their message and the whole conversation with the shop.");
  if (g.messages.error) out.unreadable.push({ key: "messages", title: "The conversations", error: g.messages.error });
  add("leads", "Coupon, saved cart, collectors list", "delete", g.leads, leadLine, "Their coupon code, the pieces in their saved cart, and their place on the collectors list.");
  add("clients", "Client card", "delete", g.clients, clientLine, "Name, phone, address and notes, and a Collectors Room password if one was given.");
  add("resets", "Password reset link", "delete", g.resets, (r) => `Asked for on ${day(r.requested_at)}`, "A reset link they asked for.");
  add("signin", "Their sign-in", "delete", g.signin, userLine, "Their account: they can no longer sign in, and My Account forgets them.");
  add("notes", "The shop's own notes", "delete", g.notes, (n) => n.line, "When a coupon or an email went to them.");
  add("saidNo", "Said no to coupons", "keep", g.saidNo, () => "They pressed Unsubscribe in a coupon email",
    "Kept for good: it is what stops the shop ever emailing them a coupon again. It holds a fingerprint of the email, not the email.");
  return out;
}

// The admin action "person-find": { email }.
export async function personFind(db, body, { now = new Date() } = {}) {
  return describe(await gather(db, personEmail(body?.email), now));
}

// ── erasing ───────────────────────────────────────────────────

// One step: what it did, in words, and ok. A step that throws is "not done", with the reason.
async function step(steps, key, title, fn) {
  try {
    const did = await fn();
    steps.push({ key, title, ok: true, did });
  } catch (e) {
    steps.push({ key, title, ok: false, did: e?.did || "Not done", error: String(e?.message || e).slice(0, 300) });
  }
}
const partly = (message, did) => Object.assign(new Error(message), { did });
const n = (count, one, many) => `${count} ${count === 1 ? one : many}`;

async function deleteIds(db, table, ids, [one, many]) {
  if (!ids.length) return "Nothing there";
  const { data, error } = await db.from(table).delete().in("id", ids).select("id");
  if (error) throw partly(`${table}: ${error.message || error}`, "Not done");
  const gone = (data || []).length;
  if (gone !== ids.length) throw partly(`${table}: ${gone} of ${ids.length} deleted`, `${gone} of ${ids.length} ${many} deleted`);
  return `${n(gone, one, many)} deleted`;
}

// The admin action "person-erase": { email, plan }. Refuses (409, nothing done) when an order is under
// way or when what the shop keeps changed since Admin looked. Else does every step it can and answers
// { email, complete, steps: [{ key, title, ok, did, error? }] }: complete only when EVERY step was done.
export async function personErase(db, body, { now = new Date() } = {}) {
  const email = personEmail(body?.email);
  const g = await gather(db, email, now);
  const seen = describe(g);
  if (seen.waits.length) throw new InputError(`Nothing was erased: ${seen.waits.length === 1 ? "an order is" : `${seen.waits.length} orders are`} still under way. ${seen.waits[0].why}`, 409);
  if (typeof body?.plan !== "string" || body.plan !== seen.plan) throw new InputError("Nothing was erased: what the shop keeps for this person changed since you looked. Look again, then erase.", 409);

  const steps = [];
  const unread = (p) => { if (p.error) throw partly(`couldn't be read: ${p.error}`, "Not done"); return p.rows; };

  await step(steps, "sales", "Sales (paid and sent)", async () => {
    const rows = unread(g.orders).filter(o => orderFate(o, now).keep);
    // The shop's copy of each label first (it shows their name and address), so a copy that can't be deleted leaves
    // its sale to be found and erased again.
    try { await eraseLabelCopies(db, rows.map(o => o.id)); } catch (e) { throw partly(`label copy: ${e?.message || e}`, "Not done"); }
    let done = 0;
    for (const row of rows) {
      const { data, error } = await db.from("Orders").update(blankedSale(row, now)).eq("id", row.id).select("id");
      if (error || (data || []).length !== 1) throw partly(`order ${orderNumber(row)}: ${error?.message || "not changed"}`, `${done} of ${rows.length} sales cleared`);
      done++;
    }
    return rows.length ? `${n(done, "sale", "sales")} kept, name and contact erased` : "Nothing there";
  });
  await step(steps, "orders", "Orders never paid", async () => {
    const ids = unread(g.orders).filter(o => orderFate(o, now).delete).map(o => o.id);
    // A copy of a label bought for one of them, a shipping cost typed for one, and its "From Costa Rica" note, go
    // first, so one that can't be deleted leaves its order to be found and erased again (only when there is one: an
    // order with none deletes nothing in Storage).
    if (ids.length) {
      try { await eraseLabelCopies(db, ids); } catch (e) { throw partly(`label copy: ${e?.message || e}`, "Not done"); }
      const files = [];
      for (const [dir, file] of [[COSTS_DIR, costFile], [CR_DIR, crFile]]) {
        const there = new Set(await listNotes(db, dir));
        files.push(...ids.filter(id => there.has(`${id}.json`)).map(file));
      }
      if (files.length) {
        try { await removeNotes(db, files); } catch (e) { throw partly(`shipping cost: ${e?.message || e}`, "Not done"); }
      }
    }
    return deleteIds(db, "Orders", ids, ["order", "orders"]);
  });
  await step(steps, "requests", "Messages to the shop", async () => {
    const reqIds = unread(g.requests).map(r => r.id);
    const msgIds = unread(g.messages).map(m => m.id);
    if (msgIds.length) {
      const { data, error } = await db.from("RequestMessages").delete().in("id", msgIds).select("id");
      if (error || (data || []).length !== msgIds.length) throw partly(`RequestMessages: ${error?.message || `${(data || []).length} of ${msgIds.length} deleted`}`, "Not done");
    }
    const did = await deleteIds(db, "Requests", reqIds, ["message", "messages"]);
    return msgIds.length ? `${did}, with ${n(msgIds.length, "reply", "replies")}` : did;
  });
  await step(steps, "leads", "Coupon, saved cart, collectors list", async () => deleteIds(db, "Leads", unread(g.leads).map(l => l.id), ["list entry", "list entries"]));
  await step(steps, "clients", "Client card", async () => deleteIds(db, "Clients", unread(g.clients).map(c => c.id), ["client card", "client cards"]));
  await step(steps, "resets", "Password reset link", async () => {
    if (!unread(g.resets).length) return "Nothing there";
    const { error } = await db.from("customer_resets").delete().eq("email", email);
    if (error) throw partly(`customer_resets: ${error.message || error}`, "Not done");
    return "Deleted";
  });
  await step(steps, "signin", "Their sign-in", async () => {
    const [user] = unread(g.signin);
    if (!user) return "Nothing there";
    const { error } = await db.auth.admin.deleteUser(user.id);
    if (error) throw partly(`sign-in: ${error.message || error}`, "Not done");
    return "Deleted";
  });
  await step(steps, "notes", "The shop's own notes", async () => {
    const found = unread(g.notes);
    if (!found.length) return "Nothing there";
    for (const file of [COUPONS_NOTE, REMINDERS_NOTE]) {
      const keys = found.find(f => f.file === file)?.keys;
      if (!keys?.length) continue;
      const note = await readNote(db, file, { strict: true });
      if (file === COUPONS_NOTE) await writeNote(db, file, Object.fromEntries(Object.entries(note).filter(([k]) => !keys.includes(k))), "coupon note");
      else await writeNote(db, file, { ...note, named: Object.fromEntries(Object.entries(note.named || {}).filter(([k]) => !keys.includes(k))) }, "reminder note");
    }
    if (found.some(f => f.file === LOOK_DRAW && f.keys)) await forgetWinner(db);
    const files = found.filter(f => !f.keys).flatMap(f => [...(f.more || []), f.file]);
    if (files.length) await removeNotes(db, files);
    return `${n(found.length, "note", "notes")} cleared`;
  });
  steps.push({ key: "saidNo", title: "Said no to coupons", ok: true, kept: true, did: g.saidNo.error ? "Kept (never touched)" : g.saidNo.rows.length ? "Kept, on purpose" : "They never said no" });

  const complete = steps.every(s => s.ok);
  if (!complete) console.warn(`person-erase: not complete (${steps.filter(s => !s.ok).map(s => s.key).join(", ")})`);
  return { email, complete, steps };
}
