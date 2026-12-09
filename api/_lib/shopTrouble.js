import crypto from "crypto";
import * as T from "./emails.js";
import { readNote, writeNote } from "./systemNote.js";

// A write the buyer's checkout (or an Admin tap) must NEVER wait on or fail for, but whose failure
// the shop must hear about. Found 2026-12-08: the Client card, the spent coupon, a request's "new"
// flag, the payment date and the art hold were all written with the answer thrown away, so a failure
// left no trace anywhere a person looks. The way the server already tells the shop is an email to the
// shop's own address (mail.sender: new order, customer reply, bank payment failed...); this is that
// email for "a write didn't save", and nothing else is new.

// Runs a write once more if it fails once. run() returns what supabase-js returns ({ error }), or
// throws. The answer is { error } when both tries failed, else { data } as the write answered: it never throws.
export async function tryTwice(run) {
  let last = null;
  for (let go = 0; go < 2; go++) {
    try {
      const r = await run();
      if (!r?.error) return { data: r?.data };
      last = r.error;
    } catch (e) { last = e; }
  }
  return { error: last };
}

const ONCE_MS = 20 * 60 * 60 * 1000;

// The once: key for "this buyer has no client card", shared by every place that makes one (a new order, a
// Cart order's new email, a signed-in buyer's account), so the shop hears about one person once.
export const clientKey = (email) => `client-card:${String(email ?? "").trim().toLowerCase()}`;

// Emails the shop what was lost and what to do by hand. what: one plain line; lose: what is missing
// now; fix: the steps in Admin. pieces: titles for the email's picture. once: a short key (never an
// email address); with it, the same trouble emails the shop at most once in 20 hours (a page that
// reopens every visit must not fill the inbox). Never throws: a failed email only reaches the log.
export async function tellShop(mail, { what, lose, fix, pieces = [], once = null, db = null }) {
  try {
    let file = null;
    if (once && db) {
      file = `trouble/${crypto.createHash("sha256").update(String(once)).digest("hex").slice(0, 32)}.json`;
      const note = await readNote(db, file).catch(() => ({}));
      if (note.at && Date.now() - Date.parse(note.at) < ONCE_MS) return false;
    }
    await mail.send({ to: mail.sender, subject: `Needs a hand: ${what}`, htmlContent: T.shopTrouble({ what, lose, fix, pieces }) });
    if (file) await writeNote(db, file, { at: new Date().toISOString() }, "trouble note").catch(() => {});
    return true;
  } catch (e) {
    console.error("shop trouble email not sent:", e?.message || e);
    return false;
  }
}
