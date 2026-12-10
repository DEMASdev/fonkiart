import { readNote, writeNote } from "./systemNote.js";
import { InputError } from "./errors.js";

// The collections Aliana pins to the top of the shop, in her order (the owner, 2026-12-09: "A, push it live... But
// B if she decides to put something atop"). By itself the shop leads with the collections that have a piece for
// sale and hangs the fully sold ones last (src/lib/byCollection.js); a pinned collection leads before all of them,
// even sold out. Kept as one small note in the server's own private Storage (systemNote.js), as the collection
// covers are, so no database change is needed: { "pins": ["<collection>", ...] }.
//  - The shop reads them with GET /api/store?op=pins: only this cleaned list, never the note itself. A note that
//    is missing or can't be read is simply "none pinned": the shop's own order, and the page never fails for it.
//  - Admin reads them strictly (a note there but unreadable is an error: nothing can be changed until it is read)
//    and saves the whole list at once, in her order: pinning, moving up or down, and unpinning are each one save.
export const PINS_NOTE = "collection-pins.json";
const MAX_PINS = 50;
const MAX_NAME = 200;

const isName = (k) => typeof k === "string" && k.trim() !== "" && k.length <= MAX_NAME;
const keyOf = (k) => k.replace(/\s+/g, " ").trim().toLocaleLowerCase();

// Only names, each once (however its letters are cased), at most 50: anything else in the note is left out.
export function cleanPins(note) {
  const out = [], seen = new Set();
  const list = note && typeof note === "object" && Array.isArray(note.pins) ? note.pins : [];
  for (const name of list) {
    if (out.length >= MAX_PINS) break;
    if (!isName(name) || seen.has(keyOf(name))) continue;
    seen.add(keyOf(name));
    out.push(name);
  }
  return out;
}

// The shop's read (public): never throws for the note.
export async function opPins(db) {
  return { pins: cleanPins(await readNote(db, PINS_NOTE)) };
}

// Admin's read.
export async function adminPins(db) {
  return { pins: cleanPins(await readNote(db, PINS_NOTE, { strict: true })) };
}

export const NOT_A_LIST = "The order wasn't saved: choose the collections from the list, then try again.";

// The whole list, in her order: body { pins: ["<collection>", ...] } ([] unpins them all). Answers the list saved.
export async function adminPinsSet(db, body = {}) {
  const pins = body.pins;
  if (!Array.isArray(pins) || pins.length > MAX_PINS || !pins.every(isName)) throw new InputError(NOT_A_LIST);
  const clean = cleanPins({ pins });
  await writeNote(db, PINS_NOTE, { pins: clean }, "collection pins");
  return { pins: clean };
}
