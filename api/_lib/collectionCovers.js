import { readNote, writeNote } from "./systemNote.js";
import { InputError } from "./errors.js";

// The cover photo of each collection, chosen in Admin -> Settings -> Collection Covers (Andy, 2026-12-09:
// "Please add an option for admin to be able to choose a cover foto for each category . Like this photo of
// many key lime pies instead of random or the last picture"). Kept as one small note in the server's own
// private Storage (systemNote.js), so no database change is needed: { "<collection>": "<photo address>" }.
// A collection with no entry shows what it always did, its newest piece (src/lib/collectionCovers.js).
//  - The shop reads them with GET /api/store?op=covers: only this cleaned list, never the note itself.
//    A note that is missing or can't be read is simply "none chosen": the page never fails for it.
//  - Admin reads them strictly (a note there but unreadable is an error, so a save never writes over it)
//    and saves one collection at a time: the photo must be one of that collection's OWN pieces' photos,
//    sold pieces included; null takes the collection back to automatic.
export const COVERS_NOTE = "collection-covers.json";
const MAX_COVERS = 200;
const MAX_NAME = 200;
const MAX_SRC = 2000;

const isName = (k) => typeof k === "string" && k.trim() !== "" && k.length <= MAX_NAME;
const isSrc = (v) => typeof v === "string" && v.trim() !== "" && v.length <= MAX_SRC;

// Only "collection" -> "photo address" pairs, at most 200: anything else in the note is left out.
export function cleanCovers(note) {
  const out = {};
  if (!note || typeof note !== "object" || Array.isArray(note)) return out;
  for (const [k, v] of Object.entries(note)) {
    if (Object.keys(out).length >= MAX_COVERS) break;
    if (isName(k) && isSrc(v)) out[k] = v;
  }
  return out;
}

// Every photo of a piece: its photos, else its one picture.
const photosOf = (row) => (Array.isArray(row?.images) && row.images.length ? row.images : row?.image ? [row.image] : []).filter(isSrc);

// The shop's read (public): never throws for the note.
export async function opCovers(db) {
  return { covers: cleanCovers(await readNote(db, COVERS_NOTE)) };
}

// Admin's read.
export async function adminCovers(db) {
  return { covers: cleanCovers(await readNote(db, COVERS_NOTE, { strict: true })) };
}

export const NOT_ITS_PHOTO = "That photo isn't one of this collection's pieces any more. Close this, then choose again.";

// One collection's cover: body { category, image } (image null: back to automatic). Answers every cover.
export async function adminCoverSet(db, body = {}) {
  const category = typeof body.category === "string" ? body.category : "";
  if (!isName(category)) throw new InputError("Which collection? Choose one from the list.");
  const image = body.image ?? null;
  if (image !== null) {
    if (!isSrc(image)) throw new InputError(NOT_ITS_PHOTO);
    const { data, error } = await db.from("Artworks").select("image, images").eq("category", category);
    if (error) throw new Error(`the collection's pieces couldn't be read: ${error.message || error}`);
    if (!(data || []).some((row) => photosOf(row).includes(image))) throw new InputError(NOT_ITS_PHOTO);
  }
  const covers = cleanCovers(await readNote(db, COVERS_NOTE, { strict: true }));
  if (image === null) delete covers[category];
  else covers[category] = image;
  await writeNote(db, COVERS_NOTE, covers, "collection covers");
  return { covers };
}
