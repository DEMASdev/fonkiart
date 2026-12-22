import { useMemo, useState } from "react";
import CollectorsSection from "../components/CollectorsSection";
import { mouseHover } from "../utils/hover";
import Pic from "../components/Pic";
import HeroRunway from "../components/HeroRunway";
import { keyPress } from "../lib/a11y";
import { heroShow, heroFrames } from "../lib/heroShow";
import { heroRunway } from "../lib/heroRunway";

// motion: the shop's one Animations switch (a site-wide "Animations off" sets it false). Off, the window simply hangs
// three still pieces. Not tied to the device's Reduce Motion (Andy, 2026-12-10: "bypass the reduce motion just leave it
// active").
export default function HomePage({ setPage, data, onView, motion = true }) {
  const items = data?.items;
  // The window's pieces (src/lib/heroShow.js): one number drawn once per visit, in the useState initializer (the
  // one place a render-path function is allowed to be impure; Math.random() inside useMemo is what React's
  // rules-of-react lint flags), and the pieces for sale ordered from it and the art that HAS arrived. Chosen once
  // from the list at the first draw, a first visit got none: the art comes after the settings.
  const [seed] = useState(() => Math.floor(Math.random() * 0x100000000));
  const show = useMemo(() => heroShow(items, seed), [items, seed]);
  // The runway (Andy, 2026-12-21: "we need to make that area more fun maybe the art sliding , something nice elegant
  // fashion styles"; src/lib/heroRunway.js): four or more for sale, they glide across the band in one slow line, resting
  // under the mouse, a finger or the keyboard (12-08, "stops when mouse over it"). Fewer, or Animations off: the three
  // still pieces, as the window has always hung them.
  const runway = useMemo(() => heroRunway(show, motion), [show, motion]);
  const slides = runway.glides ? [] : heroFrames(show.pieces, 0);
  const shape = slides.length === 1 ? " is-one" : slides.length === 2 ? " is-two" : "";

  const open = onView ? (item) => onView(item) : null;
  const picture = (item) => (
    <Pic key={item.id} src={item.image} w={1080} alt={item.title}
      {...(open ? { onClick: () => open(item), ...keyPress(() => open(item)) } : {})} />
  );

  return (
    <div className="home-page">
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
        <div className={`hero-right${runway.glides ? " is-runway" : shape}`}>
          {runway.glides
            ? <HeroRunway pieces={runway.pieces} open={open} />
            : slides.length === 0
              ? [1, 2, 3].map((n) => <div key={n} className="hero-panel hero-rest" aria-hidden="true" />)
              : slides.map((item, i) => <div key={i} className="hero-panel">{picture(item)}</div>)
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
