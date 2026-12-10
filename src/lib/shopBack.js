// The shop's own Back (2026-12-10). Before, opening one collection from the shop's "All" view (its tab, a wall's name,
// or "See all") added nothing to the browser's history, so Back from inside it left the shop: to Home, or, for a
// visit that began in the shop, off the site altogether.
//
// Now opening one collection from All adds ONE entry of its own on top of All's. Back comes off it, to All, at the
// spot the buyer left it, each wall on the set of four it was showing. Another collection's tab, from inside one,
// takes that entry's place (Back still goes to All), and "All" by its tab takes the entry off again, so the shop
// never stacks a second one. Both happen on a phone and a computer alike: the tabs are on both.
//
// What each entry holds, added to the one App.jsx keeps for the page ({ page, adminTab }): shopCat, the collection
// it shows ("All" or its name); shopOwn, true on the shop's own entry; shopAt, on All's entry, the spot to come back
// to. Pure: the page (src/pages/CatalogPage.jsx) reads and writes the history. The checkout's own Back
// (src/lib/backInside.js) is a different thing and is left exactly as it is: its entries (inside) are never touched.

export const ALL = "All";
const OURS = ["shopCat", "shopOwn", "shopAt"];
const bare = (s) => Object.fromEntries(Object.entries(s || {}).filter(([k]) => !OURS.includes(k)));
const ours = (s) => Object.fromEntries(Object.entries(s || {}).filter(([k]) => OURS.includes(k)));
const said = (s) => !!s && "shopCat" in s;

// The entry, when it is this shop page's own (App.jsx made it for this page, and no checkout's). null: any other.
export const ownEntry = (state, page) => (page && state && typeof state === "object" && state.page === page && !state.inside ? state : null);

// The collection an entry shows, when the shop has said so; null: the page's own start.
export const catOf = (state, page) => ownEntry(state, page)?.shopCat ?? null;

// The buyer picks `to` while the shop shows `from`. What the history does, as { replace, push, back }: the state to
// put in place of the entry the browser is on, a state for a new entry on top of it, and true to step back off the
// shop's own entry (the page then shows All as its tab opens it). spot(): All's spot, asked for only as All is left.
export function pick(state, page, from, to, spot = () => null) {
  const s = ownEntry(state, page);
  if (!s || from === to) return {};
  if (from === ALL) return { replace: { ...bare(s), shopCat: ALL, shopAt: spot() }, push: { ...bare(s), shopCat: to, shopOwn: true } };
  if (to !== ALL) return { replace: { ...s, shopCat: to } };
  return s.shopOwn ? { back: true } : { replace: { ...bare(s), shopCat: ALL } };
}

// Back (or Forward) has landed on an entry. What the shop shows there: { cat, at } (at: All's spot to come back to,
// or null). null: not this page's entry; App.jsx has it.
export function landed(state, page, start = ALL) {
  const s = ownEntry(state, page);
  if (!s) return null;
  const cat = s.shopCat ?? start;
  return { cat, at: cat === ALL ? s.shopAt ?? null : null };
}

// As the shop page opens, on the entry `now` (`start`: the entry as the page first read it). Two cases need a word:
// - a reload: App.jsx starts the entry afresh ({ page, adminTab }); what the shop had said in it is put back.
// - the same page opened again by a link to it (the menu's "Shop", from inside a collection: `again`): it opens as
//   that link always has (startCat). Its own entry, a collection over All, is stepped back off, so none is left
//   stacked; any other has its word changed.
// Returns { replace, back } as pick() does.
export function opening(start, now, page, startCat = ALL, again = false) {
  const s = ownEntry(now, page);
  if (!s) return {};
  if (again) {
    if (!said(s) || (s.shopCat === startCat && !s.shopOwn)) return {};
    if (s.shopOwn) return startCat === ALL ? { back: true } : { replace: { ...s, shopCat: startCat } };
    return { replace: { ...bare(s), shopCat: startCat } };
  }
  const was = ownEntry(start, page);
  return said(was) && !said(s) ? { replace: { ...s, ...ours(was) } } : {};
}
