import crypto from "crypto";
import { InputError } from "./errors.js";
import * as T from "./emails.js";
import { bearer } from "./adminToken.js";
import { ADMIN_EMAIL } from "./adminSecret.js";
import { checkCollectorPassword, isScrambled, scrambleCollectorPassword } from "./collectorPassword.js";
import { opCustomerResetRequest, opCustomerResetSet } from "./customerReset.js";
import { siteUrl } from "./site.js";
import { clientKey, tryTwice, tellShop } from "./shopTrouble.js";
import { artId, artPrice, cardPicture, findPricedArtworkById, heldStuck, holdArtForOrder, markSoldForOrder, noteOrderArts, otherPageClearing, releaseArtForOrder } from "./artworks.js";
import { opThread, opThreadReply, opInbound } from "./threads.js";
import { opReminders } from "./reminders.js";
import { invoiceNumber } from "./invoiceNumber.js";
import { bankState, cardReady, cardSetup, clearingFor, createCheckout, expireCheckout, getCheckout, paidFor, paidWith, isSessionId, publishableKey, StripeError, WAY_REFUSED } from "./stripe.js";
import { SHIP_LIMITS, SHIP_REQUIRED, SHIP_WORDS } from "./shipAddress.js";
import { opCartCard, opCartPaid, opCartAgain, opCartOrder, opCartOther, isCartPage, cartStripeEvent, formKey, CARD_NOTE, soldLine } from "./cartCheckout.js";
import { onlyTheirs, withEmail } from "./sameEmail.js";
import { bankFailed, bankFailedShop, bankFailedShopSubject, bankFailedSubject } from "./cartEmails.js";
import { buyerSignInLink } from "./verifyLink.js";
import { opCartSaving, opMyCart, opRememberCart } from "./cartMemory.js";
import { makePass } from "./cartPass.js";
import { opUnsubscribe, sendCouponEmail } from "./unsubscribe.js";
import { appliedWords, couponPrices, moneyWords, ownSizes, sizesOf, sizesWords, sizeWords } from "../../src/lib/couponSize.js";
import { couldNotSend, markEmailed, mayEmailAgain } from "./emailOnly.js";
import { paidAtFor } from "./paidAt.js";
import { joinNewArt } from "./newArtEmail.js";
import { opCovers } from "./collectionCovers.js";
import { opPins } from "./collectionPins.js";
import { opSeasons } from "./seasons.js";
import { opPayWays, refuseOff, shopPayPal } from "./payOn.js";
import { opTelegram } from "./telegram.js";
import { holdQuietly, roomOnly, heldFor } from "./pieceHold.js";
import { foundLine, roomLine } from "../../src/lib/spokenFor.js";
import { opLookVote, opLookVoteConfirm } from "./lookVote.js";
import { opAddress } from "./addressLookup.js";

// Every public action the shop needs, run on the server with the service key, so the
// database itself can stay locked to the public key. Each one does exactly what the
// browser used to do for that form, and nothing more.

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ORDER_REF_OFFSET = 1710;

function text(value, max, label, { required = false, trim = true } = {}) {
  if (value == null || value === "") {
    if (required) throw new InputError(`Missing ${label}`);
    return "";
  }
  if (typeof value !== "string") throw new InputError(`Bad ${label}`);
  const s = trim ? value.trim() : value;
  if (required && !s) throw new InputError(`Missing ${label}`);
  if (s.length > max) throw new InputError(`${label} is too long`);
  return s;
}

function emailField(value) {
  const s = text(value, 254, "email", { required: true });
  if (!EMAIL_RE.test(s)) throw new InputError("Invalid email");
  return s;
}

function amountField(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 10_000_000) throw new InputError("Bad amount");
  return n;
}

export function newCouponCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const part = (n) => Array.from({ length: n }, () => chars[crypto.randomInt(chars.length)]).join("");
  return `FK-${part(4)}-${part(4)}`;
}

export const formatOrderRef = (id) => `FA-${Number(id) + ORDER_REF_OFFSET}`;

export const sha256hex = (s) => crypto.createHash("sha256").update(s, "utf8").digest("hex");

// The shop's coupon % (Admin -> Settings), the one the welcome popup offers, and what every code gives
// that has no size of its own (src/lib/couponSize.js).
export async function couponDiscount(db) {
  const { data } = await db.from("Settings").select("*").eq("id", 1).maybeSingle();
  return data?.couponDiscount ?? 15;
}

async function findCoupon(db, code) {
  const { data } = await db.from("Leads").select("*").eq("coupon_code", code).limit(2);
  return data && data.length === 1 ? data[0] : null;
}

// The one coupon an email has (Leads coupon_code): its own code when it has one (used or not),
// else a new code saved on its Leads row, the row made when there is none. source: where a new
// row came from. The welcome popup and the coupons sent from Admin -> Orders (couponMail.js) both get
// theirs here. email: already lower case. fresh: nothing was on the
// list for that email before this very call (a new row, not only a new code). size: what its row
// says the code gives (Leads.coupon_size), null for the shop's %. Every column is read ("*"), never
// that one by name: it may not be there yet (db/2026-11-23-coupon-size.sql).
export async function leadCoupon(db, email, source) {
  const { data: rows, error } = await db.from("Leads").select("*").eq("email", email).limit(1);
  if (error) throw error;
  const existing = rows?.[0];
  if (existing?.coupon_code) return { code: existing.coupon_code, used: !!existing.coupon_used, made: false, size: existing.coupon_size ?? null };
  const code = newCouponCode();
  const write = existing
    ? db.from("Leads").update({ coupon_code: code, coupon_used: false }).eq("id", existing.id)
    : db.from("Leads").insert([{ email, source, coupon_code: code, coupon_used: false }]);
  const { error: writeErr } = await write;
  if (writeErr) throw writeErr;
  return { code, used: false, made: true, fresh: !existing, size: null };
}

// The welcome window and the 5-minute box (Andy, 2026-12-01, "fix yes of course !"): the code goes to
// the email and NEVER onto the screen, and the answer never says whether that email was on the list:
// anyone can type anyone's email. { sent: true }, plus a pass for the browser that gave a brand-new
// email (below). What goes to the inbox (emailOnly.js: once every 10 minutes at most for one already
// on the list, a stranger may be the one asking):
//  - a new code: the welcome email, as before;
//  - their code, not used yet: the same code again, with what it gives (its own size, if it has one);
//  - their code, used: a short note saying so, with no code in it.
// Not to someone who asked for no more coupons (unsubscribe.js): nothing with a code goes to them.
// "Verify my email" beside the code: it signs them in as a buyer (verifyLink.js), or is null.
export async function opWelcome(db, body, mail, now = new Date()) {
  const email = emailField(body.email).toLowerCase();
  const { code, used, made, fresh, size } = await leadCoupon(db, email, "welcome-popup");
  const discount = await couponDiscount(db);
  // Who asked for no more coupon emails gets none, and the screen says the same as for anyone; when
  // that can't be checked, nothing goes and the screen says so (unsubscribe.js whyNoCoupon).
  if (made) {
    const out = await sendCouponEmail(db, mail, { to: email, subject: `Your ${discount}% Welcome Coupon — Fonkiart`,
      html: async (unsubscribe) => T.welcomeCoupon({ code, discount, verifyLink: await buyerSignInLink(db, email), unsubscribe }) });
    if (out.why === "unchecked") throw couldNotSend();
    // The browser that gave this email first may save its cart with it (cartPass.js). An email that
    // was on the list already gets no pass: a stranger may be the one typing it.
    const pass = fresh ? makePass(email, code) : null;
    return { sent: true, ...(pass && { pass }) };
  }
  if (await mayEmailAgain(db, "welcome-again", email, now)) {
    if (used) {
      await mail.send({ to: email, subject: "Your Fonkiart welcome code", htmlContent: T.welcomeUsed() });
      await markEmailed(db, "welcome-again", email, now);
    } else {
      const sizes = ownSizes(size);
      const words = sizes.length ? sizesWords(sizes, { upTo: true }) : `${discount}% off`;
      const out = await sendCouponEmail(db, mail, { to: email, subject: "Your Fonkiart welcome code",
        html: async (unsubscribe) => T.welcomeAgain({ code, words, verifyLink: await buyerSignInLink(db, email), unsubscribe }) });
      if (out.why === "unchecked") throw couldNotSend();
      if (out.sent) await markEmailed(db, "welcome-again", email, now);
    }
  }
  return { sent: true };
}

export async function opCollectors(db, body, door) {
  const email = emailField(body.email).toLowerCase();
  // door: the store action's own, for "first-look" (a sold piece's email box, FirstLook.jsx)
  const source = door || (body.source === "collectors-request" ? "collectors-request" : "collectors-section");
  // The shop's own address is the shop, never a collector: the shop signing itself into its own
  // Collectors Room is not somebody asking (Andy, 2026-12-02, DEMAS 1578: Admin listed the shop's own
  // email as "waiting for access"). Nothing is noted for it.
  if (email === ADMIN_EMAIL) return { ok: true };
  // A Leads row with that door, or, for someone already on the list another way (a welcome coupon, a
  // cart), a small private note, so they get the new-art email they joined for (newArtEmail.js). A first
  // look also notes the category of the sold piece it was asked on (body.id: the piece; the shop reads
  // its category, never the browser's word for it).
  await joinNewArt(db, email, source, { piece: source === "first-look" ? body.id : undefined });
  return { ok: true };
}

// A message for the shop: kept under Admin -> Requests, and emailed to it. One of the two is enough.
// Neither: it reached nobody, so the page must not say it was sent, and the person gets no copy.
async function toShop(db, mail, what, row, email) {
  const { error } = await db.from("Requests").insert([{ ...row, status: "new" }]);
  if (error) console.warn(`store ${what} insert:`, error.message);
  const [told] = await Promise.allSettled([mail.send({ to: mail.sender, ...email })]);
  if (told.status === "rejected") console.warn(`store ${what} email:`, told.reason?.message || told.reason);
  if (error && told.status === "rejected") throw new Error(`a ${what} message reached nobody`);
}

export async function opRequest(db, body, mail) {
  if (body.kind === "contact") {
    const name = text(body.name, 200, "name", { required: true });
    const email = emailField(body.email);
    const message = text(body.message, 5000, "message", { required: true });
    await toShop(db, mail, "contact", { name, email, message }, { subject: "Contact Form Request", htmlContent: T.contactStore({ name, email, message }), replyTo: email });
    await Promise.allSettled([mail.send({ to: email, subject: "We received your message — Fonkiart", htmlContent: T.contactBuyer({ name, message }) })]);
    return { ok: true };
  }
  if (body.kind === "inquiry") {
    const name = text(body.name, 200, "name", { required: true });
    const email = emailField(body.email);
    const phone = text(body.phone, 50, "phone");
    const message = text(body.message, 5000, "message");
    // "Request yours" on a sold piece (src/components/RequestYours.jsx; the owner, 2026-12-09): a one-of-a-kind
    // version of it, painted for them, and the size they have in mind. The same path and the same checks as a
    // price inquiry, in its own words, so Aliana sees at once what is asked (Admin -> Requests, and the email).
    const version = body.version === true;
    const size = version ? text(body.size, 100, "size") : "";
    if (!/^\d{1,20}$/.test(String(body.artworkId ?? ""))) throw new InputError("Bad artwork");
    const { data: art } = await db.from("Artworks").select("*").eq("id", String(body.artworkId)).maybeSingle();
    if (!art) throw new InputError("Artwork not found", 404);
    if (version) {
      await toShop(db, mail, "inquiry",
        { name, email, message: `A one-of-a-kind version of "${art.title}"${art.category ? ` (${art.category})` : ""}.${size ? ` Size wish: ${size.replace(/\.+$/, "")}.` : ""}${message ? ` Note: ${message}` : ""}` },
        { subject: `A one-of-a-kind version of ${art.title}`, htmlContent: T.inquiryStore({ art, name, email, phone, message, version, size }) });
      await Promise.allSettled([mail.send({ to: email, subject: `Your request — ${art.title} · Fonkiart`, htmlContent: T.inquiryBuyer({ name, artTitle: art.title, version }) })]);
      return { ok: true };
    }
    await toShop(db, mail, "inquiry",
      { name, email, message: `Price inquiry for "${art.title}"${message ? ` — ${message}` : ""}. Phone: ${phone || "not provided"}.` },
      { subject: `Enquiry about ${art.title}`, htmlContent: T.inquiryStore({ art, name, email, phone, message }) });
    await Promise.allSettled([mail.send({ to: email, subject: `Your inquiry — ${art.title} · Fonkiart`, htmlContent: T.inquiryBuyer({ name, artTitle: art.title }) })]);
    return { ok: true };
  }
  if (body.kind === "commission") {
    const name = text(body.name, 200, "name", { required: true });
    const email = text(body.email, 254, "email");
    const idea = text(body.idea, 5000, "idea", { required: true });
    const budget = text(body.budget, 100, "budget");
    const { error } = await db.from("Requests").insert([{ name, email, status: "new",
      message: `[COLLECTORS COMMISSION] Budget: ${budget || "TBD"}\n\n${idea}` }]);
    if (error) throw error;
    return { ok: true };
  }
  throw new InputError("Unknown request kind");
}

export async function opNextRef(db) {
  const { data, error } = await db.from("Orders").select("id").order("id", { ascending: false }).limit(1);
  if (error) throw error;
  const maxId = data && data.length ? data[0].id : 9;
  return { ref: formatOrderRef(maxId + 1) };
}

export async function opCoupon(db, body) {
  const code = text(body.code, 40, "code", { required: true }).toUpperCase();
  const email = text(body.email, 254, "email", { required: true }).toLowerCase();
  const lead = await findCoupon(db, code);
  if (!lead) return { status: "invalid" };
  if (lead.coupon_used) return { status: "used" };
  if (String(lead.email || "").toLowerCase() !== email) return { status: "wrong-email" };
  // sizes: what this code gives (src/lib/couponSize.js), so the checkout shows what will be charged.
  // Nothing else about the person.
  return { status: "valid", sizes: sizesOf(lead.coupon_size, await couponDiscount(db)) };
}

// The coupon an order names, when it counts for this buyer (the code, not used yet, and theirs), and
// what it gives, from its own row: a browser sends only a code (src/lib/couponSize.js).
async function orderCoupon(db, typed, email) {
  const code = typed ? text(typed, 40, "coupon").toUpperCase() : "";
  const lead = code ? await findCoupon(db, code) : null;
  const ok = !!lead && !lead.coupon_used && String(lead.email || "").toLowerCase() === email.toLowerCase();
  return ok ? { code, lead, sizes: sizesOf(lead.coupon_size, await couponDiscount(db)) } : { code, lead: null, sizes: [] };
}

// These pieces as the shop has them right now (titles, as the cart names them): each one's price from
// the Artworks table, and which of them are sold. prices: null when a piece has no price there, or two
// pieces share its title, or the table can't be read: then nothing can be checked. arts: the Artworks
// rows, piece for piece (null for one the shop can't find), or null when the table can't be read.
// ids: each piece's artwork id, when the cart sent one: then that exact piece, if its title is the
// line's own (artworks.js findPricedArtworkById); none: by its title, as before.
async function shopNow(db, titles, ids = []) {
  try {
    const arts = await Promise.all(titles.map((t, n) => findPricedArtworkById(db, ids[n], t)));
    const prices = arts.map(artPrice);
    return { prices: prices.every(p => p !== null) ? prices : null, sold: titles.filter((t, n) => arts[n]?.isSold === true), arts };
  } catch (e) {
    console.warn("store: couldn't read the pieces' prices:", e?.message || e);
    return { prices: null, sold: [], arts: null };
  }
}

// Is whoever sent this signed in as one of the collectors, with their email confirmed? A collector is
// any signed-in account that isn't a buyer's (src/lib/landing.js: they land in the Collectors Room). Only
// asked when an order holds a Private Collectors Room piece. Never throws: unsure is no.
export async function signedInCollector(db, req) {
  const token = bearer(req || {});
  if (!token) return false;
  try {
    const { data, error } = await db.auth.getUser(token);
    const user = data?.user;
    return !error && !!user?.email && !!(user.email_confirmed_at || user.confirmed_at) && user.user_metadata?.role !== "buyer";
  } catch (e) {
    console.warn("store: couldn't check who is signed in:", e?.message || e);
    return false;
  }
}

// What a cart comes to right now. The checkout asks as it opens, and again just before it tells a buyer
// how much to send with Zelle, Venmo, Cash App or PayPal, so the amount is the shop's own (a cart keeps a piece
// as it was when it went in, for weeks), and a piece sold since is said BEFORE any money moves. Nothing
// is saved or sent. sizes: what their coupon gives, when a code came with it and it still counts.
// One piece, one collector (pieceHold.js): with holdFor (the collector's email, and the one their saved
// order was made with, if another), asked just before the steps to send money show, each original is
// HELD for them; one another collector holds is said instead (spokenFor.js), before any money moves. A
// Private Collectors Room piece is said too, unless they are signed in as a collector (req). Both go in
// `sold`: the lines the checkout already shows, and won't pass.
export async function opCartCheck(db, body, req = {}) {
  const list = Array.isArray(body.items) ? body.items : [];
  if (!list.length || list.length > 25) throw new InputError("Bad items");
  const titles = list.map(i => text(i?.title, 300, "item", { required: true }));
  const { lead, sizes } = await orderCoupon(db, body.couponCode, text(body.email, 254, "email"));
  const { prices, sold, arts } = await shopNow(db, titles, list.map(i => artId(i?.id)));
  const said = sold.map(title => ({ title, line: soldLine(title) }));
  const pieces = titles.map((title, n) => ({ title, art: arts?.[n] })).filter(p => p.art?.isSold !== true);
  const room = roomOnly(pieces);
  if (room.length && !(await signedInCollector(db, req))) said.push(...room.map(title => ({ title, line: roomLine(title) })));
  const emails = heldFor(body.holdFor);
  if (emails.length && !said.length) {
    const { taken } = await holdQuietly(db, pieces, { emails, why: "look" }, "cart-check");
    said.push(...taken.map(title => ({ title, line: foundLine(title, titles.length === 1) })));
  }
  return { prices, sold: said, ...(body.couponCode ? { sizes: lead ? sizes : null } : {}) };
}

// The two "order received" emails, to the buyer and to the shop, about exactly these pieces (each
// shows their pictures: emails.js). Sent as an order is placed, except for a Cart card order:
// its confirmation is the paid pair (cartCheckout.js settleCart), or these two once it is paid
// another way after all (cartCheckout.js opCartOther).
// applied: the coupon's words ("20% coupon applied", "$300 coupon applied"), or "" when there is none.
// flags: what the shop should know before it takes the money (opOrder), in the shop's email only.
export function orderReceived(mail, { firstName, orderRef, items, total, applied, fullName, email, phone, addr, saveFailed = false, flags = [] }) {
  const itemsLabel = items.length === 1 ? items[0].title : `${items.length} items`;
  return [
    mail.send({ to: email, subject: `Order Received — ${itemsLabel} · Fonkiart`,
      htmlContent: T.orderBuyer({ firstName, orderRef, items, total, applied, addr }) }),
    mail.send({ to: mail.sender, subject: `🎨 New Order ${orderRef}: ${itemsLabel} — ${fullName}`,
      htmlContent: T.orderStore({ orderRef, items, total, applied, fullName, email, phone, addr, saveFailed, flags }) }),
  ];
}

// The buyer's details as the checkout sends them, each with the checkout's limits: in words for
// the order's notes (words: name, phone, address), as the order's shipping columns (ship), and
// for the client card. For a new order (opOrder), and for a Cart card order the buyer comes back
// to and pays, its details filled in again and maybe changed (cartCheckout.js cart-again and
// cart-other, handed this by the router).
export function checkoutDetails(c) {
  const firstName = text(c?.firstName, 100, "first name", { required: true });
  const lastName = text(c?.lastName, 100, "last name", { required: true });
  const email = emailField(c?.email).toLowerCase(); // as a sign-in has it, so it is found again (sameEmail.js)
  const phone = text(c?.phone, 50, "phone");
  const address = text(c?.address, 300, "street");
  const city = text(c?.city, 100, "city");
  const state = text(c?.state, 100, "state");
  const zip = text(c?.zip, 30, "ZIP");
  const country = text(c?.country, 100, "country");
  const fullName = `${firstName} ${lastName}`.trim();
  const addr = [address, city, state, zip, country].filter(Boolean).join(", ");
  // The address also goes on the order itself (Andy, 2026-11-17: "also make sure in the admin
  // and for the user can add the shipping address !"): Admin -> Orders and the invoice page
  // read it from there. The notes keep it in words, exactly as before.
  const ship = { ship_name: fullName || null, ship_address: address || null, ship_city: city || null, ship_state: state || null, ship_zip: zip || null, ship_country: country || null, ship_phone: phone || null };
  return { firstName, lastName, email, phone, address, city, state, zip, country, fullName, addr, ship, words: [fullName, phone, addr].filter(Boolean).join(" · ") };
}

// The shop's client card for this email (Admin -> Clients), made the first time it buys.
export async function clientOnce(db, d) {
  const { data: existing } = await withEmail(db.from("Clients").select("id,email"), "email", d.email.toLowerCase()).limit(5);
  if (onlyTheirs(existing, "email", d.email.toLowerCase()).length) return;
  const { error } = await db.from("Clients").insert([{ name: d.fullName, email: d.email, phone: d.phone || null, address: d.address || null, city: d.city || null, state: d.state || null, zip: d.zip || null, country: d.country || null }]);
  if (error) throw new Error(`Clients insert: ${error.message}`);
}

// price (server only, never from a browser): the Cart's card payment (cartCheckout.js). It
// prices every piece from the Artworks table, after the coupon is checked and BEFORE anything
// is saved; the order rows and Stripe then use its prices, never the browser's. A piece it
// can't price refuses the order, and nothing is saved. With it, the answer also carries what
// the card payment needs (the new rows' ids, the prices, the reference, and the coupon when it
// counted: its code, and in words what it took off), and the two "order received" emails WAIT
// (Andy, 2026-11-18: a card order's emails only once it is paid): the rows' notes end with
// CARD_NOTE until it is paid, by card or another way.
// Without it (Zelle, Venmo, Cash App, PayPal) the pieces are priced from the Artworks table all the same, and
// those are the amounts the order keeps and both emails say; what the browser sends is only compared.
// It is NEVER refused then (the buyer may have sent the money already), but for one thing: a way Aliana
// switched off (body.method: "zelle", "venmo", "cashapp", "paypal"; api/_lib/payOn.js), refused before anything is
// saved, held or emailed, so "Off" means off even for a page that still showed it. Anything the shop should know
// goes in the notes and the shop's email (flags): their screen said another total, a piece was sold
// already, or the prices couldn't be checked (then the browser's amounts stand, as before).
// The order's number is its own: FA- and its first row's id (opNextRef's sum). The browser's, or the
// next one counted here, is only a guess until the rows are in: two people ordering at the same moment
// used to get the same one.
// Zelle, Venmo, Cash App, PayPal: a Private Collectors Room piece is refused (409) unless a signed-in collector
// orders it (collector(), from the router); the checkout said so before its steps to send money. Then
// each original stays HELD for this collector while the shop looks for the money (pieceHold.js "sent").
// Held by another collector by now (theirs began after this one's hold lapsed): never refused, the money
// may have moved; it goes in the flags, for the shop to check before taking either payment.
export async function opOrder(db, body, mail, { price, collector } = {}) {
  await refuseOff(db, body.method, "order");
  const d = checkoutDetails(body.customer || {});
  const { firstName, email, phone, fullName, addr, ship } = d;
  const list = Array.isArray(body.items) ? body.items : [];
  if (!list.length || list.length > 25) throw new InputError("Bad items");
  let items = list.map(i => ({ title: text(i?.title, 300, "item", { required: true }), amount: amountField(i?.amount), id: artId(i?.id) }));
  const named = items.map(i => !!i.id); // the lines whose piece the cart named by its artwork id
  let total = amountField(body.total);
  let orderRef = text(body.orderRef, 20, "order reference");
  if (orderRef && !/^FA-\d{1,9}$/.test(orderRef)) throw new InputError("Bad order reference");
  if (!orderRef) orderRef = (await opNextRef(db).catch(() => ({ ref: "" }))).ref;

  const { code, lead: couponLead, sizes } = await orderCoupon(db, body.couponCode, email);
  const flags = [];
  let cut = { size: sizes.at(-1) }; // with no prices to go by, the code's newest size speaks for itself
  let artIds = items.map(() => null); // the piece each line was priced as (artworks.js), kept with the order
  if (price) { cut = await price(items, sizes); ({ items, total } = cut); artIds = items.map(i => i.id ?? null); }
  else {
    const { prices, sold, arts } = await shopNow(db, items.map(i => i.title), items.map(i => i.id));
    artIds = items.map((_, n) => arts?.[n]?.id ?? null);
    const pieces = items.map(({ title }, n) => ({ title, art: arts?.[n] })).filter(p => p.art?.isSold !== true);
    const room = roomOnly(pieces);
    if (room.length && !(await collector?.())) throw new InputError(room.map(roomLine).join(" "), 409);
    const { taken } = await holdQuietly(db, pieces, { emails: [email, ...heldFor(body.holdFor)], why: "sent" }, "order");
    for (const title of taken) flags.push(`“${title}” is held for another collector's order: check both before taking the money`);
    if (prices) {
      cut = couponPrices(prices, sizes);
      if (Math.round(total * 100) !== Math.round(cut.total * 100)) flags.push(`Their screen said ${moneyWords(total)}`);
      items = items.map(({ title }, n) => ({ title, amount: cut.amounts[n] }));
      ({ total } = cut);
    } else flags.push("Prices not checked by the website");
    for (const title of sold) flags.push(`“${title}” was sold already`);
  }
  const applied = couponLead ? appliedWords(cut.size, cut.off) : "";
  const notesFor = (ref) => [`Order Ref: ${ref}`, d.words].filter(Boolean).join(" · ") + (applied ? ` · ${applied}` : "") + flags.map(f => ` · ⚠ ${f}`).join("") + (price ? CARD_NOTE : "");

  const { data: savedRows, error: orderErr } = await db.from("Orders")
    .insert(items.map(i => ({ client_email: email, item_title: i.title, amount: i.amount, status: "pending", notes: notesFor(orderRef), ...ship }))).select("id");
  if (orderErr) console.error("store order insert:", orderErr.message);
  const ids = (savedRows || []).map(r => r.id).filter(id => Number.isSafeInteger(id));
  let numberUnsaved = false;
  if (ids.length) orderRef = await ownRef(db, ids, orderRef, notesFor, () => { numberUnsaved = true; });
  // Which piece each row is, by its artwork id, for SOLD, the bank hold and their re-pricing later
  // (artworks.js noteOrderArts): two pieces may share a title. Only lines the cart named by id. The
  // rows were saved in the lines' order, so their ids rise with it. Not kept: the shop is told below.
  const rowsUp = [...ids].sort((a, b) => a - b);
  const arted = ids.length === items.length ? items.map((it, n) => ({ row: rowsUp[n], title: it.title, art: named[n] ? artIds[n] : null })) : [];
  const artsKept = await noteOrderArts(db, orderRef, arted);

  // The emails start at once; the client card and the spent coupon are written beside them, each tried
  // twice. A buyer never waits on them or sees them fail, but the shop is emailed what was lost
  // (shopTrouble.js): before 2026-12-08 their errors were thrown away, so a buyer could be missing from
  // Admin -> Clients and a spent coupon could be used again, with no trace anywhere. A buyer who tries
  // again (a card page left and opened anew is a new order) must not fill the inbox: the same missing
  // card, or the same unmarked coupon, is emailed at most once in 20 hours (once:).
  const emails = price ? [] : orderReceived(mail, { firstName, orderRef, items, total, applied, fullName, email, phone, addr, saveFailed: !!orderErr, flags });
  const [cardSide, couponSide] = await Promise.all([
    tryTwice(() => clientOnce(db, d)),
    couponLead ? tryTwice(() => db.from("Leads").update({ coupon_used: true }).eq("id", couponLead.id)) : {},
    Promise.allSettled(emails),
  ]);
  if (cardSide.error) console.error(`store order: ${orderRef}'s client card was not saved:`, cardSide.error.message || cardSide.error);
  if (couponSide.error) console.error(`store order: ${orderRef}'s coupon was not marked used:`, couponSide.error.message || couponSide.error);
  await Promise.all([
    cardSide.error && tellShop(mail, { what: `${fullName || email} is not under Clients`,
      lose: `The order ${orderRef} was saved, but the website could not make a client card for ${email}, so they will not show in Admin → Clients.`,
      fix: "In Admin → Clients, tap + Add Client and enter them by hand.", pieces: items.map(i => i.title), once: clientKey(email), db }),
    !artsKept && tellShop(mail, { what: `Order ${orderRef} may not mark its pieces Sold by itself`,
      lose: `The order ${orderRef} was saved, but the website could not note which exact pieces it is for. A piece that shares its title with another will not be marked Sold by itself once the order is paid.`,
      fix: "Once this order is paid, open Admin → Artworks and tick “Mark as Sold” on its pieces by hand.", pieces: items.map(i => i.title) }),
    numberUnsaved && tellShop(mail, { what: `Order ${orderRef} may share its number`,
      lose: `The order was saved with the number ${orderRef}, which was a guess made before it was saved, and the website could not replace it with its own. Another order placed at the same moment may carry the same number.`,
      fix: "In Admin → Orders, look for two orders with this number. If you find them, tell the buyer the right one.", pieces: items.map(i => i.title) }),
    couponSide.error && tellShop(mail, { what: `Coupon ${code} was not marked used`,
      lose: `${email} used coupon ${code} on order ${orderRef}, but the website could not mark it used, so the same coupon works again.`,
      fix: "In Admin → Leads, find that coupon and tap Mark used.", pieces: items.map(i => i.title), once: `coupon-used:${couponLead?.id}`, db }),
  ]);
  if (!price) return { ok: true, saved: !orderErr, ref: orderRef };
  return { ok: true, saved: !orderErr && ids.length === items.length, ids, items, total, orderRef, email, ...(couponLead ? { coupon: code, couponWords: sizeWords(cut.size, cut.off) } : {}) };
}

// The order's own number, from its first row, written into its rows' notes when they were saved with a
// guess. Tried twice. If the notes still can't be written, the number in them stands (the two must always
// agree), and onFail tells the shop.
async function ownRef(db, ids, guess, notesFor, onFail = () => {}) {
  const own = formatOrderRef(Math.min(...ids));
  if (own === guess) return guess;
  const { error } = await tryTwice(async () => {
    const r = await db.from("Orders").update({ notes: notesFor(own) }).in("id", ids).select("id");
    return r.error || r.data?.length === ids.length ? r : { error: { message: `${r.data?.length ?? 0} of ${ids.length} rows` } };
  });
  if (!error) return own;
  console.error("store order: couldn't write the order's own number:", error.message || error);
  onFail();
  return guess;
}

function invoiceToken(value) {
  const t = text(value, 100, "invoice", { required: true });
  if (!/^[A-Za-z0-9-]{8,100}$/.test(t)) throw new InputError("Bad invoice link", 404);
  return t;
}

async function findInvoice(db, token) {
  const { data, error } = await db.from("Orders").select("*").eq("invoice_token", token).limit(2);
  if (error) throw error;
  if (!data || data.length !== 1) throw new InputError("Invoice not found", 404);
  return data[0];
}

// The whole order row (findInvoice selects "*"): the invoice page also reads its tracking
// (tracking_carrier, tracking_number, tracking_url) for "Track your package". If this is ever
// narrowed to named columns, keep those three (tests/tracking.test.js checks they come back).
// settings: the Settings row, with the shop's PayPal (paypalHandle) added from the server's own note (payOn.js), so
// an invoice with PayPal ticked shows where to send it; none, or a note that can't be read: no PayPal on the page.
export async function opInvoice(db, body) {
  const order = await findInvoice(db, invoiceToken(body.token));
  const { data: settings } = await db.from("Settings").select("*").eq("id", 1).maybeSingle();
  const paypalHandle = String(order.payment_methods || "").split(",").includes("paypal") ? await shopPayPal(db) : "";
  return { order, settings: { ...(settings || {}), paypalHandle }, cardReady: cardReady() };
}

// Money has arrived: Paid, and everything after it. (Browser copy: src/lib/orderStatus.js.)
const PAID_STATUSES = ["paid", "shipped", "delivered"];
const NOT_PAID_STATUSES = ["pending", "confirmed"];
// A bank payment (ACH) on its way: "Payment processing" until Stripe says it is paid, or that it
// failed (stripe.js bankClearing; browser copy: src/lib/orderStatus.js PROCESSING). Not money yet.
const CLEARING = "processing";
const BEFORE_PAID = [...NOT_PAID_STATUSES, CLEARING];
const cardTicked = (order) => !order.payment_methods || String(order.payment_methods).split(",").includes("stripe");

// Stripe refused or is out of reach: the client hears card payment isn't working right now, never
// Stripe's own words (the log keeps them). Anything else is not Stripe's, and stays as it is.
const cardLater = (op, e) => {
  if (!(e instanceof StripeError)) return e;
  console.error(`store ${op}:`, e.code, e.message);
  return new InputError("Card payment isn't working right now", 502);
};

// "Pay by card" on the invoice page: Stripe's card form with this invoice's exact amount, INSIDE
// the invoice page, or none (Andy, 2026-11-18: "i don't want to be making the user jump to stripe
// then back"). As the Cart's (cartCheckout.js formKey): the browser must have Stripe.js ready
// (embedded: true) and the shop's publishable key must be set and right, or no page is made and
// the page says so calmly (CARD_FORM_DOWN, 409). Stripe's own page is never made any more; pages
// made before still bring the client back (&card=..., opCardPaid), and so does any way to pay in
// the form that leaves for its own site, such as Klarna (stripe.js waysToPay).
// last: the card page this tab opened before for this invoice, asked about first so only ONE page
// can take the money. Paid after all: recorded (markCardPaid: Paid, the emails once) and no new
// form. A bank payment made there, still clearing: no new form either ({ processing: true }); one
// that failed: recorded (markBankFailed), and a new form. Still open: closed (Stripe "expire")
// before the new one. Another invoice's: left alone. A bank payment still clearing for this
// invoice (Payment processing): no new form, whatever page the tab names, until Stripe says how
// it went.
// way: the one way to pay the client chose (stripe.js WAYS: "card", "klarna" or "bank"); none: as
// before the checkout asked for one. Klarna or a bank payment that Stripe won't open here: a 409
// with one calm line (stripe.js wayRefused), and never a card form in its place.
// Answers the form: { ref (the invoice number), lines, total, session, clientSecret, publishableKey }.
export async function opCardCheckout(db, body, mail) {
  let order = await findInvoice(db, invoiceToken(body.token));
  if (PAID_STATUSES.includes(order.status)) return { paid: true };
  if (!order.invoice_approved) throw new InputError("Please confirm the invoice first", 409);
  if (!cardTicked(order)) throw new InputError("Card payment is not offered on this invoice", 409);
  if (!cardReady()) throw cardLater("card-checkout", new StripeError("Card payments are not set up yet", "no-key"));
  let before = await pageBefore(body.last, order);
  if (before?.status === "complete") {
    const done = await paidBefore(db, before, order, mail);
    if (done) return done;
    // Its bank payment failed, and that is recorded now: on with the invoice as it stands now.
    before = null;
    order = await findInvoice(db, order.invoice_token);
    if (PAID_STATUSES.includes(order.status)) return { paid: true };
  }
  if (order.status === CLEARING) return { paid: false, processing: true };
  const key = formKey("card-checkout", body); // before the page before is closed: no form, no change
  if (before?.status === "open") {
    try {
      await expireCheckout(before.id);
    } catch (e) {
      if (!(e instanceof StripeError)) throw e;
      // Stripe won't close it: just paid, or closed already? Its own record says.
      try { before = await getCheckout(before.id); } catch (again) { throw cardLater("card-checkout", again); }
      if (before?.status === "complete") {
        const done = await paidBefore(db, before, order, mail);
        if (done) return done;
      }
      if (before?.status !== "expired") throw cardLater("card-checkout", e);
    }
  }
  // The artwork's picture beside the item in the form; none if it can't be had (artworks.js).
  const image = await cardPicture(db, order.item_title);
  const invNum = invoiceNumber(order);
  let page;
  try {
    page = await createCheckout({ order, invNum, image, way: body.way });
  } catch (e) {
    // Klarna or a bank payment, chosen, that Stripe won't open for this invoice: its one calm line
    // (stripe.js wayRefused), which the invoice page shows as it is, beside the other ways to pay.
    if (e instanceof StripeError && e.code === WAY_REFUSED) throw new InputError(e.message, 409);
    throw cardLater("card-checkout", e);
  }
  // What the page shows above the form, the piece first (src/components/CardCheckout.jsx).
  const amount = Number(order.amount);
  return { ref: invNum, lines: [{ title: order.item_title, amount }], total: amount, session: page.id, clientSecret: page.clientSecret, publishableKey: key };
}

// The card page named as the one this tab opened before (card-checkout's last), as Stripe tells
// it, or null: none named, not a page id, a page Stripe doesn't have, or another invoice's.
async function pageBefore(sessionId, order) {
  if (!isSessionId(sessionId)) return null;
  let page;
  try {
    page = await getCheckout(sessionId);
  } catch (e) {
    if (e instanceof StripeError && e.code === "resource_missing") return null;
    throw cardLater("card-checkout", e);
  }
  return page?.metadata?.invoice_token === order.invoice_token ? page : null;
}

// The page before is finished (the tab moved on before it heard, or Stripe's message hasn't come
// yet): recorded exactly as on the way back (settleInvoice). Paid: { paid: true }; its bank payment
// still clearing: { paid: false, processing: true }; that bank payment failed: null, and the
// invoice can be paid again. A finished page for another amount (the invoice was changed since)
// is never taken as paid.
async function paidBefore(db, page, order, mail) {
  const done = await settleInvoice(db, order, mail, "redirect", page);
  if (done.paid || done.processing) return done;
  if (done.failed) return null;
  console.warn("store card-checkout: a finished card page that isn't this invoice's exact amount", page.id);
  throw new InputError("This invoice already has a card payment. Please contact Fonkiart.", 409);
}

// What Stripe's record of a finished page (page) means for this invoice, acted on once, however
// it is heard (the client coming back, a page found paid before, Stripe's message):
//  - paid, for its exact amount: Paid, the emails, the piece SOLD (markCardPaid) -> { paid: true };
//  - a bank payment (ACH) still clearing: Payment processing, the piece held (markClearing), no
//    email -> { paid: false, processing: true };
//  - that bank payment failed: back to unpaid, the piece released, the client told (markBankFailed)
//    -> { paid: false, failed: true };
//  - anything else: nothing changes -> { paid: false }.
// NOTHING is marked Paid unless Stripe says "paid". Throws a 502 when Stripe can't say how a bank
// payment stands, so nothing is decided on a guess (Stripe's message is then sent again).
async function settleInvoice(db, order, mail, via, page) {
  if (paidFor(page, order)) {
    await markCardPaid(db, order, mail, via, page);
    await markSoldForOrder(db, { ...order, status: "paid" }); // the artwork is SOLD (artworks.js)
    return { paid: true };
  }
  if (!clearingFor(page, order)) return { paid: false };
  let state;
  try {
    state = await bankState(page);
  } catch (e) {
    if (!(e instanceof StripeError)) throw e;
    console.error(`store card-paid (${via}): couldn't ask Stripe how a bank payment stands:`, e.code, e.message);
    throw new InputError("Couldn't check the bank payment right now", 502);
  }
  if (state === "processing") {
    await markClearing(db, order, via, page, mail);
    return { paid: false, processing: true };
  }
  await markBankFailed(db, order, mail, via, page);
  return { paid: false, failed: true };
}

// A bank payment is clearing for this invoice: "Payment processing" (only from Pending or
// Confirmed, so never over a Paid one), and its piece held for this client (artworks.js
// holdArtForOrder). A message sent again holds it again, which changes nothing. If the database
// refuses: via "webhook", 500, so Stripe sends it again; via "redirect", the log.
async function markClearing(db, order, via, page, mail = null) {
  const { data: moved, error } = await db.from("Orders").update({ status: CLEARING })
    .eq("id", order.id).in("status", NOT_PAID_STATUSES).select("id");
  if (error) {
    console.error(`store card-paid (${via}): could not mark the order Payment processing:`, error.message);
    if (via === "webhook") throw new InputError("Could not mark the order Payment processing yet. Please send this again.", 500);
    return;
  }
  const fresh = !!moved?.length;
  if (fresh || order.status === CLEARING) await holdArtForOrder(db, order, { page: page.id, fresh, mail });
}

// That bank payment failed: the order goes back to Confirmed (Pending if it was never confirmed),
// its piece back on sale (artworks.js releaseArtForOrder), and the client gets ONE short email
// with the way back to their invoice. Only the call whose guarded write moves the order out of
// Payment processing does this, so a replay, a second tab or a forged message sends nothing; and
// a page that failed long ago never undoes a newer page's bank payment (otherPageClearing). The
// shop hears it only when a piece needs a person: one the website can't put back on sale itself.
async function markBankFailed(db, order, mail, via, page) {
  if (otherPageClearing(order, page.id)) return;
  const back = order.invoice_approved ? "confirmed" : "pending";
  const { data: moved, error } = await db.from("Orders").update({ status: back })
    .eq("id", order.id).eq("status", CLEARING).select("id");
  if (error) {
    console.error(`store card-paid (${via}): could not set the order back to ${back} after its bank payment failed:`, error.message);
    if (via === "webhook") throw new InputError("Could not record the failed bank payment yet. Please send this again.", 500);
    return;
  }
  if (!moved?.length) return; // recorded already, or no longer clearing
  const released = await releaseArtForOrder(db, order);
  const amount = Number(order.amount);
  const view = { ref: invoiceNumber(order), refLabel: "Invoice", lines: [{ title: order.item_title, amount }], total: amount,
    name: String(order.client_name || "").trim().split(/\s+/)[0] || "" };
  const link = `${siteUrl()}/?invoice=${encodeURIComponent(order.invoice_token)}`;
  const who = order.client_name || order.client_email || "The client";
  await Promise.allSettled([
    ...(released === "stuck" ? [heldStuck(mail, order)] : []),
    mail.send({ to: order.client_email, subject: bankFailedSubject(view), htmlContent: bankFailed({ ...view, link }) }),
    ...(released === "check" ? [mail.send({ to: mail.sender, subject: bankFailedShopSubject(view),
      htmlContent: bankFailedShop({ ...view, who, email: order.client_email, back, check: [order.item_title] }) })] : []),
  ]);
}

// Stripe says this invoice is paid (page: Stripe's record of the paid page): mark the order Paid,
// with the way Stripe says it was paid (stripe.js paidWith: "klarna", "link", "bank", else
// "card"; the paid invoice then says "Paid by Klarna", "Paid by card"...), then email the shop and
// the client in the same words. The same write keeps the day it was paid (paid_at), once (paidAt.js).
// The update only matches an order that is still Pending, Confirmed or Payment processing (a bank
// payment that just cleared), so whoever gets there first (the client coming back, Stripe's
// webhook, a second tab, a replay) sends the two emails, and everyone after them sends none.
// If the database refuses the change:
//  - via "redirect" (the client coming back): email anyway, telling the shop to mark it by hand;
//  - via "webhook" (Stripe's message): email nobody and answer 500, so Stripe sends it again later.
async function markCardPaid(db, order, mail, via, page) {
  const method = await paidWith(page);
  const { data: flipped, error } = await db.from("Orders").update({ status: "paid", invoice_approved: true, paid_method: method, ...paidAtFor(order) })
    .eq("id", order.id).in("status", BEFORE_PAID).select("id");
  if (error) {
    console.error(`store card-paid (${via}): could not mark the order Paid:`, error.message);
    if (via === "webhook") throw new InputError("Could not mark the order Paid yet. Please send this again.", 500);
  } else if (!flipped?.length) return; // someone else got there first, and sent the emails
  const invNum = invoiceNumber(order);
  const paid = { ...order, paid_method: method };
  await Promise.allSettled([
    mail.send({ to: mail.sender, subject: T.cardPaidSubject(paid), htmlContent: T.cardPaidShop({ order: paid, invNum, saved: !error }) }),
    mail.send({ to: order.client_email, subject: T.paymentReceivedSubject(order), htmlContent: T.paymentReceived({ order: paid, invNum }) }),
  ]);
}

// Paid in the card form on the invoice page, or back on it (?invoice=...&card=<page id>) from
// Klarna's own site, or from Stripe's own page for a page made before the form opened inside it.
// Ask Stripe if that page was really paid, for this invoice and amount; only then mark the order
// Paid and email the shop and the client, once (settleInvoice). Not paid yet (Klarna can say so):
// nothing changes. A bank payment made there: { paid: false, processing: true } while it clears.
export async function opCardPaid(db, body, mail) {
  const order = await findInvoice(db, invoiceToken(body.token));
  if (PAID_STATUSES.includes(order.status)) return { paid: true };
  const sessionId = text(body.session, 300, "payment reference", { required: true });
  let page;
  try {
    page = await getCheckout(sessionId);
  } catch (e) {
    if (!(e instanceof StripeError)) throw e;
    console.error("store card-paid:", e.code, e.message);
    throw new InputError("Couldn't check the card payment right now", 502);
  }
  return settleInvoice(db, order, mail, "redirect", page);
}

// Stripe's own messages about a payment page (a webhook), for the client who pays and closes the
// tab before coming back, and for a bank payment, which clears days later. Set up in Stripe ->
// Developers -> Webhooks: endpoint POST https://fonkiart.com/api/store?op=stripe-event, events
// checkout.session.completed (a page finished: paid, or a bank payment started),
// checkout.session.async_payment_succeeded (that bank payment cleared) and
// checkout.session.async_payment_failed (it didn't).
//
// No signature check, on purpose: nothing in the message is believed, not even which of the three
// it says it is. Only the payment page's id is taken from it; the website then asks Stripe about
// that page with its own key (settleInvoice: paid, clearing or failed, as Stripe's own record says
// NOW), and finds the order from STRIPE's answer, exactly like the client coming back. So a forged
// or replayed message can only make the website learn what Stripe itself says, and the order turns
// Paid (and the emails go out) once.
//
// What we answer matters to Stripe: 200 means done (also for anything we choose to ignore);
// anything else means "try again later", which Stripe does for up to 3 days.
const EVENTS = new Set(["checkout.session.completed", "checkout.session.async_payment_succeeded", "checkout.session.async_payment_failed"]);
export async function opStripeEvent(db, event, mail) {
  const type = typeof event.type === "string" ? event.type.slice(0, 100) : "no type";
  if (!EVENTS.has(type)) return { received: true, ignored: type };
  const sessionId = event.data?.object?.id;
  if (!isSessionId(sessionId)) return { received: true, ignored: "not a payment page id" };
  let session;
  try {
    session = await getCheckout(sessionId);
  } catch (e) {
    if (!(e instanceof StripeError)) throw e;
    // Stripe has no such payment page (e.g. Stripe's own "send test event", whose ids are made
    // up). It will never exist, so asking again can't help: 200, or Stripe would retry for days
    // and email failure alarms. Anything else (Stripe down, too many requests, Stripe out of
    // reach) is "not right now": 502, and Stripe sends the message again later.
    if (e.code === "resource_missing") {
      console.warn("store stripe-event: Stripe has no payment page", sessionId);
      return { received: true, ignored: "no such payment page" };
    }
    console.error("store stripe-event:", e.code, e.message);
    throw new InputError("Couldn't check the payment with Stripe right now", 502);
  }
  // A Cart order names its rows in the page's metadata instead of an invoice (cartCheckout.js).
  if (isCartPage(session)) return cartStripeEvent(db, session, mail);
  let order;
  try {
    order = await findInvoice(db, invoiceToken(session?.metadata?.invoice_token));
  } catch (e) {
    if (!(e instanceof InputError)) throw e; // the database failed: 500, Stripe retries
    console.warn("store stripe-event: no invoice for payment page", sessionId);
    return { received: true, ignored: "unknown order" };
  }
  if (PAID_STATUSES.includes(order.status)) return { received: true, paid: true };
  const { paid, processing, failed } = await settleInvoice(db, order, mail, "webhook", session);
  if (paid) return { received: true, paid: true };
  if (processing) return { received: true, processing: true };
  return failed ? { received: true, failed: true } : { received: true, ignored: "not paid" };
}

export async function opInvoiceApprove(db, body, mail) {
  const order = await findInvoice(db, invoiceToken(body.token));
  if (!order.invoice_approved) {
    const { error } = await db.from("Orders").update({ invoice_approved: true, status: "confirmed" }).eq("id", order.id);
    if (error) throw error;
    await mail.send({ to: mail.sender, subject: T.invoiceConfirmedSubject(order), htmlContent: T.invoiceApproved({ order, invNum: invoiceNumber(order) }) })
      .catch(e => console.warn("store invoice email:", e.message));
  }
  return { ok: true };
}

// Track My Order (Andy, 2026-12-01, "fix yes of course !"): the orders go to the email, never onto the
// screen, and the answer is the same whether that email has orders or not: anyone can type anyone's
// email. { sent: true }. An email with orders gets them in its inbox, at most once every 10 minutes
// (emailOnly.js); one with none gets nothing. Signed-in buyers see theirs under My Account as before.
export async function opTrack(db, body, mail, now = new Date()) {
  const email = text(body.email, 254, "email", { required: true }).toLowerCase();
  if (!email.includes("@")) throw new InputError("Invalid email");
  // Asked first, for every email, so a note that can't be read answers the same with or without orders.
  const may = await mayEmailAgain(db, "track", email, now);
  const { data, error } = await withEmail(db.from("Orders").select("id,item_title,status,amount,created_at,client_email"), "client_email", email).order("created_at", { ascending: false });
  if (error) throw error;
  const orders = onlyTheirs(data, "client_email", email);
  if (orders.length && may) {
    await mail.send({ to: email, subject: "Your Fonkiart orders", htmlContent: T.trackOrders({ orders }) });
    await markEmailed(db, "track", email, now);
  }
  return { sent: true };
}

export async function opLegacyLogin(db, body) {
  const email = text(body.email, 254, "email", { required: true }).toLowerCase();
  const password = text(body.password, 200, "password", { required: true, trim: false });
  const { data: rows } = await withEmail(db.from("Clients").select("id,name,email,password"), "email", email).limit(10);
  const theirs = onlyTheirs(rows, "email", email);
  const client = theirs.find(c => c.password) || theirs[0];
  if (!client?.password) return { ok: false };
  // Every kind a Collectors Room password has ever been kept as (collectorPassword.js), never the stored text
  // itself as a password: an old unsalted fingerprint typed in no longer opens the room.
  if (!checkCollectorPassword(password, client.password)) return { ok: false };
  // Right, and kept as an older kind (the password itself, or a quick unsalted fingerprint): replaced at once
  // with the slow salted scramble. Only if it is still the same one (a reset meanwhile wins). Not saved: they
  // are still signed in (the password was right), the log says so, and their next sign-in tries again.
  if (!isScrambled(client.password)) {
    const { error } = await db.from("Clients").update({ password: scrambleCollectorPassword(password) }).eq("id", client.id).eq("password", client.password);
    if (error) console.error("legacy-login: a right password was not re-saved scrambled:", error.message || error);
  }
  return { ok: true, client: { id: client.id, name: client.name, email: client.email } };
}

export async function opBuyer(db, req, mail) {
  const token = bearer(req);
  if (!token) throw new InputError("Sign in required", 401);
  const { data, error } = await db.auth.getUser(token);
  const user = data?.user;
  if (error || !user?.email) throw new InputError("Sign in required", 401);
  if (!user.email_confirmed_at && !user.confirmed_at) throw new InputError("Email not confirmed", 403);
  const email = user.email.toLowerCase();
  const cards = () => withEmail(db.from("Clients").select("*"), "email", email).limit(10);
  const [ordersRes, clientRes] = await Promise.all([
    withEmail(db.from("Orders").select("*"), "client_email", email).order("created_at", { ascending: false }),
    cards(),
  ]);
  // Not read: said so (the page can ask again), never an empty list, which would say they bought nothing.
  if (ordersRes.error) throw ordersRes.error;
  let client = onlyTheirs(clientRes.data, "email", email)[0] || null;
  if (!client && !clientRes.error && user.user_metadata?.name) {
    const made = await tryTwice(() => db.from("Clients").insert([{ name: user.user_metadata.name, email }]));
    client = onlyTheirs((await cards()).data, "email", email)[0] || null;
    // Opening their account never fails for it. Still no card after two tries (a second tab that made it
    // meanwhile is not a failure): the shop is emailed, once in 20 hours for the same person since every
    // visit tries again, so they can be added to Admin -> Clients by hand.
    if (made.error && !client) {
      console.error("store buyer: the client card was not saved:", made.error.message || made.error);
      if (mail) await tellShop(mail, { what: "A signed-in buyer is not under Clients",
        lose: `${email} signed in and opened their account, but the website could not make their client card, so they will not show in Admin → Clients.`,
        fix: "In Admin → Clients, tap + Add Client and enter them by hand.", once: clientKey(email), db });
    }
  }
  if (client) delete client.password;
  return { orders: onlyTheirs(ordersRes.data, "client_email", email), client };
}

export const STORE_OPS = {
  "welcome": (db, req, mail) => opWelcome(db, req.body || {}, mail),
  // "Unsubscribe" in a coupon email: no more coupons to whoever that link was made for.
  "unsubscribe": (db, req) => opUnsubscribe(db, req.body || {}),
  // The cart of someone who gave their email, or who is signed in (cartMemory.js); whether that
  // saving is on at all: one yes or no for the whole site; and the art waiting for whoever is
  // signed in.
  "remember-cart": (db, req) => opRememberCart(db, req),
  "cart-saving": (db) => opCartSaving(db),
  "my-cart": (db, req) => opMyCart(db, req),
  "collectors": (db, req) => opCollectors(db, req.body || {}),
  // "Get first look at Aliana's next piece" on a sold piece: the same checks as joining the collectors.
  "first-look": (db, req) => opCollectors(db, req.body || {}, "first-look"),
  "request": (db, req, mail) => opRequest(db, req.body || {}, mail),
  "next-ref": (db) => opNextRef(db),
  "cart-check": (db, req) => opCartCheck(db, req.body || {}, req),
  "coupon": (db, req) => opCoupon(db, req.body || {}),
  "order": (db, req, mail) => opOrder(db, req.body || {}, mail, { collector: () => signedInCollector(db, req) }),
  "invoice": (db, req) => opInvoice(db, req.body || {}),
  "invoice-approve": (db, req, mail) => opInvoiceApprove(db, req.body || {}, mail),
  "card-checkout": (db, req, mail) => opCardCheckout(db, req.body || {}, mail),
  "card-paid": (db, req, mail) => opCardPaid(db, req.body || {}, mail),
  "stripe-event": (db, req, mail) => opStripeEvent(db, req.body || {}, mail),
  // The Cart's card payment (cartCheckout.js). It saves the order with opOrder, handed in here
  // so that file needs nothing from this one.
  "cart-card": (db, req, mail) => opCartCard(db, req.body || {}, mail, opOrder, { collector: () => signedInCollector(db, req) }),
  "cart-paid": (db, req, mail) => opCartPaid(db, req.body || {}, mail),
  // Paying that same saved order again, and asking whether it is paid: never a second order.
  // The buyer's details, filled in again and maybe changed, go on its rows (checkoutDetails and
  // clientOnce, handed in like opOrder above).
  "cart-again": (db, req, mail) => opCartAgain(db, req.body || {}, mail, { checkoutDetails, clientOnce, collector: () => signedInCollector(db, req) }),
  "cart-order": (db, req, mail) => opCartOrder(db, req.body || {}, mail),
  // ...and paying it another way after all (Zelle, Venmo, Cash App, PayPal): its card page closed, and
  // its "order received" emails then, once (orderReceived, handed in like opOrder above).
  "cart-other": (db, req, mail) => opCartOther(db, req.body || {}, mail, orderReceived, { checkoutDetails, clientOnce }),
  // Is the card form ready to open inside fonkiart.com, and if not, why (stripe.js). Never a key.
  "card-setup": () => cardSetup(),
  // Klarna's "pay in 4" line under the price on a piece's page (src/lib/klarnaLine.js): the shop's
  // PUBLIC key, which Stripe.js needs to show it, only while the card form can open (stripe.js
  // publishableKey: card payments on, a right key of the same mode), else null and no line shows.
  // Public by design, like the key the card form gets (cart-card, card-checkout). Never logged.
  // card-setup above stays key-free.
  "klarna-line": () => ({ publishableKey: publishableKey() }),
  "track": (db, req, mail) => opTrack(db, req.body || {}, mail),
  "legacy-login": (db, req) => opLegacyLogin(db, req.body || {}),
  "buyer": (db, req, mail) => opBuyer(db, req, mail),
  "reset-request": (db, req, mail) => opCustomerResetRequest(db, req.body || {}, mail, siteUrl()),
  "reset-set": (db, req) => opCustomerResetSet(db, req.body || {}),
  "thread": (db, req) => opThread(db, req.body || {}),
  "thread-reply": (db, req, mail) => opThreadReply(db, req.body || {}, mail),
  "inbound": (db, req, mail) => opInbound(db, req, mail),
  "reminders": (db, req, mail) => opReminders(db, req, mail),
  "ship-address": (db, req, mail) => opShipAddress(db, req.body || {}, mail),
  // The cover photo Aliana chose for each collection (collectionCovers.js), for the Collections page.
  "covers": (db) => opCovers(db),
  // The collections Aliana pinned to the top of the shop, in her order (collectionPins.js), for the shop's walls.
  "pins": (db) => opPins(db),
  // Aliana's seasons switches (seasons.js), for the season falling across the shop.
  "seasons": (db) => opSeasons(db),
  // Aliana's "Offer at checkout" switches (payOn.js): the shop's own ways switched off, and the shop's PayPal, for the
  // checkout's rows.
  "pay-ways": (db) => opPayWays(db),
  // The Giveaway (lookVote.js): an entry, sent a link to confirm it; and that link, which counts the vote.
  "look-vote": (db, req, mail) => opLookVote(db, req.body || {}, mail, siteUrl()),
  "look-vote-confirm": (db, req) => opLookVoteConfirm(db, req.body || {}),
  // The shop's Telegram bot (telegram.js): each message sent to it, from Telegram, proven by its secret header.
  // A collector's details from a paired Admin chat become a draft in Admin; anyone else gets silence.
  "telegram": (db, req) => opTelegram(db, req),
  // Every address box's suggestions and checks (addressLookup.js): only the address text goes on, to OpenStreetMap's
  // Photon and, for a US address, the US Census; any failure is an empty list.
  "address": (db, req) => opAddress(req.body || {}, req),
};

// Ops a plain GET may call: Vercel's daily cron, which can't POST, the Collections page's read of the chosen
// covers (public pictures only; it changes nothing), the shop's read of the pinned collections (their names
// only; it changes nothing), the shop's read of the seasons switches (on or off only; it changes nothing), and
// of the ways to pay switched off (their ids only; it changes nothing).
export const GET_OPS = new Set(["reminders", "covers", "pins", "seasons", "pay-ways"]);

// The client's shipping address, from their invoice page (Andy, 2026-11-17: "also make sure in
// the admin and for the user can add the shipping address !"). Only someone with the invoice
// link can set it, like opInvoice, before or after paying. Once the order has gone out
// (Shipped, Delivered) it can't be changed here any more: the client asks Fonkiart instead.
// Every field has the checkout's limits (opOrder); only the seven address columns are written.
// When the client really adds or changes it, the shop gets one short email (Andy, 2026-11-18:
// "7ab Yes"): "added" while the order had no street yet, else "changed", with the old address.
// Saving the same address again sends nothing. The address is saved first, so an email that
// fails never loses it and the client still sees it saved. Never emails the client.
export async function opShipAddress(db, body, mail) {
  const order = await findInvoice(db, invoiceToken(body.token));
  if (order.status === "shipped" || order.status === "delivered") {
    throw new InputError("This order has already gone out, so the address can't be changed here. Please contact Fonkiart.", 409);
  }
  const typed = body.address && typeof body.address === "object" ? body.address : {};
  const address = {};
  for (const [column, max] of Object.entries(SHIP_LIMITS)) {
    address[column] = text(typed[column], max, SHIP_WORDS[column], { required: SHIP_REQUIRED.has(column) }) || null;
  }
  const { error } = await db.from("Orders").update(address).eq("id", order.id);
  if (error) throw error;
  // What it had, as it would be saved (trimmed, empty as null), so only a real change counts.
  const before = Object.fromEntries(Object.keys(SHIP_LIMITS).map(column =>
    [column, order[column] == null ? null : String(order[column]).trim() || null]));
  const changed = Object.keys(SHIP_LIMITS).some(column => before[column] !== address[column]);
  if (changed && mail) {
    const had = before.ship_address ? before : null; // an address counts once it has a street
    const invNum = invoiceNumber(order);
    await mail.send({ to: mail.sender, subject: T.shipAddressSubject({ order, invNum, changed: !!had }),
      htmlContent: T.shipAddressShop({ order, invNum, address, before: had }) })
      .catch(e => console.warn("store ship-address email:", e?.message || e));
  }
  return { ok: true, address };
}
