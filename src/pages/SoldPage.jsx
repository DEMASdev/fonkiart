import { useState } from "react";
import ArtworkModal from "../components/ArtworkModal";
import Pic from "../components/Pic";
import { keyPress } from "../lib/a11y";
import EmptyShelf from "../components/EmptyShelf";

export default function SoldPage({ data, onShop }) {
  const [selected, setSelected] = useState(null);
  const items = data.items.filter(i => i.isSold);
  return (
    <div>
      <div className="page-hero">
        <p className="page-hero-eyebrow">Archive</p>
        <h1 className="page-hero-title">Past Works</h1>
        <p className="page-hero-sub">A record of original pieces that have found their permanent homes.</p>
      </div>
      <div className="gallery">
        {items.length === 0
          ? <EmptyShelf title="Past works will be shown here." action="View the collection" onAction={onShop} />
          : <div className="gallery-grid">
              {items.map(item => (
                <div key={item.id} className="card" onClick={() => setSelected(item)}>
                  <Pic src={item.image} w={640} alt={item.title} loading="lazy" style={{filter:"grayscale(30%)"}} {...keyPress(() => setSelected(item))} aria-label={`View ${item.title}`} />
                  <div style={{ position:"absolute", inset:0, background:"rgba(10,8,6,.45)", display:"flex", alignItems:"center", justifyContent:"center", pointerEvents:"none" }}>
                    <span style={{ fontFamily:"'Cormorant Garamond',serif", fontSize:18, letterSpacing:".22em", textTransform:"uppercase", color:"rgba(255,255,255,.75)", border:"1px solid rgba(255,255,255,.3)", padding:"5px 16px" }}>Sold</span>
                  </div>
                  <div className="card-over" style={{cursor:"pointer"}}>
                    <div className="card-cat">{item.category}</div>
                    <div className="card-title">{item.title}</div>
                    {item.price && <div className="card-price" style={{color:"rgba(255,255,255,.5)",textDecoration:"line-through"}}>${Number(item.price).toLocaleString()}</div>}
                  </div>
                </div>
              ))}
            </div>
        }
      </div>
      {selected && <ArtworkModal item={selected} onClose={() => setSelected(null)} sold />}
    </div>
  );
}
