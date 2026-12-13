import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Star } from "./Shine";

// Gold, pink and lilac stars falling once, the moment the art is paid for and theirs (PaidThanks,
// InvoicePage). Only for the eye: it takes no taps, says nothing to a screen reader, isn't there with
// Animations off (the footer's switch), and is gone once it has fallen. Each star's place, size and time
// come from its own number, so the page always draws the same thing. Drawn over the whole page (the
// invoice's card is a box of its own, which would hold them in).
const FALL_MS = 6000; // the last star is down by then
const STARS = Array.from({ length: 36 }, (_, n) => ({
  left: `${(n * 37 + 9) % 100}%`,
  width: 14 + ((n * 11) % 22),
  "--wait": `${((n * 53) % 100) / 70}s`,
  "--time": `${2.4 + ((n * 29) % 100) / 60}s`,
  "--sway": `${((n * 71) % 120) - 60}px`,
}));

export default function StarFall() {
  const [fallen, setFallen] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setFallen(true), FALL_MS);
    return () => clearTimeout(t);
  }, []);
  if (fallen) return null;
  return createPortal(
    <div className="star-fall" aria-hidden="true">
      {STARS.map((style, n) => <Star key={n} className={`star-fall-one is-${n % 4}`} style={style} />)}
    </div>, document.body);
}
