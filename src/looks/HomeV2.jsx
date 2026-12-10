// V2's Home (the second look, Andy, 2026-11-01: "sharper cleaner more intuitive"): one piece hung large as the hero,
// the newest pieces right under it, and the shop's four rooms shown by their art. Ported from v2-catchup (bff090a)
// onto today's shop:
//   - the hero comes from today's window chooser (src/lib/heroSlides.js): one number per visit, the piece chosen
//     from the art that HAS arrived, so a first visit never shows an empty frame and the piece never changes mid-visit;
//   - a Collectors-only piece is never shown here (the shop hides them too); prices follow the shop's one rule
//     (src/lib/salePrice.js);
//   - a tap on a piece opens the shop's own piece window, with its Add to Cart;
//   - the words: "IslaMorada", every word readable on the white, nothing under 16px; the art is never cut (v2.css).
import { useMemo, useState } from "react";
import CollectorsSection from "../components/CollectorsSection";
import Pic from "../components/Pic";
import { heroSlides } from "../lib/heroSlides";
import { sellPrice } from "../lib/salePrice";

const money = (n) => `$${Number(n).toLocaleString("en-US")}`;

export default function HomeV2({ setPage, data, onView }) {
  const items = data?.items;
  const [seed] = useState(() => Math.floor(Math.random() * 0x100000000));
  const { works, forSale, hero } = useMemo(() => {
    const works = (Array.isArray(items) ? items : []).filter((i) => i && i.image && !i.isCollectorsOnly);
    const forSale = works.filter((i) => !i.isSold && !i.isChildren);
    return { works, forSale, hero: heroSlides(forSale.length ? forSale : works, seed, 1)[0] || null };
  }, [items, seed]);
  const latest = forSale.slice(0, 6);
  const open = (item) => (onView ? onView(item) : setPage("catalog"));

  const tiles = [
    { label: "Original Art",     desc: "One-of-a-kind pieces", page: "catalog",   art: forSale[0] || works[0] },
    { label: "Fine Art Prints",  desc: "Prints & editions",    page: "artprints", art: forSale[1] || works[1] },
    { label: "Special Orders",   desc: "Custom commissions",   page: "special",   art: forSale[2] || works[2] },
    { label: "Children Benefit", desc: "Art for a cause",      page: "children",  art: works.find((i) => i.isChildren) || works[3] },
  ];

  return (
    <div className="v2-home">
      <section className="v2-hero">
        <div className="v2-hero-text">
          <p className="v2-eyebrow">Original art · IslaMorada, Florida Keys</p>
          <h1 className="v2-hero-title">Where <em>art</em> meets the soul</h1>
          <p className="v2-hero-sub">One-of-a-kind paintings and fine art prints by Aliana Fonseca. Every piece ships worldwide.</p>
          <div className="v2-hero-actions">
            <button className="v2-btn" onClick={() => setPage("catalog")}>Shop the collection</button>
            <button className="v2-link" onClick={() => setPage("special")}>Commission a piece →</button>
          </div>
        </div>
        {hero ? (
          <button className="v2-hero-art" onClick={() => open(hero)}>
            <Pic src={hero.image} w={1080} alt={hero.title} />
            <span className="v2-hero-caption">“{hero.title}” · Aliana Fonseca</span>
          </button>
        ) : (
          <div className="v2-hero-art is-rest" aria-hidden="true" />
        )}
      </section>

      {latest.length > 0 && (
        <section className="v2-section">
          <div className="v2-section-head">
            <h2>New works</h2>
            <button className="v2-link" onClick={() => setPage("catalog")}>See all →</button>
          </div>
          <div className="v2-grid">
            {latest.map((item) => {
              const price = sellPrice(item);
              return (
                <button key={item.id} className="v2-card" onClick={() => open(item)}>
                  <span className="v2-card-img"><Pic src={item.image} w={640} alt={item.title} loading="lazy" /></span>
                  <span className="v2-card-title">{item.title}</span>
                  <span className={`v2-card-price${price === null ? " is-ask" : ""}`}>{price === null ? "Price on request" : money(price)}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <section className="v2-section">
        <div className="v2-section-head"><h2>Explore</h2></div>
        <div className="v2-tiles">
          {tiles.map((t) => (
            <button key={t.label} className="v2-tile" onClick={() => setPage(t.page)}>
              {t.art && <span className="v2-tile-img"><Pic src={t.art.image} w={640} alt="" loading="lazy" /></span>}
              <span className="v2-tile-label">{t.label}</span>
              <span className="v2-tile-desc">{t.desc}</span>
            </button>
          ))}
        </div>
      </section>

      <CollectorsSection />
    </div>
  );
}
