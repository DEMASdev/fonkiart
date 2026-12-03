import SocialIcons from "./SocialIcons";

// No line about what shipping costs (Andy, 2026-12-02: the shop pays shipping "but we don't say anything about it
// for now"), and "Ships Worldwide" stays ("keep worlwide !"). tests/shippingWords.test.js holds it.
export default function MarqueeStrip({ settings }) {
  const msgs = ["Ships Worldwide", "Original Art & Fine Art Prints", "New Works Added Weekly", "Shop the Collection", "Secure Checkout"];
  const items = [...msgs, ...msgs];
  return (
    <div className="marquee-wrap">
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
