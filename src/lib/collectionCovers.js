// Each collection's cover on the Collections page (Andy, 2026-12-09: "Please add an option for admin to be able to
// choose a cover foto for each category . Like this photo of many key lime pies instead of random or the last
// picture"). Aliana chooses it in Admin -> Settings -> Collection Covers (src/admin/CollectionCovers.jsx), from
// every photo of every piece in that collection, sold pieces included; the server keeps the choice
// (api/_lib/collectionCovers.js). A collection with none chosen shows what it always did: its newest piece
// with a picture (the pieces come newest first). A chosen photo that is no longer one of the collection's own
// (the piece was deleted, moved to another collection, or that photo taken off it) is not shown: the
// collection goes back to automatic by itself, never a stray picture.

// Every photo of one piece: its photos, else its one picture.
export const piecePhotos = (item) => (Array.isArray(item?.images) && item.images.length ? item.images : item?.image ? [item.image] : [])
  .filter((src) => typeof src === "string" && src !== "");

// Every photo of every piece in the collection, sold included, in the pieces' order, each once:
// [{ src, item, n, of }] (n: which of that piece's photos, from 1; of: how many it has).
export function collectionPhotos(items, cat) {
  const seen = new Set(), out = [];
  for (const item of items || []) {
    if (item?.category !== cat) continue;
    const photos = piecePhotos(item);
    photos.forEach((src, i) => {
      if (seen.has(src)) return;
      seen.add(src);
      out.push({ src, item, n: i + 1, of: photos.length });
    });
  }
  return out;
}

// The cover the collection shows: { src, item, chosen } (chosen: Aliana's own choice), or null when none of its
// pieces has a picture. covers: { "<collection>": "<photo>" }.
export function coverFor(items, cat, covers = {}) {
  const want = covers?.[cat];
  if (want) {
    const hit = collectionPhotos(items, cat).find((p) => p.src === want);
    if (hit) return { src: hit.src, item: hit.item, chosen: true };
  }
  const first = (items || []).find((i) => i?.category === cat && i.image);
  return first ? { src: first.image, item: first, chosen: false } : null;
}

// The shop's read of the chosen covers: asked once per visit and shared; { } (all automatic) when it can't
// be had, never an error on the page. A failed ask is asked again the next time.
const COVERS_URL = "/api/store?op=covers";
let asked = null, known = null;
export const knownCovers = () => known;
export function loadCovers(get = (url, how) => fetch(url, how)) {
  if (known) return Promise.resolve(known);
  asked ||= Promise.resolve()
    .then(() => get(COVERS_URL, { method: "GET", signal: typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(6000) : undefined }))
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`covers ${r.status}`))))
    .then((b) => { known = b?.covers && typeof b.covers === "object" && !Array.isArray(b.covers) ? b.covers : {}; return known; })
    .catch((e) => { console.warn("Collection covers:", e?.message || e); asked = null; return {}; });
  return asked;
}
// Admin saved a cover: the shop's page in this same tab shows it at once.
export function keepCovers(covers) { known = covers && typeof covers === "object" ? { ...covers } : {}; asked = null; }
