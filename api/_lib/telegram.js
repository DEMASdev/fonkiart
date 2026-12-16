import crypto from "crypto";
import { InputError } from "./errors.js";
import { claimNote, keepFile, listNotes, readNote, removeNotes, signedLink, writeNote } from "./systemNote.js";
import { siteUrl } from "./site.js";
// The same reading of a collector's details as Admin's paste box: imported, never copied.
import { guessContact } from "../../src/lib/pasteContact.js";

// A collector's details sent to the shop's Telegram bot land in Admin as a DRAFT to check and save (Andy, 2026-12-16:
// "a way through whatsapp or telegram or whichever way to do so / only admin / for example i msg x number with structure
// name / lastname / address / phone / email"). Telegram, because it is free and needs no business account or second number.
//
// Only Admin, by PAIRING: Admin -> Settings -> Telegram -> Connect sets the bot's webhook and shows a 6-digit code, good
// for 15 minutes and 5 tries; "/start <code>" sent to the bot pairs that chat. At most 3 chats. Any chat that is not paired
// gets NO answer and nothing of it is kept, so the bot never says whose it is.
// A paired chat sends:
//   - text: read by guessContact (src/lib/pasteContact.js), plus "Piece: <title>" and "Price: 500" (or "$500") lines for
//     the order; the bot answers at once with what it understood;
//   - a picture (a screenshot or a photo, 10 MB at most): kept privately (system/intake/<id>.<ext>); it is read later,
//     in Admin's own browser, by the picture reader (src/lib/readPicture.js). No outside AI, no paid service.
// Nothing reaches the real Clients or Orders until Aliana presses the form's own Save; Save or Discard deletes the draft.
//
// The bot's key comes ONLY from process.env.TELEGRAM_BOT_TOKEN, set by Andy in Vercel; until it is there everything says
// "not connected yet" and does nothing. Telegram's own secret header (X-Telegram-Bot-Api-Secret-Token) proves each call
// is Telegram's: it is made from the key with an HMAC, so no second key is needed; a call without it is refused (401) and
// does nothing. The key is never logged, never stored, never sent to the browser.
//
// Kept with the shop's private notes (systemNote.js, bucket "system"); no table, no schema change:
const PAIRING_NOTE = "telegram.json";   // { bot, hooked, chats: [{ id, name, at }], code: { hash, until, tries } | null }
export const INTAKE_DIR = "intake";     // <id>.json: a draft; <id>.<ext>: its picture

export const MAX_CHATS = 3;
export const MAX_WAITING = 30;
export const CODE_MINUTES = 15;
const CODE_TRIES = 5;
export const MAX_PICTURE = 10 * 1024 * 1024;
const MAX_TEXT = 2000;
const API = "https://api.telegram.org";
const PICTURE_TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };
const EXT_TYPES = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" };
const ID_RE = /^\d{1,20}-\d{1,12}$/;

export const botToken = () => String(process.env.TELEGRAM_BOT_TOKEN || "").trim();
// The secret Telegram sends back on every webhook call: made from the key, letters and digits only (Telegram's rule).
export const webhookSecret = (token) => crypto.createHmac("sha256", token).update("fonkiart-telegram-webhook").digest("hex");
const sha = (s) => crypto.createHash("sha256").update(s, "utf8").digest();
const sameSecret = (got, want) => crypto.timingSafeEqual(sha(String(got || "")), sha(want));
const codeHash = (code) => crypto.createHash("sha256").update(`fonkiart-telegram-code:${code}`).digest("hex");

// Telegram's Bot API. Its answers' words are passed on; the key (part of every address) never is.
export function telegramApi(token, { fetch: get = globalThis.fetch } = {}) {
  const hide = (s) => String(s ?? "").split(token).join("…").slice(0, 200);
  const call = async (method, params = {}) => {
    let res;
    try {
      res = await get(`${API}/bot${token}/${method}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params), signal: AbortSignal.timeout(9000) });
    } catch { throw Object.assign(new Error(`Telegram didn't answer just now (${method})`), { down: true }); }
    const body = await res.json().catch(() => ({}));
    if (!body?.ok) throw Object.assign(new Error(`Telegram refused ${method}: ${hide(body?.description || res.status)}`), { status: res.status });
    return body.result;
  };
  const file = async (path) => {
    let res;
    try { res = await get(`${API}/file/bot${token}/${path}`, { signal: AbortSignal.timeout(15000) }); } catch { throw new Error("Telegram didn't send the picture just now"); }
    if (!res.ok) throw new Error(`Telegram didn't send the picture (${res.status})`);
    return new Uint8Array(await res.arrayBuffer());
  };
  return { call, file };
}

// ── what a message says ───────────────────────────────────────

// "Piece: Ocean Dream" and "Price: 500" / "$500" lines: the order's part. The rest is the collector's details.
const PIECE_RE = /^\s*(?:piece|artwork|art|item|painting)\s*[:：-]\s*(.+?)\s*$/i;
const PRICE_RE = /^\s*(?:(?:price|amount|total)\s*[:：-]\s*)?(?:US\s*)?\$?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\s*(?:usd|dollars)?\s*$/i;
export function orderLines(text) {
  const keep = [];
  let piece = null, price = null;
  for (const line of String(text || "").split(/\r?\n/)) {
    const p = line.match(PIECE_RE);
    if (p && !piece) { piece = p[1].slice(0, 200); continue; }
    // A price needs its word or its $: a bare number is a ZIP, a phone or a street number.
    const m = /\$|price|amount|total/i.test(line) && line.match(PRICE_RE);
    if (m && price === null) { price = Number(`${m[1].replace(/,/g, "")}${m[2] ? `.${m[2]}` : ""}`); continue; }
    keep.push(line);
  }
  return { text: keep.join("\n").trim(), piece, price };
}

// What it understood, as the bot says it back and Admin's list shows it.
const CONTACT = ["first", "last", "email", "phone", "street", "city"];
export function understood(fields = {}) {
  return CONTACT.some((k) => fields[k]);
}
const money = (n) => `$${Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
export function summaryLines(fields = {}, { piece, price } = {}) {
  const lines = [];
  const name = [fields.first, fields.last].filter(Boolean).join(" ");
  if (name) lines.push(name);
  const place = [fields.city, fields.state].filter(Boolean).join(", ");
  if (place) lines.push(place);
  if (fields.phone) lines.push(fields.phone);
  if (fields.email) lines.push(fields.email);
  if (piece || price != null) lines.push(`Piece: ${[piece, price != null ? money(price) : ""].filter(Boolean).join(", ")}`);
  return lines;
}

const adminLink = (site) => `${site}/#/admin`;
export const EXAMPLE = "Jane\nSmith\n12 Ocean Drive, Miami, FL 33139\n+1 305 555 0100\njane@example.com";
const HOW = `Send a collector's details in five lines, like this:\n\n${EXAMPLE}\n\nAdd "Piece: <title>" and "Price: 500" for an order. A screenshot or a photo of their message works too.`;
export const REPLIES = {
  paired: (bot) => `Connected to FONKIART's Admin${bot ? ` as @${bot}` : ""}.\n\n${HOW}`,
  already: () => `This chat is already connected to FONKIART's Admin.\n\n${HOW}`,
  help: () => HOW,
  received: (lines, site) => `${lines.join("\n")}\n\nWaiting in Admin for you to check and save.\n${adminLink(site)}`,
  picture: (lines, site) => `Picture received. It is read when you open it in Admin.${lines.length ? `\n\n${lines.join("\n")}` : ""}\n\nWaiting in Admin for you to check and save.\n${adminLink(site)}`,
  nothing: () => `I couldn't find a name, address, phone or email in that.\n\n${HOW}`,
  tooBig: () => "That picture is over 10 MB. Send it as a photo rather than a file, or a screenshot of it.",
  notPicture: () => "That kind of file can't be read. Send a screenshot or a photo (JPG or PNG), or the details as text.",
  full: () => `${MAX_WAITING} are already waiting in Admin. Check and save those first, then send this again.`,
  failed: () => "That didn't reach Admin just now. Please send it again in a minute.",
};

// ── the pairing note ──────────────────────────────────────────

const chatName = (chat = {}) => String([chat.first_name, chat.last_name].filter(Boolean).join(" ") || (chat.username ? `@${chat.username}` : "Telegram")).slice(0, 60);
const pairing = async (db) => {
  const note = await readNote(db, PAIRING_NOTE, { strict: true });
  return { bot: note.bot || null, hooked: note.hooked || null, chats: Array.isArray(note.chats) ? note.chats : [], code: note.code || null };
};
const savePairing = (db, note) => writeNote(db, PAIRING_NOTE, note, "Telegram note");

// ── the webhook: /api/store?op=telegram ───────────────────────

// Telegram calls it with each message sent to the bot. Answers { ok } and nothing else, whatever happens (the bot's
// own answer goes in its own message).
export async function opTelegram(db, req, { api, now = new Date(), site = siteUrl() } = {}) {
  const token = botToken();
  if (!token) return { ok: true, connected: false, said: "Telegram is not connected yet." };
  if (!sameSecret(req.headers?.["x-telegram-bot-api-secret-token"], webhookSecret(token))) throw new InputError("Unauthorized", 401);
  const msg = req.body?.message;
  // A private chat with the bot only: never a group or a channel.
  if (!msg || typeof msg !== "object" || msg.chat?.type !== "private" || msg.chat?.id == null) return { ok: true };
  const tg = api || telegramApi(token);
  const chatId = String(msg.chat.id);
  const text = typeof msg.text === "string" ? msg.text.slice(0, MAX_TEXT) : "";
  const start = text.match(/^\/start(?:@\w+)?(?:\s+(\S+))?\s*$/i);
  const note = await pairing(db);
  const paired = note.chats.some((c) => String(c.id) === chatId);
  const say = (words) => tg.call("sendMessage", { chat_id: msg.chat.id, text: words, link_preview_options: { is_disabled: true } })
    .catch((e) => console.warn("telegram reply:", e?.message || e));

  if (!paired) {
    // Not paired: silence, and nothing of theirs kept. Only "/start <code>" is looked at, and only the code's own count
    // of wrong tries is written (the shop's note), so a code can't be guessed.
    if (!start?.[1] || !note.code) return { ok: true };
    const code = note.code;
    const live = Date.parse(code.until || "") > now.getTime() && (code.tries || 0) < CODE_TRIES;
    if (live && /^\d{6}$/.test(start[1]) && codeHash(start[1]) === code.hash && note.chats.length < MAX_CHATS) {
      await savePairing(db, { ...note, chats: [...note.chats, { id: msg.chat.id, name: chatName(msg.chat), at: now.toISOString() }], code: null });
      await say(REPLIES.paired(note.bot));
      return { ok: true };
    }
    if (live) {
      const tries = (code.tries || 0) + 1;
      await savePairing(db, { ...note, code: tries >= CODE_TRIES ? null : { ...code, tries } });
    }
    return { ok: true };
  }

  if (start) { await say(start[1] ? REPLIES.already() : REPLIES.help()); return { ok: true }; }
  if (/^\//.test(text)) { await say(REPLIES.help()); return { ok: true }; }
  const from = note.chats.find((c) => String(c.id) === chatId)?.name || chatName(msg.chat);
  const id = `${chatId}-${Number(msg.message_id) || 0}`;
  if (!ID_RE.test(id)) return { ok: true };

  const photo = Array.isArray(msg.photo) && msg.photo.length ? msg.photo : null;
  const doc = msg.document && typeof msg.document === "object" ? msg.document : null;
  if (photo || doc) return { ok: true, ...(await takePicture(db, { msg, photo, doc, id, from, tg, say, now, site })) };
  if (!text.trim()) { await say(REPLIES.help()); return { ok: true }; }

  const order = orderLines(text);
  const { fields } = guessContact(order.text);
  if (!understood(fields)) { await say(REPLIES.nothing()); return { ok: true }; }
  if (await waiting(db) >= MAX_WAITING) { await say(REPLIES.full()); return { ok: true }; }
  const draft = { id, at: now.toISOString(), from, kind: "text", text: order.text, piece: order.piece, price: order.price, picture: null, found: found(fields) };
  // Telegram sends a message again when its first call went unanswered: the same message is one draft, answered once.
  if (await claimNote(db, `${INTAKE_DIR}/${id}.json`, draft, "Telegram draft") === "taken") return { ok: true };
  await say(REPLIES.received(summaryLines(fields, order), site));
  return { ok: true, draft: id };
}

// The fields a draft keeps to be found by (Admin's list, Privacy's erase): never the whole guess.
const found = (fields = {}) => Object.fromEntries(["first", "last", "email", "phone", "city", "state"].filter((k) => fields[k]).map((k) => [k, String(fields[k]).slice(0, 200)]));

async function waiting(db) {
  return (await listNotes(db, INTAKE_DIR)).filter((n) => n.endsWith(".json")).length;
}

async function takePicture(db, { msg, photo, doc, id, from, tg, say, now, site }) {
  // A photo comes in several sizes, smallest first: the largest within 10 MB. A file must be a picture.
  const pick = photo ? [...photo].reverse().find((p) => !(Number(p.file_size) > MAX_PICTURE)) : doc;
  if (doc && !/^image\//i.test(String(doc.mime_type || ""))) { await say(REPLIES.notPicture()); return {}; }
  if (!pick?.file_id || Number(pick.file_size) > MAX_PICTURE) { await say(REPLIES.tooBig()); return {}; }
  if (await waiting(db) >= MAX_WAITING) { await say(REPLIES.full()); return {}; }
  const caption = typeof msg.caption === "string" ? msg.caption.slice(0, MAX_TEXT) : "";
  const order = orderLines(caption);
  const { fields } = guessContact(order.text);
  try {
    const file = await tg.call("getFile", { file_id: String(pick.file_id) });
    const ext = String(file?.file_path || "").split(".").pop().toLowerCase();
    const type = photo ? "image/jpeg" : PICTURE_TYPES[String(doc.mime_type).toLowerCase()] ? String(doc.mime_type).toLowerCase() : EXT_TYPES[ext];
    if (!type) { await say(REPLIES.notPicture()); return {}; }
    if (Number(file?.file_size) > MAX_PICTURE) { await say(REPLIES.tooBig()); return {}; }
    const bytes = await tg.file(String(file.file_path));
    if (bytes.length > MAX_PICTURE) { await say(REPLIES.tooBig()); return {}; }
    const picture = `${INTAKE_DIR}/${id}.${PICTURE_TYPES[type]}`;
    await keepFile(db, picture, bytes, type, "Telegram picture");
    const draft = { id, at: now.toISOString(), from, kind: "picture", text: order.text, piece: order.piece, price: order.price, picture, type, found: found(fields) };
    if (await claimNote(db, `${INTAKE_DIR}/${id}.json`, draft, "Telegram draft") === "taken") return {};
    await say(REPLIES.picture(summaryLines(fields, order), site));
    return { draft: id };
  } catch (e) {
    console.warn("telegram picture:", e?.message || e);
    await say(REPLIES.failed());
    return {};
  }
}

// ── Admin -> Settings -> Telegram (behind the admin sign-in, api/admin.js) ──

const NOT_YET = "Telegram is not connected yet: the bot's key isn't on the website.";
const refusedKey = (e) => e?.status === 401 || e?.status === 404;
const plainChats = (chats) => chats.map((c) => ({ id: String(c.id), name: c.name, at: c.at }));

// "telegram": where it stands. quick: true (while a code is showing) asks Telegram nothing.
export async function adminTelegram(db, body = {}, { api } = {}) {
  const token = botToken();
  const note = await pairing(db);
  const out = { connected: false, bot: note.bot, hooked: !!note.hooked, chats: plainChats(note.chats), max: MAX_CHATS, waiting: await waiting(db), problem: null };
  if (!token) return out;
  out.connected = true;
  if (body.quick === true) return out;
  try {
    const me = await (api || telegramApi(token)).call("getMe");
    out.bot = me?.username || out.bot;
  } catch (e) {
    out.problem = refusedKey(e) ? "Telegram doesn't recognise the bot's key. Check TELEGRAM_BOT_TOKEN in Vercel." : "Telegram didn't answer just now. Try again in a minute.";
  }
  return out;
}

// "telegram-connect": the webhook set (with its secret), and a new 6-digit code for 15 minutes.
export async function adminTelegramConnect(db, body = {}, { api, now = new Date(), site = siteUrl() } = {}) {
  const token = botToken();
  if (!token) throw new InputError(NOT_YET, 409);
  const note = await pairing(db);
  if (note.chats.length >= MAX_CHATS) throw new InputError(`${MAX_CHATS} chats are paired already. Remove one first.`, 409);
  const tg = api || telegramApi(token);
  let bot;
  try {
    bot = (await tg.call("getMe"))?.username || null;
    await tg.call("setWebhook", { url: `${site}/api/store?op=telegram`, secret_token: webhookSecret(token), allowed_updates: ["message"] });
  } catch (e) {
    throw new InputError(refusedKey(e) ? "Telegram doesn't recognise the bot's key. Check TELEGRAM_BOT_TOKEN in Vercel." : `Telegram didn't take the connection just now (${e?.message || "no answer"}). Try again in a minute.`, 502);
  }
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
  const until = new Date(now.getTime() + CODE_MINUTES * 60_000).toISOString();
  await savePairing(db, { ...note, bot, hooked: now.toISOString(), code: { hash: codeHash(code), until, tries: 0 } });
  return { bot, code, until, link: bot ? `https://t.me/${bot}?start=${code}` : null, chats: plainChats(note.chats) };
}

// "telegram-remove": { id }: that chat is no longer paired (it can pair again with a new code).
export async function adminTelegramRemove(db, body = {}) {
  const id = String(body.id ?? "");
  const note = await pairing(db);
  const chats = note.chats.filter((c) => String(c.id) !== id);
  if (chats.length !== note.chats.length) await savePairing(db, { ...note, chats });
  return { chats: plainChats(chats) };
}

// ── Admin -> Orders and Clients: "From Telegram (N)" ──────────

const draftId = (value) => {
  const id = String(value ?? "");
  if (!ID_RE.test(id)) throw new InputError("Bad draft");
  return id;
};
const draftOf = async (db, id) => {
  const d = await readNote(db, `${INTAKE_DIR}/${id}.json`, { strict: true });
  if (!d.id) throw new InputError("That one is no longer waiting: it was saved or discarded already.", 404);
  return d;
};

// "intake-list": the drafts waiting, newest first.
export async function adminIntakeList(db) {
  const names = (await listNotes(db, INTAKE_DIR)).filter((n) => n.endsWith(".json"));
  const drafts = [];
  for (const n of names) {
    const d = await readNote(db, `${INTAKE_DIR}/${n}`);
    if (!d?.id) continue;
    drafts.push({ id: d.id, at: d.at, from: d.from, kind: d.kind === "picture" ? "picture" : "text", text: d.text || "", piece: d.piece || null, price: d.price ?? null, found: d.read || d.found || {} });
  }
  drafts.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return { drafts };
}

// "intake-picture": { id }: a link to its picture for 5 minutes, read in Admin's own browser.
export async function adminIntakePicture(db, body = {}) {
  const d = await draftOf(db, draftId(body.id));
  const url = d.picture ? await signedLink(db, d.picture, 300) : null;
  if (!url) throw new InputError("The picture couldn't be fetched just now. Try again in a minute.", 404);
  return { url, type: d.type || null };
}

// "intake-read": { id, found }: what Admin read from its picture (the name, phone, email), so Privacy can find it.
export async function adminIntakeRead(db, body = {}) {
  const id = draftId(body.id);
  const d = await draftOf(db, id);
  const given = body.found && typeof body.found === "object" ? body.found : {};
  const read = Object.fromEntries(["first", "last", "email", "phone", "city", "state"].filter((k) => typeof given[k] === "string" && given[k].trim()).map((k) => [k, given[k].trim().slice(0, 200)]));
  await writeNote(db, `${INTAKE_DIR}/${id}.json`, { ...d, read }, "Telegram draft");
  return { ok: true };
}

// "intake-drop": { id }: saved in the form, or Discard: the draft and its picture deleted.
export async function adminIntakeDrop(db, body = {}) {
  const id = draftId(body.id);
  const d = await readNote(db, `${INTAKE_DIR}/${id}.json`, { strict: true });
  const files = [`${INTAKE_DIR}/${id}.json`];
  if (typeof d.picture === "string" && d.picture.startsWith(`${INTAKE_DIR}/${id}.`)) files.unshift(d.picture);
  await removeNotes(db, files);
  return { ok: true };
}

// ── Admin -> Privacy (erasePerson.js) ─────────────────────────

const EMAILS = /[A-Za-z0-9._%+'-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
// The drafts that name this email (in what was sent, or what Admin read from its picture): [{ file, more, line }].
export async function intakeNotesOf(db, email) {
  const out = [];
  for (const n of (await listNotes(db, INTAKE_DIR)).filter((x) => x.endsWith(".json"))) {
    const file = `${INTAKE_DIR}/${n}`;
    const d = await readNote(db, file, { strict: true });
    const said = [d.text, d.found?.email, d.read?.email].filter(Boolean).join("\n");
    if (!(said.match(EMAILS) || []).some((e) => e.toLowerCase() === email)) continue;
    const day = Date.parse(d.at || "") ? new Date(d.at).toISOString().slice(0, 10) : "no date";
    out.push({ file, more: typeof d.picture === "string" && d.picture.startsWith(`${INTAKE_DIR}/`) ? [d.picture] : [], line: `Sent to the shop's Telegram on ${day}, waiting in Admin to be checked${d.picture ? " (with a picture of their details)" : ""}` });
  }
  return out;
}
