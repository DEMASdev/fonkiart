import { useState } from "react";
import { storeCall } from "../lib/store";
import { useOnce } from "../lib/useOnce";
import { useDialog } from "../lib/a11y";

// Track My Order (Andy, 2026-12-01, "fix yes of course !"): the orders go to the email typed, never onto
// this screen, and it says the same words whether that email has orders or not (api/_lib/storeOps.js
// opTrack): anyone can type anyone's email. Signed-in buyers see theirs under My Account.
export default function TrackOrderModal({ onClose }) {
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");

  const once = useOnce();
  const sendOrders = () => once(async () => {
    const v = email.trim();
    if (!v || !v.includes("@")) { setErr("Enter a valid email."); return; }
    setLoading(true); setErr(""); setSentTo("");
    try {
      await storeCall("track", { email: v });
      setSentTo(v);
    } catch { setErr("We couldn't send that just now. Please try again."); }
    setLoading(false);
  });

  const box = useDialog(onClose); // a window for the keyboard and a screen reader (src/lib/a11y.js)
  return (
    <div className="modal-bg" onClick={onClose}>
      <div ref={box} className="checkout" role="dialog" aria-modal="true" aria-labelledby="track-title" tabIndex={-1} style={{ maxWidth:480 }} onClick={e => e.stopPropagation()}>
        <button className="modal-close" aria-label="Close" style={{ position:"absolute", top:18, right:22 }} onClick={onClose}>✕</button>
        <h2 id="track-title">Track My Order</h2>
        <p className="checkout-sub">Enter the email you used to place your order, and we&apos;ll send your orders there.</p>
        <div style={{ display:"flex", gap:8, marginBottom:16 }}>
          <input className="catalog-search" style={{ flex:1, maxWidth:"none" }} type="email" autoComplete="email" aria-label="The email you ordered with" aria-invalid={err ? true : undefined} placeholder="your@email.com" value={email}
            onChange={e => { setEmail(e.target.value); setErr(""); setSentTo(""); }} onKeyDown={e => e.key === "Enter" && sendOrders()} />
          <button className="btn-p" onClick={sendOrders} disabled={loading}>{loading ? "…" : "Send"}</button>
        </div>
        {err && <p role="alert" style={{ color:"#c0392b", fontSize:16, lineHeight:1.5, marginBottom:12 }}>{err}</p>}
        {sentTo && (
          <div role="status" className="track-sent">
            <p style={{ fontSize:17, lineHeight:1.6, color:"var(--ink)", margin:"0 0 8px" }}>If there are orders for <strong style={{ overflowWrap:"anywhere" }}>{sentTo}</strong>, they&apos;re on their way to that inbox now.</p>
            <p style={{ fontSize:16, lineHeight:1.6, color:"#5b4a5c", margin:0 }}>For your privacy, orders only go to their own email. Signed in? They&apos;re also under My Account.</p>
          </div>
        )}
      </div>
    </div>
  );
}
