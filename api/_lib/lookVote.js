import crypto from "crypto";
import { InputError } from "./errors.js";
import { claimNote, listNotes, readNote, removeNotes, writeNote } from "./systemNote.js";
import { couldNotSend, markEmailed, mayEmailAgain } from "./emailOnly.js";
import { joinNewArt } from "./newArtEmail.js";
import { lowerEmail, onlyTheirs, withEmail } from "./sameEmail.js";
import * as T from "./emails.js";
import { VOTE_LOOKS, giveawayLink, publicName, voteOpen } from "../../src/lib/lookVote.js";

// The vote for the shop's look and its Giveaway (src/lib/lookVote.js; Andy, 2026-12-09/10). No table: small private
// notes, like the checkout's holds (systemNote.js, bucket "system"):
//  - ONE entry per email: look-vote/<sha256 of the email, lower case>.json, made with claimNote (never written over
//    when it is first made). Entering again with the same email changes the vote, never adds a second entry.
//  - The vote counts only once the email's own link is tapped: the entry keeps the look asked for ("pending") and
//    a fingerprint of the link's secret, never the secret. The link is sent the way Track My Order and the welcome
//    code are (emailOnly.js: to one email at most once every 10 minutes; in between, the link already in that inbox
//    confirms the latest choice). The screen says the same words whoever's email it is.
//  - Each confirmed vote is a marker, look-vote-by/<look>/<hash>: the count is the markers, so Admin reads no email.
//  - "Email me which look wins": the shop's own list, by its door "look-vote" (newArtEmail.js joinNewArt), on
//    confirming only. That door joins no new-art group: it is news of the vote, nothing more.
//  - The draw: only after the close, by Admin alone, once (look-vote-draw.json), with crypto.randomInt over the
//    confirmed entries. The winner's email goes only to the signed-in Admin.
// Admin -> Privacy erases all of it for a person (erasePerson.js, lookVoteNotesOf).
export const VOTE_DIR = "look-vote";
export const BY_DIR = "look-vote-by";
export const DRAW_FILE = "look-vote-draw.json";
export const NEWS_DOOR = "look-vote";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HASH_RE = /^[0-9a-f]{64}$/;
const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
export const voteHash = (email) => sha(lowerEmail(email));
export const voteFile = (hash) => `${VOTE_DIR}/${hash}.json`;
export const markerFile = (look, hash) => `${BY_DIR}/${look}/${hash}`;
const sameSecret = (a, b) => typeof a === "string" && typeof b === "string" && a.length === b.length && HASH_RE.test(a) && HASH_RE.test(b)
  && crypto.timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));

export const CLOSED = () => new InputError("Voting has closed.", 410);
const BAD_LINK = () => new InputError("This link has been used already, or a newer one is in your inbox.", 404);

// "Enter the Giveaway": { email, look, adult: true, news }. Always { sent: true } when it went through.
export async function opLookVote(db, body, mail, site, now = new Date()) {
  if (!voteOpen(now)) throw CLOSED();
  const email = lowerEmail(body.email);
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) throw new InputError("Please enter a valid email.");
  const look = VOTE_LOOKS.includes(body.look) ? body.look : null;
  if (!look) throw new InputError("Please choose your favourite look.");
  if (body.adult !== true) throw new InputError("Please confirm you are 18 or older and live in the US.");
  const news = body.news === true;
  const hash = voteHash(email);
  const file = voteFile(hash);
  const at = now.toISOString();
  // Asked first, for every email, so the answer is the same whether or not it entered before.
  const may = await mayEmailAgain(db, "look-vote-mail", email, now);
  const secret = may ? crypto.randomBytes(32).toString("base64url") : null;
  const fresh = { email, look: null, pending: look, news: false, pendingNews: news, token: secret && sha(secret), asked: at, at };
  if (await claimNote(db, file, fresh, "Giveaway entry") === "taken") {
    const note = await readNote(db, file, { strict: true });
    await writeNote(db, file, { ...note, email, pending: look, pendingNews: news, asked: at, ...(secret && { token: sha(secret) }) }, "Giveaway entry");
  }
  if (secret) {
    try {
      await mail.send({ to: email, subject: "Confirm your Fonkiart Giveaway entry", htmlContent: T.lookVoteConfirm({ link: giveawayLink(site, `${hash}.${secret}`) }) });
    } catch (e) {
      console.warn("Giveaway entry: the confirmation email didn't go:", e?.message || e);
      throw couldNotSend();
    }
    await markEmailed(db, "look-vote-mail", email, now);
  }
  return { sent: true };
}

// A person's name from the shop's own records (Admin -> Clients, then their orders), as the shop would say it
// ("maria gonzalez" -> "Maria G.", publicName). "" when the shop doesn't know it. A nicety: never stops anything.
// shipName: false leaves out the name an order was shipped to (a gift goes to someone else).
export async function knownName(db, email, { shipName = true } = {}) {
  try {
    const [c, o] = await Promise.all([
      withEmail(db.from("Clients").select("name,email"), "email", email).limit(5),
      withEmail(db.from("Orders").select("client_name,ship_name,client_email"), "client_email", email).limit(20),
    ]);
    if (c.error) throw c.error;
    if (o.error) throw o.error;
    const names = [...onlyTheirs(c.data, "email", email).map((r) => r.name), ...onlyTheirs(o.data, "client_email", email).flatMap((r) => (shipName ? [r.client_name, r.ship_name] : [r.client_name]))];
    return names.map(publicName).find(Boolean) || "";
  } catch (e) {
    console.warn("Giveaway: a name wasn't read:", e?.message || e);
    return "";
  }
}

// The email's link (?giveaway=<hash>.<secret>): the vote counts, for the look last chosen. { ok, look, email, name }.
// Andy, 2026-12-21: the confirmed page also says "you have registered your email: email here ! Thank you ( client name
// here if we have it if not nothing just Thank You)". email: the entry's own, shown only to whoever holds its link
// (the inbox it went to). name: their first name from the shop's records, never a shipping name; "" when unknown.
export async function opLookVoteConfirm(db, body, now = new Date()) {
  const m = /^([0-9a-f]{64})\.([A-Za-z0-9_-]{43})$/.exec(String(body.token || ""));
  if (!m) throw BAD_LINK();
  if (!voteOpen(now)) throw CLOSED();
  const [, hash, secret] = m;
  const file = voteFile(hash);
  const note = await readNote(db, file, { strict: true });
  if (!sameSecret(note.token, sha(secret)) || !VOTE_LOOKS.includes(note.pending)) throw BAD_LINK();
  const look = note.pending;
  const was = VOTE_LOOKS.includes(note.look) ? note.look : null;
  const news = note.news === true || note.pendingNews === true;
  await writeNote(db, file, { email: note.email, look, pending: null, news, pendingNews: false, token: null, asked: note.asked, confirmed: now.toISOString(), at: now.toISOString() }, "Giveaway entry");
  await writeNote(db, markerFile(look, hash), { at: now.toISOString() }, "Giveaway vote");
  if (was && was !== look) await removeNotes(db, [markerFile(was, hash)]);
  if (news && note.pendingNews === true && EMAIL_RE.test(note.email || "")) {
    try { await joinNewArt(db, lowerEmail(note.email), NEWS_DOOR, {}, now); } catch (e) { console.warn("Giveaway: 'email me which look wins' wasn't noted:", e?.message || e); }
  }
  const email = lowerEmail(note.email);
  const first = EMAIL_RE.test(email) ? (await knownName(db, email, { shipName: false })).split(" ")[0] : "";
  const name = first.length > 1 && first === first.toLocaleUpperCase("en-US") ? first[0] + first.slice(1).toLocaleLowerCase("en-US") : first; // "CY" -> "Cy"
  return { ok: true, look, email, name };
}

// Every confirmed vote: Map hash -> look. A hash under two looks (a change cut short) is settled by its entry.
export async function confirmedVotes(db) {
  const by = new Map();
  const twice = new Set();
  for (const look of VOTE_LOOKS) {
    for (const name of await listNotes(db, `${BY_DIR}/${look}`)) {
      if (!HASH_RE.test(name)) continue;
      if (by.has(name)) twice.add(name); else by.set(name, look);
    }
  }
  for (const hash of twice) {
    const note = await readNote(db, voteFile(hash), { strict: true });
    if (VOTE_LOOKS.includes(note.look)) by.set(hash, note.look); else by.delete(hash);
  }
  return by;
}

// Admin -> Settings -> Vote & Giveaway: the votes per look (confirmed only) and the entries. No email, unless the
// winner has been drawn: then theirs, for the signed-in Admin only (this runs behind api/admin.js's gate).
export async function adminLookVotes(db, now = new Date()) {
  const by = await confirmedVotes(db);
  const votes = Object.fromEntries(VOTE_LOOKS.map(l => [l, 0]));
  for (const look of by.values()) votes[look] += 1;
  const entries = (await listNotes(db, VOTE_DIR)).filter(n => /^[0-9a-f]{64}\.json$/.test(n)).length;
  const draw = await readNote(db, DRAW_FILE, { strict: true });
  return { votes, confirmed: by.size, entries, open: voteOpen(now), winner: draw.at ? { email: draw.email || "", at: draw.at, from: draw.from || 0, erased: !!draw.erased } : null };
}

// "Draw the winner": after the close only, once. A random confirmed entry (crypto.randomInt), checked against its
// own entry before it wins. Drawn already: that same winner.
export async function adminLookVoteDraw(db, now = new Date(), pick = crypto.randomInt) {
  if (voteOpen(now)) throw new InputError("The winner can be drawn once voting has closed.", 409);
  const done = await readNote(db, DRAW_FILE, { strict: true });
  if (done.at) return adminLookVotes(db, now);
  const pool = [...(await confirmedVotes(db)).keys()].sort();
  const from = pool.length;
  while (pool.length) {
    const [hash] = pool.splice(pick(pool.length), 1);
    const note = await readNote(db, voteFile(hash), { strict: true });
    if (!note.confirmed || !VOTE_LOOKS.includes(note.look) || !EMAIL_RE.test(note.email || "")) continue;
    await claimNote(db, DRAW_FILE, { email: lowerEmail(note.email), hash, look: note.look, from, at: now.toISOString() }, "Giveaway draw");
    return adminLookVotes(db, now);
  }
  throw new InputError("There are no confirmed entries to draw from.", 409);
}

// Admin -> Privacy (erasePerson.js): this person's entry, their vote markers, and the draw if they won.
// [{ file, keys?, line }], as erasePerson's own notes. The draw keeps that it happened; their email goes.
export async function lookVoteNotesOf(db, email) {
  const hash = voteHash(email);
  const found = [];
  const entry = await readNote(db, voteFile(hash), { strict: true });
  if (Object.keys(entry).length) found.push({ file: voteFile(hash), line: `Entered the Giveaway${entry.confirmed ? ` and voted for ${String(entry.look || "").toUpperCase()}` : " (not confirmed)"}` });
  for (const look of VOTE_LOOKS) {
    const marker = await readNote(db, markerFile(look, hash), { strict: true });
    if (Object.keys(marker).length) found.push({ file: markerFile(look, hash), line: `Their vote for ${look.toUpperCase()}` });
  }
  const draw = await readNote(db, DRAW_FILE, { strict: true });
  if (draw.hash === hash || (draw.email && lowerEmail(draw.email) === lowerEmail(email))) found.push({ file: DRAW_FILE, keys: ["email"], line: "Drawn as the Giveaway's winner" });
  return found;
}
export async function forgetWinner(db) {
  const draw = await readNote(db, DRAW_FILE, { strict: true });
  await writeNote(db, DRAW_FILE, { ...draw, email: "", hash: "", erased: true }, "Giveaway draw");
}
