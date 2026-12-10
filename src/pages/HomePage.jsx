import { useMemo, useState } from "react";
import CollectorsSection from "../components/CollectorsSection";
import { mouseHover } from "../utils/hover";
import Pic from "../components/Pic";
import { keyPress } from "../lib/a11y";
import { heroSlides } from "../lib/heroSlides";

export default function HomePage({ setPage, data }) {
  const items = data?.items;
  // The window's three pieces (src/lib/heroSlides.js): one number drawn once per visit, in the useState
  // initializer (the one place a render-path function is allowed to be impure; Math.random() inside useMemo
  // is what React's rules-of-react lint flags), and the three chosen from it and the art that HAS arrived.
  // Chosen once from the list at the first draw, a first visit got none: the art comes after the settings.
  const [seed] = useState(() => Math.floor(Math.random() * 0x100000000));
  const slides = useMemo(() => heroSlides(items, seed), [items, seed]);

  return (
    <div>
      <div className="hero">
        <div className="hero-left">
          <p className="hero-eyebrow">Original Art & Fine Art Prints</p>
          <h1 className="hero-title">Where <em>art</em><br />meets the soul</h1>
          <p className="hero-sub">Curated works available for purchase, shipped worldwide.</p>
          <div className="hero-buttons" style={{ display:"flex", gap:10, marginTop:20, flexWrap:"wrap" }}>
            <button className="btn-p" onClick={() => setPage("catalog")} style={{ background:"var(--gold)" }}>Shop Now →</button>
            <button className="btn-s" onClick={() => setPage("catalog")} style={{ color:"rgba(255,255,255,.6)", borderColor:"rgba(255,255,255,.25)" }}>Shop the Collection</button>
          </div>
        </div>
        <div className="hero-right">
          {slides.length === 0
            ? [1, 2, 3].map((n) => <div key={n} className="hero-panel hero-rest" aria-hidden="true" />)
            : slides.map((item) => (
                <div key={item.id} className="hero-panel">
                  <Pic src={item.image} w={1080} alt={item.title} />
                </div>
              ))
          }
          <button className="hero-shop-btn" onClick={() => setPage("catalog")}>Shop the Collection →</button>
        </div>
      </div>

      <div className="home-quicklinks" style={{ borderTop:"2px solid var(--border)", borderBottom:"1px solid var(--border)", display:"grid", gridTemplateColumns:"repeat(4,1fr)" }}>
        {[
          { label:"Original Art",     desc:"One-of-a-kind pieces",  page:"catalog" },
          { label:"Fine Art Prints",  desc:"Art prints & editions",  page:"artprints" },
          { label:"Special Orders",   desc:"Custom commissions",     page:"special" },
          { label:"Children Benefit", desc:"Art for a cause",        page:"children" },
        ].map((c, i) => (
          <div key={c.label} onClick={() => setPage(c.page)} {...keyPress(() => setPage(c.page))} className="quicklink-item"
            style={{ borderLeft: i > 0 ? "1px solid var(--border)" : "none" }}
            {...mouseHover({ background:"#f7f7f7" }, { background:"transparent" })}
          >
            <div className="quicklink-label">{c.label}</div>
            <div className="quicklink-desc">{c.desc}</div>
            <div className="quicklink-cta">Explore →</div>
          </div>
        ))}
      </div>

      <CollectorsSection />
    </div>
  );
}
