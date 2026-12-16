import { adminAction } from "./adminDb";
import { guessContact, tidyText, doubtfulKeys } from "./pasteContact";
import { stateCode, isUsCountry } from "./usStates";
import { shrinkPicture } from "./pictureText";

// The handwriting reader, Admin's side (Andy, 2026-12-16, 291a: "build it for handwritten notes only. Screenshots and
// typed text stay on the free reader"; "the picture reading should be smarter!!"). After this device's free reader
// (src/lib/readPicture.js) has read a picture:
//   a screenshot, or a photo it read cleanly (a name, a street, a city or ZIP, no word it doubted): nothing more;
//   a PHOTO it is unsure of, when DEMAS's key is set: the photo, made small here (at most 1568 px, a JPEG), goes once
//   to Claude, Anthropic's AI, through Admin's own server (api/_lib/aiReader.js), and what it read fills the boxes.
// Nothing is invented: a field Claude could not read stays empty, and the ones it was unsure of are named, as before.
// Any failure (no key, no answer in time, a refusal, an answer that doesn't make sense) keeps the free reader's result,
// with one calm line. Nothing is kept, and the picture and what it says are never logged.
//
//   aiReaderOn()                     -> true when the server holds DEMAS's key (asked once a visit; never the key)
//   needsAi(text, doubts)            -> true when the free reader's text is not enough on its own
//   smarterRead(file, got, { onSend }) -> null (the free reader's result stands), { ai } or { failed }:
//       got: the free reader's { text, doubts, photo }; onSend(): told just before the photo goes out.
//       ai: { fields, unsure, text, tokens, cost }; failed: the calm line to show.
//   costWords(usd)                   -> "about 1/30 of a cent"
//   aiFacts(cost?)                   -> the four facts behind its "?": what, why, how much, up to how much
export const KEYS = ["first", "last", "email", "phone", "street", "city", "state", "zip", "country"];
// Claude Haiku 5.5, US dollars per million tokens (Anthropic's price, checked 2026-12-16).
export const PRICE = { in: 0.1, out: 0.5 };
export const CALM = "The handwriting reader couldn't help with this one just now, so the boxes hold what this device read.";

let status = null;
export function aiReaderOn() {
  // A check that failed is not kept: the next picture asks again.
  status ||= adminAction("ai-status").then((r) => r?.on === true, () => { status = null; return false; });
  return status;
}

export function needsAi(text, doubts = []) {
  const { fields } = guessContact(tidyText(String(text || "")), { picture: true });
  return doubtfulKeys(fields, doubts).length > 0 || !fields.first || !fields.street || !(fields.city || fields.zip);
}

// Claude's fields, as the form writes them: the state as its two letters, a US address's country, and the boxes it is
// unsure of, plus any that can't be right (a 4-digit US ZIP, a state that isn't one).
export function asForm(read) {
  const fields = {};
  for (const k of KEYS) {
    const v = String(read?.fields?.[k] ?? "").replace(/\s+/g, " ").trim();
    if (v) fields[k] = v;
  }
  if (fields.state && (!fields.country || isUsCountry(fields.country))) fields.state = stateCode(fields.state) || fields.state;
  if (!fields.country && fields.state && stateCode(fields.state) && /^\d{5}(-\d{4})?$/.test(fields.zip || "")) fields.country = "USA";
  const said = (Array.isArray(read?.unsure) ? read.unsure : []).filter((k) => KEYS.includes(k));
  const unsure = [...new Set([...said, ...doubtfulKeys(fields, [])])];
  return { fields, unsure };
}

export async function smarterRead(file, got, { onSend } = {}) {
  try {
    if (!file || !got?.photo || !needsAi(got.text, got.doubts)) return null;
    if (!(await aiReaderOn())) return null;
  } catch {
    return null;
  }
  try {
    onSend?.();
    const pic = await shrinkPicture(file);
    const r = await adminAction("ai-read", { image: pic.data, media: pic.media });
    if (!r?.ok) return { failed: CALM };
    const { fields, unsure } = asForm(r);
    if (!Object.keys(fields).length) return { failed: CALM };
    const lines = (Array.isArray(r.lines) ? r.lines : []).map(String);
    return { ai: { fields, unsure, text: lines.length ? lines.join("\n") : KEYS.filter((k) => fields[k]).map((k) => fields[k]).join("\n"), tokens: r.tokens || null, cost: Number(r.cost) || 0 } };
  } catch {
    return { failed: CALM };
  }
}

// A cost in plain words: "about 1/30 of a cent", or cents once it reaches one.
export function costWords(usd) {
  const cents = Number(usd) * 100;
  if (!(cents > 0)) return "a fraction of a cent";
  if (cents >= 1) { const n = cents.toFixed(1).replace(/\.0$/, ""); return `about ${n} cent${n === "1" ? "" : "s"}`; }
  return `about 1/${Math.max(2, Math.round(1 / cents))} of a cent`;
}

// The four facts (Andy, 2026-12-14: "if there's a fee or something to use the admin should know how much what why for up
// to how much"). cost: what one picture really cost, when there is one to show. Never a dollar cap of our own: the
// limit is the monthly one DEMAS sets on its Claude account.
export const TYPICAL = "about 1/30 of a cent";
export function aiFacts(cost) {
  const one = Number(cost) > 0 ? `this picture cost $${Number(cost).toFixed(5)}, ${costWords(cost)}` : `${TYPICAL} a picture`;
  return [
    ["What", "Claude, Anthropic's AI, reads a handwritten note and fills in the boxes, for you to check against the picture before saving."],
    ["Why", "the free reader on this device reads screenshots and typed messages well, but not handwriting. Only a photo it can't read goes to Claude; screenshots never do."],
    ["How much", `${one}, paid from DEMAS's Claude account.`],
    ["Up to how much", "DEMAS sets a monthly spending limit on that account. If it is ever reached, the free reader simply carries on alone."],
  ];
}
