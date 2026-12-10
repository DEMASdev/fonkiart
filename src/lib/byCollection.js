// The shop's pieces hung by collection, the way a gallery hangs each collection on its own wall under one title
// (the owner, 2026-12-09: "Repeated categories instead of pilling all in one, fix it"). Each collection's name
// is shown once, above all of its pieces, instead of on every card.
// The order of the collections: the shop's own list (Admin -> Settings -> Categories, the same order as the
// shop's tabs). A collection that is not in that list follows, in the order of its newest piece (the pieces
// come in newest first). Inside a collection the pieces keep the order they came in: newest first, or the
// price order the buyer picked. Pure: no screen, no network.
// The shop itself leads with what a buyer can take home (the owner, 2026-12-09: "A, push it live... But B if she
// decides to put something atop"): the collections Aliana pinned to the top, in her order, even sold out; then
// every collection with a piece for sale; then the collections fully sold. Each group keeps the order above.
// Past Works asks for none of that, and keeps the plain order.

const tidy = (name) => String(name ?? "").replace(/\s+/g, " ").trim();
// "Minis", "minis" and "Minis " are one collection, never two walls with the same title.
const keyOf = (name) => tidy(name).toLocaleLowerCase();

// A piece the shop offers a buyer: not sold, and not kept for the Collectors Room.
export const forSale = (item) => !!item && !item.isSold && !item.isCollectorsOnly;

// Where each collection hangs: a key to sort by, smallest first. pieces: the shop's pieces, newest first.
// pins: Aliana's pinned collections, in her order; a name that is neither in the shop's list nor on any piece
// (a collection since deleted) is simply skipped. forSaleFirst: the shop's own order.
function hanging(categories, pieces, { pins = [], forSaleFirst = false } = {}) {
  const rank = new Map();
  for (const c of categories || []) { const k = keyOf(c); if (k && !rank.has(k)) rank.set(k, rank.size); }
  const seen = [...new Set(pieces.map((item) => keyOf(item?.category)))];
  const known = new Set([...rank.keys(), ...seen]);
  const lead = new Map();
  for (const p of Array.isArray(pins) ? pins : []) {
    const k = typeof p === "string" ? keyOf(p) : "";
    if (k && known.has(k) && !lead.has(k)) lead.set(k, lead.size);
  }
  const open = new Set(pieces.filter(forSale).map((item) => keyOf(item?.category)));
  const shown = new Set(pieces.filter((item) => item && !item.isCollectorsOnly).map((item) => keyOf(item?.category)));
  // In the list: its place there. Not in it: after the list, by its newest piece.
  const plain = (k) => (rank.has(k) ? rank.get(k) : rank.size + seen.indexOf(k));
  // Pinned first, in her order; then for sale; then fully sold; then (Admin only) none in the shop yet.
  // No collection at all: always last, as before.
  return (k) => (k === "" ? [9, 0]
    : lead.has(k) ? [0, lead.get(k)]
    : !forSaleFirst ? [1, plain(k)]
    : [open.has(k) ? 1 : shown.has(k) ? 2 : 3, plain(k)]);
}
const first = (a, b) => a[0] - b[0] || a[1] - b[1];

// The pieces, collection by collection (the same pieces, only their order changes). newestFirst: the shop's
// pieces newest first, so a collection not in the list keeps its place by its newest piece even while the
// buyer has the pieces in price order. lead: { pins, forSaleFirst } for the shop's own order (see hanging).
export function byCollection(items, categories = [], newestFirst = items, lead = {}) {
  const shelves = new Map();
  for (const item of items || []) {
    const k = keyOf(item?.category);
    if (!shelves.has(k)) shelves.set(k, []);
    shelves.get(k).push(item);
  }
  const at = hanging(categories, [...(newestFirst || []), ...(items || [])], lead);
  const place = new Map([...shelves.keys()].map((k) => [k, at(k)]));
  return [...shelves.keys()].sort((a, b) => first(place.get(a), place.get(b))).flatMap((k) => shelves.get(k));
}

// For Admin -> Settings -> Categories: the shop's collections in the order the shop hangs them, each with
// { name, pinned, forSale (pieces for sale), shown (pieces in the shop) }: the shop's list, and every other
// collection that has a piece in the shop. items: the shop's pieces, newest first.
export function shopOrder(categories = [], items = [], pins = []) {
  const at = hanging(categories, items || [], { pins, forSaleFirst: true });
  const names = [];
  const taken = new Set();
  const name = (c) => { const k = keyOf(c); if (k && !taken.has(k)) { taken.add(k); names.push(tidy(c)); } };
  for (const c of categories || []) name(c);
  for (const i of items || []) if (i && !i.isCollectorsOnly) name(i.category);
  const count = (k, test) => (items || []).filter((i) => keyOf(i?.category) === k && test(i)).length;
  return names.map((name) => ({ name, key: keyOf(name), place: at(keyOf(name)) }))
    .sort((a, b) => first(a.place, b.place))
    .map(({ name, key, place }) => ({ name, pinned: place[0] === 0, forSale: count(key, forSale), shown: count(key, (i) => i && !i.isCollectorsOnly) }));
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
