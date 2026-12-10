// The shop's front room on a phone (the owner, 2026-12-10, on his phone: "So make thumbnails in the phone , for
// example Minis 1. 2. 3. 4. Ladies 1. 2. 3. 4."). In the shop's "All" view each collection hangs as a little wall of
// four, in the shop's own order (src/lib/byCollection.js), with an invitation to step inside. Aliana's chosen cover
// (src/lib/collectionCovers.js) leads its wall, fixed top-left (the owner, 2026-12-10: "for the Folder/category aliana
// should be able to pick the cover"). A collection of more than four turns its other pieces through the wall, a set
// at a time (the owner, 2026-12-10: "A slide show of 4 , if there's more they switch classy tech but nice and
// useful"). The wall itself, its timer and its fades: src/components/FrontRoom.jsx. Pure: no screen, no timers.

export const FOUR = 4;
export const TURN_MS = 4500;   // one full turn of a wall
export const FADE_MS = 700;    // each tile's cross-fade (src/shopGrid.css, frontTileIn)
export const STAGGER_MS = 150; // between one tile's fade and the next
export const PAUSE_MS = 8000;  // a touch holds the wall still this long, then it turns again
export const SWIPE_PX = 40;    // a sideways stroke at least this long is a swipe

// One collection however its name was typed, as src/lib/byCollection.js hangs it.
const keyOf = (name) => String(name ?? "").replace(/\s+/g, " ").trim().toLocaleLowerCase();

// The shop's tab for a wall: the name in the shop's list that is this collection. null: a collection not in the
// list (or pieces with none) has no tab, so no room to step into; its wall turns through all of its pieces instead.
export function tabOf(wall, categories = []) {
  if (!wall?.key) return null;
  return (categories || []).find((c) => keyOf(c) === wall.key) ?? null;
}

// The wall: { fixed, rest, per, sets, count }.
// pieces: the wall's pieces in the shop's order (the shop has already left out the Collectors Room's).
// cover: coverFor(...) for this collection. Only Aliana's own choice leads, and only when its piece hangs on this
// wall; it shows that exact photo. fixed: { item, src } or null. rest: the pieces that turn, in the shop's order,
// never the cover's piece again. per: the tiles that turn (3 under a cover, else 4). sets: how many sets of them
// (1: the wall stands still). count: every piece of the collection on the wall, cover included.
export function frontWall(pieces = [], cover = null) {
  const all = (pieces || []).filter(Boolean);
  const want = cover?.chosen ? cover.item : null;
  const lead = want ? all.find((p) => p === want || (p.id != null && p.id === want.id)) ?? null : null;
  const fixed = lead ? { item: lead, src: cover.src || lead.image } : null;
  const rest = lead ? all.filter((p) => p !== lead) : all;
  const per = FOUR - (fixed ? 1 : 0);
  const sets = rest.length > per ? Math.ceil(rest.length / per) : 1;
  return { fixed, rest, per, sets, count: all.length };
}

// Set k of a wall: the piece each turning tile shows, in the shop's order. The last set runs on into the first, so
// every tile always holds a piece and none is ever blank; then the turn begins again from the first.
export function setAt(wall, k = 0) {
  const n = wall.rest.length;
  if (wall.sets <= 1) return wall.rest.slice(0, wall.per);
  const at = step(k, 0, wall.sets);
  return Array.from({ length: wall.per }, (_, i) => wall.rest[(at * wall.per + i) % n]);
}

// From set k, by sets forward (1) or back (-1), round the loop.
export const step = (k, by, sets) => (sets > 0 ? ((((k + by) % sets) + sets) % sets) : 0);

// A stroke on the wall: 1 (to the left: the next set), -1 (to the right: the one before), 0 (a tap, or the page
// scrolling up or down).
export function swipeOf(dx, dy, min = SWIPE_PX) {
  if (!(Math.abs(dx) >= min) || Math.abs(dx) <= Math.abs(dy)) return 0;
  return dx < 0 ? 1 : -1;
}

// The invitation under a wall of more than four.
export const worksLine = (n) => `See all ${n} ${n === 1 ? "work" : "works"}`;
