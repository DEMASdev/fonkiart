import { readNote, writeNote } from "./systemNote.js";
import { InputError } from "./errors.js";
import { OWN_WAYS, payOffOf, payPalOf, PAYPAL_ASK } from "../../src/lib/payWays.js";
import { SHOP_EMAIL } from "../../src/lib/shopEmail.js";

// Aliana's "Offer at checkout" switches, one each for Zelle, Venmo, Cash App and PayPal (Admin -> Settings). Andy,
// 2026-12-02: "if we have active the payment method and the information for it is entered in the admin it should
// show": a way shows at the Cart's checkout only switched ON and filled in (src/lib/payWays.js cartWays). Kept as one
// small note in the server's own private Storage (systemNote.js), as the seasons switches are, so no database
// change: { off: [<the ways switched off>], paypal: "<the shop's PayPal>" }. No note, or a way not in it: ON, so what
// showed before the switches keeps showing until she turns it off. Off hides the way only: its details stay saved.
// The shop's PayPal (Andy, 2026-12-14: "just enable paypal we'll provide the customer with the information") lives in
// this same note, not in a Settings column, so it needed no database change: the email or the paypal.me name the
// collectors send to, "" when none. Without it PayPal is offered nowhere, as Venmo without its handle.
//  - The shop reads them with GET /api/store?op=pay-ways: { off, paypal }. The PayPal is shown to every buyer who
//    picks PayPal anyway, as the Venmo handle is.
//  - An order for a way that is off is refused (refuseOff), before anything is saved, held or emailed.
export const PAY_NOTE = "pay-ways.json";
const NAMES = { zelle: "Zelle", venmo: "Venmo", cashapp: "Cash App", paypal: "PayPal" };

const read = async (db) => {
  const note = await readNote(db, PAY_NOTE, { strict: true });
  return { off: payOffOf(note.off), paypal: payPalOf(note.paypal) || "" };
};

// The shop's read (public) and Admin's: the ways switched off, and the shop's PayPal.
export async function opPayWays(db) { return read(db); }
export async function adminPayWays(db) { return read(db); }

// One switch: body { way, on }. Answers every way switched off, and the shop's PayPal, kept as it was.
export async function adminPayWaysSet(db, body = {}) {
  if (!OWN_WAYS.includes(body.way)) throw new InputError("Which way to pay? Choose Zelle, Venmo, Cash App or PayPal.");
  if (typeof body.on !== "boolean") throw new InputError("On or off? Choose one.");
  const { off, paypal } = await read(db);
  const now = { off: OWN_WAYS.filter((w) => (w === body.way ? !body.on : off.includes(w))), paypal };
  await writeNote(db, PAY_NOTE, now, "pay ways");
  return now;
}

// The shop's PayPal: body { paypal }, an email or a paypal.me name, or "" to hide PayPal. Its switch is kept as it
// was. A note that can't be read is not written over (strict read), so a switch is never lost.
export async function adminPayPalSet(db, body = {}) {
  const paypal = payPalOf(body.paypal);
  if (paypal === null) throw new InputError(PAYPAL_ASK);
  const { off } = await read(db);
  const now = { off, paypal };
  await writeNote(db, PAY_NOTE, now, "pay ways");
  return now;
}

// The shop's PayPal for a page that shows it without the switches' read (the invoice page, storeOps.js opInvoice):
// "" when there is none, or when the note can't be read just now (then the invoice simply doesn't offer PayPal).
export async function shopPayPal(db) {
  try { return (await read(db)).paypal; } catch (e) {
    console.error("store: couldn't read the shop's PayPal, so PayPal is not offered on this page:", e?.message || e);
    return "";
  }
}

// What the buyer reads when the way they chose was switched off meanwhile (their page showed it before).
export const wayOffLine = (way) => `${NAMES[way]} isn't offered just now, so this order wasn't placed. Please go back and choose another way to pay. If you've already sent a payment, please email ${SHOP_EMAIL} and we'll take care of it.`;

// The checkout named one of the shop's own ways (method): refused (409) when it is switched off. Any other way, or
// none (a page from before the switches), is not this check's. A note that can't be read refuses nothing: the
// buyer may have sent the money already, and the log says so.
export async function refuseOff(db, method, where) {
  if (!OWN_WAYS.includes(method)) return;
  let off;
  try { ({ off } = await read(db)); } catch (e) {
    console.error(`store ${where}: couldn't read the pay switches, so ${NAMES[method]} was not checked:`, e?.message || e);
    return;
  }
  if (off.includes(method)) throw new InputError(wayOffLine(method), 409);
}
