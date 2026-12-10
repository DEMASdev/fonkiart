// The three pieces in the Home page's window (src/pages/HomePage.jsx), the first thing a new visitor sees.
// The shop's settings and its art come from the database separately, and on a first visit the one small
// settings row usually comes first, so Home opens before the collection is in. The window used to choose its
// three once, at that moment, from nothing, and stayed empty for the whole visit (measured 2026-12-09 on the
// live Home: 5 of 6 loads empty, every time the settings came first, even by 10 ms).
// Now Home keeps one number for the visit (the seed) and the pieces are chosen from it and the art that HAS
// arrived, each time the page draws. Each piece's place is a hash of the seed and its id: the same visit
// always hangs the same three, in the same order, however often the page draws or the collection is read
// again; a piece taken down gives its place to the next, and a new piece only takes a place it outranks.

export const HERO_COUNT = 3;

// The piece's id (FNV-1a), mixed with the seed through murmur3's finish: a well-spread 32-bit place.
function place(seed, key) {
  let h = 0x811c9dc5;
  const s = String(key);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  h ^= seed;
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

// The pieces with a picture, the `count` that rank first for this seed. Pure: no clock, no Math.random.
export function heroSlides(items, seed, count = HERO_COUNT) {
  return (Array.isArray(items) ? items : [])
    .filter((item) => item && item.image)
    .map((item) => ({ item, at: place(seed, item.id ?? item.image) }))
    .sort((a, b) => a.at - b.at || String(a.item.id ?? a.item.image).localeCompare(String(b.item.id ?? b.item.image)))
    .slice(0, count)
    .map(({ item }) => item);
}
