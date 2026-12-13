import { useState } from "react";
import ArtworkModal from "../components/ArtworkModal";
import PriceInquiryModal from "../components/PriceInquiryModal";
import ShopButton from "../components/ShopButton";
import Pic from "../components/Pic";
import { Stars } from "../components/Shine";
import { keyPress } from "../lib/a11y";
import EmptyShelf from "../components/EmptyShelf";
import { sellPrice, saleOf } from "../lib/salePrice";

export default function NewCollectionsPage({ data, addToCart, cart, onCheckout, onShop }) {
  const [selected, setSelected] = useState(null);
  const [priceInquiry, setPriceInquiry] = useState(null);
  const items = data.items.filter(i => i.isNew);
  const inCart = (item) => !!cart?.find(i => i.id === item.id);
  const mine = (item) => inCart(item) && !item.isSold; // in the cart: its card shines too (Shine.jsx)
  return (
    <div>
      <div className="page-hero">
        <p className="page-hero-eyebrow">Just Arrived</p>
        <h1 className="page-hero-title">New Collections</h1>
        <p className="page-hero-sub">Fresh original works, just added to the gallery.</p>
      </div>
      <div className="gallery">
        {items.length === 0
          ? <EmptyShelf title="New work is on its way." action="View the collection" onAction={onShop} />
          : <div className="gallery-grid">
              {items.map(item => (
                <div key={item.id} className={`card${mine(item) ? " is-mine" : ""}`} onClick={() => setSelected(item)}>
                  <Pic src={item.image} w={640} alt={item.title} loading="lazy" {...keyPress(() => setSelected(item))} aria-label={`View ${item.title}`} />
                  {mine(item) && <Stars count={5} edge />}
                  {item.isChildren && <div className="card-children" role="img" aria-label="Children Benefit">❤️</div>}
                  {item.isSold && <div className="card-badge card-badge-sold" style={{top:10}}>Sold</div>}
                  {!item.isSold && <div className="card-badge card-badge-new" style={{top:10}}>New</div>}
                  <div className="card-over">
                    <div className="card-cat">{item.category}</div>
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
            </div>
        }
      </div>
      {selected && <ArtworkModal item={selected} onClose={() => setSelected(null)} sold={!!selected.isSold} inCart={inCart(selected)} onCheckout={onCheckout} onBuy={selected.isSold ? undefined : s => { setSelected(null); sellPrice(s) !== null ? addToCart(s) : setPriceInquiry(s); }} />}
      {priceInquiry && <PriceInquiryModal item={priceInquiry} onClose={() => setPriceInquiry(null)} />}
    </div>
  );
}
