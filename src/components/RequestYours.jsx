import { useState } from "react";
import { createPortal } from "react-dom";
import PriceInquiryModal from "./PriceInquiryModal";
import { REQUEST_BUTTON, REQUEST_LINE, requestName } from "../lib/requestYours";
import "../requestYours.css";

// "Request yours" on every sold piece (the owner, 2026-12-09: "Sold ... But if you would like it .. Enquire to
// get a unique version for you! ... You want it"): the invitation and the pink button that opens the request,
// on the sold piece's card in the shop (ShopButton.jsx), on Past Works (SoldPage.jsx) and in the piece's window
// (ArtworkModal.jsx, inWindow). The request is the shop's own price-inquiry window in its "version" form
// (PriceInquiryModal.jsx), so it goes where every inquiry goes: Admin -> Requests, and an email to the shop.
// The window is drawn on the page itself (a portal), not inside the card or the piece's window: a card lifts
// on hover (a transform), which would hold a fixed window inside it. A tap inside it stays inside it: it does
// not reach the card under it (which opens the piece) or the piece's window behind it (whose shade closes it).
// Keys are left alone, so the window's own Escape and Tab (src/lib/a11y.js) keep working.
export default function RequestYours({ item, inWindow = false }) {
  const [open, setOpen] = useState(false);
  const ask = (e) => { e.stopPropagation(); setOpen(true); };
  return (
    <div className={`request-yours${inWindow ? " is-window" : ""}`}>
      <p className="request-yours-line">{REQUEST_LINE}</p>
      <button type="button" className={inWindow ? "buy-btn request-yours-btn" : "card-btn card-request"} aria-label={requestName(item)} onClick={ask}>
        {REQUEST_BUTTON} <span aria-hidden="true">→</span>
      </button>
      {open && createPortal(
        <div className="request-yours-layer" onClick={(e) => e.stopPropagation()}>
          <PriceInquiryModal item={item} version onClose={() => setOpen(false)} />
        </div>, document.body)}
    </div>
  );
}
