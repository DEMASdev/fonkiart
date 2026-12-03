import { useState } from "react";
import Pagination from "../components/Pagination";
import ArtworkModal from "../components/ArtworkModal";
import PriceInquiryModal from "../components/PriceInquiryModal";
import ShopButton from "../components/ShopButton";
import Pic from "../components/Pic";
import { Stars } from "../components/Shine";
import { keyPress } from "../lib/a11y";

export default function CatalogPage({ data, addToCart, cart, onCheckout, initialCategory }) {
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
  const filtered = sort === "price-asc"
    ? [...base].sort((a,b) => Number(a.salePrice||a.price||0) - Number(b.salePrice||b.price||0))
    : sort === "price-desc"
    ? [...base].sort((a,b) => Number(b.salePrice||b.price||0) - Number(a.salePrice||a.price||0))
    : base;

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
          style={{ border:"1px solid var(--border)", padding:"8px 12px", fontFamily:"'DM Sans',sans-serif", fontSize:16, letterSpacing:".04em", background:"var(--cream)", color:"var(--ink)", outline:"none", cursor:"pointer" }}>
          <option value="default">Sort: Default</option>
          <option value="price-asc">Price: Low → High</option>
          <option value="price-desc">Price: High → Low</option>
        </select>
        {search.trim() && <span className="catalog-search-count" role="status">{filtered.length} result{filtered.length !== 1 ? "s" : ""}</span>}
      </div>
      <div className="gallery">
        {paginated.length === 0
          ? <div className="gallery-empty">
              <h3>{search ? "No results found" : "No works in this collection yet"}</h3>
              <p style={{ fontSize:17 }}>{search ? `No artworks match "${search}"` : "Add pieces via the Admin panel."}</p>
            </div>
          : <div className="gallery-grid">
              {paginated.map(item => (
                <div key={item.id} className={`card${mine(item) ? " is-mine" : ""}`} onClick={() => setSelected(item)}>
                  <Pic src={item.image} w={640} alt={item.title} loading="lazy" {...keyPress(() => setSelected(item))} aria-label={`View ${item.title}`} />
                  {mine(item) && <Stars count={5} edge />}
                  {item.isChildren && <div className="card-children" role="img" aria-label="Children Benefit">❤️</div>}
                  {item.isSold && <div className="card-badge" style={{top:10,background:"#1c1a18",color:"#fff",letterSpacing:".12em"}}>Sold</div>}
                  {!item.isSold && item.salePrice && <div className="card-badge card-badge-sale" style={{top:10}}>Sale</div>}
                  {!item.isSold && item.isNew && <div className="card-badge card-badge-new" style={{top:item.salePrice?44:10}}>New</div>}
                  <div className="card-over">
                    <div className="card-cat">{item.category}</div>
                    <div className="card-title">{item.title}</div>
                    {item.salePrice
                      ? <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:14}}>
                          <span className="card-price" style={{marginBottom:0,color:"var(--gold)"}}>${Number(item.salePrice).toLocaleString()}</span>
                          {item.price && <span className="card-price-was">${Number(item.price).toLocaleString()}</span>}
                        </div>
                      : <div className="card-price">{item.price ? `$${Number(item.price).toLocaleString()}` : <span className="card-price-ask">Price on request</span>}</div>
                    }
                    <ShopButton item={item} inCart={inCart(item)} onAdd={addToCart} onAsk={setPriceInquiry} onCheckout={onCheckout} />
                  </div>
                </div>
              ))}
            </div>
        }
      </div>
      <Pagination page={page} totalPages={totalPages} onChange={setPage} />
      {selected && <ArtworkModal item={selected} onClose={() => setSelected(null)} sold={!!selected.isSold} inCart={inCart(selected)} onCheckout={onCheckout} onBuy={selected.isSold ? undefined : s => { setSelected(null); s.price||s.salePrice ? addToCart(s) : setPriceInquiry(s); }} />}
      {priceInquiry && <PriceInquiryModal item={priceInquiry} onClose={() => setPriceInquiry(null)} />}
    </div>
  );
}
