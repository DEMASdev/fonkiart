import { readNote, writeNote } from "./systemNote.js";
import { InputError } from "./errors.js";
import { OWN_WAYS, payOffOf } from "../../src/lib/payWays.js";
import { SHOP_EMAIL } from "../../src/lib/shopEmail.js";

// Aliana's "Offer at checkout" switches, one each for Zelle, Venmo and Cash App (Admin -> Settings). Andy,
// 2026-12-02: "if we have active the payment method and the information for it is entered in the admin it should
// show": a way shows at the Cart's checkout only switched ON and filled in (src/lib/payWays.js cartWays). Kept as one
// small note in the server's own private Storage (systemNote.js), as the seasons switches are, so no database
// change: { off: [<the ways switched off>] }. No note, or a way not in it: ON, so what showed before the switches
// keeps showing until she turns it off. Off hides the way only: its details stay saved in Settings.
//  - The shop reads them with GET /api/store?op=pay-ways: { off } only.
//  - An order for a way that is off is refused (refuseOff), before anything is saved, held or emailed.
export const PAY_NOTE = "pay-ways.json";
const NAMES = { zelle: "Zelle", venmo: "Venmo", cashapp: "Cash App" };

const read = async (db) => ({ off: payOffOf((await readNote(db, PAY_NOTE, { strict: true })).off) });

// The shop's read (public) and Admin's: the ways switched off.
export async function opPayWays(db) { return read(db); }
export async function adminPayWays(db) { return read(db); }

// One switch: body { way, on }. Answers every way switched off.
export async function adminPayWaysSet(db, body = {}) {
  if (!OWN_WAYS.includes(body.way)) throw new InputError("Which way to pay? Choose Zelle, Venmo or Cash App.");
  if (typeof body.on !== "boolean") throw new InputError("On or off? Choose one.");
  const { off } = await read(db);
  const now = { off: OWN_WAYS.filter((w) => (w === body.way ? !body.on : off.includes(w))) };
  await writeNote(db, PAY_NOTE, now, "pay ways");
  return now;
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
