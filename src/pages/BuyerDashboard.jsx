import { useState, useEffect } from "react";
import { storeCall } from "../lib/store";
import { ORDER_STATUSES, statusLook } from "../lib/orderStatus";
import LoadAgain from "../components/LoadAgain";
import { SHOP_EMAIL } from "../lib/shopEmail";

// Where an order is: a dot for every step of the shared list (lib/orderStatus.js), lit through the
// order's own step, and each step's word at its dot. On a narrow card the words take turns above and
// below the line, so all five fit on a phone (index.css, .acct-steps).
function OrderSteps({ step }) {
  const last = ORDER_STATUSES.length - 1;
  return (
    <div className="acct-steps">
      <div className="acct-steps-in">
        <div style={{ display:"flex", alignItems:"center" }} aria-hidden="true">
          {ORDER_STATUSES.map(([s], i) => {
            const dot = i <= step ? statusLook(s).dot : "#dddddd";
            return (
              <div key={s} style={{ display:"flex", alignItems:"center", flex: i < last ? 1 : "none" }}>
                <div style={{ width:10, height:10, borderRadius:"50%", background:dot, flexShrink:0, border:`2px solid ${dot}` }} />
                {i < last && <div style={{ flex:1, height:2, background:i < step?"var(--border)":"#dddddd", margin:"0 2px" }} />}
              </div>
            );
          })}
        </div>
        {ORDER_STATUSES.map(([s, word], i) => (
          <span key={s} className={i % 2 ? "acct-step up" : "acct-step"} aria-current={i === step ? "step" : undefined}
            style={{ color: i <= step ? "var(--ink)" : "var(--muted)",
              ...(i === 0 ? { left:0 } : i === last ? { right:0 } : { left:`calc(${i} * (100% - 10px) / ${last} + 5px)`, transform:"translateX(-50%)" }) }}>
            {word}
          </span>
        ))}
      </div>
    </div>
  );
}

const TabBtn = ({ label, active, onClick }) => (
  <button onClick={onClick}
    style={{ background:"none", border:"none", borderBottom:`2px solid ${active?"var(--gold)":"transparent"}`, padding:"14px 20px", cursor:"pointer", fontFamily:"'DM Sans',sans-serif", fontSize:16, letterSpacing:".08em", textTransform:"uppercase", color:active?"var(--ink)":"var(--muted)", transition:"all .2s", whiteSpace:"nowrap" }}>
    {label}
  </button>
);

export default function BuyerDashboard({ user, onLogout, onBack }) {
  const [tab, setTab]       = useState("orders");
  const [orders, setOrders] = useState([]);
  const [client, setClient] = useState(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false); // not loaded: said so, never "No orders yet"
  const [tries, setTries] = useState(0);

  const firstName = user?.user_metadata?.name?.split(" ")[0] || user?.email?.split("@")[0] || "there";

  // The server checks the signed-in buyer, returns only their orders and profile,
  // and creates the profile row on first login after signup.
  useEffect(() => {
    if (!user?.email) return undefined;
    let gone = false;
    storeCall("buyer", {}, { signedIn: true })
      .then(r => { if (!gone) { setOrders(r.orders || []); setClient(r.client || null); setFailed(false); } })
      .catch(e => { console.warn("Account load:", e); if (!gone) setFailed(true); })
      .finally(() => { if (!gone) setLoading(false); });
    return () => { gone = true; };
  }, [user, tries]);
  const again = () => { setLoading(true); setTries(n => n + 1); };

  return (
    <div style={{ minHeight:"100vh", background:"var(--cream)", fontFamily:"'DM Sans',sans-serif" }}>

      {/* Header */}
      <div style={{ background:"var(--sidebar-bg)", padding:"24px clamp(16px, 5vw, 40px)", display:"flex", justifyContent:"space-between", alignItems:"center", flexWrap:"wrap", gap:12 }}>
        <div>
          <div style={{ fontFamily:"'Cormorant Garamond',serif", fontSize:16, letterSpacing:".16em", textTransform:"uppercase", color:"rgba(255,255,255,.6)", marginBottom:6 }}>My Account</div>
          <div style={{ fontFamily:"'Cormorant Garamond',serif", fontSize:30, fontWeight:300, color:"#fff", lineHeight:1.2 }}>Welcome back, {firstName}</div>
        </div>
        <div style={{ display:"flex", alignItems:"center", gap:"4px 12px", flexWrap:"wrap", minWidth:0 }}>
          <span style={{ fontSize:16, color:"rgba(255,255,255,.55)", overflowWrap:"anywhere" }}>{user?.email}</span>
          <button className="tap" onClick={onBack} style={{ background:"none", border:"none", cursor:"pointer", color:"rgba(255,255,255,.7)", fontSize:16, letterSpacing:".04em", fontFamily:"'DM Sans',sans-serif" }}>← Back to site</button>
          <button className="tap" onClick={onLogout} style={{ background:"rgba(255,255,255,.12)", border:"1px solid rgba(255,255,255,.25)", padding:"8px 18px", cursor:"pointer", fontFamily:"'DM Sans',sans-serif", fontSize:16, letterSpacing:".08em", textTransform:"uppercase", color:"#fff" }}>Sign Out</button>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ background:"#fff", borderBottom:"1px solid var(--border)", padding:"0 clamp(4px, 4vw, 40px)", display:"flex" }}>
        <TabBtn label="My Orders"   active={tab==="orders"}  onClick={() => setTab("orders")} />
        <TabBtn label="My Profile"  active={tab==="profile"} onClick={() => setTab("profile")} />
      </div>

      {/* Content */}
      <div style={{ maxWidth:860, margin:"0 auto", padding:"clamp(24px, 6vw, 40px) clamp(16px, 4vw, 24px) 80px" }}>

        {/* ── ORDERS TAB ── */}
        {tab === "orders" && (
          <>
            <div style={{ marginBottom:28 }}>
              <h1 style={{ fontFamily:"'Cormorant Garamond',serif", fontSize:32, fontWeight:300, color:"var(--ink)", marginBottom:6 }}>Order History</h1>
              <p style={{ fontSize:17, color:"var(--muted)" }}>Track the status of your purchases from Fonkiart.</p>
            </div>

            {loading ? (
              <p style={{ color:"var(--muted)", fontSize:17 }}>Loading…</p>
            ) : failed && orders.length === 0 ? (
              <LoadAgain what="your orders" onAgain={again} />
            ) : orders.length === 0 ? (
              <div style={{ textAlign:"center", padding:"64px 0", background:"#fff", border:"1px solid var(--border)" }}>
                <div style={{ fontSize:40, marginBottom:16 }}>🎨</div>
                <p style={{ fontFamily:"'Cormorant Garamond',serif", fontSize:28, fontWeight:300, color:"var(--ink)", marginBottom:8 }}>No orders yet</p>
                <p style={{ fontSize:17, color:"var(--muted)", marginBottom:24 }}>When you purchase a piece, it will appear here.</p>
                <button className="btn-p" style={{ background:"var(--gold)", fontSize:16 }} onClick={onBack}>Browse the Collection</button>
              </div>
            ) : (
              <div style={{ display:"flex", flexDirection:"column", gap:2 }}>
                {orders.map(o => { const look = statusLook(o.status); return (
                  <div key={o.id} style={{ background:"#fff", border:"1px solid var(--border)", padding:"20px clamp(14px, 4vw, 24px)" }}>
                    <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", gap:16, flexWrap:"wrap" }}>
                      <div style={{ flex:"1 1 180px", minWidth:0, overflowWrap:"anywhere" }}>
                        <div style={{ fontFamily:"'Cormorant Garamond',serif", fontSize:24, color:"var(--ink)", lineHeight:1.2, marginBottom:6 }}>{o.item_title}</div>
                        <div style={{ fontSize:16, color:"var(--muted)" }}>
                          Placed {o.created_at ? new Date(o.created_at).toLocaleDateString("en-US", { month:"long", day:"numeric", year:"numeric" }) : "—"}
                          {o.id && <span style={{ fontFamily:"monospace", marginLeft:12, opacity:.6 }}>#{String(o.id).slice(0,8).toUpperCase()}</span>}
                        </div>
                      </div>
                      <div style={{ display:"flex", alignItems:"center", gap:16, flexShrink:0 }}>
                        {o.amount && (
                          <div style={{ fontFamily:"'Cormorant Garamond',serif", fontSize:22, fontWeight:600, fontVariantNumeric:"lining-nums", color:"var(--gold)" }}>
                            ${Number(o.amount).toLocaleString()}
                          </div>
                        )}
                        <div style={{ fontSize:16, letterSpacing:".08em", lineHeight:1.3, textTransform:"uppercase", color:look.fg, background:look.bg, padding:"4px 14px", borderRadius:20 }}>
                          {look.label}
                        </div>
                      </div>
                    </div>
                    <OrderSteps step={look.step} />
                  </div>
                ); })}
              </div>
            )}
          </>
        )}

        {/* ── PROFILE TAB ── */}
        {tab === "profile" && (
          <>
            <div style={{ marginBottom:28 }}>
              <h1 style={{ fontFamily:"'Cormorant Garamond',serif", fontSize:32, fontWeight:300, color:"var(--ink)", marginBottom:6 }}>My Profile</h1>
              <p style={{ fontSize:17, color:"var(--muted)" }}>Your account information at Fonkiart.</p>
            </div>

            <div style={{ background:"#fff", border:"1px solid var(--border)", padding:"clamp(16px, 5vw, 28px) clamp(16px, 5vw, 32px)" }}>
              {[
                ["Name",    client?.name  || user?.user_metadata?.name  || "—"],
                ["Email",   user?.email   || "—"],
                ["Phone",   client?.phone || "—"],
                ["Address", [client?.address, client?.city, client?.state, client?.zip, client?.country].filter(Boolean).join(", ") || "—"],
              ].map(([label, value]) => (
                <div key={label} style={{ display:"flex", alignItems:"baseline", flexWrap:"wrap", gap:"4px 0", padding:"14px 0", borderBottom:"1px solid var(--border)" }}>
                  <div style={{ fontSize:16, letterSpacing:".08em", textTransform:"uppercase", color:"var(--muted)", width:104, flexShrink:0 }}>{label}</div>
                  <div style={{ fontSize:17, color:"var(--ink)", flex:"1 1 160px", minWidth:0, overflowWrap:"anywhere" }}>{value}</div>
                </div>
              ))}
              <p style={{ fontSize:16, color:"var(--muted)", marginTop:20, lineHeight:1.6 }}>
                To update your shipping address or phone number, contact us at{" "}
                <a href={`mailto:${SHOP_EMAIL}`} style={{ color:"var(--gold)" }}>{SHOP_EMAIL}</a> and we'll update it for you.
              </p>
            </div>

            <div style={{ marginTop:32, display:"flex", flexWrap:"wrap", justifyContent:"center", gap:12 }}>
              <button className="btn-p" style={{ background:"var(--gold)", fontSize:16 }} onClick={onBack}>Browse the Collection</button>
              <button className="btn-s" style={{ fontSize:16 }} onClick={onLogout}>Sign Out</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
