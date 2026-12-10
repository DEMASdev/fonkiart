import { useRef } from "react";
import { sellPrice } from "../lib/salePrice";
import { FirstLookLink } from "./FirstLook";
import RequestYours from "./RequestYours";

// The button on a piece's card in the shop (Catalog, New Collections, Specials). "Shop →" puts the
// piece in the cart, and the same button then says "Checkout →" and goes there (Andy, 2026-11-23:
// "once a item is clicked ( the shop buttom ) , the button of that item should be checkout !"). It
// said "✓ Added" before, and led nowhere. A second tap right on top of the first (a double tap) only
// adds the piece. A piece with no price: "Inquire". Sold: the invitation to a one-of-a-kind version of it
// and the pink "Request yours →" (RequestYours.jsx; the owner, 2026-12-09, "You want it"), then ONE quiet
// line, "Sold · First look at Aliana's next piece →" (FirstLook.jsx; Andy, 2026-12-02, "120bm build it";
// joined into one line 2026-12-09), which opens the piece.
const DOUBLE_TAP_MS = 700;

export default function ShopButton({ item, inCart, onAdd, onAsk, onCheckout }) {
  const addedAt = useRef(0);
  if (item.isSold) return <><RequestYours item={item} /><FirstLookLink /></>;
  const priced = sellPrice(item) !== null;
  const tap = (e) => {
    e.stopPropagation(); // the card under it opens the piece's own window
    if (!priced) { onAsk(item); return; }
    if (!inCart) { addedAt.current = Date.now(); onAdd(item); return; }
    if (Date.now() - addedAt.current > DOUBLE_TAP_MS) onCheckout();
  };
  // Heard with the piece's title: a screen reader's list of buttons is not eight times "Shop".
  const heard = !priced ? `Inquire about ${item.title}` : inCart ? undefined : `Shop ${item.title}`;
  return <button className={`card-btn${priced && inCart ? " is-checkout" : ""}`} aria-label={heard} onClick={tap}>{!priced ? "Inquire" : inCart ? "Checkout →" : "Shop →"}</button>;
}
