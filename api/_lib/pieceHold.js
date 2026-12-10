// One piece, one collector (the owner, 2026-12-10: two buyers must never both pay for the same piece).
// Before anyone is told how to pay for an original, the server HOLDS it for them: a small private note
// per piece in Storage (systemNote.js claimNote), written only if no note of that name exists yet. Of
// two collectors at the same moment, exactly one makes it; the other is told so BEFORE any money moves
// (src/lib/spokenFor.js). No table and no SQL: the notes live in the server's private "system" bucket.
//
// How: each piece has a folder, holds/<artwork id>/, of numbered notes. The newest says who holds the
// piece and until when. Taking, keeping or letting go of a hold always writes the NEXT number, never
// over an old note, so two of any of these at once can never both win.
//
// Never held: prints (several copies, never marked Sold), a piece the shop can't find by its exact title,
// and a sold piece (that one is said as sold).
//
// A hold that never becomes a paid order lets go by itself (HOLD_MS):
//  - look: 30 minutes. The steps to send money by Zelle, Venmo or Cash App are on screen: long enough to
//    open a bank app and send, short enough that a collector who walks away keeps the piece from no one.
//  - card: 45 minutes. A card form is open; its Stripe page closes after 40 (stripe.js CART_PAGE_MINUTES),
//    so once the hold lets go that page can never take the money.
//  - sent: 48 hours. "I've Sent the Payment": the order waits for the shop to see the money arrive (nothing
//    ships unpaid). Paid, the piece is marked Sold, which says the rest. Its order deleted in Admin, the
//    hold lets go at once.
// A collector's own hold is theirs to keep: any email they gave for this order, or its reference.
// A note never holds the email itself: only a fingerprint of it, made with the piece's id, so it can't
// be matched across pieces or read back (erasePerson.js NOTES). Notes are never deleted: a number that
// was used once is never free again, which is what makes "exactly one wins" true.
import crypto from "node:crypto";
import { claimNote, listNotes, readNote } from "./systemNote.js";
import { isPrint } from "./artworks.js";
import { lowerEmail } from "./sameEmail.js";
import { CART_PAGE_MINUTES } from "./stripe.js";

const MINUTE = 60 * 1000;
export const HOLD_MS = { look: 30 * MINUTE, card: (CART_PAGE_MINUTES + 5) * MINUTE, sent: 48 * 60 * MINUTE };
const DIR = "holds";
const NAME_RE = /^\d{10}\.json$/;
const keyOf = (art) => String(art?.id ?? "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64);
const fileOf = (key, n) => `${DIR}/${key}/${String(n).padStart(10, "0")}.json`;
const holdable = (p) => !!p?.art && p.art.isSold !== true && !isPrint(p.art) && !!keyOf(p.art);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/; // as storeOps.js's own (couponMail.js's would be a loop of imports)
// The emails a browser says it held pieces with before (holdFor): at most 3 real addresses, never trusted
// for more than knowing its own hold again.
export const heldFor = (v) => [].concat(v ?? []).slice(0, 3).filter(e => typeof e === "string" && e.length <= 254 && EMAIL_RE.test(e.trim()));
export const holdPrint = (key, email) => crypto.createHash("sha256").update(`fonkiart-hold:${key}:${lowerEmail(email)}`).digest("hex");

// The titles of the pieces that belong to the Private Collectors Room.
export const roomOnly = (pieces) => pieces.filter(p => p?.art?.isCollectorsOnly === true).map(p => p.title);

// The newest note of a piece: { n, note }, n = 0 when it was never held.
async function newest(db, key) {
  const names = (await listNotes(db, `${DIR}/${key}`)).filter(n => NAME_RE.test(n));
  if (!names.length) return { n: 0, note: null };
  const n = Number(names.at(-1).slice(0, 10));
  return { n, note: await readNote(db, fileOf(key, n), { strict: true }) };
}

const isOurs = (key, note, who) => !!note && ((Array.isArray(note.prints) && who.emails.some(e => note.prints.includes(holdPrint(key, e)))) || (!!who.ref && note.ref === who.ref));

// A "sent" hold whose order is gone (deleted in Admin): it lets go at once. Unsure: it stands.
async function orderGone(db, key, note, title) {
  if (note.why !== "sent" || !Array.isArray(note.prints)) return false;
  const { data, error } = await db.from("Orders").select("id,client_email").eq("item_title", title).order("id", { ascending: false }).limit(50);
  return !error && Array.isArray(data) && !data.some(r => note.prints.includes(holdPrint(key, r?.client_email)));
}

// One piece: { taken: true }, or the hold this collector has now ({ key, n, fresh: taken by this call }).
async function holdOne(db, piece, who, now) {
  const key = keyOf(piece.art);
  const { n, note } = await newest(db, key);
  const live = !!note && Number(note.until) > now;
  const mine = isOurs(key, note, who);
  const until = now + HOLD_MS[who.why];
  if (live && mine && Number(note.until) >= until) return { key, n, fresh: false }; // already held longer
  if (live && !mine && !(await orderGone(db, key, note, piece.title))) return { taken: true };
  const state = { prints: who.emails.map(e => holdPrint(key, e)), ...(who.ref ? { ref: who.ref } : {}), why: who.why, at: new Date(now).toISOString(), until };
  if (await claimNote(db, fileOf(key, n + 1), state, "piece hold") === "made") return { key, n: n + 1, fresh: !(live && mine), state };
  // Somebody wrote that number a moment ago: this collector, in another tab, or another collector.
  return isOurs(key, await readNote(db, fileOf(key, n + 1), { strict: true }), who) ? { key, n: n + 1, fresh: false } : { taken: true };
}

// Lets go of a hold this call took: the next number, held by nobody.
const letGo = (db, h) => claimNote(db, fileOf(h.key, h.n + 1), { ...h.state, why: "let go", until: 0 }, "piece hold")
  .catch(e => console.warn("piece hold: couldn't let go", h.key, e?.message || e));

// Holds every original among these pieces for this collector. pieces: [{ title, art }] (art: the
// Artworks row by its exact title, or null). who: { emails: [every email the collector gave for this
// order: each one's fingerprint is written], ref?: the order's reference, why: "look" | "card" | "sent" }. Answers { taken: [titles
// another collector holds] }; when any is, the holds this call took are let go again, so a cart that
// can't go ahead keeps nothing from anyone. Storage out of reach: it throws (after letting go likewise).
export async function holdPieces(db, pieces, who, now = Date.now()) {
  const emails = [...new Set((who.emails || []).map(lowerEmail).filter(Boolean))].slice(0, 6);
  if (!emails.length || !HOLD_MS[who.why]) return { taken: [] };
  const w = { ...who, emails };
  const list = pieces.filter(holdable);
  const got = await Promise.allSettled(list.map(p => holdOne(db, p, w, now)));
  const failed = got.find(g => g.status === "rejected");
  const taken = list.filter((p, i) => got[i].value?.taken).map(p => p.title);
  if (failed || taken.length) await Promise.all(got.filter(g => g.value?.fresh).map(g => letGo(db, g.value)));
  if (failed) throw failed.reason;
  return { taken };
}

// holdPieces, never throwing. Storage out of reach: the order goes on as it did before holds existed
// (a shop that can't sell is worse than this rare chance), and the log says so; unsure: true then.
export async function holdQuietly(db, pieces, who, op) {
  try {
    return { ...(await holdPieces(db, pieces, who)), unsure: false };
  } catch (e) {
    console.error(`store ${op}: couldn't hold the pieces, going on without a hold:`, e?.message || e);
    return { taken: [], unsure: true };
  }
}
