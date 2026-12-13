import { useEffect, useRef, useState } from "react";
import Pic from "./Pic";
import { Stars } from "./Shine";
import { keyPress } from "../lib/a11y";
import { saleOf } from "../lib/salePrice";
import { coverFor, knownCovers, loadCovers } from "../lib/collectionCovers";
import { FOUR, PAUSE_MS, STAGGER_MS, TURN_MS, frontWall, setAt, step, swipeOf, tabOf, worksLine } from "../lib/frontWall";

// The shop's front room on a phone: the "All" view as a gallery's front room, each collection a little wall of four
// with an invitation to step inside (the owner, 2026-12-10: "make thumbnails in the phone"). Aliana's chosen cover
// leads its wall; a collection of more than four turns its pieces through the wall, a set every 4.5 s, each tile
// cross-fading a moment after the one before it (the owner, 2026-12-10: "A slide show of 4 , if there's more they
// switch classy tech but nice and useful"). Which pieces, in which order: src/lib/frontWall.js. The look:
// src/shopGrid.css. A computer and a search keep the shop's full cards (CatalogPage.jsx).
//
// Light on a phone: a wall turns only while it is on the screen, the page is in front and nobody is touching it or
// moving through it with the keyboard; one timer per wall, nothing at all for a phone that asks for less motion
// (there the dots and a swipe still move it). Each tile's next picture is loaded, unseen, a whole turn ahead, so it
// fades in over the one before: never a blank tile, never a jump. Its words never overlap: the old title and price
// fade out over the first half of the cross-fade, the new ones in over the second (src/shopGrid.css).
//
// Back to the front room (src/lib/shopBack.js): each wall opens on the set it was showing (turned, by the wall's key),
// and says which it shows (onTurn).
//
// Inside one collection on a phone (FrontShelf, below), its pieces hang as the same tiles, two across, every one of
// them in view and nothing turning (the owner, 2026-12-10: "B · walls of four"); the shop's pager keeps its twelve.

const calmNow = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const hiddenNow = () => typeof document !== "undefined" && !!document.hidden;
const money = (n) => `$${Number(n).toLocaleString()}`;
// What a tile says to a screen reader: "View <title>, <price>"; a sold piece names no price: "View <title>, sold"
// (Aliana, 2026-12-10, "Option B please").
const said = (item) => {
  if (item.isSold) return `View ${item.title}, sold`;
  const sale = saleOf(item);
  const price = sale !== null ? (item.price ? `${money(sale)}, was ${money(item.price)}` : money(sale))
    : item.price ? money(item.price) : "Price on request";
  return `View ${item.title}, ${price}${item.isSold ? ", sold" : ""}`;
};
const idOf = (t) => (t ? `${t.item.id}|${t.src}` : "");

export default function FrontRoom({ walls, categories, items, mine, onOpen, onEnter, turned, onTurn }) {
  // Aliana's covers, read once per visit and shared with the Collections page (src/lib/collectionCovers.js).
  const [covers, setCovers] = useState(knownCovers);
  useEffect(() => {
    if (covers) return undefined;
    let on = true;
    loadCovers().then((c) => { if (on) setCovers(c); });
    return () => { on = false; };
  }, [covers]);
  const [calm] = useState(calmNow);
  const [hidden, setHidden] = useState(hiddenNow);
  useEffect(() => {
    if (typeof document === "undefined") return undefined;
    const on = () => setHidden(hiddenNow());
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, []);
  // A cover is one of the photos of the pieces a buyer can see: never a Collectors Room piece's.
  const shown = (items || []).filter((i) => i && !i.isCollectorsOnly);
  return (walls || []).map((wall, w) => {
    const tab = tabOf(wall, categories);
    const cover = tab && covers ? coverFor(shown, tab, covers) : null;
    return <Wall key={`${wall.key}-${w}`} at={w} wall={wall} tab={tab} cover={cover} calm={calm} awake={!hidden} mine={mine} onOpen={onOpen} onEnter={onEnter}
      first={turned?.[wall.key] || 0} onTurn={onTurn} />;
  });
}

function Wall({ at, wall, tab, cover, calm, awake, mine, onOpen, onEnter, first, onTurn }) {
  const plan = frontWall(wall.items, cover);
  const turns = plan.sets > 1;
  const [k, setK] = useState(first || 0);
  const now = step(k, 0, plan.sets);
  useEffect(() => { onTurn?.(wall.key, now); }, [onTurn, wall.key, now]);
  // On the screen. A browser with no IntersectionObserver cannot say, so its walls count as seen.
  const [seen, setSeen] = useState(() => typeof IntersectionObserver !== "function");
  const [held, setHeld] = useState(0);       // when a touch last held it
  const [keys, setKeys] = useState(false);   // the keyboard is moving through it
  const box = useRef(null);
  const touch = useRef(null);

  useEffect(() => {
    if (!turns || typeof IntersectionObserver !== "function") return undefined;
    const io = new IntersectionObserver((seenNow) => setSeen(seenNow.some((e) => e.isIntersecting)), { threshold: 0.25 });
    if (box.current) io.observe(box.current);
    return () => io.disconnect();
  }, [turns]);

  // The one timer: the next set after a turn, or after the pause a touch asked for.
  const live = turns && !calm && awake && seen && !keys;
  useEffect(() => {
    if (!live) return undefined;
    const t = setTimeout(() => setK((n) => step(n, 1, plan.sets)), Math.max(TURN_MS, held + PAUSE_MS - Date.now()));
    return () => clearTimeout(t);
  }, [live, k, held, plan.sets]);

  const hold = () => setHeld(Date.now());
  const go = (to) => { setK(to); hold(); };
  const tiles = [...(plan.fixed ? [plan.fixed] : []), ...setAt(plan, now).map((item) => ({ item, src: item.image }))];
  const ahead = turns ? [...(plan.fixed ? [null] : []), ...setAt(plan, step(now, 1, plan.sets)).map((item) => ({ item, src: item.image }))] : [];
  const enter = tab && onEnter ? () => onEnter(tab) : null;

  return (
    <section ref={box} className="wall front-wall" aria-labelledby={wall.name ? `wall-${at}` : undefined}
      aria-roledescription={turns ? "carousel" : undefined}
      onFocus={(e) => { if (e.target?.matches?.(":focus-visible")) setKeys(true); }}
      onBlur={(e) => { if (!e.currentTarget?.contains?.(e.relatedTarget)) setKeys(false); }}>
      {wall.name && (
        <h2 className="wall-title" id={`wall-${at}`}>
          {enter
            ? <button type="button" className="wall-plaque front-wall-name" onClick={enter}>{wall.name}</button>
            : <span className="wall-plaque">{wall.name}</span>}
        </h2>
      )}
      <div className="front-grid" aria-live="off"
        onTouchStart={(e) => { const t = e.touches?.[0]; touch.current = t ? { x: t.clientX, y: t.clientY } : null; hold(); }}
        onTouchEnd={(e) => {
          const t = e.changedTouches?.[0], from = touch.current;
          touch.current = null;
          const by = turns && t && from ? swipeOf(t.clientX - from.x, t.clientY - from.y) : 0;
          if (by) go(step(now, by, plan.sets));
        }}>
        {tiles.map((t, i) => <Slot key={i} show={t} ahead={ahead[i] || null} delay={i * STAGGER_MS} mine={mine} onOpen={onOpen} />)}
      </div>
      {turns && (
        <div className="front-dots" role="group" aria-label={`${wall.name || "These works"}, sets of works`}>
          {Array.from({ length: plan.sets }, (_, i) => (
            <button key={i} type="button" className={`front-dot${i === now ? " is-on" : ""}`} aria-label={`Set ${i + 1} of ${plan.sets}`}
              aria-current={i === now ? "true" : undefined} onClick={() => go(i)} />
          ))}
        </div>
      )}
      {enter && plan.count > FOUR && (
        <button type="button" className="front-see-all" aria-label={`${worksLine(plan.count)} in ${wall.name}`} onClick={enter}>
          <span className="front-see-all-words">{worksLine(plan.count)}</span> <span aria-hidden="true">→</span>
        </button>
      )}
    </section>
  );
}

// One collection on a phone: each of its pieces on this page as the front room's tile, two across, still. A tap opens
// the piece, as on the wall. No timer, no dots, no SHOP button: the piece's own window has its button.
export function FrontShelf({ items, mine, onOpen }) {
  return (
    <div className="front-grid front-shelf">
      {(items || []).map((item) => (
        <div key={item.id} className="front-slot" {...keyPress(() => onOpen(item))} aria-label={said(item)} onClick={() => onOpen(item)}>
          <Tile t={{ item, src: item.image }} role="base" mine={!!mine?.(item)} />
        </div>
      ))}
    </div>
  );
}

// One tile of the wall. show: the piece it shows now ({ item, src }); ahead: the one it will show next, loaded unseen
// beneath it. A new piece fades in over the one before once its picture is in; a tap opens the piece on top: the one
// before until the new one begins to appear, then the new one.
function Slot({ show, ahead, delay, mine, onOpen }) {
  const [base, setBase] = useState(show);
  const [ready, setReady] = useState({});
  const [lit, setLit] = useState("");
  const entering = idOf(show) !== idOf(base) ? show : null;
  const fading = !!entering && !!ready[entering.src];
  const top = fading && lit === idOf(entering) ? entering : base;
  const loaded = (src) => () => setReady((r) => (r[src] ? r : { ...r, [src]: true }));
  const next = ahead && idOf(ahead) !== idOf(show) && idOf(ahead) !== idOf(base) ? ahead : null;
  const layer = (t, role) => (
    <Tile key={idOf(t)} t={t} role={role} delay={delay} mine={!!mine?.(t.item)} onLoad={loaded(t.src)}
      onStart={role === "in" ? () => setLit(idOf(t)) : undefined} onDone={role === "in" ? () => setBase(t) : undefined} />
  );
  return (
    <div className="front-slot" {...keyPress(() => onOpen(top.item))} aria-label={said(top.item)} onClick={() => onOpen(top.item)}>
      {next && layer(next, "next")}
      {layer(base, fading ? "out" : "base")}
      {entering && layer(entering, fading ? "in" : "next")}
    </div>
  );
}

// The tile itself: the whole picture on a white square, never cropped; under it the title and the price (none once sold).
function Tile({ t, role, delay, mine, onLoad, onStart, onDone }) {
  const { item, src } = t;
  const sale = saleOf(item);
  // Only the tile's own fade, never a twinkle of its stars bubbling up.
  const own = (fn) => (fn ? (e) => { if (e.target === e.currentTarget && e.animationName === "frontTileIn") fn(); } : undefined);
  return (
    <div className={`card front-tile${mine ? " is-mine" : ""}${role === "in" ? " is-entering" : role === "out" ? " is-leaving" : role === "next" ? " is-waiting" : ""}`}
      style={role === "in" ? { animationDelay: `${delay}ms`, "--front-delay": `${delay}ms` } : role === "out" ? { "--front-delay": `${delay}ms` } : undefined}
      aria-hidden="true" onAnimationStart={own(onStart)} onAnimationEnd={own(onDone)}>
      <div className="front-tile-frame"><Pic src={src} w={640} alt={item.title} loading="lazy" onLoad={onLoad} /></div>
      {mine && <Stars count={5} edge />}
      {item.isChildren && <div className="card-children" role="img" aria-label="Children Benefit">❤️</div>}
      {item.isSold && <div className="card-badge card-badge-sold">Sold</div>}
      {!item.isSold && sale !== null && <div className="card-badge card-badge-sale">Sale</div>}
      {!item.isSold && item.isNew && <div className={`card-badge card-badge-new${sale !== null ? " is-second" : ""}`}>New</div>}
      <div className="front-tile-words">
        <div className="front-tile-title">{item.title}</div>
        {/* Sold: no price (Aliana, 2026-12-10, "Option B please"). Its line keeps its room, empty, so every layer of a
            turning wall stays the same height and nothing jumps (src/shopGrid.css). */}
        {item.isSold ? <div className="front-tile-price" aria-hidden="true">{"\u00a0"}</div> : sale !== null
          ? <div className="front-tile-price">{money(sale)}{item.price && <span className="front-tile-was">{money(item.price)}</span>}</div>
          : <div className="front-tile-price">{item.price ? money(item.price) : <span className="front-tile-ask">Price on request</span>}</div>}
      </div>
    </div>
  );
}
