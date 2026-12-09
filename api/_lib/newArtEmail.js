import crypto from "crypto";
import { InputError } from "./errors.js";
import * as T from "./emails.js";
import { ADMIN_EMAIL } from "./adminSecret.js";
import { PAID_STATUSES } from "./artworks.js";
import { claimNote, listNotes, readNote, writeNote } from "./systemNote.js";
import { linkFor, unsubscribedAmong } from "./unsubscribe.js";
import { unsubscribeLink } from "../../src/lib/unsubscribeLink.js";
import { SHOP_EMAIL } from "../../src/lib/shopEmail.js";
import { FIRST_CHOICE, GROUPS, LIKES, UNSUB, cleanChoice, fits } from "../../src/lib/newArt.js";

// "Tell collectors" (Andy, 2026-12-02, his yes to: "Collectors Room members get one short, elegant
// email with the new piece's picture and a link. Every email has an unsubscribe link. You see pictures
// before anything goes live." -> "112bm build it yes ! good catch !"). Admin-only (api/admin.js, behind
// the admin login), and only on Aliana's press: saving a piece never sends anything (a draft, an edit or a
// second save would each send one).
//  - WHO gets it: the groups Aliana ticks as she sends (Andy, 2026-12-09: "Aliana should be able to select
//    A or B or All or etc etc !!"), the groups and their counts: src/lib/newArt.js GROUPS. Each is one the
//    shop's records really show, and one whose people asked to hear from the shop or bought from it:
//      bought ........ a paid order (Orders, status paid / shipped / delivered; PAID_STATUSES). Privacy
//                      says a buyer may hear of new pieces, with an Unsubscribe link in each.
//      room .......... signed in to the Collectors Room (a sign-in that is not a buyer's, used at least
//                      once), or given its password (Clients.password).
//      asked ......... the Room's "Request Access" (Leads source "collectors-request").
//      club .......... the home page's "Join the Collectors Club" ("collectors-section"): "get first access
//                      to new works ... Unsubscribe anytime".
//      firstlook ..... a sold piece's "Get first look at Aliana's next piece" ("first-look"; FirstLook.jsx,
//                      Andy, 2026-12-02, "120bm build it"); firstlook-same: those who asked on a piece of
//                      the new piece's own category.
//    And, ticked on top of any of them, "only people who like <its category>": they bought one, asked for a
//    first look on one, or have one in a saved cart.
//    NOT offered, on purpose: welcome-gift sign-ups (they gave an email for a coupon; Privacy keeps it "so
//    that the code works at checkout"), carts left and checkouts not finished (they gave it to buy; Privacy
//    promises at most a coupon), messages and price questions (Requests), and leads typed in by hand
//    ("manual": nobody knows what they agreed to). Their saved carts only ever narrow a group, never add.
//    A Leads row keeps the door it was first made by, so a later door (and the category a first look was
//    asked on) is kept in a small private note per person (JOINED_DIR, joinNewArt).
//  - Each person ONCE, however many groups they are in; never the shop itself.
//  - Never anyone on the shop's ONE "no more emails" list: the Unsubscribe link (unsubscribe.js), the same
//    list the coupons go by. Each email carries the person's own link, and pressing it stops both. Admin is
//    told how many were skipped for it, so Aliana sees it work.
//  - ONCE per piece: Send first claims the piece's note (systemNote.js claimNote); of two taps or two
//    tabs, only one can, and the other is told when it went. The note then says how many it went to, and
//    the groups picked, which Admin offers again next time.
//  - Anything that can't be read (any group's list, the "no more" notes, the pieces already sent) or the
//    server's key for the links: nothing is sent, and Admin says so in words.
//  - A test copy goes to the shop's own inbox only, on its own press; it never counts as sending.
// No email is kept with what was sent: only when, how many, and the groups picked.
// Erase (Admin -> Privacy, erasePerson.js) deletes a person's Leads rows and their JOINED note, and a kept
// sale loses its email, so an erased person is in no group again; their "no more emails" note stays.
export const DOORS = ["collectors-section", "collectors-request", "first-look"];
const DOOR_GROUP = { "collectors-section": "club", "collectors-request": "asked", "first-look": "firstlook" };
const bit = (key) => GROUPS.find(g => g.key === key).bit;
const IN_A_GROUP = GROUPS.reduce((m, g) => m | g.bit, 0);

// Private notes (systemNote.js). *_DIR: tests/erasePerson.test.js finds every note folder by that name.
const JOINED_DIR = "newart-joined";
const SENT_DIR = "newart-sent";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PAGE = 1000;
const USERS_PAGE = 200;
const MAX_LIKES = 20;
const AT_ONCE = 4;
const lower = (s) => String(s ?? "").trim().toLowerCase();
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
export const joinedFile = (email) => `${JOINED_DIR}/${crypto.createHash("sha256").update(`fonkiart-newart-joined:${lower(email)}`).digest("hex")}.json`;
const sentFile = (id) => `${SENT_DIR}/${id}.json`;
export const NOT_READY = "Nothing can be sent right now: the shop couldn't check who asked not to get emails. Please try again in a minute.";

// Runs fn on each, AT_ONCE at a time; the answers in order.
async function each(list, fn, atOnce = AT_ONCE) {
  const out = new Array(list.length);
  let next = 0;
  const worker = async () => { while (next < list.length) { const i = next++; out[i] = await fn(list[i], i); } };
  await Promise.all(Array.from({ length: Math.min(atOnce, list.length) }, worker));
  return out;
}

// ── joining ──────────────────────────────────────────────────────

// A piece's category, as the shop has it ("" when there is none, or it can't be read: joining never waits on it).
async function categoryOf(db, piece) {
  const id = String(piece ?? "");
  if (!/^\d{1,20}$/.test(id)) return "";
  try {
    const { data, error } = await db.from("Artworks").select("category").eq("id", id).maybeSingle();
    if (error) throw new Error(error.message);
    return String(data?.category ?? "").trim().slice(0, 80);
  } catch (e) {
    console.warn("first look: the piece's category wasn't read:", e?.message || e);
    return "";
  }
}

// Someone came in by one of the DOORS (email: lower case, checked). A new Leads row when they have none.
// Their private JOINED note when the row doesn't say it all: on the list another way (a welcome coupon, a
// cart) or by another door, and the category of the sold piece a first look was asked on (piece: its id).
// Nothing is written when nothing is new. Throws when it can't be read or written.
export async function joinNewArt(db, email, door, { piece } = {}, now = new Date()) {
  const { data: rows, error } = await db.from("Leads").select("id,source").eq("email", email).limit(10);
  if (error) throw error;
  const like = door === "first-look" ? await categoryOf(db, piece) : "";
  if (!rows?.length) {
    const { error: insErr } = await db.from("Leads").insert([{ email, source: door, coupon_code: null, coupon_used: false }]);
    if (insErr) throw insErr;
    if (!like) return;
  } else if (rows.some(r => r.source === door) && !like) return;
  const file = joinedFile(email);
  const note = await readNote(db, file, { strict: true });
  const doors = isObj(note.doors) ? { ...note.doors } : {};
  const likes = Array.isArray(note.likes) ? note.likes.map(String) : [];
  const knew = likes.some(k => lower(k) === lower(like));
  if (doors[door] && (!like || knew)) return;
  doors[door] ||= now.toISOString();
  if (like && !knew) likes.push(like);
  await writeNote(db, file, { email, doors, likes: likes.slice(-MAX_LIKES) }, "new-art note");
}

// ── who: every person in any group, as one number each ──────────

// A whole table, a page at a time. read() is that table's own query, written out in full where it is called so
// tools/schema-extract.mjs can follow every column. Throws when it can't be read.
async function everyRow(table, read) {
  const out = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await read().order("id", { ascending: true }).range(from, from + PAGE - 1);
    if (error) throw new Error(`${table} read: ${error.message}`);
    out.push(...(data || []));
    if ((data || []).length < PAGE) return out;
  }
}

// Who signed in to the Collectors Room: a sign-in that isn't a buyer's (src/lib/landing.js sends any
// other to the Room), used at least once. Throws when the sign-ins can't all be read.
async function roomSignIns(db) {
  const out = [];
  for (let page = 1; page <= 100; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: USERS_PAGE });
    if (error) throw new Error(`sign-ins read: ${error.message}`);
    const users = data?.users || [];
    for (const u of users) if (u.last_sign_in_at && u.user_metadata?.role !== "buyer") out.push(u.email);
    if (users.length < USERS_PAGE) return out;
  }
  throw new Error("sign-ins read: more than can be counted");
}

async function joinedNotes(db) {
  const names = (await listNotes(db, JOINED_DIR)).filter(n => /^[0-9a-f]{64}\.json$/.test(n));
  return each(names, (n) => readNote(db, `${JOINED_DIR}/${n}`, { strict: true }));
}

// Everyone in any group for this piece: Map of email (lower case) -> their number (src/lib/newArt.js: the
// groups' bits, LIKES, UNSUB). Never the shop itself. Throws when anything can't be read.
export async function audience(db, art) {
  const kind = lower(art?.category);
  const [arts, leads, orders, clients, signIns, joined] = await Promise.all([
    everyRow("Artworks", () => db.from("Artworks").select("id,title,category")),
    everyRow("Leads", () => db.from("Leads").select("email,source,cart")),
    everyRow("Orders", () => db.from("Orders").select("client_email,item_title").in("status", [...PAID_STATUSES])),
    everyRow("Clients", () => db.from("Clients").select("email").not("password", "is", null)),
    roomSignIns(db),
    joinedNotes(db),
  ]);
  const kindById = new Map(arts.map(a => [String(a.id), lower(a.category)]));
  const kindByTitle = new Map(arts.map(a => [lower(a.title), lower(a.category)]));
  const masks = new Map();
  const add = (email, b) => { const e = lower(email); if (e.length <= 254 && EMAIL_RE.test(e)) masks.set(e, (masks.get(e) || 0) | b); };
  const liked = (email, k) => { if (kind && k === kind) add(email, LIKES); };
  for (const l of leads) {
    if (DOOR_GROUP[l.source]) add(l.email, bit(DOOR_GROUP[l.source]));
    for (const p of Array.isArray(l.cart) ? l.cart : []) liked(l.email, kindById.get(String(p?.id)));
  }
  for (const o of orders) { add(o.client_email, bit("bought")); liked(o.client_email, kindByTitle.get(lower(o.item_title))); }
  for (const c of clients) add(c.email, bit("room"));
  for (const e of signIns) add(e, bit("room"));
  for (const n of joined) {
    for (const door of Object.keys(isObj(n.doors) ? n.doors : {})) if (DOOR_GROUP[door]) add(n.email, bit(DOOR_GROUP[door]));
    for (const k of Array.isArray(n.likes) ? n.likes : []) if (kind && lower(k) === kind) add(n.email, LIKES | bit("firstlook-same"));
  }
  masks.delete(lower(ADMIN_EMAIL));
  masks.delete(lower(SHOP_EMAIL));
  for (const [e, m] of masks) if (!(m & IN_A_GROUP)) masks.delete(e); // a cart or a like alone is no group
  const out = await unsubscribedAmong(db, [...masks.keys()]);
  for (const e of out) masks.set(e, masks.get(e) | UNSUB);
  return masks;
}

// Who it goes to for this choice: lower case, each once, sorted; never anyone who said no.
export const sendList = (masks, choice) => [...masks].filter(([, m]) => fits(m, choice) && !(m & UNSUB)).map(([e]) => e).sort();
// What Admin gets: one number per person, sorted, never an email.
const numbers = (masks) => [...masks.values()].sort((a, b) => a - b);

// ── what was sent ────────────────────────────────────────────────

// A piece's note as Admin shows it: { started, at, to, sent, failed, choice }. at: null while it hasn't
// finished (or the note of how it ended couldn't be saved): it is never sent again either way.
const said = (note) => ({ started: note?.started || null, at: note?.at || null, to: note?.to ?? null, sent: note?.sent ?? null, failed: note?.failed ?? 0,
  ...(note?.choice && { choice: cleanChoice(note.choice) }) });

// Every piece told about, by id. Throws when it can't be read.
export async function sentPieces(db) {
  const names = (await listNotes(db, SENT_DIR)).filter(n => /^\d{1,20}\.json$/.test(n));
  const notes = await each(names, async (n) => [n.slice(0, -5), await readNote(db, `${SENT_DIR}/${n}`, { strict: true })]);
  return Object.fromEntries(notes.map(([id, note]) => [id, said(note)]));
}

// The groups Aliana picked the last time she sent one: offered again (FIRST_CHOICE before the first).
export function lastChoice(sent) {
  const last = Object.values(sent || {}).filter(n => n.choice && n.started).sort((x, y) => Date.parse(y.started) - Date.parse(x.started))[0];
  return last ? last.choice : cleanChoice(FIRST_CHOICE);
}

// ── the piece ────────────────────────────────────────────────────

function pieceId(value) {
  const id = String(value ?? "");
  if (!/^\d{1,20}$/.test(id)) throw new InputError("Bad piece");
  return id;
}

// The piece as the shop has it, if the collectors may be told about it: for sale, with a picture, and
// Aliana's own (the email says it is hers), never a children's piece.
async function pieceFor(db, id) {
  const { data, error } = await db.from("Artworks").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`Artworks read: ${error.message}`);
  if (!data) throw new InputError("That piece isn't in the shop anymore.", 404);
  if (data.isSold) throw new InputError("That piece is sold, so there is nothing new to tell.", 409);
  if (!data.image) throw new InputError("That piece has no picture yet. Add one first.", 409);
  if (data.isChildren) throw new InputError("This email says the piece is Aliana's, so it isn't for the children's pieces.", 409);
  return data;
}

// What the collectors get, for this person's link.
export const emailFor = (art, unsubscribe) => ({ subject: T.newArtSubject(art), htmlContent: T.newArt({ art, unsubscribe, contact: SHOP_EMAIL }) });

// Every link can be made: the server has its key (unsubscribe.js linkFor throws without it).
function linksWork() {
  try { linkFor("check@example.com"); return true; } catch { return false; }
}

// ── Admin's asks ─────────────────────────────────────────────────

// What Aliana picked, as sent: known groups only, and at least one.
function choiceOf(body) {
  const choice = cleanChoice(body?.choice);
  if (!choice.groups.length) throw new InputError("Tick at least one group to send to.");
  return choice;
}

// "newart-status": { ready: true, sent } (sent: by piece id), or { ready: false, why, sent: {} } when
// anything can't be read. Asked when Admin -> Artworks opens: it reads no list of people.
export async function newArtStatus(db) {
  try {
    const sent = await sentPieces(db);
    if (!linksWork()) throw new Error("no key for the Unsubscribe link");
    return { ready: true, sent };
  } catch (e) {
    console.warn("new-art status:", e?.message || e);
    return { ready: false, why: NOT_READY, sent: {} };
  }
}

// "newart-preview": { id } -> { ready: true, subject, html, category, people, choice }: the email as a
// collector gets it (its Unsubscribe link here goes nowhere: the real ones are made as each email goes),
// one number per person in any group (Admin counts them with src/lib/newArt.js tally), and the groups to
// tick at first (lastChoice). Already sent: { ..., sent }. Can't be read: { ready: false, why }.
export async function newArtPreview(db, body) {
  const id = pieceId(body?.id);
  const art = await pieceFor(db, id);
  const { subject, htmlContent } = emailFor(art, unsubscribeLink("https://fonkiart.com", "preview"));
  let masks, sent;
  try {
    [masks, sent] = await Promise.all([audience(db, art), sentPieces(db)]);
    if (!linksWork()) throw new Error("no key for the Unsubscribe link");
  } catch (e) {
    console.warn("new-art preview:", e?.message || e);
    return { ready: false, why: NOT_READY, subject, html: htmlContent };
  }
  const category = String(art.category ?? "").trim();
  return { ready: true, subject, html: htmlContent, category, people: numbers(masks), choice: lastChoice(sent), ...(sent[id] && { sent: sent[id] }) };
}

// "newart-test": { id } -> { sent: true, to: "shop" }: one copy, exactly as a collector gets it, to the
// shop's own inbox, subject marked "Test copy". Its Unsubscribe link is the preview's, so pressing it
// changes nothing. Never counts as the piece's send.
export async function newArtTest(db, body, mail) {
  const id = pieceId(body?.id);
  const art = await pieceFor(db, id);
  const { subject, htmlContent } = emailFor(art, unsubscribeLink("https://fonkiart.com", "preview"));
  await mail.send({ to: ADMIN_EMAIL, subject: `Test copy · ${subject}`, htmlContent });
  return { sent: true, to: "shop" };
}

// "newart-send": { id, choice: { groups, likes }, count } (count: the number Admin showed for that choice).
// { sent: true, at, count, failed, noted, choice }, or { sent: false, why: "count", count } when the
// number changed since (nothing sent: look again), or { sent: false, why: "already", note } when this
// piece went already (note: as newArtStatus gives it). Anything that can't be read or claimed: it throws,
// and nothing was sent.
export async function newArtSend(db, body, mail, now = new Date()) {
  const id = pieceId(body?.id);
  const choice = choiceOf(body);
  const art = await pieceFor(db, id);
  let to;
  try { to = sendList(await audience(db, art), choice); } catch (e) {
    console.warn("new-art email not sent:", e?.message || e);
    throw new InputError(NOT_READY, 503);
  }
  if (!to.length) throw new InputError("Nobody to tell in the groups ticked.", 409);
  if (Number(body?.count) !== to.length) return { sent: false, why: "count", count: to.length };
  if (!linksWork()) throw new InputError(NOT_READY, 503);
  const started = now.toISOString();
  const claim = await claimNote(db, sentFile(id), { piece: art.title, started, to: to.length, choice }, "new-art note");
  if (claim === "taken") return { sent: false, why: "already", note: said(await readNote(db, sentFile(id))) };
  let sent = 0, failed = 0;
  await each(to, async (email) => {
    try {
      const m = emailFor(art, linkFor(email));
      await mail.send({ to: email, subject: m.subject, htmlContent: m.htmlContent });
      sent += 1;
    } catch (e) {
      failed += 1; // the person is never named in the log, even inside the mail service's answer
      console.warn("a new-art email didn't go through:", String(e?.message || e).replace(/[^\s@"'<>]+@[^\s@"'<>]+/g, "[email]").slice(0, 200));
    }
  });
  let noted = true;
  try { await writeNote(db, sentFile(id), { piece: art.title, started, at: started, to: to.length, sent, failed, choice }, "new-art note"); } catch (e) {
    noted = false;
    console.warn("new-art email: sent, but how it ended wasn't noted:", e?.message || e);
  }
  return { sent: true, at: started, count: sent, failed, noted, choice };
}
