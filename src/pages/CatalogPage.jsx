import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import Pagination from "../components/Pagination";
import ArtworkModal from "../components/ArtworkModal";
import PriceInquiryModal from "../components/PriceInquiryModal";
import ShopButton from "../components/ShopButton";
import Pic from "../components/Pic";
import { Stars } from "../components/Shine";
import { keyPress } from "../lib/a11y";
import { motionOn } from "../lib/motion";
import EmptyShelf from "../components/EmptyShelf";
import { sellPrice, saleOf } from "../lib/salePrice";
import { byCollection, collectionWalls, shopCollections } from "../lib/byCollection";
import FrontRoom, { FrontShelf } from "../components/FrontRoom";
import { ALL, catOf, landed, opening, pick } from "../lib/shopBack";
import "../shopGrid.css";

// An empty collection speaks to buyers, never to Aliana (EmptyShelf.jsx). Art Prints: the shop sells prints
// of her work, they just aren't on the website yet (Andy, 2026-12-03), so its empty page says how to ask.
const PRINTS = /\bprints?\b/i;
const PRINTS_EMPTY = {
  title: "Fine art prints, on request",
  line: "Fine art prints of Aliana's work are available on request. Tell us which piece you love, and we will be glad to help.",
  action: "Request a print",
};
const COLLECTION_EMPTY = { title: "New work for this collection is on its way.", action: "Contact us" };

// The shop's phone: the width at which src/index.css lays the shop out for a phone (its bottom bar, two pieces a row).
// There, and only there, the "All" view with no search is the front room (src/components/FrontRoom.jsx).
const PHONE = "(max-width:900px)";
const phoneNow = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(PHONE).matches;
function usePhone() {
  const [phone, setPhone] = useState(phoneNow);
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return undefined;
    const ask = window.matchMedia(PHONE);
    const on = () => setPhone(ask.matches);
    ask.addEventListener?.("change", on);
    return () => ask.removeEventListener?.("change", on);
  }, []);
  return phone;
}

// Back to the spot the buyer left the shop's All view at (src/lib/shopBack.js). The spot is the first of the shop's
// titles, tiles or cards still on the screen, and how far down the screen it stood; failing that, how far down the
// page. Pictures still arriving can move it at first, so it is taken again each frame for a moment, unless the
// buyer moves first.
const MARKS = ".gallery .wall-title, .gallery .front-slot, .gallery .gallery-grid > .card";
function markOf(root) {
  const all = root?.querySelectorAll ? [...root.querySelectorAll(MARKS)] : [];
  const mark = all.findIndex((el) => el.getBoundingClientRect().bottom > 0);
  return mark < 0 ? {} : { mark, off: Math.round(all[mark].getBoundingClientRect().top) };
}
function returnTo(root, at) {
  if (typeof window === "undefined" || typeof window.scrollTo !== "function") return undefined;
  const to = () => {
    const el = root?.querySelectorAll && at.mark != null ? root.querySelectorAll(MARKS)[at.mark] : null;
    return el ? (window.scrollY || 0) + el.getBoundingClientRect().top - at.off : at.y || 0;
  };
  const go = () => { const y = to(); if (Math.abs((window.scrollY || 0) - y) > 1) window.scrollTo(0, y); };
  go();
  if (typeof window.requestAnimationFrame !== "function") return undefined;
  const MOVES = ["wheel", "touchstart", "keydown", "mousedown"];
  let live = true;
  const t0 = Date.now();
  const stop = () => { live = false; MOVES.forEach((m) => window.removeEventListener?.(m, stop)); };
  MOVES.forEach((m) => window.addEventListener?.(m, stop, { passive: true }));
  const tick = () => { if (!live) return; if (Date.now() - t0 > 1500) { stop(); return; } go(); window.requestAnimationFrame(tick); };
  window.requestAnimationFrame(tick);
  return stop;
}

// The shop pages open now ({ catalog: 1 }): a page that opens while its own is still open is the same page opened
// again by a link to it (the menu's "Shop" from inside a collection), never Back or a reload onto one of its entries.
const openNow = {};

export default function CatalogPage({ data, pins, season = null, addToCart, cart, onCheckout, initialCategory, pageName: here, onContact }) {
  // The entry the browser is on as the shop opens: Back or a reload onto one of the shop's own shows its collection.
  const [again] = useState(() => !!here && (openNow[here] || 0) > 0);
  const [start] = useState(() => (typeof window !== "undefined" && !again ? window.history?.state ?? null : null));
  const [cat, setCat] = useState(() => catOf(start, here) || initialCategory || ALL);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("default");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const [priceInquiry, setPriceInquiry] = useState(null);
  const PER_PAGE = 12;

  // All, then the collections that hold art, in the shop's order: the season's own first, then the last created
  // (the owner, 2026-12-21). A collection with no art has no tab.
  const tabs = ["All", ...shopCollections(data.categories, data.items, { pins: pins || [], season })];
  const base = (cat === "All" ? data.items : data.items.filter(i => i.category === cat))
    .filter(i => !i.isCollectorsOnly)
    .filter(i => !search.trim() ||
      i.title?.toLowerCase().includes(search.toLowerCase()) ||
      i.description?.toLowerCase().includes(search.toLowerCase()) ||
      i.category?.toLowerCase().includes(search.toLowerCase())
    );
  const sorted = sort === "price-asc"
    ? [...base].sort((a,b) => (sellPrice(a) ?? 0) - (sellPrice(b) ?? 0))
    : sort === "price-desc"
    ? [...base].sort((a,b) => (sellPrice(b) ?? 0) - (sellPrice(a) ?? 0))
    : base;
  // Hung by collection: each collection once, under its own title (src/lib/byCollection.js). The shop leads with
  // the collections Aliana pinned, in her order, then those with a piece for sale; the fully sold ones hang last.
  const filtered = byCollection(sorted, data.categories, data.items, { pins: pins || [], forSaleFirst: true, season });

  const totalPages = Math.ceil(filtered.length / PER_PAGE);
  const paginated = filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE);

  const handleCat = (c) => { setCat(c); setPage(1); };
  // The shop's own Back (src/lib/shopBack.js): opening one collection from All adds one entry of its own, and Back
  // comes off it, to All, at the spot the buyer left it, each wall on the set it was showing.
  const shopTop = useRef(null);
  const turned = useRef({});                           // the set each wall shows now
  const [sets, setSets] = useState({});                // the set each wall starts on
  const [back, setBack] = useState(null);              // All's spot, to come back to
  const byTab = useRef(false);                         // "All" by its tab: All as the tab opens it, at the top
  const onTurn = useCallback((key, k) => { turned.current[key] = k; }, []);
  const choose = (to) => {
    const h = typeof window !== "undefined" ? window.history : null;
    const ask = pick(h?.state, here, cat, to, () => ({ y: Math.round(window.scrollY || 0), page, sets: { ...turned.current }, ...markOf(shopTop.current) }));
    if (ask.back) { if (!byTab.current) { byTab.current = true; h.back(); } return; }
    if (ask.replace) h.replaceState(ask.replace, "");
    if (ask.push) h.pushState(ask.push, "");
    if (to === ALL) setSets({});
    handleCat(to);
  };
  useEffect(() => {
    if (!here || typeof window === "undefined" || typeof window.addEventListener !== "function") return undefined;
    const on = (e) => {
      const to = landed(e.state, here, initialCategory || ALL);
      if (!to) return;
      const spot = byTab.current ? null : to.at;
      byTab.current = false;
      setSelected(null);
      setSets(spot?.sets || {});
      setPage(spot?.page || 1);
      setCat(to.cat);
      if (spot) setBack({ ...spot, n: Date.now() });
    };
    window.addEventListener("popstate", on);
    return () => window.removeEventListener("popstate", on);
  }, [here, initialCategory]);
  useLayoutEffect(() => (back ? returnTo(shopTop.current, back) : undefined), [back]);
  // As it opens: after a reload, what the shop had said in its entry is put back; opened again by a link, it opens
  // as that link always has (src/lib/shopBack.js, opening()).
  const opened = useRef(false);
  useEffect(() => {
    if (!here) return undefined;
    openNow[here] = (openNow[here] || 0) + 1;
    const h = typeof window !== "undefined" ? window.history : null;
    if (h && !opened.current) {
      opened.current = true;
      const ask = opening(start, h.state, here, initialCategory || ALL, again);
      if (ask.back) { byTab.current = true; h.back(); }
      else if (ask.replace) h.replaceState(ask.replace, "");
    }
    return () => { openNow[here] -= 1; };
  }, [here, start, again, initialCategory]);
  // On a phone, "All" with no search is the front room: every collection a wall of four, in one scroll.
  const phone = usePhone();
  const front = phone && cat === "All" && !search.trim();
  // Inside one collection on a phone, no search: its pieces as the front room's tiles, two across (FrontShelf).
  const shelf = phone && cat !== "All" && !search.trim();
  // A wall's "See all" (or its name) opens the collection as its tab does, back at the top of the shop, the tab lit.
  const [entered, setEntered] = useState(0);
  const enter = (c) => { choose(c); setEntered((n) => n + 1); };
  useEffect(() => {
    if (!entered) return;
    const smooth = motionOn() ? "smooth" : "auto"; // Animations off (the footer's switch): it jumps, never glides
    const bar = shopTop.current?.querySelector?.(".cats"), tab = bar?.querySelector?.(".cat-tab.active");
    if (bar && tab) bar.scrollTo?.({ left: tab.offsetLeft - (bar.clientWidth - tab.offsetWidth) / 2, behavior: smooth });
    if (typeof window !== "undefined") window.scrollTo?.({ top: 0, behavior: smooth });
    tab?.focus?.({ preventScroll: true });
  }, [entered]);
  const handleSearch = (v) => { setSearch(v); setPage(1); };
  const inCart = (item) => !!cart?.find(i => i.id === item.id);
  const mine = (item) => inCart(item) && !item.isSold; // in the cart: its card shines too (Shine.jsx)

  return (
    <div ref={shopTop}>
      <h1 className="sr-only">{initialCategory === "Art Prints" ? "Art Prints" : "Original Art"}</h1>
      <div className="cats">
        {tabs.map(c => (
          <button key={c} className={`cat-tab${cat === c ? " active" : ""}`} aria-pressed={cat === c} onClick={() => choose(c)}>{c}</button>
        ))}
      </div>
      <div className="catalog-search-wrap">
        <input className="catalog-search" aria-label="Search artworks" placeholder="Search artworks…" value={search} onChange={e => handleSearch(e.target.value)} />
        <select aria-label="Sort" value={sort} onChange={e => { setSort(e.target.value); setPage(1); }}
          style={{ border:"1px solid var(--border)", padding:"8px 12px", fontFamily:"'DM Sans',sans-serif", fontSize:16, letterSpacing:".04em", background:"var(--cream)", color:"var(--ink)", cursor:"pointer" }}>
          <option value="default">Sort: Default</option>
          <option value="price-asc">Price: Low → High</option>
          <option value="price-desc">Price: High → Low</option>
        </select>
        {search.trim() && <span className="catalog-search-count" role="status">{filtered.length} result{filtered.length !== 1 ? "s" : ""}</span>}
      </div>
      <div className="gallery">
        {(front ? filtered : paginated).length === 0
          ? search
            ? <div className="gallery-empty">
                <h3>No results found</h3>
                <p style={{ fontSize:17 }}>{`No artworks match "${search}"`}</p>
              </div>
            : <EmptyShelf {...(PRINTS.test(cat) ? PRINTS_EMPTY : COLLECTION_EMPTY)} onAction={onContact} />
          : front
          ? <FrontRoom walls={collectionWalls(filtered, data.categories)} categories={data.categories} items={data.items} mine={mine} onOpen={setSelected} onEnter={enter} turned={sets} onTurn={onTurn} />
          // One wall per collection on this page: its title once (a heading), then its pieces; the cards carry no
          // name of their own. A page that begins in the middle of a collection begins with its title again.
          : collectionWalls(paginated, data.categories).map((wall, w) => (
              <section key={`${wall.key}-${w}`} className="wall" aria-labelledby={wall.name ? `wall-${w}` : undefined}>
                {wall.name && <h2 className="wall-title" id={`wall-${w}`}><span className="wall-plaque">{wall.name}</span></h2>}
                {shelf ? <FrontShelf items={wall.items} mine={mine} onOpen={setSelected} /> : <div className="gallery-grid">
                  {wall.items.map(item => (
                    <div key={item.id} className={`card${mine(item) ? " is-mine" : ""}`} onClick={() => setSelected(item)}>
                      <Pic src={item.image} w={640} alt={item.title} loading="lazy" {...keyPress(() => setSelected(item))} aria-label={`View ${item.title}`} />
                      {mine(item) && <Stars count={5} edge />}
                      {item.isChildren && <div className="card-children" role="img" aria-label="Children Benefit">❤️</div>}
                      {item.isSold && <div className="card-badge card-badge-sold" style={{top:10}}>Sold</div>}
                      {!item.isSold && saleOf(item) !== null && <div className="card-badge card-badge-sale" style={{top:10}}>Sale</div>}
                      {!item.isSold && item.isNew && <div className="card-badge card-badge-new" style={{top:saleOf(item)!==null?44:10}}>New</div>}
                      <div className="card-over">
                        <div className="card-title">{item.title}</div>
                        {/* sold: no price on its card (Aliana, 2026-12-10, "Option B please"); "Request yours" is its invitation */}
                        {!item.isSold && (saleOf(item) !== null
                          ? <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:14}}>
                              <span className="card-price" style={{marginBottom:0}}>${saleOf(item).toLocaleString()}</span>
                              {item.price && <span className="card-price-was">${Number(item.price).toLocaleString()}</span>}
                            </div>
                          : <div className="card-price">{item.price ? `$${Number(item.price).toLocaleString()}` : <span className="card-price-ask">Price on request</span>}</div>
                        )}
                        <ShopButton item={item} inCart={inCart(item)} onAdd={addToCart} onAsk={setPriceInquiry} onCheckout={onCheckout} />
                      </div>
                    </div>
                  ))}
                </div>}
              </section>
            ))
        }
      </div>
      {!front && <Pagination page={page} totalPages={totalPages} onChange={setPage} />}
      {selected && <ArtworkModal item={selected} onClose={() => setSelected(null)} sold={!!selected.isSold} inCart={inCart(selected)} onCheckout={onCheckout} onBuy={selected.isSold ? undefined : s => { setSelected(null); sellPrice(s) !== null ? addToCart(s) : setPriceInquiry(s); }} />}
      {priceInquiry && <PriceInquiryModal item={priceInquiry} onClose={() => setPriceInquiry(null)} />}
    </div>
  );
}
