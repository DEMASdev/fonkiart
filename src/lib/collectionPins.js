// The collections Aliana pinned to the top of the shop, in her order (the owner, 2026-12-09: "A, push it live...
// But B if she decides to put something atop"). She pins them in Admin -> Settings -> Categories
// (src/admin/CollectionPins.jsx); the server keeps the list (api/_lib/collectionPins.js); the shop's walls follow
// it (src/lib/byCollection.js). With none pinned, or while the list isn't known yet, the shop hangs by itself:
// the collections with a piece for sale first, the fully sold ones last.

// The shop's read of the pins: asked once per visit and shared; [] (none pinned) when it can't be had, never an
// error on the page. A failed ask is asked again the next time.
const PINS_URL = "/api/store?op=pins";
let asked = null, known = null;
const names = (list) => (Array.isArray(list) ? list.filter((n) => typeof n === "string" && n.trim() !== "") : []);
export const knownPins = () => known;
export function loadPins(get = (url, how) => fetch(url, how)) {
  if (known) return Promise.resolve(known);
  asked ||= Promise.resolve()
    .then(() => get(PINS_URL, { method: "GET", signal: typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(6000) : undefined }))
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`pins ${r.status}`))))
    .then((b) => { known = names(b?.pins); return known; })
    .catch((e) => { console.warn("Collection pins:", e?.message || e); asked = null; return []; });
  return asked;
}
// Admin saved the pins: the shop in this same tab hangs by them at once.
export function keepPins(pins) { known = names(pins); asked = null; }
