import { useEffect, useState } from "react";
import Pic from "../components/Pic";
import EmptyShelf from "../components/EmptyShelf";
import { coverFor, knownCovers, loadCovers } from "../lib/collectionCovers";
import { shopCollections } from "../lib/byCollection";

// Each collection's card shows its cover: the photo Aliana chose in Admin -> Settings -> Collection Covers, else,
// as always, its newest piece (src/lib/collectionCovers.js). Until the chosen covers are known (a moment, once per
// visit) a card shows its quiet empty frame, never first one picture and then another.
export default function CollectionsPage({ data, pins, season = null, goToCategory, setPage }) {
  // The collections that hold art, in the shop's own order (src/lib/byCollection.js shopCollections): Aliana's pins,
  // the season's own collection, then the last created. One with no art yet has no card (the owner, 2026-12-21).
  // pins, season: the same the catalogue hangs by (App.jsx).
  const categories = shopCollections(data.categories || [], data.items || [], { pins: pins || [], season });
  const [covers, setCovers] = useState(knownCovers);
  useEffect(() => {
    if (covers) return undefined;
    let on = true;
    loadCovers().then((c) => { if (on) setCovers(c); });
    return () => { on = false; };
  }, [covers]);

  return (
    <div>
      <div className="page-hero">
        <p className="page-hero-eyebrow">Browse By</p>
        <h1 className="page-hero-title">Collections</h1>
        <p className="page-hero-sub">Explore the collection by style.</p>
      </div>
      <div className="gallery">
        {categories.length === 0
          ? <EmptyShelf title="New collections are on their way." action="View the collection" onAction={() => setPage("catalog")} />
          : <div className="gallery-grid">
              {categories.map(cat => {
                const preview = covers ? coverFor(data.items, cat, covers) : null;
                return (
                  <div key={cat} className="card" onClick={() => goToCategory(cat)}>
                    {preview
                      ? <Pic src={preview.src} w={640} alt={cat} loading="lazy" />
                      : <div style={{ width:"100%", aspectRatio:"1/1", background:"linear-gradient(135deg,#eeeeee,#dddddd)" }} />
                    }
                    <div className="card-over">
                      <div className="card-title">{cat}</div>
                      <button className="card-btn">Explore →</button>
                    </div>
                  </div>
                );
              })}
            </div>
        }
      </div>
    </div>
  );
}
