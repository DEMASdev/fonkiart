import { useState } from "react";
import FirstLook from "./FirstLook";
import Pic from "./Pic";
import KlarnaLine from "./KlarnaLine";
import { priceCents } from "../lib/klarnaLine";
import { Stars } from "./Shine";
import { useDialog, keyPress } from "../lib/a11y";
import { sellPrice, saleOf } from "../lib/salePrice";

// inCart + onCheckout: the piece is in the cart already, so its button goes to the checkout (Andy,
// 2026-11-23: "once a item is clicked ( the shop buttom ) , the button of that item should be checkout !").
export default function ArtworkModal({ item, onClose, onBuy, sold, inCart, onCheckout }) {
  const allImages = (item.images?.length > 0) ? item.images : (item.image ? [item.image] : []);
  const [imgIdx, setImgIdx] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const cents = priceCents(item); // the price shown, for Klarna's line under it
  const box = useDialog(onClose); // a window for the keyboard and a screen reader (src/lib/a11y.js)
  return (
    <div className="modal-bg" onClick={onClose}>
      <div ref={box} className={`modal${inCart && !sold ? " is-mine" : ""}`} role="dialog" aria-modal="true" aria-labelledby="art-window-title" tabIndex={-1} onClick={e => e.stopPropagation()}>
        <div className="modal-gallery-wrap">
          {inCart && !sold && <Stars count={8} />}
          <Pic className="modal-img" src={allImages[imgIdx] || item.image} w={1600} q={80} alt={item.title} style={{ cursor:"zoom-in", ...(sold ? {filter:"grayscale(20%)"} : {}) }} onClick={() => setZoomed(true)} {...keyPress(() => setZoomed(true))} aria-label={`${item.title}: see it larger`} />
          {allImages.length > 1 && (
            <div className="modal-thumbs">
              {allImages.map((url, i) => (
                <button key={i} className={`modal-thumb${imgIdx===i?" active":""}`} aria-label={`Picture ${i + 1} of ${allImages.length}`} aria-current={imgIdx===i ? "true" : undefined} onClick={e => { e.stopPropagation(); setImgIdx(i); }}>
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
          {(item.medium || item.dimensions) && (
            <div style={{ fontSize:16, color:"var(--muted)", marginBottom:18, lineHeight:1.8 }}>
              {item.medium && <div>{item.medium}</div>}
              {item.dimensions && <div>{item.dimensions}</div>}
            </div>
          )}
          {saleOf(item) !== null
            ? <div style={{display:"flex",alignItems:"center",gap:12,marginBottom:20}}>
                <div className="modal-price" style={{color:"var(--gold)",marginBottom:0}}>${saleOf(item).toLocaleString()}</div>
                {item.price && <div style={{fontFamily:"'Cormorant Garamond',serif",fontSize:23,fontWeight:600,fontVariantNumeric:"lining-nums",color:"var(--muted)",textDecoration:"line-through"}}><span className="sr-only">Was </span>${Number(item.price).toLocaleString()}</div>}
              </div>
            : item.price
              ? <div className="modal-price">${Number(item.price).toLocaleString()}</div>
              : <div style={{ fontSize:16, color:"var(--muted)", letterSpacing:".08em", marginBottom:20 }}>Price on request — contact us</div>
          }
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
            {/* "Get first look at Aliana's next piece": an email box (Andy, 2026-12-02, "120bm build it") */}
            <FirstLook piece={item.id} />
            <p className="buy-note">Commission a similar original piece via the Contact page.</p>
          </>}
        </div>
      </div>
      {zoomed && <Zoom src={allImages[imgIdx] || item.image} title={item.title} onClose={() => setZoomed(false)} />}
    </div>
  );
}

// The picture, large: a window of its own over the piece's window; Escape (or the ✕) closes only it.
function Zoom({ src, title, onClose }) {
  const box = useDialog(onClose);
  return (
    <div ref={box} className="modal-zoom-bg" role="dialog" aria-modal="true" aria-label={`${title}, larger`} tabIndex={-1} onClick={e => { e.stopPropagation(); onClose(); }}>
      <button className="modal-zoom-close" aria-label="Close the larger picture" onClick={e => { e.stopPropagation(); onClose(); }}>✕</button>
      <Pic className="modal-zoom-img" src={src} w={1600} q={85} alt={title} onClick={e => e.stopPropagation()} />
    </div>
  );
}
