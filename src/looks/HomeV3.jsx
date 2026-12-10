// V3's Home (the third look, Andy, 2026-11-01): laid out after a painter's gallery site he chose, "but a more sharp clean version, 1/3
// of the huge size pictures ... same colors we have but more gold lines". Every picture sits in a gold-lined frame at
// about a third of the page, and thin gold lines mark off each part of the page. Ported from v3-catchup (61ff845) onto
// today's shop:
//   - the pieces come from today's window chooser (src/lib/heroSlides.js): one number per visit, the order drawn from
//     the art that HAS arrived, so a first visit never shows an empty frame and nothing changes mid-visit;
//   - a Collectors-only piece is never shown here (the shop hides them too); prices follow the shop's one rule
//     (src/lib/salePrice.js);
//   - a tap on a piece opens the shop's own piece window, with its Add to Cart;
//   - the words: "IslaMorada", every word readable on the white, nothing under 16px; the art is never cut (v3.css).
import { useMemo, useState } from "react";
import CollectorsSection from "../components/CollectorsSection";
import Pic from "../components/Pic";
import { heroSlides } from "../lib/heroSlides";
import { sellPrice } from "../lib/salePrice";

const money = (n) => `$${Number(n).toLocaleString("en-US")}`;
const priceWords = (item) => { const p = sellPrice(item); return p === null ? null : money(p); };

function Frame({ item, onOpen }) {
  // Before the art arrives: the frame waits at its size, so nothing below it jumps.
  if (!item) return <div className="v3-frame is-rest" aria-hidden="true" />;
  return (
    <button className="v3-frame" onClick={() => onOpen(item)} aria-label={item.title}>
      <Pic src={item.image} w={640} alt={item.title} loading="lazy" />
    </button>
  );
}

const Heading = ({ children }) => <h2 className="v3-heading"><span>{children}</span></h2>;

function Split({ script, title, sub, label, onGo, art, onOpen, flip }) {
  return (
    <section className={`v3-split${flip ? " flip" : ""}`}>
      <div className="v3-split-text">
        <p className="v3-script">{script}</p>
        <h2 className="v3-h2">{title}</h2>
        <span className="v3-rule" />
        <p className="v3-sub">{sub}</p>
        <button className="v3-btn" onClick={onGo}>{label}</button>
      </div>
      <Frame item={art} onOpen={onOpen} />
    </section>
  );
}

export default function HomeV3({ setPage, data, onView }) {
  const items = data?.items;
  const [seed] = useState(() => Math.floor(Math.random() * 0x100000000));
  const [active, setActive] = useState(0);
  const { works, forSale, order } = useMemo(() => {
    const works = (Array.isArray(items) ? items : []).filter((i) => i && i.image && !i.isCollectorsOnly);
    const forSale = works.filter((i) => !i.isSold && !i.isChildren);
    const pool = forSale.length ? forSale : works;
    return { works, forSale, order: heroSlides(pool, seed, pool.length) };
  }, [items, seed]);
  const at = (k) => (order.length ? order[k % order.length] : undefined);
  const half = Math.max(1, Math.floor(order.length / 2));
  const latest = forSale.slice(0, 4);
  const cur = latest[Math.min(active, latest.length - 1)];
  // The grid after "Latest works" carries on from the 5th newest, in full rows of four (a lone card on a second row
  // looks unfinished).
  const rest = forSale.length >= 8 ? forSale.slice(4, 12) : forSale.slice(0, 8);
  const shop = rest.slice(0, Math.max(4, rest.length - (rest.length % 4)));
  const prints = works.find((i) => i.category === "Art Prints" && !i.isSold) || at(3);
  const cause = works.find((i) => i.isChildren) || at(5);
  const showCause = data?.settings?.navVisible?.children !== false;
  const open = (item) => (onView ? onView(item) : setPage("catalog"));
  const curPrice = cur && priceWords(cur);

  return (
    <div className="v3-home">
      <section className="v3-hero">
        <Frame item={at(0)} onOpen={open} />
        <div className="v3-hero-box">
          <p className="v3-eyebrow">IslaMorada · Florida Keys</p>
          <h1 className="v3-h1">Where art meets the soul</h1>
          <span className="v3-rule" />
          <p className="v3-sub">One-of-a-kind paintings and fine art prints by Aliana Fonseca. Every piece ships worldwide.</p>
          <button className="v3-btn" onClick={() => setPage("catalog")}>Shop the collection</button>
          <button className="v3-link" onClick={() => setPage("special")}>Commission a piece →</button>
        </div>
        <Frame item={order.length > 1 ? at(half) : undefined} onOpen={open} />
      </section>

      <section className="v3-band">
        <p>Every piece is created with intention, emotion, and craftsmanship.</p>
      </section>

      <Split script="One-of-a-kind pieces" title="Original Art" sub="Shop the current collection of paintings by Aliana Fonseca."
        label="Shop originals" onGo={() => setPage("catalog")} art={at(1)} onOpen={open} />

      {cur && (
        <section className="v3-latest">
          <Heading>Latest works</Heading>
          <div className="v3-latest-body">
            <div className="v3-latest-list">
              {latest.map((item, i) => (
                <button key={item.id} className={`v3-latest-title${item === cur ? " active" : ""}`} aria-pressed={item === cur}
                  onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} onClick={() => setActive(i)}>{item.title}</button>
              ))}
              <span className="v3-rule" />
              {(cur.medium || cur.dimensions) && <p className="v3-latest-meta">{[cur.medium, cur.dimensions].filter(Boolean).join(" · ")}</p>}
              <p className={`v3-price${curPrice ? "" : " is-ask"}`}>{curPrice || "Price on request"}</p>
              <button className="v3-btn" onClick={() => open(cur)}>View this piece</button>
            </div>
            <Frame item={cur} onOpen={open} />
          </div>
        </section>
      )}

      <Split flip script="Prints & editions" title="Fine Art Prints" sub="Fine art prints of Aliana's paintings."
        label="Shop prints" onGo={() => setPage("artprints")} art={prints} onOpen={open} />

      {shop.length > 0 && (
        <section className="v3-shop">
          <Heading>Shop the collection</Heading>
          <div className="v3-grid">
            {shop.map((item) => {
              const price = priceWords(item);
              return (
                <button key={item.id} className="v3-card" onClick={() => open(item)}>
                  <span className="v3-card-img"><Pic src={item.image} w={640} alt={item.title} loading="lazy" /></span>
                  <span className="v3-card-title">{item.title}</span>
                  <span className={`v3-card-price${price ? "" : " is-ask"}`}>{price || "Price on request"}</span>
                </button>
              );
            })}
          </div>
          <div className="v3-center"><button className="v3-btn-line" onClick={() => setPage("catalog")}>View all originals</button></div>
        </section>
      )}

      <Split script="Bespoke creations" title="Special Orders"
        sub="Have something specific in mind? Fonkiart accepts custom commissions, from personal portraits to large-scale installations."
        label="Start a commission" onGo={() => setPage("special")} art={at(2)} onOpen={open} />

      {showCause && (
        <Split flip script="Art for a cause" title="Children Benefit" sub="Pieces marked with ❤️ support children's art programs."
          label="Learn more" onGo={() => setPage("children")} art={cause} onOpen={open} />
      )}

      <CollectorsSection />
    </div>
  );
}
