// The buyer's own art, shining (Andy, 2026-11-24: "any art that is added to a cart should display the
// pic nicely exciting even as the customer goes through checkout paying and finally paid and in their
// email ... it's theirs is their baby should be booming shimmering glossy glamorous sparkly fun unique
// elegant"). A frame of gold that turns pink and lilac as the light moves along it, a gleam that passes
// over the glass, and little stars that twinkle on the frame. The art itself is never cut, covered or
// coloured: the frame hugs it, whatever its shape. index.css ("The buyer's own art, shining") draws it;
// it all holds still with Animations off (the footer's switch, src/lib/motion.js).
// The same frame in the buyer's emails: api/_lib/emails.js.
const STAR = "M12 0c.8 7.2 4 10.9 12 12-8 1.1-11.2 4.8-12 12-.8-7.2-4-10.9-12-12 8-1.1 11.2-4.8 12-12Z";

export function Star({ className = "", style }) {
  return <svg className={`star ${className}`} style={style} viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d={STAR} /></svg>;
}

// Stars alone, for a frame that is already there (a piece's window). edge: the moving frame too (a card in
// the shop, which is its own box).
export function Stars({ count = 6, edge = false }) {
  return (
    <>
      {edge && <span className="shine-edge" aria-hidden="true" />}
      {Array.from({ length: count }, (_, n) => <Star key={n} className={`shine-star shine-star-${n + 1}`} />)}
    </>
  );
}

export default function Shine({ children, className = "", stars = 6 }) {
  return (
    <span className={`shine${className ? ` ${className}` : ""}`}>
      <span className="shine-edge" aria-hidden="true" />
      {children}
      <span className="shine-light" aria-hidden="true" />
      <Stars count={stars} />
    </span>
  );
}
