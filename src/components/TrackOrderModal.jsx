import { useState } from "react";
import { storeCall } from "../lib/store";
import { useOnce } from "../lib/useOnce";
import { statusLook } from "../lib/orderStatus";

export default function TrackOrderModal({ onClose }) {
  const [email, setEmail] = useState("");
  const [orders, setOrders] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");

  const once = useOnce();
  const searchOrders = () => once(async () => {
    if (!email || !email.includes("@")) { setErr("Enter a valid email."); return; }
    setLoading(true); setErr(""); setOrders(null);
    try {
      const r = await storeCall("track", { email });
      setOrders(r.orders || []);
    } catch { setErr("We couldn't look that up just now. Please try again."); }
    setLoading(false);
  });

  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="checkout" style={{ maxWidth:480 }} onClick={e => e.stopPropagation()}>
        <button className="modal-close" style={{ position:"absolute", top:18, right:22 }} onClick={onClose}>✕</button>
        <h2>Track My Order</h2>
        <p className="checkout-sub">Enter the email you used to place your order</p>
        <div style={{ display:"flex", gap:8, marginBottom:16 }}>
          <input className="catalog-search" style={{ flex:1, maxWidth:"none" }} type="email" placeholder="your@email.com" value={email}
            onChange={e => { setEmail(e.target.value); setErr(""); setOrders(null); }} onKeyDown={e => e.key === "Enter" && searchOrders()} />
          <button className="btn-p" onClick={searchOrders} disabled={loading}>{loading ? "…" : "Search"}</button>
        </div>
        {err && <p style={{ color:"#c0392b", fontSize:16, lineHeight:1.5, marginBottom:12 }}>{err}</p>}
        {orders !== null && (orders.length === 0
          ? <p style={{ fontSize:17, color:"var(--muted)", padding:"16px 0" }}>No orders found for this email.</p>
          : orders.map(o => { const look = statusLook(o.status); return (
              <div key={o.id} style={{ background:"var(--cream)", border:"1px solid var(--border)", padding:"16px 20px", marginBottom:10 }}>
                <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", marginBottom:6 }}>
                  <div style={{ fontFamily:"'Cormorant Garamond',serif", fontSize:21, fontWeight:500, lineHeight:1.25 }}>{o.item_title}</div>
                  <div style={{ background:look.bg, color:look.fg, fontSize:16, letterSpacing:".08em", lineHeight:1.3, textTransform:"uppercase", padding:"3px 12px", borderRadius:14, flexShrink:0, marginLeft:10 }}>
                    {look.label}
                  </div>
                </div>
                <div style={{ fontSize:16, color:"var(--muted)" }}>
                  {o.amount ? <><span style={{ fontFamily:"'Cormorant Garamond',serif", fontSize:19, fontWeight:600, fontVariantNumeric:"lining-nums", color:"var(--ink)" }}>${Number(o.amount).toLocaleString()}</span> · </> : ""}
                  {o.created_at ? new Date(o.created_at).toLocaleDateString("en-US", { month:"long", day:"numeric", year:"numeric" }) : ""}
                </div>
              </div>
            ); })
        )}
      </div>
    </div>
  );
}
