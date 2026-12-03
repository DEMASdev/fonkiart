import { mouseHover } from "../utils/hover";
import Pic from "./Pic";
import Shine from "./Shine";
import { useDialog, keyPress, cartNews, say } from "../lib/a11y";

export default function FloatingCart({ cart, removeFromCart, cartOpen, setCartOpen, onView, onViewCart }) {
  return cartOpen ? <Drawer cart={cart} removeFromCart={removeFromCart} setCartOpen={setCartOpen} onView={onView} onViewCart={onViewCart} /> : null;
}

// The drawer, open: a window of its own for the keyboard and a screen reader (src/lib/a11y.js). A piece
// taken out is said aloud, and the keyboard stays in the drawer.
function Drawer({ cart, removeFromCart, setCartOpen, onView, onViewCart }) {
  const box = useDialog(() => setCartOpen(false));
  const takeOut = (ids) => { box.current?.focus({ preventScroll: true }); ids.forEach((id) => removeFromCart(id)); say(cartNews(cart, ids)); };
  return (
        <>
          <div className="cart-overlay" onClick={() => setCartOpen(false)} />
          <div ref={box} className="cart-drawer" role="dialog" aria-modal="true" aria-labelledby="cart-drawer-title" tabIndex={-1}>
            <div className="cart-drawer-head">
              <span id="cart-drawer-title">Your Cart ({cart.length})</span>
              <button onClick={() => setCartOpen(false)} aria-label="Close cart" style={{ background:"none", border:"none", cursor:"pointer", color:"var(--muted)", fontSize:20, lineHeight:1, padding:0, width:44, height:44, marginRight:-12, display:"flex", alignItems:"center", justifyContent:"center" }}>✕</button>
            </div>
            <div className="cart-drawer-body">
              {cart.length === 0 ? (
                <div className="cart-empty">
                  <div className="cart-empty-icon" aria-hidden="true">🛒</div>
                  <p style={{ fontFamily:"'Cormorant Garamond',serif", fontSize:24, fontWeight:300, marginBottom:8 }}>Your cart is empty</p>
                  <p style={{ fontSize:16, color:"var(--muted)" }}>Browse the collection and add pieces you love.</p>
                </div>
              ) : cart.map(item => (
                <div key={item.id} className="cart-drawer-item">
                  <div className="cart-drawer-art">{item.image && <Shine stars={4}><Pic src={item.image} w={320} alt={item.title} style={{ cursor: onView ? "pointer" : "default" }} onClick={() => onView && onView(item)} /></Shine>}</div>
                  <div>
                    <div className="cart-drawer-title" style={{ cursor: onView ? "pointer" : "default" }} onClick={() => onView && onView(item)} {...(onView ? keyPress(() => onView(item)) : {})}>{item.title}</div>
                    <div className="cart-drawer-price">
                      {item.salePrice ? `$${Number(item.salePrice).toLocaleString()}` : item.price ? `$${Number(item.price).toLocaleString()}` : "Price on request"}
                    </div>
                  </div>
                  <button onClick={() => takeOut([item.id])} aria-label={`Remove ${item.title} from your cart`}
                    style={{ background:"none", border:"none", cursor:"pointer", color:"var(--muted)", fontSize:18, lineHeight:1, padding:0, width:44, height:44, display:"flex", alignItems:"center", justifyContent:"center", transition:"color .2s" }}
                    {...mouseHover({ color:"#c0392b" }, { color:"var(--muted)" })}
                    title="Remove">✕</button>
                </div>
              ))}
            </div>
            {cart.length > 0 && (
              <div className="cart-drawer-foot">
                <button className="cart-drawer-view-btn" onClick={() => { setCartOpen(false); onViewCart && onViewCart(); }}>View Cart</button>
                <button className="tap" style={{ background:"none", border:"none", cursor:"pointer", fontSize:16, letterSpacing:".08em", textTransform:"uppercase", color:"var(--muted)", textDecoration:"underline", textUnderlineOffset:3, padding:0 }}
                  onClick={() => takeOut(cart.map(i => i.id))}>Clear Cart</button>
              </div>
            )}
          </div>
        </>
  );
}
