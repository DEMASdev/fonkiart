import { useEffect, useRef } from "react";
import ArtThumb from "./ArtThumb";

// One order's own window in Admin -> Orders (Andy, 2026-12-14, on "Ship this piece": "that should have been in a pop up
// or some other nice way in the page not just boom bottom ... that was tasteless"). Everything an order opens comes up
// here, built into the page and never a browser pop-up: Ship (the label, tracking or a pickup), Details (shipping, From
// Costa Rica, notes), Mark paid, Resend, Link, Delete and the coupon. Nothing drops open under a row any more.
//  - Centred on a computer; the whole screen on a phone, its buttons in reach (src/admin/adminTight.css). Its head stays
//    put and only the body scrolls, so Close (in the head) never sits over a switch or a price.
//  - Its head says who and where at a glance: the piece, the collector, the city and state.
//  - Escape, Close or a click outside close it. Tab stays inside it; the cursor goes back where it was.
// Modelled on ShipAddressDialog.jsx, which opens above it when an address is added or edited from here.
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

export default function OrderDialog({ order, art, title, who, where, onClose, children }) {
  const box = useRef(null);
  const downOnBg = useRef(false);
  useEffect(() => {
    const back = typeof document === "undefined" ? null : document.activeElement;
    const first = box.current?.querySelector?.(".o-dlg-body " + FOCUSABLE.split(", ").join(", .o-dlg-body "));
    (first || box.current)?.focus?.();
    return () => { if (back?.isConnected && typeof back.focus === "function") back.focus(); };
  }, []);
  const onKeyDown = (e) => {
    if (e.key === "Escape") { e.stopPropagation(); onClose(); return; }
    if (e.key !== "Tab" || !box.current) return;
    const items = [...box.current.querySelectorAll(FOCUSABLE)].filter((el) => el.getClientRects().length);
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && (document.activeElement === first || !box.current.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  return (
    <div className="o-dlg-bg lock-scroll" onKeyDown={onKeyDown}
      onPointerDown={(e) => { downOnBg.current = e.target === e.currentTarget; }}
      onClick={(e) => { if (downOnBg.current && e.target === e.currentTarget) onClose(); }}>
      <div className="o-dlg" role="dialog" aria-modal="true" aria-labelledby={`o-dlg-title-${order.id}`} tabIndex={-1} ref={box} data-order={order.id}>
        {/* Close stays in reach however far the window is scrolled (Andy's live test, 2026-12-14: "a real Close"): it sits
            in the head, which stays put while only the body scrolls, so it never covers what is under it. */}
        <div className="o-dlg-close">
          <button type="button" className="tap o-dlg-x" aria-label="Close" onClick={onClose}>Close <span aria-hidden="true">×</span></button>
        </div>
        <div className="o-dlg-head">
          <ArtThumb key={art?.image || ""} art={art} size="big" />
          <div className="o-dlg-head-text">
            <h2 id={`o-dlg-title-${order.id}`} className="o-dlg-title">{title}</h2>
            <p className="o-dlg-piece">{order.item_title || "Untitled"}</p>
            <p className="o-dlg-who">{[who, where].filter(Boolean).join(" · ")}</p>
          </div>
        </div>
        <div className="o-dlg-body">{children}</div>
      </div>
    </div>
  );
}
