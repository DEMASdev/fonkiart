import Pic from "../components/Pic";
export default function ExclusiveCollectorsPage({ client, onLogout, artworks }) {
  const available = artworks.filter(a => !a.isSold);
  const firstName = client.name ? client.name.split(" ")[0] : "";
  return (
    <div style={{ minHeight:"100vh", background:"var(--cream)", fontFamily:"'DM Sans',sans-serif" }}>
      <div style={{ background:"var(--sidebar-bg)", padding:"clamp(18px, 5vw, 28px) clamp(16px, 5vw, 48px)", display:"flex", justifyContent:"space-between", alignItems:"center", flexWrap:"wrap", gap:12 }}>
        <div>
          <div style={{ fontFamily:"'Cormorant Garamond',serif", fontSize:16, letterSpacing:".16em", textTransform:"uppercase", color:"var(--ink)", marginBottom:4 }}>Private Collectors Circle</div>
          <div style={{ fontFamily:"'Cormorant Garamond',serif", fontSize:26, fontWeight:300, color:"var(--ink)" }}>Welcome{firstName ? `, ${firstName}` : ""} — Fonkiart</div>
        </div>
        <button className="tap" onClick={onLogout} style={{ background:"#fff", border:"1px solid #8a6a20", padding:"10px 20px", cursor:"pointer", fontFamily:"'DM Sans',sans-serif", fontSize:16, letterSpacing:".08em", textTransform:"uppercase", color:"var(--ink)" }}>
          Sign Out
        </button>
      </div>
      <div style={{ padding:"clamp(28px, 6vw, 48px) clamp(16px, 5vw, 48px) 80px", maxWidth:1100, margin:"0 auto" }}>
        <div style={{ marginBottom:36 }}>
          <p style={{ fontFamily:"'Cormorant Garamond',serif", fontSize:32, fontWeight:300, color:"var(--ink)", marginBottom:8 }}>The Full Collection</p>
          <p style={{ fontSize:17, color:"var(--muted)", lineHeight:1.7 }}>As an exclusive collector you have first access to every available piece — including works not yet listed publicly.</p>
        </div>
        {available.length > 0 ? (
          <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill,minmax(min(240px,100%),1fr))", gap:24 }}>
            {available.map(a => (
              // The piece whole on its own ground, and under it a white label (no black over the art, 2026-12-10).
              <div key={a.id} style={{ background:"#ffffff", border:"1px solid #b8923f" }}>
                <div style={{ aspectRatio:"1", overflow:"hidden", background:"#f4f4f4" }}>
                  {a.image && <Pic src={a.image} w={640} alt={a.title} style={{ width:"100%", height:"100%", objectFit:"contain", display:"block" }} />}
                </div>
                <div style={{ padding:"14px 16px 16px" }}>
                  <div style={{ fontFamily:"'Cormorant Garamond',serif", fontSize:21, color:"var(--ink)", marginBottom:3 }}>{a.title}</div>
                  {a.price && <div style={{ fontFamily:"'Cormorant Garamond',serif", fontSize:19, fontWeight:600, fontVariantNumeric:"lining-nums", color:"#8a6a20", letterSpacing:".02em" }}>${Number(a.price).toLocaleString()}</div>}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ textAlign:"center", padding:"80px 0", color:"var(--muted)" }}>
            <div style={{ fontFamily:"'Cormorant Garamond',serif", fontSize:28, fontWeight:300, marginBottom:12 }}>New works arriving soon.</div>
            <p style={{ fontSize:17 }}>The collection is being updated. Check back shortly.</p>
          </div>
        )}
      </div>
    </div>
  );
}
