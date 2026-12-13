import { useEffect, useEffectEvent, useState } from "react";
import Pic from "./Pic";
import Shine, { Star } from "./Shine";

// The moment a piece goes in the cart: it comes up in its shining frame, stars burst out of it, and it
// flies into the cart at the top of the shop. Two seconds, over everything, and it takes no taps, so it
// is never in the way: the piece's button under it already says "Checkout". A screen reader hears the
// words. With Animations off (the footer's switch, src/lib/motion.js) it only appears and fades (index.css).
export const JOY_MS = 2000;
const BURST = Array.from({ length: 24 }, (_, n) => {
  const turn = (n / 24) * 2 * Math.PI, far = [1, .82, 1.14][n % 3];
  return { width: [40, 24, 30][n % 3], "--x": (Math.cos(turn) * far).toFixed(3), "--y": (Math.sin(turn) * far).toFixed(3) };
});

// Where it flies to, from the middle of the screen: the cart at the top (or just up, on a page without it).
function toTheCart() {
  const cart = document.querySelector(".topbar-cart")?.getBoundingClientRect();
  if (!cart?.width) return { x: 0, y: -260 };
  return { x: Math.round(cart.left + cart.width / 2 - window.innerWidth / 2), y: Math.round(cart.top + cart.height / 2 - window.innerHeight / 2) };
}

export default function CartJoy({ item, onDone }) {
  const [to] = useState(toTheCart);
  const done = useEffectEvent(() => onDone());
  useEffect(() => {
    const t = setTimeout(() => done(), JOY_MS);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="cart-joy" style={{ "--to-x": `${to.x}px`, "--to-y": `${to.y}px` }}>
      <div className="cart-joy-glow" />
      {BURST.map((style, n) => <Star key={n} className={`cart-joy-star is-${n % 4}`} style={style} />)}
      <div className="cart-joy-piece">
        {item.image && <Shine stars={8}><Pic src={item.image} w={640} alt="" className="cart-joy-pic" /></Shine>}
        <p className="cart-joy-words" role="status"><strong>{item.title}</strong> <span>is in your cart</span></p>
      </div>
    </div>
  );
}
