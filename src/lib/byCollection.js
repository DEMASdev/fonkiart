// The shop's pieces hung by collection, the way a gallery hangs each collection on its own wall under one title
// (the owner, 2026-12-09: "Repeated categories instead of pilling all in one, fix it"). Each collection's name
// is shown once, above all of its pieces, instead of on every card.
// The order of the collections: the shop's own list (Admin -> Settings -> Categories, the same order as the
// shop's tabs). A collection that is not in that list follows, in the order of its newest piece (the pieces
// come in newest first). Inside a collection the pieces keep the order they came in: newest first, or the
// price order the buyer picked. Pure: no screen, no network.

const tidy = (name) => String(name ?? "").replace(/\s+/g, " ").trim();
// "Minis", "minis" and "Minis " are one collection, never two walls with the same title.
const keyOf = (name) => tidy(name).toLocaleLowerCase();

// The pieces, collection by collection (the same pieces, only their order changes). newestFirst: the shop's
// pieces newest first, so a collection not in the list keeps its place by its newest piece even while the
// buyer has the pieces in price order.
export function byCollection(items, categories = [], newestFirst = items) {
  const rank = new Map();
  for (const c of categories || []) { const k = keyOf(c); if (k && !rank.has(k)) rank.set(k, rank.size); }
  const shelves = new Map();
  for (const item of items || []) {
    const k = keyOf(item?.category);
    if (!shelves.has(k)) shelves.set(k, []);
    shelves.get(k).push(item);
  }
  const seen = [...new Set([...(newestFirst || []), ...(items || [])].map((item) => keyOf(item?.category)))];
  // In the list: its place there. Not in it: after the list, by its newest piece. No collection at all: last.
  const at = (k) => (k === "" ? Infinity : rank.has(k) ? rank.get(k) : rank.size + seen.indexOf(k));
  return [...shelves.keys()].sort((a, b) => at(a) - at(b)).flatMap((k) => shelves.get(k));
}

// One page of pieces, already in collection order, as its walls: [{ key, name, items }], one for each run of
// one collection. A page that begins in the middle of a collection begins with that collection's title again.
// The name is spelled as in the shop's list, else as on its first piece; a piece with no collection gets no title.
export function collectionWalls(items, categories = []) {
  const named = new Map();
  for (const c of categories || []) { const k = keyOf(c); if (k && !named.has(k)) named.set(k, tidy(c)); }
  const walls = [];
  for (const item of items || []) {
    const k = keyOf(item?.category);
    const last = walls[walls.length - 1];
    if (last && last.key === k) last.items.push(item);
    else walls.push({ key: k, name: named.get(k) || tidy(item?.category), items: [item] });
  }
  return walls;
}
