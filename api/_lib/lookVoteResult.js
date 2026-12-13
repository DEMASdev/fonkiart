import { InputError } from "./errors.js";
import { claimNote, readNote, writeNote } from "./systemNote.js";
import { linkFor, unsubscribedAmong } from "./unsubscribe.js";
import { lowerEmail, onlyTheirs, withEmail } from "./sameEmail.js";
import * as T from "./emails.js";
import { DRAW_FILE, confirmedVotes, voteFile } from "./lookVote.js";
import { SHOP_EMAIL } from "../../src/lib/shopEmail.js";
import { RESULT_WAITS_CLOSE, RESULT_WAITS_DRAW, VOTE_LOOKS, lookName, publicName, voteOpen, winningLook } from "../../src/lib/lookVote.js";

// The Giveaway's result (Admin -> Settings -> Vote & Giveaway, "Send the result"): once voting has closed and the
// winner is drawn (lookVote.js), Aliana sends it, ONCE, on her own press. Behind api/admin.js's sign-in, as the draw.
//  - The winner gets T.giveawayWinner: the prize is theirs; a reply with their address brings it. It goes to the winner
//    even if they once pressed Unsubscribe: it is the prize notice the Giveaway's rules promise ("contacted by email"),
//    as an order email is never stopped by that list either.
//  - Every other confirmed voter who ticked "Email me which look wins" (their entry's news) gets T.giveawayResult:
//    the look, its share, the winner by first name and last initial. The Privacy page promises the result only to
//    those who asked ("share the result if asked"), so a voter who didn't tick it gets nothing. Never anyone on the
//    shop's one "no more emails" list (unsubscribe.js), and each email carries their own Unsubscribe link. An entry
//    never confirmed has no vote, so it is in no list here.
//  - ONCE: Send claims RESULT_FILE first (systemNote.js claimNote); of two taps or two tabs only one can. The note
//    says when, the look, and how many: never an email or a name. Nothing else is written: the votes, the entries and
//    the draw stay exactly as they are.
//  - Anything that can't be read (the votes, an entry, the "no more emails" list) or the server's key for the
//    Unsubscribe links: nothing is sent, and Admin says so in words.
export const RESULT_FILE = "look-vote-result.json";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const AT_ONCE = 4;
export const NOT_READY = "The result can't go just now: the votes, or the list of who asked for no more emails, couldn't be read. Please try again in a minute.";
const ERASED = "The winner's email was erased at their request (Admin → Privacy), so the result can't be sent from here.";
const day = (at) => { const d = new Date(at); return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/New_York" }); };
const wentOn = (note) => `The result went on ${day(note.started)}. It goes once.`;
// The note as Admin shows it. at: null while it hadn't finished (or how it ended couldn't be noted): never sent again.
const said = (note) => ({ started: note.started || null, at: note.at || null, look: note.look || null, to: note.to ?? null, sent: note.sent ?? null, failed: note.failed ?? 0 });
const noEmail = (s) => String(s || "").replace(/[^\s@"'<>]+@[^\s@"'<>]+/g, "[email]").slice(0, 200);

// Runs fn on each, AT_ONCE at a time; the answers in order.
async function each(list, fn) {
  const out = new Array(list.length);
  let next = 0;
  const worker = async () => { while (next < list.length) { const i = next++; out[i] = await fn(list[i]); } };
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, list.length) }, worker));
  return out;
}

// Who the result goes to, or why it can't go yet. Reads only. Throws when anything can't be read.
async function plan(db, now) {
  if (voteOpen(now)) return { ready: false, why: RESULT_WAITS_CLOSE };
  const sent = await readNote(db, RESULT_FILE, { strict: true });
  if (sent.started) return { ready: false, why: wentOn(sent), sent: said(sent) };
  const draw = await readNote(db, DRAW_FILE, { strict: true });
  if (!draw.at) return { ready: false, why: RESULT_WAITS_DRAW };
  const winner = lowerEmail(draw.email);
  if (draw.erased || !EMAIL_RE.test(winner)) return { ready: false, why: ERASED };
  // The tally, as Admin's bars count it: the confirmed votes.
  const by = await confirmedVotes(db);
  const votes = Object.fromEntries(VOTE_LOOKS.map((l) => [l, 0]));
  for (const look of by.values()) votes[look] += 1;
  const win = winningLook(votes);
  if (!win?.look) return { ready: false, why: win ? `${win.level.map(lookName).join(" and ")} are level on ${win.votes} votes each, so there is no one winning look to announce.` : "There are no confirmed votes to announce." };
  // Every other confirmed voter, from their own entry.
  const others = (await each([...by.keys()].filter((h) => h !== draw.hash), async (hash) => {
    const note = await readNote(db, voteFile(hash), { strict: true });
    const email = lowerEmail(note.email);
    return note.confirmed && VOTE_LOOKS.includes(note.look) && EMAIL_RE.test(email) && email !== winner ? { email, news: note.news === true } : null;
  })).filter(Boolean);
  const asked = [...new Set(others.filter((o) => o.news).map((o) => o.email))];
  const out = await unsubscribedAmong(db, asked);
  const to = asked.filter((e) => !out.has(e)).sort();
  return { ready: true, winner, look: win.look, share: win.share, to, count: 1 + to.length, skipped: { didNotAsk: others.length - asked.length, unsubscribed: out.size } };
}

// The winner's name from the shop's own records (Admin -> Clients, their orders), as the email would name them:
// offered to Aliana to keep or change. "" when the shop doesn't know it. A nicety: never stops anything.
async function knownName(db, email) {
  try {
    const [c, o] = await Promise.all([
      withEmail(db.from("Clients").select("name,email"), "email", email).limit(5),
      withEmail(db.from("Orders").select("client_name,ship_name,client_email"), "client_email", email).limit(20),
    ]);
    if (c.error) throw c.error;
    if (o.error) throw o.error;
    const names = [...onlyTheirs(c.data, "email", email).map((r) => r.name), ...onlyTheirs(o.data, "client_email", email).flatMap((r) => [r.client_name, r.ship_name])];
    return names.map(publicName).find(Boolean) || "";
  } catch (e) {
    console.warn("Giveaway result: the winner's name wasn't read:", e?.message || e);
    return "";
  }
}

// Every Unsubscribe link can be made: the server has its key (unsubscribe.js linkFor throws without it).
function linksWork() {
  try { linkFor("check@example.com"); return true; } catch { return false; }
}

// "look-vote-result": what the panel shows. { ready: true, look, share, count, voters, skipped, name } (count: the
// winner and the voters, name: the winner's, if the shop knows it), or { ready: false, why, sent? }. Never an email.
export async function adminLookVoteResult(db, now = new Date()) {
  let p;
  try {
    p = await plan(db, now);
    if (p.ready && !linksWork()) throw new Error("no key for the Unsubscribe link");
  } catch (e) {
    console.warn("Giveaway result:", e?.message || e);
    return { ready: false, why: NOT_READY };
  }
  if (!p.ready) return { ready: false, why: p.why, ...(p.sent && { sent: p.sent }) };
  return { ready: true, look: p.look, share: p.share, count: p.count, voters: p.to.length, skipped: p.skipped, name: await knownName(db, p.winner) };
}

// "look-vote-result-send": { count, name } (count: the number the panel showed; name: the winner as Aliana kept or
// typed it, cut to first name and last initial here whatever was typed). { sent: true, at, count, failed, winner,
// noted }, or { sent: false, why: "count", count } when the number changed since (nothing sent: look again).
// Before the close, before the draw, or sent already: refused (409), nothing sent. Can't read: 503, nothing sent.
export async function adminLookVoteResultSend(db, body, mail, now = new Date()) {
  let p;
  try { p = await plan(db, now); } catch (e) {
    console.warn("Giveaway result not sent:", e?.message || e);
    throw new InputError(NOT_READY, 503);
  }
  if (!p.ready) throw new InputError(p.why, 409);
  if (Number(body?.count) !== p.count) return { sent: false, why: "count", count: p.count };
  if (!linksWork()) throw new InputError(NOT_READY, 503);
  const name = publicName(body?.name);
  const started = now.toISOString();
  if (await claimNote(db, RESULT_FILE, { started, look: p.look, share: p.share, to: p.count }, "Giveaway result") === "taken") {
    throw new InputError(wentOn(await readNote(db, RESULT_FILE)), 409);
  }
  let sent = 0, failed = 0, winner = false;
  try {
    await mail.send({ to: p.winner, subject: T.giveawayWinnerSubject(), htmlContent: T.giveawayWinner({ look: p.look, share: p.share }), replyTo: SHOP_EMAIL });
    sent += 1; winner = true;
  } catch (e) {
    failed += 1;
    console.warn("Giveaway result: the winner's email didn't go through:", noEmail(e?.message || e));
  }
  const subject = T.giveawayResultSubject(p.look);
  await each(p.to, async (email) => {
    try {
      await mail.send({ to: email, subject, htmlContent: T.giveawayResult({ look: p.look, share: p.share, name, unsubscribe: linkFor(email) }) });
      sent += 1;
    } catch (e) {
      failed += 1; // the person is never named in the log, even inside the mail service's answer
      console.warn("Giveaway result: an email didn't go through:", noEmail(e?.message || e));
    }
  });
  let noted = true;
  try { await writeNote(db, RESULT_FILE, { started, at: started, look: p.look, share: p.share, to: p.count, sent, failed, winner }, "Giveaway result"); } catch (e) {
    noted = false;
    console.warn("Giveaway result: sent, but how it ended wasn't noted:", e?.message || e);
  }
  return { sent: true, at: started, count: sent, failed, winner, noted };
}
