import { useState } from "react";
import CollectorsSection from "../components/CollectorsSection";
import { mouseHover } from "../utils/hover";
import Pic from "../components/Pic";
import { keyPress } from "../lib/a11y";

export default function HomePage({ setPage, data }) {
  const allImgs = (data?.items || []).filter(i => i.image);
  // Shuffle once per mount via the useState initializer (the one place a
  // render-path function is allowed to be impure) instead of Math.random()
  // inside useMemo, which React's rules-of-react lint now flags.
  const [slides] = useState(() => [...allImgs].sort(() => Math.random() - 0.5).slice(0, 3));

  return (
    <div>
      <div className="hero">
        <div className="hero-left">
          <p className="hero-eyebrow">Original Art & Fine Art Prints</p>
          <h1 className="hero-title">Where <em>art</em><br />meets the soul</h1>
          <p className="hero-sub">Curated works available for purchase. Each piece is original and ships worldwide.</p>
          <div className="hero-buttons" style={{ display:"flex", gap:10, marginTop:20, flexWrap:"wrap" }}>
            <button className="btn-p" onClick={() => setPage("catalog")} style={{ background:"var(--gold)" }}>Shop Now →</button>
            <button className="btn-s" onClick={() => setPage("catalog")} style={{ color:"rgba(255,255,255,.6)", borderColor:"rgba(255,255,255,.25)" }}>Shop the Collection</button>
          </div>
        </div>
        <div className="hero-right">
          {slides.length === 0
            ? <div style={{ gridColumn:"1/-1", background:"linear-gradient(135deg,#eeeeee,#dddddd)" }} />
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
