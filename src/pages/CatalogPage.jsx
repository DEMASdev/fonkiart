import { useState } from "react";
import Pagination from "../components/Pagination";
import ArtworkModal from "../components/ArtworkModal";
import PriceInquiryModal from "../components/PriceInquiryModal";
import ShopButton from "../components/ShopButton";
import Pic from "../components/Pic";
import { Stars } from "../components/Shine";
import { keyPress } from "../lib/a11y";
import EmptyShelf from "../components/EmptyShelf";
import { sellPrice, saleOf } from "../lib/salePrice";
import { byCollection, collectionWalls } from "../lib/byCollection";

// An empty collection speaks to buyers, never to Aliana (EmptyShelf.jsx). Art Prints: the shop sells prints
// of her work, they just aren't on the website yet (Andy, 2026-12-03), so its empty page says how to ask.
const PRINTS = /\bprints?\b/i;
const PRINTS_EMPTY = {
  title: "Fine art prints, on request",
  line: "Fine art prints of Aliana's work are available on request. Tell us which piece you love, and we will be glad to help.",
  action: "Request a print",
};
const COLLECTION_EMPTY = { title: "New work for this collection is on its way.", action: "Contact us" };

export default function CatalogPage({ data, pins, addToCart, cart, onCheckout, initialCategory, onContact }) {
  const [cat, setCat] = useState(initialCategory || "All");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("default");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const [priceInquiry, setPriceInquiry] = useState(null);
  const PER_PAGE = 12;

  const tabs = ["All", ...data.categories];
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
  const filtered = byCollection(sorted, data.categories, data.items, { pins: pins || [], forSaleFirst: true });

  const totalPages = Math.ceil(filtered.length / PER_PAGE);
  const paginated = filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE);

  const handleCat = (c) => { setCat(c); setPage(1); };
  const handleSearch = (v) => { setSearch(v); setPage(1); };
  const inCart = (item) => !!cart?.find(i => i.id === item.id);
  const mine = (item) => inCart(item) && !item.isSold; // in the cart: its card shines too (Shine.jsx)

  return (
    <div>
      <h1 className="sr-only">{initialCategory === "Art Prints" ? "Art Prints" : "Original Art"}</h1>
      <div className="cats">
        {tabs.map(c => (
          <button key={c} className={`cat-tab${cat === c ? " active" : ""}`} aria-pressed={cat === c} onClick={() => handleCat(c)}>{c}</button>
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
        {paginated.length === 0
          ? search
            ? <div className="gallery-empty">
                <h3>No results found</h3>
                <p style={{ fontSize:17 }}>{`No artworks match "${search}"`}</p>
              </div>
            : <EmptyShelf {...(PRINTS.test(cat) ? PRINTS_EMPTY : COLLECTION_EMPTY)} onAction={onContact} />
          // One wall per collection on this page: its title once (a heading), then its pieces; the cards carry no
          // name of their own. A page that begins in the middle of a collection begins with its title again.
          : collectionWalls(paginated, data.categories).map((wall, w) => (
              <section key={`${wall.key}-${w}`} className="wall" aria-labelledby={wall.name ? `wall-${w}` : undefined}>
                {wall.name && <h2 className="wall-title" id={`wall-${w}`}><span className="wall-plaque">{wall.name}</span></h2>}
                <div className="gallery-grid">
                  {wall.items.map(item => (
                    <div key={item.id} className={`card${mine(item) ? " is-mine" : ""}`} onClick={() => setSelected(item)}>
                      <Pic src={item.image} w={640} alt={item.title} loading="lazy" {...keyPress(() => setSelected(item))} aria-label={`View ${item.title}`} />
                      {mine(item) && <Stars count={5} edge />}
                      {item.isChildren && <div className="card-children" role="img" aria-label="Children Benefit">❤️</div>}
                      {item.isSold && <div className="card-badge" style={{top:10,background:"#1c1a18",color:"#fff",letterSpacing:".12em"}}>Sold</div>}
                      {!item.isSold && saleOf(item) !== null && <div className="card-badge card-badge-sale" style={{top:10}}>Sale</div>}
                      {!item.isSold && item.isNew && <div className="card-badge card-badge-new" style={{top:saleOf(item)!==null?44:10}}>New</div>}
                      <div className="card-over">
                        <div className="card-title">{item.title}</div>
                        {saleOf(item) !== null
                          ? <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:14}}>
                              <span className="card-price" style={{marginBottom:0,color:"var(--gold)"}}>${saleOf(item).toLocaleString()}</span>
                              {item.price && <span className="card-price-was">${Number(item.price).toLocaleString()}</span>}
                            </div>
                          : <div className="card-price">{item.price ? `$${Number(item.price).toLocaleString()}` : <span className="card-price-ask">Price on request</span>}</div>
                        }
                        <ShopButton item={item} inCart={inCart(item)} onAdd={addToCart} onAsk={setPriceInquiry} onCheckout={onCheckout} />
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ))
        }
      </div>
      <Pagination page={page} totalPages={totalPages} onChange={setPage} />
      {selected && <ArtworkModal item={selected} onClose={() => setSelected(null)} sold={!!selected.isSold} inCart={inCart(selected)} onCheckout={onCheckout} onBuy={selected.isSold ? undefined : s => { setSelected(null); sellPrice(s) !== null ? addToCart(s) : setPriceInquiry(s); }} />}
      {priceInquiry && <PriceInquiryModal item={priceInquiry} onClose={() => setPriceInquiry(null)} />}
    </div>
  );
}
