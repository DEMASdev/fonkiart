import Pic from "./Pic";
import OwnArt from "./OwnArt";
import { findArtwork } from "../lib/invoiceView";

// A Cart order's pieces, art first (Andy, for the card payment: "keep everything esthetically
// beautiful pretty and art driven"): each picture, found in the shop by its title the way the
// invoice page finds it, the title in the Fonkiart serif and the price, then the total in the
// serif with lining figures, as on the invoice page. lines and total: the SERVER's prices
// (api/_lib/cartCheckout.js), never the browser's. A piece the shop can't find shows no picture.
// own: paid (or its bank payment made), so the pieces are theirs: big, in their shining frames (OwnArt).
export default function PayArt({ lines, total, artworks = [], totalLabel = "Total", own = false }) {
  return (
    <div className="pay-art">
      {own ? <OwnArt pieces={lines.map(l => ({ title: l.title, image: findArtwork(artworks, l.title)?.image, price: l.amount }))} /> : <ul className="pay-art-list">
        {lines.map((line, n) => {
          const art = findArtwork(artworks, line.title);
          return (
            <li key={`${n}-${line.title}`} className="pay-art-piece">
              {art && <Pic src={art.image} w={320} alt={line.title} className="pay-art-pic" />}
              <div className="pay-art-info">
                <div className="pay-art-title">{line.title}</div>
                <div className="pay-art-price">${Number(line.amount).toLocaleString()}</div>
              </div>
            </li>
          );
        })}
      </ul>}
      <div className="invoice-total pay-art-total">
        <span className="invoice-label">{totalLabel}</span>
        <span className="invoice-value">${Number(total).toLocaleString()}</span>
      </div>
    </div>
  );
}
