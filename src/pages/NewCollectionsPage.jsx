import { useState } from "react";
import ArtworkModal from "../components/ArtworkModal";
import PriceInquiryModal from "../components/PriceInquiryModal";
import ShopButton from "../components/ShopButton";
import Pic from "../components/Pic";
import { Stars } from "../components/Shine";
import { keyPress } from "../lib/a11y";

export default function NewCollectionsPage({ data, addToCart, cart, onCheckout }) {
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
          ? <div className="gallery-empty"><h3>No new pieces yet</h3><p style={{fontSize:17}}>Mark artworks as "New" in the Admin panel.</p></div>
          : <div className="gallery-grid">
              {items.map(item => (
                <div key={item.id} className={`card${mine(item) ? " is-mine" : ""}`} onClick={() => setSelected(item)}>
                  <Pic src={item.image} w={640} alt={item.title} loading="lazy" {...keyPress(() => setSelected(item))} aria-label={`View ${item.title}`} />
                  {mine(item) && <Stars count={5} edge />}
                  {item.isChildren && <div className="card-children" role="img" aria-label="Children Benefit">❤️</div>}
                  {item.isSold && <div className="card-badge" style={{top:10,background:"#1c1a18",color:"#fff",letterSpacing:".12em"}}>Sold</div>}
                  {!item.isSold && <div className="card-badge card-badge-new" style={{top:10}}>New</div>}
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
      {selected && <ArtworkModal item={selected} onClose={() => setSelected(null)} sold={!!selected.isSold} inCart={inCart(selected)} onCheckout={onCheckout} onBuy={selected.isSold ? undefined : s => { setSelected(null); s.price||s.salePrice ? addToCart(s) : setPriceInquiry(s); }} />}
      {priceInquiry && <PriceInquiryModal item={priceInquiry} onClose={() => setPriceInquiry(null)} />}
    </div>
  );
}
