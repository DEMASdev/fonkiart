import { useEffect, useState } from "react";
import FirstLook from "./FirstLook";
import RequestYours from "./RequestYours";
import Pic from "./Pic";
import KlarnaLine from "./KlarnaLine";
import { priceCents } from "../lib/klarnaLine";
import { Stars } from "./Shine";
import { useDialog, keyPress } from "../lib/a11y";
import { motionOn } from "../lib/motion";
import { sellPrice, saleOf } from "../lib/salePrice";

// A piece with several pictures swipes through them (Andy, 2026-12-09: "In phone version should be a
// swipe to go through images"): they sit side by side in one row, each a page of its own that the
// finger carries and that settles into place, as in a gallery's catalogue. The browser's own scroll-snap
// does the moving (index.css, "a piece's pictures, to swipe"; the checkout's wall of several pieces
// swipes the same way). The thumbnails, the ← → keys and a computer's side-scroll move the same row.
// A tap opens the picture in view larger; a swipe never does. One picture: the window as it always was.
// The picture the row has in view, from how far it is scrolled; and the row moved to picture i.
const inView = (row, count) => Math.max(0, Math.min(count - 1, Math.round(row.scrollLeft / (row.clientWidth || 1))));
// Animations off (the footer's switch, src/lib/motion.js): it moves at once, never glides.
const slide = (row, i) => row?.scrollTo?.({ left: i * row.clientWidth, behavior: motionOn() ? "smooth" : "auto" });
// The piece's medium and size on one line, as a gallery's wall label sets them (the owner, 2026-12-09, of the window on
// his phone: "organize it nicely in the phone tidy up more elegant professional put together less scrolling"):
// "Acrylic · 6 × 6". The size as typed, only its "x" between two numbers set as a times sign; no unit is added.
// On a phone the label sits under the title and the price and the button follow it (index.css, "the piece's
// window on a phone"); the description closes the window. On a computer the column reads as it always did.
const sizeOf = (d) => String(d).replace(/(\d)\s*[xX×]\s*(?=\d)/g, "$1 × ");

// inCart + onCheckout: the piece is in the cart already, so its button goes to the checkout (Andy,
// 2026-11-23: "once a item is clicked ( the shop buttom ) , the button of that item should be checkout !").
// sold: the piece has found its home; a piece marked sold is treated so whoever opens it.
export default function ArtworkModal({ item, onClose, onBuy, sold: soldNow, inCart, onCheckout }) {
  const sold = !!soldNow || !!item.isSold;
  const allImages = (item.images?.length > 0) ? item.images : (item.image ? [item.image] : []);
  const count = allImages.length;
  const [imgIdx, setImgIdx] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const [row, setRow] = useState(null); // the row of pictures, once it is on the page (several pictures only)
  const [way, setWay] = useState(0); // the last move: 1 to the next picture, -1 to the one before, 0 none since it opened larger
  const cents = priceCents(item); // the price shown, for Klarna's line under it
  const box = useDialog(onClose); // a window for the keyboard and a screen reader (src/lib/a11y.js)
  const go = (i) => { const to = Math.max(0, Math.min(count - 1, i)); setWay(Math.sign(to - imgIdx)); setImgIdx(to); slide(row, to); };
  // Larger, the picture in view only: a tap on a picture still on its way (a swipe) is not one.
  const enlarge = (i) => { if (row && Math.abs(row.scrollLeft - i * row.clientWidth) > 8) return; setWay(0); setImgIdx(i); setZoomed(true); };
  // The row as it moves. Under a finger, its thumbnail is marked as the picture passes halfway; after a
  // thumbnail, a key, a side-scroll or the glide once the finger lifts, the picture it settles on.
  useEffect(() => {
    if (!row?.addEventListener) return undefined;
    let finger = false, wait = null;
    const settle = () => { clearTimeout(wait); setImgIdx(inView(row, count)); };
    const moved = () => { if (finger) setImgIdx(inView(row, count)); clearTimeout(wait); wait = setTimeout(settle, 140); };
    const down = () => { finger = true; }, up = () => { finger = false; };
    const heard = [["scroll", moved], ["scrollend", settle], ["touchstart", down], ["touchend", up], ["touchcancel", up]];
    for (const [type, fn] of heard) row.addEventListener(type, fn, { passive: true });
    return () => { clearTimeout(wait); for (const [type, fn] of heard) row.removeEventListener(type, fn); };
  }, [row, count]);
  // ← and → on a computer, while the window (or its larger picture) is open; nothing else in it uses them.
  useEffect(() => {
    if (count < 2 || typeof document === "undefined" || typeof document.addEventListener !== "function") return undefined;
    const key = (e) => {
      if ((e.key !== "ArrowLeft" && e.key !== "ArrowRight") || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || "") || e.target?.isContentEditable) return;
      const to = Math.max(0, Math.min(count - 1, imgIdx + (e.key === "ArrowRight" ? 1 : -1)));
      e.preventDefault();
      setWay(Math.sign(to - imgIdx)); setImgIdx(to); slide(row, to);
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [count, imgIdx, row]);
  const grey = sold ? { filter:"grayscale(20%)" } : {};
  return (
    <div className="modal-bg" onClick={onClose}>
      <div ref={box} className={`modal${inCart && !sold ? " is-mine" : ""}`} role="dialog" aria-modal="true" aria-labelledby="art-window-title" tabIndex={-1} onClick={e => e.stopPropagation()}>
        <div className={`modal-gallery-wrap${count > 1 ? " is-many" : ""}`}>
          {inCart && !sold && <Stars count={8} />}
          {count > 1
            ? <div ref={setRow} className="modal-row">
                {allImages.map((url, i) => (
                  <div key={i} className="modal-slide" aria-hidden={i === imgIdx ? undefined : "true"}>
                    <Pic className="modal-img" src={url} w={1600} q={80} alt={item.title} fetchPriority={i === 0 ? undefined : "low"} style={{ cursor:"zoom-in", ...grey }} onClick={() => enlarge(i)} {...keyPress(() => enlarge(i))} tabIndex={i === imgIdx ? 0 : -1} aria-label={`${item.title}, picture ${i + 1} of ${count}: see it larger`} />
                  </div>
                ))}
              </div>
            : <Pic className="modal-img" src={allImages[imgIdx] || item.image} w={1600} q={80} alt={item.title} style={{ cursor:"zoom-in", ...grey }} onClick={() => setZoomed(true)} {...keyPress(() => setZoomed(true))} aria-label={`${item.title}: see it larger`} />}
          {count > 1 && (
            <div className="modal-thumbs">
              {allImages.map((url, i) => (
                <button key={i} className={`modal-thumb${imgIdx===i?" active":""}`} aria-label={`Picture ${i + 1} of ${count}`} aria-current={imgIdx===i ? "true" : undefined} onClick={e => { e.stopPropagation(); go(i); }}>
                  <Pic src={url} w={320} alt="" />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="modal-info">
          <button className="modal-close" aria-label="Close" onClick={onClose}>✕</button>
          <p className="modal-cat">{item.category}</p>
          <h2 id="art-window-title" className="modal-title">{item.title}</h2>
          <p className="modal-desc">{item.description || "Original work by Fonkiart."}</p>
          {(item.medium || item.dimensions) && <p className="modal-meta">{[item.medium, item.dimensions && sizeOf(item.dimensions)].filter(Boolean).join(" · ")}</p>}
          {/* A sold piece shows no price at all (Aliana, 2026-12-10, "Option B please"): it has found its home. */}
          {!sold && (saleOf(item) !== null
            ? <div style={{display:"flex",alignItems:"center",gap:12,marginBottom:20}}>
                <div className="modal-price" style={{color:"#8a6a20",marginBottom:0}}>${saleOf(item).toLocaleString()}</div>
                {item.price && <div style={{fontFamily:"'Cormorant Garamond',serif",fontSize:23,fontWeight:600,fontVariantNumeric:"lining-nums",color:"var(--muted)",textDecoration:"line-through"}}><span className="sr-only">Was </span>${Number(item.price).toLocaleString()}</div>}
              </div>
            : item.price
              ? <div className="modal-price">${Number(item.price).toLocaleString()}</div>
              : <div style={{ fontSize:16, color:"var(--muted)", letterSpacing:".08em", marginBottom:20 }}>Price on request — contact us</div>
          )}
          {/* Klarna's "pay in 4" line (Andy, 2026-11-21), only for a piece that can be bought at a price */}
          {onBuy && !sold && cents > 0 && <KlarnaLine cents={cents} />}
          {onBuy && (<>
            {inCart && onCheckout
              ? <button className="buy-btn" onClick={onCheckout}>Checkout →</button>
              : <button className="buy-btn" onClick={() => onBuy(item)}>{sellPrice(item) !== null ? "Add to Cart" : "Request Pricing"}</button>}
            <p className="buy-note">Ships worldwide · Secure payment</p>
          </>)}
          {sold && <>
            <div style={{ background:"var(--cream)", border:"1px solid var(--border)", padding:"12px 16px", marginBottom:16 }}>
              <span style={{ fontFamily:"'Cormorant Garamond',serif", fontSize:18, letterSpacing:".18em", textTransform:"uppercase", color:"var(--muted)" }}>This piece has found its home</span>
            </div>
            {/* "Request yours": a one-of-a-kind version of it, painted for them (the owner, 2026-12-09). Since Aliana's
                "Option B please" (2026-12-10) it is the one invitation: no price above it, no Contact line under it. */}
            <RequestYours item={item} inWindow />
            {/* "Get first look at Aliana's next piece": an email box (Andy, 2026-12-02, "120bm build it") */}
            <FirstLook piece={item.id} />
          </>}
        </div>
      </div>
      {zoomed && <Zoom src={allImages[imgIdx] || item.image} title={item.title} onClose={() => setZoomed(false)} count={count} at={imgIdx} way={way} onStep={(step) => go(imgIdx + step)} />}
    </div>
  );
}

// The picture, large: a window of its own over the piece's window; Escape (or the ✕) closes only it.
// Several pictures: one finger sideways goes to the next or the one before, the picture following the
// finger, as in a phone's own photos (and ← → on a computer, above). Only while the page is at its own
// size: once pinched larger, a finger moves around the enlarged picture as it always did. It only
// listens (React's touch listeners are passive and nothing here calls preventDefault), so the pinch and
// the pan stay the browser's own.
function Zoom({ src, title, onClose, count = 1, at = 0, way = 0, onStep }) {
  const box = useDialog(onClose);
  const [drag, setDrag] = useState(null); // one finger on it: where it started, when, and how far it went
  const swipes = count > 1 && !!onStep;
  const pinched = () => (globalThis.visualViewport?.scale || 1) > 1.01;
  const touch = {
    onTouchStart: (e) => setDrag(e.touches.length === 1 && !pinched() ? { x: e.touches[0].clientX, y: e.touches[0].clientY, t: e.timeStamp, dx: 0, dy: 0 } : null),
    onTouchMove: (e) => { const f = e.touches[0]; setDrag((d) => (d && f && e.touches.length === 1 && !pinched() ? { ...d, dx: f.clientX - d.x, dy: f.clientY - d.y } : null)); },
    onTouchEnd: (e) => {
      const far = drag && (Math.abs(drag.dx) > 60 || (Math.abs(drag.dx) > 30 && e.timeStamp - drag.t < 280));
      const step = drag && drag.dx < 0 ? 1 : -1;
      if (far && Math.abs(drag.dx) > 1.5 * Math.abs(drag.dy) && at + step >= 0 && at + step < count) onStep(step);
      setDrag(null);
    },
    onTouchCancel: () => setDrag(null),
  };
  // How far the picture follows the finger: with it sideways, only a little past the first or the last.
  const side = drag && Math.abs(drag.dx) > 12 && Math.abs(drag.dx) > Math.abs(drag.dy) ? drag.dx : 0;
  const pull = (at === 0 && side > 0) || (at === count - 1 && side < 0) ? side * 0.3 : side;
  const enter = way < 0 ? " is-from-left" : way > 0 ? " is-from-right" : ""; // the picture it opened on does not slide in
  return (
    <div ref={box} className="modal-zoom-bg" role="dialog" aria-modal="true" aria-label={`${title}, larger`} tabIndex={-1} onClick={e => { e.stopPropagation(); onClose(); }} {...(swipes ? touch : {})}>
      <button className="modal-zoom-close" aria-label="Close the larger picture" onClick={e => { e.stopPropagation(); onClose(); }}>✕</button>
      {swipes
        ? <Pic key={src} className={`modal-zoom-img${enter}`} src={src} w={1600} q={85} alt={title} onClick={e => e.stopPropagation()} style={{ transform: pull ? `translateX(${pull}px)` : undefined, transition: drag ? "none" : "transform .25s ease" }} />
        : <Pic className="modal-zoom-img" src={src} w={1600} q={85} alt={title} onClick={e => e.stopPropagation()} />}
      {swipes && <p className="modal-zoom-count"><span aria-hidden="true">{at + 1} / {count}</span><span className="sr-only">Picture {at + 1} of {count}</span></p>}
    </div>
  );
}
