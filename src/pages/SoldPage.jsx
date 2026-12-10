import { useState } from "react";
import ArtworkModal from "../components/ArtworkModal";
import Pic from "../components/Pic";
import { keyPress } from "../lib/a11y";
import EmptyShelf from "../components/EmptyShelf";
import { byCollection, collectionWalls } from "../lib/byCollection";
import RequestYours from "../components/RequestYours";

export default function SoldPage({ data, onShop }) {
  const [selected, setSelected] = useState(null);
  // The archive hangs like the shop: each collection on its own wall under its name, shown once (the owner,
  // 2026-12-09: "Repeated categories instead of pilling all in one"). Every card is the shop's sold card: the
  // painting clean and in its own colours, the SOLD badge in its corner, the title and the old price on the dark
  // panel under the picture (src/index.css, .card-over).
  const items = byCollection(data.items.filter(i => i.isSold), data.categories, data.items);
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
          : collectionWalls(items, data.categories).map((wall, w) => (
              <section key={`${wall.key}-${w}`} className="wall" aria-labelledby={wall.name ? `sold-wall-${w}` : undefined}>
                {wall.name && <h2 className="wall-title" id={`sold-wall-${w}`}><span className="wall-plaque">{wall.name}</span></h2>}
                <div className="gallery-grid">
                  {wall.items.map(item => (
                    <div key={item.id} className="card" onClick={() => setSelected(item)}>
                      <Pic src={item.image} w={640} alt={item.title} loading="lazy" {...keyPress(() => setSelected(item))} aria-label={`View ${item.title}`} />
                      <div className="card-badge" style={{top:10,background:"#1c1a18",color:"#fff",letterSpacing:".12em"}}>Sold</div>
                      <div className="card-over" style={{cursor:"pointer"}}>
                        <div className="card-title">{item.title}</div>
                        {item.price && <div className="card-price" style={{color:"rgba(255,255,255,.5)",textDecoration:"line-through"}}>${Number(item.price).toLocaleString()}</div>}
                        <RequestYours item={item} />
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ))
        }
      </div>
      {selected && <ArtworkModal item={selected} onClose={() => setSelected(null)} sold />}
    </div>
  );
}
