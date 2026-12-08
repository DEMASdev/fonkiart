import { useState } from "react";
import SocialIcons from "./SocialIcons";

// No line about what shipping costs (Andy, 2026-12-02: the shop pays shipping "but we don't say anything about it
// for now"), and "Ships Worldwide" stays ("keep worlwide !"). tests/shippingWords.test.js holds it.
export default function MarqueeStrip({ settings }) {
  const msgs = ["Ships Worldwide", "Original Art & Fine Art Prints", "New Works Added Weekly", "Shop the Collection", "Secure Checkout"];
  const items = [...msgs, ...msgs];
  // Andy, 2026-12-08: the strip stops while the mouse is over it (CSS :hover), while it has keyboard focus (CSS :focus-within)
  // and, on a phone, while a finger is on it (held, below). No Pause button.
  const [held, setHeld] = useState(false);
  return (
    <div className={held ? "marquee-wrap is-held" : "marquee-wrap"} onTouchStart={() => setHeld(true)} onTouchEnd={() => setHeld(false)} onTouchCancel={() => setHeld(false)}>
      <div className="marquee-track">
        {items.map((m, i) => (
          <span key={i} className="marquee-item" aria-hidden={i >= msgs.length ? "true" : undefined}>
            {m}<span className="marquee-sep" aria-hidden="true"> ✦ </span>
          </span>
        ))}
      </div>
      <SocialIcons settings={settings} className="marquee-social" iconClassName="marquee-social-icon" size={20} />
    </div>
  );
}
