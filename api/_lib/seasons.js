import { readNote, writeNote } from "./systemNote.js";
import { InputError } from "./errors.js";

// Aliana's seasons switches (the owner, 2026-12-09: "Also i want to add seasonal feelings.... Put aome Xmas snow and
// gifts falling / New year,St Patrick, easter, etc etc / V1 for now will be official"), from Admin -> Settings ->
// Seasons. Kept as one small note in the server's own private Storage (systemNote.js), as the collection covers are,
// so no database change: { on: <the master switch>, off: [<the seasons switched off>] }. With no note, every season is
// on. The shop's rule for which season falls when: src/lib/seasons.js (its SEASON_KEYS must match these).
//  - The shop reads them with GET /api/store?op=seasons: only this cleaned answer, never the note itself. A note that
//    is there but can't be read is an error, so the shop shows nothing rather than overrule an Off it couldn't read.
//  - Admin reads them the same way, and saves one switch at a time.
export const SEASONS_NOTE = "seasons.json";
export const SEASON_KEYS = ["christmas", "newyear", "valentines", "stpatricks", "easter", "mothers", "july4", "halloween", "thanksgiving"];

// { on, off } only: the master switch is on unless it was saved off; off lists known seasons only, in their order.
export function cleanSeasons(note) {
  const n = note && typeof note === "object" && !Array.isArray(note) ? note : {};
  const off = Array.isArray(n.off) ? SEASON_KEYS.filter((k) => n.off.includes(k)) : [];
  return { on: n.on !== false, off };
}

const read = async (db) => cleanSeasons(await readNote(db, SEASONS_NOTE, { strict: true }));

// The shop's read (public) and Admin's: the same cleaned switches.
export async function opSeasons(db) { return { seasons: await read(db) }; }
export async function adminSeasons(db) { return { seasons: await read(db) }; }

// One switch: body { on } for the master switch, or { season, on } for one season. Answers every switch.
export async function adminSeasonsSet(db, body = {}) {
  if (typeof body.on !== "boolean") throw new InputError("On or off? Choose one.");
  const season = body.season ?? null;
  if (season !== null && !SEASON_KEYS.includes(season)) throw new InputError("Which season? Choose one from the list.");
  const now = await read(db);
  if (season === null) now.on = body.on;
  else now.off = SEASON_KEYS.filter((k) => (k === season ? !body.on : now.off.includes(k)));
  await writeNote(db, SEASONS_NOTE, now, "seasons");
  return { seasons: now };
}
