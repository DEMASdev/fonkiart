import crypto from "crypto";
import { InputError } from "./errors.js";
import { readNote, writeNote } from "./systemNote.js";

// Answers that go to an email and never onto the screen (Andy, 2026-12-01, "fix yes of course !").
// Track My Order showed anyone's orders, and the welcome window anyone's coupon code, to whoever typed
// that email. Now both are sent TO the email, so only the person who can open that inbox sees them,
// and the screen says the same words whoever is typing and whatever is on the list.
// Because a stranger can type someone else's email too, the same answer goes to one email at most once
// every AGAIN_MS: pressing again sooner sends nothing new (the one sent is in that inbox already). When
// it was last sent is a small private note per email and kind, named after a fingerprint of the email,
// which is nowhere in it (systemNote.js). A note that can't be read sends nothing, and the screen says
// it couldn't send (never a false "on its way"), for every email alike: never a flood, never a tell.
export const AGAIN_MS = 10 * 60 * 1000;

// The kinds of answer sent this way (storeOps.js). Admin -> Privacy erases a person's notes of each
// (erasePerson.js): a new kind goes here too (tests/erasePerson.test.js checks every one used is listed).
export const EMAIL_ONLY_KINDS = ["welcome-again", "track", "look-vote-mail"];
export const emailOnlyFile = (kind, email) => `${kind}/${crypto.createHash("sha256").update(`fonkiart-${kind}:${String(email).trim().toLowerCase()}`).digest("hex")}.json`;
const fileOf = emailOnlyFile;

// What the screen says when nothing could be sent, the same for every email.
export const couldNotSend = () => new InputError("We couldn't send that just now. Please try again.", 503);

// May this kind of email go to this address now? A note that can't be read: couldNotSend.
export async function mayEmailAgain(db, kind, email, now = new Date()) {
  let note;
  try { note = await readNote(db, fileOf(kind, email), { strict: true }); } catch (e) {
    console.warn(`${kind} email not sent: couldn't read when it last went:`, e?.message || e);
    throw couldNotSend();
  }
  const last = Date.parse(note?.at || "");
  return !(Number.isFinite(last) && now.getTime() - last < AGAIN_MS);
}

// It went: kept for the next ask. A note that can't be written only means the next ask may send again.
export async function markEmailed(db, kind, email, now = new Date()) {
  try { await writeNote(db, fileOf(kind, email), { at: now.toISOString() }, `${kind} note`); } catch (e) {
    console.warn(`${kind} email went, but when it went couldn't be noted:`, e?.message || e);
  }
}
