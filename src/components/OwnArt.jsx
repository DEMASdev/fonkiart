import Pic from "./Pic";
import Shine from "./Shine";

// The pieces that are the buyer's now, the biggest thing on the screen (PayArt once paid, and the
// checkout's thank-you for Zelle, Venmo and Cash App): each whole, in its shining frame, its title and
// its price under it. pieces: [{ title, image, price }]; no picture found, no frame; no price, none said.
export default function OwnArt({ pieces }) {
  return (
    <ul className={`pay-art-list own-art${pieces.length > 1 ? " is-many" : ""}`}>
      {pieces.map((p, n) => (
        <li key={`${n}-${p.title}`} className="own-art-piece">
          {p.image && <Shine className="own-art-frame" stars={8}><Pic src={p.image} w={1080} alt={p.title} className="pay-art-pic" /></Shine>}
          <div className="pay-art-info">
            <div className="pay-art-title">{p.title}</div>
            {p.price != null && <div className="pay-art-price">${Number(p.price).toLocaleString()}</div>}
          </div>
        </li>
      ))}
    </ul>
  );
}
